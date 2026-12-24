import { createContext, useContext, type ReactNode } from "react";
import { bugunTR, type IsKalemi, type IsListesi } from "@akademi/shared";
import { izinVarMi, useOturum } from "../../app/oturum";
import { apiGet } from "../../shared/api";
import { ApiHata } from "../../shared/hata";
import { useCevrimici, useSorgu } from "../../shared/sorgu";
import { gunAnahtar, gunYaz, saatYaz } from "../../shared/tarih";
import { listeCoz, type Sema } from "../../shared/sozlesme";
import { useAranacaklar, usePaketIstekleri } from "../aranacak/hooks";
import type { OturumGorunumu } from "../ders/api";
import { finansApi } from "../finans/api";
import { BEKLEYEN_ANAHTARI } from "../finans/hooks";
import { ogrenciApi, type OgrenciIsKalemi } from "../ogrenci/api";
import { IS_KALEMI_METNI } from "../ogrenci/model";

export type Kalem = { id: string; grup: Grup; metin: string; ton: "normal" | "sorun"; eylem: string; yol: string };
export type Grup = "yoklama" | "yapamadi" | "min" | "plan" | "hesap";
export const GRUPLAR: ReadonlyArray<{ grup: Grup; baslik: string; simge: string }> = [
  { grup: "yoklama", baslik: "Yoklaması eksik", simge: "✎" },
  { grup: "yapamadi", baslik: "Öğretmen dersi yapamadı", simge: "↻" },
  { grup: "min", baslik: "Min altı", simge: "▲" },
  { grup: "plan", baslik: "Planı değişen dersler", simge: "↻" },
  { grup: "hesap", baslik: "Hesap", simge: "◔" },
];
export const BOS = "Bekleyen iş yok.";
const zaman = (k: Pick<IsKalemi, "baslangicAt">) => `${gunYaz(k.baslangicAt)} ${saatYaz(k.baslangicAt)}`;

/** Kalem metinleri sunucunun verdiği sayılardan kurulur; kişi adı yok (öğrenci kalemleri yalnız ad, sunucunun `ogrenci.duzenle` kapısından). */
export function dersKalemi(k: IsKalemi): Kalem {
  const ortak = { id: `${k.tur}-${k.oturumId}`, eylem: "Dersi aç", yol: `/takvim?gun=${gunAnahtar(k.baslangicAt)}&ders=${encodeURIComponent(k.oturumId)}` };
  switch (k.tur) {
    case "yoklama_eksik": return { ...ortak, grup: "yoklama", ton: k.sureGecti ? "sorun" : "normal", metin: `${k.kursAd} · ${zaman(k)}, yoklama girilmedi (${k.sayi} öğrenci).${k.sureGecti ? " Öğretmenin süresi doldu." : ""}` };
    case "yapamadi": return { ...ortak, grup: "yapamadi", ton: "normal", metin: `${k.ogretmenAd} dersi yapamadı: ${k.kursAd}, ${zaman(k)}. ${k.sayi} öğrenci telafiye alındı.` };
    case "min_alti": return { ...ortak, grup: "min", ton: "normal", metin: `${k.kursAd} · ${zaman(k)}. Min ${k.min ?? "?"}, ${k.sayi} kayıt.` };
    case "plan_degisti": return { ...ortak, grup: "plan", ton: "normal", metin: `${k.kursAd} · ${zaman(k)}: plan değişti, ${k.sayi} öğrenci etkilendi.` };
  }
}
export const hesapKalemi = (k: OgrenciIsKalemi): Kalem => ({ id: `${k.tur}-${k.ogrenciId}`, grup: "hesap", ton: "normal", metin: `${k.adSoyad}: ${IS_KALEMI_METNI(k)}`, eylem: "Kaydı aç", yol: `/ogrenciler/${k.ogrenciId}` });

const oturumSemasi: Sema<OturumGorunumu> = { safeParse: (v) => (v && typeof v === "object" && typeof (v as { id?: unknown }).id === "string" && typeof (v as { baslangicAt?: unknown }).baslangicAt === "string" ? { success: true, data: v as OturumGorunumu } : { success: false }) };

/** Bugünün dersleri: iptal ve taslak sayılmaz. Bitmemiş ilk ders "sıradaki"dir. */
export function bugunOzeti(dersler: readonly OturumGorunumu[], simdiMs: number) {
  const liste = dersler.filter((d) => d.durum === "yayinda" || d.durum === "tamamlandi");
  return { liste, siradakiId: liste.find((d) => Date.parse(d.bitisAt) > simdiMs)?.id ?? null };
}

/** Personelin bugün elle kapatacağı iş (G-22): sorgudur, worker ve bildirim yok; kalem işi bitince kendiliğinden düşer. */
function useGenelCekirdek() {
  const kullanici = useOturum();
  const cevrimici = useCevrimici();
  const dersler = useSorgu("is-listesi", (s) => apiGet<Partial<IsListesi>>("/is-listesi", s).then((y) => {
    if (!y || !Array.isArray(y.kalemler)) throw new ApiHata("BILINMEYEN");
    return { kalemler: y.kalemler as IsKalemi[], kesildi: y.kesildi === true };
  }));
  const hesaplar = useSorgu(izinVarMi(kullanici, "ogrenci.duzenle") ? "ogrenciler/is-kalemleri" : null, (s) => ogrenciApi.isKalemleri(s));
  const bugun = useSorgu(`ders-oturumlari?genel=${bugunTR()}`, (s) => apiGet(`/ders-oturumlari?gun=${bugunTR()}`, s).then((y) => listeCoz<OturumGorunumu>(oturumSemasi, y, "oturumlar")));
  const odemeler = useSorgu(izinVarMi(kullanici, "finans.goruntule") ? BEKLEYEN_ANAHTARI : null, finansApi.bekleyenler);
  const aranacaklar = useAranacaklar();
  const istekler = usePaketIstekleri();
  const bekleyenOdeme = { sayi: odemeler.veri?.length ?? 0, toplamKurus: (odemeler.veri ?? []).reduce((t, o) => t + (o.odeme?.tutarKurus ?? 0), 0) };
  const kalemler: Kalem[] = [...(dersler.veri?.kalemler ?? []).map(dersKalemi), ...(hesaplar.veri ?? []).map(hesapKalemi)];
  const yukleniyor = dersler.yukleniyor || hesaplar.yukleniyor;
  return {
    cevrimici, baglantiYok: dersler.baglantiYok || !cevrimici, yukleniyor, hata: dersler.veri ? null : dersler.hata, yenile: dersler.yenile,
    kesildi: dersler.veri?.kesildi === true, kalemler, hazir: !!dersler.veri,
    bugun, aranacaklar, istekler, bekleyenOdeme, satisYapar: izinVarMi(kullanici, "paket.duzenle"),
    isYok: !!dersler.veri && kalemler.length === 0 && bekleyenOdeme.sayi === 0 && istekler.istekler.length === 0,
    grup: (g: Grup) => kalemler.filter((k) => k.grup === g),
  };
}

export type GenelCekirdek = ReturnType<typeof useGenelCekirdek>;
const Baglam = createContext<GenelCekirdek | null>(null);
export function GenelSaglayici({ children }: { children: ReactNode }) {
  return <Baglam.Provider value={useGenelCekirdek()}>{children}</Baglam.Provider>;
}
export function useGenel(): GenelCekirdek {
  const g = useContext(Baglam);
  if (!g) throw new Error("GenelSaglayici eksik");
  return g;
}
