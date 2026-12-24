import { useEffect, useMemo, useRef, useState } from "react";
import { apiPost } from "../../shared/api";
import { ApiHata, hataMetniDan } from "../../shared/hata";
import { gecersizKil, useSorgu } from "../../shared/sorgu";
import { yazmaHataMetni } from "../../shared/yazmaHatasi";
import { kursApi, type Kurs } from "../kurs/api";
import { izinVarMi, useOturum } from "../../app/oturum";
import { ogretmenApi, type Ogretmen } from "../ogretmen/api";

/** Sihirbaz formu (ekip/faz1/03_ekranlar 2). Değerler metin tutulur; sunucuya gönderirken sayıya çevrilir. */
export interface SihirbazFormu {
  kursId: string; ogretmenId: string; gun: string; saat: string;
  /** "" = kurs varsayılanı. */
  sureDk: "" | "45" | "60" | "90";
  tur: "" | "grup" | "bireysel";
  min: string; max: string;
  /** "1" tek ders; 2-16 haftalık seri. */
  hafta: string;
  /** Rezervasyon kapanışı: dersten kaç dakika önce (0 = ders başlayana kadar). */
  kapanisOnceDk: string;
  linkModu: "ogretmen_sabit" | "derse_ozel";
  ozelLink: string;
}

export const BOS_FORM: SihirbazFormu = {
  kursId: "", ogretmenId: "", gun: "", saat: "", sureDk: "", tur: "", min: "", max: "", hafta: "1", kapanisOnceDk: "0", linkModu: "ogretmen_sabit", ozelLink: "",
};

export interface KontrolTarihi { sira: number; baslangicAt: string; cakisma: { dersAd: string; baslangicAt: string; bitisAt: string } | null }
export type Kontrol =
  | { durum: "yok" }
  | { durum: "bekliyor" }
  | { durum: "tamam"; tarihler: KontrolTarihi[]; sureDk: number }
  | { durum: "hata"; mesaj: string };

export const GEREKEN_ALANLAR = ["kursId", "ogretmenId", "gun", "saat"] as const;
/** Türkiye sabit +03:00 (yaz saati kaldırıldı); sunucu da Europe/Istanbul duvar saatiyle çözer. */
export const yerelAn = (gun: string, saat: string) => new Date(`${gun}T${saat}:00+03:00`).toISOString();
const sayi = (m: string) => (m.trim() === "" ? undefined : Number(m));

function ortakGovde(f: SihirbazFormu) {
  const tur = f.tur || undefined;
  const grup = (tur ?? "grup") === "grup";
  return {
    kursId: f.kursId, ogretmenId: f.ogretmenId,
    ...(f.sureDk ? { sureDk: Number(f.sureDk) } : {}),
    ...(tur ? { tur } : {}),
    ...(grup && sayi(f.min) !== undefined ? { min: sayi(f.min) } : {}),
    ...(grup && sayi(f.max) !== undefined ? { max: sayi(f.max) } : {}),
  };
}

/** Alan hataları yalnız gönderirken hesaplanır (düğme pasif olmaz, L-21). */
export function formHatalari(f: SihirbazFormu): Partial<Record<keyof SihirbazFormu, string>> {
  const h: Partial<Record<keyof SihirbazFormu, string>> = {};
  if (!f.kursId) h.kursId = "Kurs seçin.";
  if (!f.ogretmenId) h.ogretmenId = "Öğretmen seçin.";
  if (!f.gun) h.gun = "Tarih seçin.";
  if (!f.saat) h.saat = "Saat seçin.";
  const mn = sayi(f.min); const mx = sayi(f.max);
  if (mn !== undefined && mx !== undefined && mn > mx) h.min = "Minimum, maksimumdan büyük olamaz.";
  if (f.linkModu === "derse_ozel" && !f.ozelLink.trim()) h.ozelLink = "Bu öğretmenin sabit odası yok. Derse özel bağlantı girin.";
  const hf = Number(f.hafta);
  if (!Number.isInteger(hf) || hf < 1 || hf > 16) h.hafta = "Hafta sayısı 1 ile 16 arasında olmalı.";
  return h;
}

export interface SihirbazOnerisi { onBitti: (mesaj: string) => void }

