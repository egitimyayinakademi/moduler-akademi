import { z } from "zod";
import { gerekceSemasi } from "./ayar";
import { DERS_TURLERI, KONTENJAN_EN_COK, kimlikSemasi } from "./ders";
import { OTURUM_DURUMLARI, yerelGunSemasi } from "./ders-oturumu";
import type { YasSinifi } from "./yas";

/** Öğretmen kendi dersi: program, ayrıntı, yoklama + tamamlama, "yapamadım" (G-17..G-20; ekip/kararlar/14_faz1_yoklama.md). */

export const YOKLAMA_DURUMLARI = ["katildi", "gec_katildi", "katilmadi"] as const;
export type YoklamaDurumu = (typeof YOKLAMA_DURUMLARI)[number];

/** Ders iptal kaynağı: öğretmen "yapamadım" (`ders_oturumu.iptal_kaynak`); randevu olayı `ogretmen_yapamadi` (katılım "Öğretmen yapamadı"). */
export const OTURUM_IPTAL_KAYNAGI_OGRETMEN = "ogretmen";

/** `DOGRULAMA_HATASI` için `parametreler.kural` değerleri (yeni hata kodu yok). */
export const YOKLAMA_KURALLARI = {
  /** 400: ders henüz başlamadı, yoklama girilmez (tamamlama). */
  dersBaslamadi: "DERS_BASLAMADI",
  /** 400 (+`saat`): bitişten `katilim.girme_sure_saat` geçti. Yönetim girişi G-21'de gerekçeyle. */
  sureGecti: "YOKLAMA_SURESI_GECTI",
  /** 400: ders başladı; öğretmen "yapamadım" diyemez, yönetim iptal yolu gerekir (P9 QA Y1). */
  dersBasladiYonetimGerekli: "DERS_BASLADI_YONETIM_GEREKLI",
  /** 400: istekteki randevu bu dersin aktif randevusu değil (yabancı, iptal, olmayan: aynı yanıt). */
  randevuListedeYok: "RANDEVU_LISTEDE_YOK",
} as const;

const bosIseYok = (v: unknown) => (v === "" ? undefined : v);

/** GET /ogretmen/dersler: `gun` ya da `hafta` (Europe/Istanbul yerel günü); ikisi de yoksa bugün. */
export const ogretmenProgramSuzgecSemasi = z.strictObject({
  gun: z.preprocess(bosIseYok, yerelGunSemasi.optional()),
  hafta: z.preprocess(bosIseYok, yerelGunSemasi.optional()),
}).refine((s) => s.gun === undefined || s.hafta === undefined, { message: "gun ya da hafta", path: [] });

/**
 * Tamamlama gövdesi (L-13): cihaz taslağı tek istekte gelir; her aktif randevu için tam bir satır. Eksik satır `KATILIM_EKSIK`.
 * Öğrenci adı/kimliği istekte yok, `randevuId` yeter. Aynı randevu iki kez gelemez.
 */
export const yoklamaTamamlaIstegiSemasi = z.strictObject({
  yoklama: z.array(z.strictObject({ randevuId: kimlikSemasi, durum: z.enum(YOKLAMA_DURUMLARI) })).max(KONTENJAN_EN_COK).default([]),
}).refine((g) => new Set(g.yoklama.map((y) => y.randevuId)).size === g.yoklama.length, { message: "tekrarlı randevu", path: ["yoklama"] });
export type YoklamaTamamlaIstegi = z.infer<typeof yoklamaTamamlaIstegiSemasi>;

export const yapamadimIstegiSemasi = z.strictObject({ gerekce: gerekceSemasi });

/** Öğretmenin gördüğü kayıt: ad + yaş sınıfı. Telefon, e-posta, doğum tarihi, veli, paket, ödeme, öğrenci kimliği yok. */
export interface OgretmenDersKaydi {
  randevuId: string;
  ogrenciAd: string;
  yasSinifi: YasSinifi;
  /** Randevu durumu: onay_bekliyor, onaylandi (aktif), tamamlandi, katilmadi (ders tamamlandıktan sonra). */
  durum: "onay_bekliyor" | "onaylandi" | "tamamlandi" | "katilmadi";
  /** Girilmiş yoklama (en büyük sürüm) ya da null. */
  yoklama: { durum: YoklamaDurumu; surum: number } | null;
}

/** L-18: eylemler sunucudan; istemci saat hesaplamaz. */
export interface OgretmenDersEylemleri {
  /** Ders başladı, bitişten `girme_sure` geçmedi, yayında: yoklama girilir ve ders tamamlanır. */
  yoklamaGirilebilir: boolean;
  /** Tamamlanmamış ve yoklama penceresi kapanmadı: "dersi yapamadım". */
  yapamadim: boolean;
  /** Yayında ve bitmemiş ders: öğretmen kendi ders bağlantısını açabilir (30 dk sınırı öğretmende yok, odayı önceden hazırlar). */
  derseGir?: boolean;
}

export interface OgretmenDersGorunumu {
  id: string;
  kursAd: string;
  baslangicAt: string;
  bitisAt: string;
  sureDk: number;
  tur: (typeof DERS_TURLERI)[number];
  durum: (typeof OTURUM_DURUMLARI)[number];
  /** Yer tutan randevu sayısı. */
  kayitSayisi: number;
  /** Yoklaması girilmemiş aktif randevu sayısı (başlamamış, tamamlanmış ve iptal derste 0). */
  yoklamaEksik: number;
  /** Yoklama penceresi: [`yoklamaBaslangicAt` (= ders başlangıcı), `yoklamaBitisAt` (= bitiş + girme süresi)]. */
  yoklamaBitisAt: string;
  eylemler: OgretmenDersEylemleri;
  /** Gösterim işareti: öğretmen kendi iptal etti (`iptal_kaynak`), yönetim iptali değil. */
  iptalKaynak: string | null;
}

export interface OgretmenProgrami {
  dersler: OgretmenDersGorunumu[];
  baslangicAt: string;
  bitisAt: string;
  sunucuSaati: string;
}

export interface OgretmenDersAyrintisi {
  ders: OgretmenDersGorunumu;
  kayitlar: OgretmenDersKaydi[];
  sunucuSaati: string;
}

export interface YoklamaTamamlaSonucu {
  ders: OgretmenDersGorunumu;
  kayitlar: OgretmenDersKaydi[];
}

export interface YapamadimOnizlemesi {
  /** Telafiye alınacak (yer tutan) öğrenci sayısı; ad listesi yok. */
  etkilenenOgrenciSayisi: number;
}

export interface YapamadimSonucu {
  ders: OgretmenDersGorunumu;
  telafiSayisi: number;
}
