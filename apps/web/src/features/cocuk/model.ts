import { ODEME_ACIK_DURUMLARI } from "@akademi/shared";
import type { EtiketTonu } from "../../ui";
import { gunAnahtar } from "../../shared/tarih";
import { paraYaz } from "../paket/model";
import type { CocukDersi, CocukOdemesi } from "./api";
import { KART_DONUS_METNI as OGRENCI_KART_DONUS } from "../paketlerim/model";

export { paraYaz };

export type CocukEkrani = "program" | "katilim" | "odevler" | "odemeler";
export const EKRAN_BASLIGI: Record<CocukEkrani, string> = { program: "Ders programı", katilim: "Katılım ve geçmiş", odevler: "Ödevler", odemeler: "Ödemeler" };

/** Yoklama/iptal sonucu. Yoklama girilmemiş ders (geçmiş ama katilim null) "Henüz girilmedi". Not ve gerekçe veliye gelmez. */
export const KATILIM_METNI: Record<string, { metin: string; ton: EtiketTonu }> = {
  katildi: { metin: "Katıldı", ton: "ok" },
  gec_katildi: { metin: "Geç katıldı", ton: "uyari" },
  katilmadi: { metin: "Katılmadı", ton: "sorun" },
  ogrenci_iptal: { metin: "Randevu iptal edildi", ton: "notr" },
  akademi_iptal: { metin: "Ders iptal edildi", ton: "notr" },
  ogretmen_yapamadi: { metin: "Öğretmen giremedi, ders iptal edildi", ton: "notr" },
  istisna: { metin: "İptal edildi", ton: "notr" },
};
export const katilimGorunumu = (d: CocukDersi): { metin: string; ton: EtiketTonu } =>
  (d.katilim ? KATILIM_METNI[d.katilim] : undefined) ?? (d.durum === "iptal" || d.durum === "telafi_bekliyor" ? { metin: "Ders iptal edildi", ton: "notr" } : { metin: "Henüz girilmedi", ton: "notr" });

/** Yaklaşan listesinde yalnız ödeme beklenen ders işaretlenir; onaylı ders sade kalır. */
export const odemeBekleniyor = (d: CocukDersi): boolean => d.durum === "onay_bekliyor";

export const ODEME_METNI: Record<string, { metin: string; ton: EtiketTonu }> = {
  bekleniyor: { metin: "Ödeme bekleniyor", ton: "uyari" },
  kontrol: { metin: "Ödeme kontrol ediliyor", ton: "uyari" },
  eksik_bilgi: { metin: "Eksik bilgi istendi", ton: "uyari" },
  tutar_uyusmazligi: { metin: "Tutar uyuşmuyor", ton: "uyari" },
  yanlis_hesap: { metin: "Yanlış hesap", ton: "uyari" },
  basarili: { metin: "Ödendi", ton: "ok" },
  reddedildi: { metin: "Reddedildi", ton: "sorun" },
  iade_bekliyor: { metin: "İade sürecinde", ton: "notr" },
  kismi_iade: { metin: "Kısmen iade edildi", ton: "notr" },
  tam_iade: { metin: "İade edildi", ton: "notr" },
};
export const odemeGorunumu = (d: string): { metin: string; ton: EtiketTonu } => ODEME_METNI[d] ?? { metin: "Beklemede", ton: "notr" };
export const odemeBasligi = (o: CocukOdemesi): string => `${o.dersSayisi} derslik ${o.dersTuru === "grup" ? "grup" : "bireysel"} paket`;

/** Randevuyu bırakmanın üç hali: hak harcanmış randevu, ödeme beklerken ayrılan yer, sonradan değişen plana itiraz. */
export type BirakmaTuru = "iptal" | "yer" | "itiraz";
export const birakmaTuru = (d: CocukDersi): BirakmaTuru => (d.durum === "onay_bekliyor" ? "yer" : d.planItirazEdilebilir ? "itiraz" : "iptal");
export const birakilabilir = (d: CocukDersi): boolean => d.iptalEdilebilir || d.planItirazEdilebilir;
export const BIRAKMA_METNI: Record<BirakmaTuru, { ac: string; baslik: string; sonuclar: readonly string[]; onay: string }> = {
  iptal: { ac: "İptal et", baslik: "Randevuyu iptal et", sonuclar: ["Randevu iptal edilir.", "1 ders hakkı geri verilir."], onay: "Randevuyu iptal et" },
  yer: { ac: "Vazgeç", baslik: "Ayrılan yerden vazgeç", sonuclar: ["Bu derste ayrılan yer bırakılır.", "Ders hakkı kullanılmaz."], onay: "Yeri bırak" },
  itiraz: { ac: "Bu değişiklik uymuyor", baslik: "Planı kabul etmiyorum", sonuclar: ["Ders planı randevudan sonra değişti.", "Randevu iptal edilir.", "1 telafi hakkı verilir."], onay: "Telafi al" },
};
export const BIRAKMA_BASARI: Record<BirakmaTuru, string> = {
  iptal: "Randevu iptal edildi, ders hakkı geri verildi.",
  yer: "Ayrılan yer bırakıldı.",
  itiraz: "Randevu iptal edildi, telafi hakkı verildi.",
};

export const odemeAcik = (o: CocukOdemesi): boolean => (ODEME_ACIK_DURUMLARI as readonly string[]).includes(o.durum);
/** Dekont: havale, açık ve kontrolde olmayan ödeme. Son söz sunucuda. */
export const dekontYuklenebilir = (o: CocukOdemesi): boolean => o.yontem === "havale" && o.durum !== "kontrol" && odemeAcik(o);
export const KART_DONUS_METNI: Record<string, { tamam: boolean; mesaj: string }> = { ...OGRENCI_KART_DONUS, basarili: { tamam: true, mesaj: "Ödemeniz alındı. Ders hakkı tanımlandı." } };

/** Katılım özeti: geçmiş derslerde yoklaması girilenlerin sayımı. */
export function katilimOzeti(dersler: CocukDersi[]): { katildi: number; katilmadi: number; iptal: number } {
  let katildi = 0; let katilmadi = 0; let iptal = 0;
  for (const d of dersler) {
    if (d.katilim === "katildi" || d.katilim === "gec_katildi") katildi += 1;
    else if (d.katilim === "katilmadi") katilmadi += 1;
    else if (d.durum === "iptal" || d.durum === "telafi_bekliyor") iptal += 1;
  }
  return { katildi, katilmadi, iptal };
}

/** Derslerin gün (Türkiye günü) gruplaması, sıra korunur. */
export function gunlereBol(dersler: CocukDersi[]): { gun: string; dersler: CocukDersi[] }[] {
  const harita = new Map<string, CocukDersi[]>();
  for (const d of dersler) { const g = gunAnahtar(d.baslangicAt); harita.set(g, [...(harita.get(g) ?? []), d]); }
  return [...harita].map(([gun, liste]) => ({ gun, dersler: liste }));
}