/** Web ve mobil görünümlerin ortak çekirdeği: form, kurs/öğretmen süzgeci, canlı çakışma kontrolü, gönderim. */
export function useSihirbaz({ onBitti }: SihirbazOnerisi, baslangic?: Partial<SihirbazFormu>) {
  const [f, setF] = useState<SihirbazFormu>({ ...BOS_FORM, ...baslangic });
  const [gonderildi, setGonderildi] = useState(false);
  const [mesgul, setMesgul] = useState(false);
  const [sunucuHata, setSunucuHata] = useState<string | null>(null);
  const [baglantiEksik, setBaglantiEksik] = useState(false);
  const kurslar = useSorgu("kurslar", (s) => kursApi.kurslar(s));
  const ogretmenler = useSorgu("ogretmenler", (s) => ogretmenApi.listele(s));
  const kullanici = useOturum();
  const [ogretmenEkle, setOgretmenEkle] = useState(false);
  const aktifKurslar: Kurs[] = useMemo(() => (kurslar.veri ?? []).filter((k) => k.aktif), [kurslar.veri]);
  const kurs = aktifKurslar.find((k) => k.id === f.kursId);
  const secilenOgretmen = (ogretmenler.veri ?? []).find((o) => o.id === f.ogretmenId);
  // Takvimde önce öğretmen seçildiyse (onun sütununa dokunuldu) yalnız verebileceği kurslar listelenir; kurs seçilince liste yeniden tamdır.
  const kursListesi = !f.kursId && secilenOgretmen ? aktifKurslar.filter((k) => secilenOgretmen.branslar.some((b) => b.id === k.bransId)) : aktifKurslar;
  const ogretmenListesi: Ogretmen[] = useMemo(
    () => (ogretmenler.veri ?? []).filter((o) => o.durum === "aktif" && (!kurs || o.branslar.some((b) => b.id === kurs.bransId))),
    [ogretmenler.veri, kurs],
  );
  // Liste tazelenirken karar verilmez: yeni eklenen öğretmen henüz listede olmayabilir.
  const ogretmenUygunDegil = !!kurs && !!f.ogretmenId && !!ogretmenler.veri && !ogretmenler.tazeleniyor && !ogretmenListesi.some((o) => o.id === f.ogretmenId);
  const yetkinYok = !!kurs && !!ogretmenler.veri && ogretmenListesi.length === 0;

  function ayarla<A extends keyof SihirbazFormu>(alan: A, deger: SihirbazFormu[A]) {
    setSunucuHata(null);
    setF((onceki) => {
      const yeni = { ...onceki, [alan]: deger };
      if (alan === "kursId") {
        // Kurs değişince öğretmen süzgeci değişir; geçersiz kalan öğretmen temizlenir.
        const k = aktifKurslar.find((x) => x.id === deger);
        const hala = (ogretmenler.veri ?? []).some((o) => o.id === onceki.ogretmenId && k && o.branslar.some((b) => b.id === k.bransId));
        if (!hala) yeni.ogretmenId = "";
      }
      return yeni;
    });
  }

  // Canlı kontrol (L-21): alanlar dolunca 400 ms sonra, yazmasız önizleme; eski yanıt atılır. Tek ders için en az 2 haftalık önizleme istenir, ilk tarih okunur.
  const [kontrol, setKontrol] = useState<Kontrol>({ durum: "yok" });
  const sira = useRef(0);
  const haftaSayisi = Math.min(16, Math.max(1, Math.trunc(Number(f.hafta)) || 1));
  const kontrolAnahtari = [f.kursId, f.ogretmenId, f.gun, f.saat, f.sureDk, f.tur, f.min, f.max, haftaSayisi].join("|");
  useEffect(() => {
    if (!f.kursId || !f.ogretmenId || !f.gun || !f.saat) { setKontrol({ durum: "yok" }); return; }
    const benim = ++sira.current;
    const zamanlayici = setTimeout(async () => {
      setKontrol({ durum: "bekliyor" });
      try {
        const y = await apiPost<{ sureDk?: number; tarihler?: KontrolTarihi[] }>("/ders-serileri/onizleme", {
          ...ortakGovde(f), ilkGun: f.gun, yerelSaat: f.saat, haftaSayisi: Math.max(2, haftaSayisi),
        });
        if (benim !== sira.current) return;
        const tum = Array.isArray(y?.tarihler) ? y.tarihler : [];
        setKontrol({ durum: "tamam", tarihler: tum.slice(0, haftaSayisi), sureDk: typeof y?.sureDk === "number" ? y.sureDk : 0 });
      } catch (e) {
        if (benim !== sira.current) return;
        // Kontrole ulaşılamazsa düğme açık kalır, karar sunucuda (L-21).
        setKontrol({ durum: "hata", mesaj: hataMetniDan(e) });
      }
    }, 400);
    return () => clearTimeout(zamanlayici);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kontrolAnahtari]);

  const tarihler = kontrol.durum === "tamam" ? kontrol.tarihler : [];
  const cakisanlar = tarihler.filter((t) => t.cakisma);
  const hatalar = gonderildi ? formHatalari(f) : {};

  async function gonder(durum: "yayinda" | "taslak") {
    setGonderildi(true);
    setSunucuHata(null);
    if (Object.keys(formHatalari(f)).length > 0) return false;
    setMesgul(true);
    try {
      const baglanti = { linkModu: f.linkModu, ...(f.linkModu === "derse_ozel" ? { ozelLink: f.ozelLink.trim() } : {}) };
      let mesaj: string;
      if (haftaSayisi === 1) {
        await apiPost("/ders-oturumlari", {
          ...ortakGovde(f), ...baglanti, durum, baslangicAt: yerelAn(f.gun, f.saat),
          rezervasyonKapanisAt: new Date(Date.parse(yerelAn(f.gun, f.saat)) - Number(f.kapanisOnceDk) * 60_000).toISOString(),
        });
        mesaj = durum === "yayinda" ? "Ders yayınlandı, öğrenciler görebilir." : "Taslak kaydedildi, öğrenciler görmez.";
      } else {
        const kalan = tarihler.filter((t) => !t.cakisma).map((t) => t.sira);
        const y = await apiPost<{ oturumlar?: unknown[]; atlananlar?: unknown[] }>("/ders-serileri", {
          ...ortakGovde(f), ...baglanti, durum, ilkGun: f.gun, yerelSaat: f.saat, haftaSayisi, kapanisOnceDk: Number(f.kapanisOnceDk),
          ...(tarihler.length > 0 ? { siralar: kalan } : {}),
        });
        const n = Array.isArray(y?.oturumlar) ? y.oturumlar.length : kalan.length;
        const atlanan = Array.isArray(y?.atlananlar) ? y.atlananlar.length : 0;
        mesaj = `${n} ders ${durum === "yayinda" ? "yayınlandı, öğrenciler görebilir" : "taslak olarak kaydedildi"}${atlanan > 0 ? `; çakışan ${atlanan} tarih atlandı` : ""}.`;
      }
      gecersizKil("ders-oturumlari");
      onBitti(mesaj);
      return true;
    } catch (e) {
      setBaglantiEksik(e instanceof ApiHata && e.parametreler.kural === "BAGLANTI_YOK");
      setSunucuHata(yazmaHataMetni(e));
      return false;
    } finally {
      setMesgul(false);
    }
  }

  return {
    f, ayarla, hatalar, gonderildi, kurslar, ogretmenler, kursListesi, ogretmenListesi, kurs, yetkinYok, ogretmenUygunDegil,
    // Listede olmayan öğretmen formdan çıkmadan eklenir; form olduğu gibi bekler.
    ogretmenEklenebilir: izinVarMi(kullanici, "ogretmen.duzenle"), ogretmenEkle, ogretmenEkleAc: () => setOgretmenEkle(true), ogretmenEkleKapat: () => setOgretmenEkle(false),
    ogretmenEklendi: (id: string | null) => { if (id) ayarla("ogretmenId", id); },
    kontrol, tarihler, cakisanlar, haftaSayisi, gonder, mesgul, sunucuHata, baglantiEksik, hatalariGoster: () => setGonderildi(true),
  };
}

export type SihirbazCekirdegi = ReturnType<typeof useSihirbaz>;
