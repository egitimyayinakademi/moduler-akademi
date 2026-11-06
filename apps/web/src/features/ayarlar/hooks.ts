import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { izinVarMi, useOturum, useOturumBaglami } from "../../app/oturum";
import { ApiHata, hataMetniDan } from "../../shared/hata";
import { ayarlarApi, type Ayar } from "./api";
import {
  ANAHTAR_IPTAL, ANAHTAR_MIN_KONTROL, AYAR_GRUPLARI, ayarTanimi, ayniDeger, degerMetni, degerYaz, kuralMetni, metniCoz,
  type AyarDegeri, type AyarTanimi, type Cozum,
} from "./katalog";

export const GEREKCE_EN_AZ = 3;

export interface AyarSatiri {
  tanim: AyarTanimi;
  ayar: Ayar;
  /** Alanda görünen metin: taslak varsa o, yoksa kayıtlı değer. */
  metin: string;
  /** Bu satır için bekleyen taslak var mı (geçersiz olsa da). */
  taslakVar: boolean;
  /** Geçerli ve kayıtlı değerden farklı yeni değer; yoksa undefined. */
  yeniDeger: AyarDegeri | undefined;
  hata: string | undefined;
}

export interface Degisiklik {
  anahtar: string;
  baslik: string;
  once: string;
  sonra: string;
}

export type AkisAdimi = "onay" | "guvenlik" | null;

/**
 * [KARAR] kuralı (min kontrol > ücretsiz iptal) her PUT'ta sunucuda denetlenir. İkisi birlikte değişirken ara durum
 * kuralı bozmasın diye sıra seçilir: kontrol süresi uzuyorsa önce o, kısalıyorsa önce iptal süresi.
 */
export function gonderimSirasi<T extends { anahtar: string }>(isler: T[], kontrolUzuyor: boolean): T[] {
  const once = kontrolUzuyor ? ANAHTAR_MIN_KONTROL : ANAHTAR_IPTAL;
  return [...isler].sort((a, b) => Number(b.anahtar === once) - Number(a.anahtar === once));
}

