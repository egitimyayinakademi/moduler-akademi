import { z } from "zod";
import { gerekceSemasi } from "./ayar";
import { KONTENJAN_EN_COK, kimlikSemasi } from "./ders";
import { anSemasi, type OturumDurumu } from "./ders-oturumu";
import { YOKLAMA_DURUMLARI, type OgretmenDersGorunumu, type OgretmenDersKaydi } from "./ogretmen-ders";
import type { RandevuDurumu } from "./randevu";
import type { YasSinifi } from "./yas";

/** Faz 1 P9b: yoklama düzeltme (G-21), personel iş listesi (G-22), iptal/plan önizleme ve etkilenenler (G-11, G-07). Sözleşme: ekip/kararlar/15_faz1_duzeltme_is_listesi.md. */

/** G-21: gerekçe zorunlu. Süresi geçmiş eksik yoklamayı girer ya da tamamlanmış yoklamayı düzeltir; kayıtlı olanla aynı durum değişiklik sayılmaz. Öğrencisiz süresi geçmiş ders boş listeyle tamamlanır. */
export const yoklamaDuzeltIstegiSemasi = z.strictObject({
  gerekce: gerekceSemasi,
  yoklama: z.array(z.strictObject({ randevuId: kimlikSemasi, durum: z.enum(YOKLAMA_DURUMLARI) })).max(KONTENJAN_EN_COK).default([]),
}).refine((g) => new Set(g.yoklama.map((y) => y.randevuId)).size === g.yoklama.length, { message: "tekrarlı randevu", path: ["yoklama"] });
export type YoklamaDuzeltIstegi = z.infer<typeof yoklamaDuzeltIstegiSemasi>;

export interface YoklamaDuzeltSonucu {
  ders: OgretmenDersGorunumu;
  kayitlar: OgretmenDersKaydi[];
  /** Yeni sürüm yazılan randevu sayısı (kayıtlı durumla aynı olanlar sayılmaz). */
  degisenSayisi: number;
}

/** Plan itirazı dışında `DOGRULAMA_HATASI` kuralları. */
export const DUZELTME_KURALLARI = {
  /** 400: ders planı değişmemiş ya da öğrenci değişiklikten sonra randevu aldı (itiraz yok). */
  planDegismedi: "PLAN_DEGISMEDI",
  /** 400: öğrenci ya da velisi ders bağlantısını aldı; otomatik telafi yok, karar yönetimin (L-32). */
  baglantiAlindi: "BAGLANTI_ALINDI",
} as const;

/** G-22. Her tür kendi izin kapısına sahiptir (servis): yetkisiz kalem hiç dönmez. */
export const IS_KALEMI_TURLERI = ["yoklama_eksik", "min_alti", "yapamadi", "plan_degisti"] as const;
export type IsKalemiTuru = (typeof IS_KALEMI_TURLERI)[number];
/** Geçmişe bakış: yapamadı ve planı değişti kalemleri son bu kadar gün (arama izi L-31 gelince kapanır). Yoklaması eksik kalem düzelene kadar kalır. */
export const IS_LISTESI_GERI_GUN = 14;
/** "Yoklaması eksik" kalemi için son gün sınırı (P9 QA N1): daha eski dersler listeden düşer, yönetim doğrudan ders ekranından düzeltir. */
export const IS_LISTESI_YOKLAMA_GERI_GUN = 30;
export const IS_LISTESI_TUR_SINIRI = 100;

export interface IsKalemi {
  tur: IsKalemiTuru;
  oturumId: string;
  kursAd: string;
  ogretmenAd: string;
  baslangicAt: string;
  bitisAt: string;
  durum: OturumDurumu;
  /** yoklama_eksik: yoklaması girilmemiş randevu; min_alti: yer tutan randevu; yapamadi: telafiye alınan öğrenci; plan_degisti: etkilenen yer tutan öğrenci. */
  sayi: number;
  /** min_alti: dersin asgari katılımcı sayısı. */
  min: number | null;
  /** yoklama_eksik: öğretmenin yazma penceresi kapandı (yalnız yönetim G-21 ile girer). */
  sureGecti: boolean | null;
  /** yapamadi: iptal anı; plan_degisti: planın değiştiği an. */
  olayAt: string | null;
}

export interface IsListesi {
  kalemler: IsKalemi[];
  /** Bir türde sınır aşıldı. */
  kesildi: boolean;
  sunucuSaati: string;
}

/** G-11 önizleme: yan etkisiz. Kişi verisi yok, yalnız sayı. */
export interface OturumIptalOnizlemesi {
  durum: OturumDurumu;
  /** Telafiye alınacak (yer tutan) farklı öğrenci sayısı. */
  etkilenenOgrenciSayisi: number;
  /** Yazılacak telafi sayısı (randevu başına bir). */
  telafiSayisi: number;
}

/** G-07 önizleme gövdesi: `PUT /ders-oturumlari/:id` ile aynı alanlar (yalnız plan alanları). */
export const planOnizlemeIstegiSemasi = z.strictObject({
  baslangicAt: anSemasi.optional(),
  ogretmenId: kimlikSemasi.optional(),
}).refine((g) => g.baslangicAt !== undefined || g.ogretmenId !== undefined, { message: "en az bir alan", path: [] });

export interface PlanOnizlemeOgrencisi {
  randevuId: string;
  ogrenciAd: string;
  yasSinifi: YasSinifi;
  /** Öğrencinin yeni saatte başka bir yer tutan randevusu var: kaydırma randevuyu telafiye alır. */
  cakisiyor: boolean;
}

export interface PlanOnizlemesi {
  once: { baslangicAt: string; bitisAt: string; ogretmenId: string; ogretmenAd: string };
  sonra: { baslangicAt: string; bitisAt: string; ogretmenId: string; ogretmenAd: string };
  /** 24 saat kuralı: yazmada `gerekce` zorunlu. */
  gerekceGerekli: boolean;
  etkilenenOgrenciSayisi: number;
  cakisanOgrenciSayisi: number;
  ogrenciler: PlanOnizlemeOgrencisi[];
  /** Yazmada `telafiyeAlinacak` olarak aynen geri gönderilir (L-14); eşleşmezse `PLAN_ONIZLEME_ESKI`. */
  telafiyeAlinacak: string[];
}

/** G-11/G-07: elle arama listesi (K-9). `telefon` ve `telefonKaynagi` anahtarları yalnız yetkili isteğe konur; yetkisizde anahtar hiç yoktur. */
export interface EtkilenenOgrenci {
  randevuId: string;
  ogrenciAd: string;
  yasSinifi: YasSinifi;
  durum: RandevuDurumu;
  /** `iptal_olayi.kaynak` (akademi, ogretmen_yapamadi, ...) ya da planı değişen ders için null. */
  kaynak: string | null;
  telefon?: string | null;
  telefonKaynagi?: "ogrenci" | "veli" | null;
}

export interface EtkilenenlerListesi {
  oturumId: string;
  kursAd: string;
  baslangicAt: string;
  durum: OturumDurumu;
  iptalKaynak: string | null;
  planDegistiAt: string | null;
  ogrenciler: EtkilenenOgrenci[];
}
