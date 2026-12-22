import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ApiHata, hataMetniDan } from "./hata";

/**
 * Veri alma katmanı, kütüphanesiz. Önbellek yalnız bellektedir (L-17): sayfa kapanınca ve oturum bitince gider, diske yazılmaz.
 * Anahtar yol gibi yazılır ("ogretmenler", "kurslar?bransId=1"): `gecersizKil` önekle eşleşir.
 */
const onbellek = new Map<string, unknown>();
const aboneler = new Set<{ anahtar: string; tazele: () => void }>();
const TAZELEME_ARASI_MS = 30_000;

const eslesir = (anahtar: string, onek: string) => anahtar === onek || anahtar.startsWith(`${onek}?`) || anahtar.startsWith(`${onek}/`);

/** Önekle eşleşen kayıtları siler, ekrandakileri yeniden getirir; ekrandaki veri yenisi gelene kadar kalır. */
export function gecersizKil(onek: string): void {
  for (const a of [...onbellek.keys()]) if (eslesir(a, onek)) onbellek.delete(a);
  for (const s of [...aboneler]) if (eslesir(s.anahtar, onek)) s.tazele();
}

/** Oturum bitince: paylaşılan bilgisayarda önceki kişinin verisi bellekte kalmaz. */
export function onbellekTemizle(): void {
  onbellek.clear();
}

export interface SorguSonucu<T> {
  veri: T | undefined;
  /** Gösterilecek veri yok, ilk yükleme sürüyor. */
  yukleniyor: boolean;
  /** Elde veri varken arka planda yenileniyor; ızgara yerinde kalır. */
  tazeleniyor: boolean;
  /** Gösterilen veri önceki anahtara ait. */
  eski: boolean;
  hata: string | null;
  baglantiYok: boolean;
  yenile: () => void;
}

/** Anahtar değişince eski istek iptal edilir, geç gelen yanıt yeni veriyi ezemez; önceki veri yenisi gelene kadar tutulur. null: istek atılmaz. */
export function useSorgu<T>(anahtar: string | null, getir: (signal: AbortSignal) => Promise<T>): SorguSonucu<T> {
  const getirici = useRef(getir);
  useEffect(() => {
    getirici.current = getir;
  });
  const [durum, setDurum] = useState<{ veri: T | undefined; anahtar?: string; hata: unknown; suruyor: boolean }>({ veri: undefined, hata: null, suruyor: anahtar !== null });
  const kontrol = useRef<AbortController | null>(null);
  const sonBasari = useRef(0);

  const tazele = useCallback(() => {
    if (anahtar === null) return;
    kontrol.current?.abort();
    const k = new AbortController();
    kontrol.current = k;
    setDurum((d) => ({ ...d, suruyor: true }));
    getirici.current(k.signal).then(
      (veri) => {
        if (kontrol.current !== k) return;
        onbellek.set(anahtar, veri);
        sonBasari.current = Date.now();
        setDurum({ veri, anahtar, hata: null, suruyor: false });
      },
      (hata: unknown) => {
        if (kontrol.current === k) setDurum((d) => ({ ...d, hata, suruyor: false }));
      },
    );
  }, [anahtar]);

  useEffect(() => {
    if (anahtar === null) return;
    tazele();
    const kayit = { anahtar, tazele };
    aboneler.add(kayit);
    const donus = () => {
      if (document.visibilityState === "visible" && Date.now() - sonBasari.current > TAZELEME_ARASI_MS) tazele();
    };
    document.addEventListener("visibilitychange", donus);
    window.addEventListener("online", tazele);
    return () => {
      aboneler.delete(kayit);
      document.removeEventListener("visibilitychange", donus);
      window.removeEventListener("online", tazele);
      kontrol.current?.abort();
      kontrol.current = null;
    };
  }, [anahtar, tazele]);

  const kayitli = anahtar !== null && onbellek.has(anahtar);
  const veri = kayitli ? (onbellek.get(anahtar) as T) : durum.veri;
  return {
    veri,
    yukleniyor: veri === undefined && durum.suruyor,
    tazeleniyor: veri !== undefined && durum.suruyor,
    eski: !kayitli && veri !== undefined && durum.anahtar !== anahtar,
    hata: durum.hata ? hataMetniDan(durum.hata) : null,
    baglantiYok: durum.hata instanceof ApiHata && durum.hata.kod === "BAGLANTI_YOK",
    yenile: tazele,
  };
}

export const anahtarUret = (): string => {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  // Güvenli olmayan kökende randomUUID yok (yerel ağdan http); getRandomValues her yerde var.
  return [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
};

export interface YazmaEki {
  /** Idempotent uçta `Idempotency-Key`; `istek`in `basliklar` seçeneğine verilir. */
  basliklar: Record<string, string>;
}

/**
 * Yazma: çift gönderim olmaz; aynı niyetin yeniden denemesi aynı Idempotency anahtarını taşır, ağ koparsa işlem iki kez yapılmaz.
 * Gövde değişirse yeni niyettir. `KONTENJAN_DOLU` kesin sonuç olarak saklandığı için sonraki deneme yeni anahtar alır.
 */
export function useYazma<G, Y>(yap: (girdi: G, ek: YazmaEki) => Promise<Y>, secenek: { idempotent?: boolean; gecersiz?: readonly string[] } = {}) {
  const [mesgul, setMesgul] = useState(false);
  const [hata, setHata] = useState<unknown>(null);
  const niyet = useRef<{ govde: string; anahtar: string } | null>(null);
  const suren = useRef<Promise<Y> | null>(null);
  const son = useRef({ yap, secenek });
  useEffect(() => {
    son.current = { yap, secenek };
  });

  const calistir = useCallback((girdi: G): Promise<Y> => {
    if (suren.current) return suren.current;
    const { yap: isle, secenek: s } = son.current;
    const govde = JSON.stringify(girdi) ?? "";
    if (s.idempotent && niyet.current?.govde !== govde) niyet.current = { govde, anahtar: anahtarUret() };
    const basliklar: Record<string, string> = s.idempotent && niyet.current ? { "Idempotency-Key": niyet.current.anahtar } : {};
    setMesgul(true);
    setHata(null);
    const is = isle(girdi, { basliklar })
      .then(
        (yanit) => {
          niyet.current = null;
          for (const onek of s.gecersiz ?? []) gecersizKil(onek);
          return yanit;
        },
        (e: unknown) => {
          if (e instanceof ApiHata && e.kod === "KONTENJAN_DOLU") niyet.current = null;
          setHata(e);
          throw e;
        },
      )
      .finally(() => {
        suren.current = null;
        setMesgul(false);
      });
    suren.current = is;
    return is;
  }, []);

  const niyetiBitir = useCallback(() => {
    niyet.current = null;
    setHata(null);
  }, []);

  return { calistir, mesgul, hata: hata ? hataMetniDan(hata) : null, hataNesnesi: hata, niyetiBitir };
}

const baglantiAbone = (cb: () => void) => {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
};

/** Tarayıcı ağın koptuğunu söylüyorsa yazma düğmeleri kapanır (L-17). Tek başına kanıt değil: sunucu hatası ayrıca işlenir. */
export function useCevrimici(): boolean {
  return useSyncExternalStore(baglantiAbone, () => navigator.onLine, () => true);
}