/** Web ve mobil Ayarlar görünümlerinin ortak çekirdeği: aynı kurallar, aynı akış, farklı yerleşim. Şifre burada tutulmaz. */
export function useAyarlar() {
  const { api: oturumApi } = useOturumBaglami();
  const kullanici = useOturum();
  const duzenlenebilir = izinVarMi(kullanici, "ayar.duzenle");

  const [durum, setDurum] = useState<"yukleniyor" | "hazir" | "hata">("yukleniyor");
  const [yuklemeHatasi, setYuklemeHatasi] = useState("");
  const [ayarlar, setAyarlar] = useState<Ayar[]>([]);
  const [taslaklar, setTaslaklar] = useState<Record<string, string>>({});
  const [adim, setAdim] = useState<AkisAdimi>(null);
  const [kapsam, setKapsam] = useState<string[]>([]);
  const [gerekce, setGerekce] = useState("");
  const [gerekceHatasi, setGerekceHatasi] = useState<string | undefined>();
  const [mesgul, setMesgul] = useState(false);
  const [akisHatasi, setAkisHatasi] = useState<string | null>(null);
  const [sonuc, setSonuc] = useState<{ tamam: boolean; mesaj: string } | null>(null);
  const canli = useRef(true);

  const yukle = useCallback(async () => {
    try {
      const liste = await ayarlarApi.listele();
      if (!canli.current) return;
      setAyarlar(liste);
      setDurum("hazir");
    } catch (e) {
      if (!canli.current) return;
      setYuklemeHatasi(hataMetniDan(e));
      setDurum("hata");
    }
  }, []);

  useEffect(() => {
    canli.current = true;
    void yukle();
    return () => {
      canli.current = false;
    };
  }, [yukle]);

  const satirlar = useMemo(() => {
    const harita = new Map<string, AyarSatiri>();
    const degerler = new Map<string, AyarDegeri>();
    for (const ayar of ayarlar) {
      const tanim = ayarTanimi(ayar.anahtar);
      if (!tanim) continue; // bu sürümün tanımadığı anahtar düzenlenmez
      const taslak = taslaklar[ayar.anahtar];
      const taslakVar = taslak !== undefined;
      const cozum: Cozum = taslakVar ? metniCoz(tanim, taslak) : { deger: ayar.deger };
      const degisti = cozum.deger !== undefined && !ayniDeger(cozum.deger, ayar.deger);
      harita.set(ayar.anahtar, { tanim, ayar, metin: taslak ?? degerMetni(ayar.deger), taslakVar, yeniDeger: degisti ? cozum.deger : undefined, hata: cozum.hata });
      degerler.set(ayar.anahtar, cozum.deger ?? ayar.deger);
    }
    // Yerel [KARAR] denetimi: yalnız değişiklik varken, kontrol alanında gösterilir.
    const iptal = degerler.get(ANAHTAR_IPTAL);
    const kontrol = degerler.get(ANAHTAR_MIN_KONTROL);
    const kontrolSatir = harita.get(ANAHTAR_MIN_KONTROL);
    const iptalSatir = harita.get(ANAHTAR_IPTAL);
    if (typeof iptal === "number" && typeof kontrol === "number" && kontrol <= iptal && kontrolSatir && iptalSatir && (kontrolSatir.yeniDeger !== undefined || iptalSatir.yeniDeger !== undefined)) {
      const hedef = kontrolSatir.yeniDeger !== undefined || iptalSatir.yeniDeger === undefined ? kontrolSatir : iptalSatir;
      if (!hedef.hata) hedef.hata = kuralMetni(kontrol, iptal);
    }
    return harita;
  }, [ayarlar, taslaklar]);

  const gruplar = useMemo(
    () => AYAR_GRUPLARI.map((g) => ({ baslik: g.baslik, satirlar: g.ayarlar.flatMap((t) => satirlar.get(t.anahtar) ?? []) })).filter((g) => g.satirlar.length > 0),
    [satirlar],
  );

  const degisiklikler: Degisiklik[] = useMemo(
    () =>
      [...satirlar.values()].flatMap((s) =>
        s.yeniDeger === undefined
          ? []
          : [{ anahtar: s.ayar.anahtar, baslik: s.tanim.baslik, once: degerYaz(s.ayar.deger, s.ayar.birim), sonra: degerYaz(s.yeniDeger, s.ayar.birim) }],
      ),
    [satirlar],
  );

  const gecersizVar = useMemo(() => [...satirlar.values()].some((s) => s.hata), [satirlar]);
  const kapsamDegisiklikleri = degisiklikler.filter((d) => kapsam.includes(d.anahtar));

  const taslakYaz = useCallback((anahtar: string, metin: string) => {
    setSonuc(null);
    setTaslaklar((t) => ({ ...t, [anahtar]: metin }));
  }, []);

  const taslakSil = useCallback((anahtar: string) => {
    setTaslaklar(({ [anahtar]: _silinen, ...kalan }) => kalan);
  }, []);

  /** Onay özetini açar. Verilen anahtarlar kapsamdır (mobil: tek ayar); verilmezse tüm değişiklikler (web). */
  function onayiAc(anahtarlar?: string[]) {
    const hedef = anahtarlar ?? degisiklikler.map((d) => d.anahtar);
    const denetlenen = anahtarlar ? hedef.flatMap((a) => satirlar.get(a) ?? []) : [...satirlar.values()];
    if (denetlenen.some((s) => s.hata) || !hedef.some((a) => satirlar.get(a)?.yeniDeger !== undefined)) return false;
    setKapsam(hedef);
    setAkisHatasi(null);
    setGerekceHatasi(undefined);
    setSonuc(null);
    setAdim("onay");
    return true;
  }

  function onayiKapat() {
    setAdim(null);
    setAkisHatasi(null);
    setGerekceHatasi(undefined);
    setGerekce("");
  }

  async function kuyruguIsle() {
    const isler = kapsam.flatMap((anahtar) => {
      const s = satirlar.get(anahtar);
      return s && s.yeniDeger !== undefined ? [{ anahtar, deger: s.yeniDeger, surum: s.ayar.surum, baslik: s.tanim.baslik }] : [];
    });
    const kontrol = satirlar.get(ANAHTAR_MIN_KONTROL);
    const kontrolUzuyor = typeof kontrol?.yeniDeger === "number" && typeof kontrol.ayar.deger === "number" && kontrol.yeniDeger > kontrol.ayar.deger;
    let kaydedilen = 0;
    setMesgul(true);
    setAkisHatasi(null);
    try {
      for (const is of gonderimSirasi(isler, kontrolUzuyor)) {
        const guncel = await ayarlarApi.guncelle(is.anahtar, { deger: is.deger, surum: is.surum, gerekce: gerekce.trim() });
        kaydedilen += 1;
        setAyarlar((l) => l.map((a) => (a.anahtar === guncel.anahtar ? guncel : a)));
        taslakSil(is.anahtar);
      }
      setAdim(null);
      setGerekce("");
      setSonuc({ tamam: true, mesaj: kaydedilen === 1 ? "Ayar kaydedildi ve denetim kaydına yazıldı." : `${kaydedilen} ayar kaydedildi ve denetim kaydına yazıldı.` });
    } catch (e) {
      await hatayiIsle(e, isler, kaydedilen);
    } finally {
      setMesgul(false);
    }
  }

  async function hatayiIsle(e: unknown, isler: { anahtar: string; baslik: string }[], kaydedilen: number) {
    const on = kaydedilen > 0 ? `${kaydedilen} ayar kaydedildi. ` : "";
    if (e instanceof ApiHata && e.kod === "YENIDEN_DOGRULAMA_GEREKLI") {
      setAdim("guvenlik");
      return;
    }
    if (e instanceof ApiHata && e.kod === "CAKISMA") {
      // Başkası değiştirdi: güncel değer gösterilir, taslak ve gerekçe korunur, kullanıcı bilerek yeniden kaydeder.
      let mesaj = `${on}${hataMetniDan(e)}`;
      try {
        const taze = await ayarlarApi.listele();
        setAyarlar(taze);
        const degisen = isler.find((i) => {
          const eski = satirlar.get(i.anahtar)?.ayar.surum;
          return taze.some((a) => a.anahtar === i.anahtar && a.surum !== eski);
        });
        const a = taze.find((x) => x.anahtar === degisen?.anahtar);
        if (degisen && a) mesaj = `${on}${degisen.baslik} az önce başka biri tarafından değiştirildi. Güncel değer: ${degerYaz(a.deger, a.birim)}. Değişikliğinizi kontrol edip yeniden kaydedin.`;
      } catch {
        /* yenilenemedi: genel çakışma metni kalır */
      }
      setAdim(null);
      setSonuc({ tamam: false, mesaj });
      return;
    }
    setAdim("onay");
    if (e instanceof ApiHata && e.kod === "DOGRULAMA_HATASI" && e.parametreler.kural === "MIN_KONTROL_IPTALDEN_UZUN_OLMALI") {
      setAkisHatasi(on + kuralMetni(e.parametreler.minKontrolSaat ?? "", e.parametreler.ucretsizIptalSaat ?? ""));
      return;
    }
    setAkisHatasi(on + hataMetniDan(e));
  }

  async function gonder() {
    if (mesgul) return;
    if (gerekce.trim().length < GEREKCE_EN_AZ) {
      setGerekceHatasi(`Gerekçeyi en az ${GEREKCE_EN_AZ} karakterle yazın.`);
      return;
    }
    setGerekceHatasi(undefined);
    await kuyruguIsle();
  }

  /** Şifre yalnız bu çağrıya geçer, saklanmaz. Başarısızsa reddeder, adım açık kalır; başarıda bekleyen istek tekrarlanır. */
  async function guvenlikOnayla(parola: string) {
    await oturumApi.yenidenDogrula(parola);
    await kuyruguIsle();
  }

  return {
    durum,
    yuklemeHatasi,
    yenile: () => {
      setDurum("yukleniyor");
      void yukle();
    },
    duzenlenebilir,
    gruplar,
    degisiklikler,
    gecersizVar,
    kapsamDegisiklikleri,
    taslakYaz,
    taslakSil,
    tumTaslaklariSil: () => setTaslaklar({}),
    adim,
    onayiAc,
    onayiKapat,
    guvenliktenDon: () => setAdim("onay"),
    gerekce,
    setGerekce: (d: string) => {
      setGerekce(d);
      if (gerekceHatasi) setGerekceHatasi(undefined);
    },
    gerekceHatasi,
    mesgul,
    akisHatasi,
    gonder,
    guvenlikOnayla,
    sonuc,
    sonucuKapat: () => setSonuc(null),
  };
}

export type AyarlarCekirdek = ReturnType<typeof useAyarlar>;
