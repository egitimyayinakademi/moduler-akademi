import { z } from "zod";
import { gerekceSemasi } from "./ayar";
import { kimlikSemasi } from "./ders";

/**
 * KVKK aydınlatma metni, ders kaydı izni ve ders kaydı bağlantısı (PLAN 13; ekip/kararlar/17_veli_kvkk_kayit.md).
 * Metinler yönetimden girilir ve boş başlar: aydınlatma boşken hiçbir ekranda gösterilmez, izin metni boşken ders kaydı kapalıdır.
 */
export const YASAL_METIN_TURLERI = ["aydinlatma", "ders_kaydi_rizasi"] as const;
export type YasalMetinTuru = (typeof YASAL_METIN_TURLERI)[number];
export const YASAL_METIN_EN_AZ = 20;
export const YASAL_METIN_EN_COK = 60_000;

/** Satır sonu ve sekme dışında denetim karakteri kabul edilmez (düz metin; HTML yorumlanmaz). */
const metinSemasi = z.string().transform((m) => m.replace(/\r\n?/g, "\n").trim())
  .pipe(z.string().min(YASAL_METIN_EN_AZ).max(YASAL_METIN_EN_COK).refine((m) => !/[^\P{Cc}\n\t]/u.test(m)));

/** `surum`: düzenlenen sürüm (hiç metin yoksa 0). Kaydetmek yeni sürüm ekler; eskisi kanıt olarak kalır. */
export const yasalMetinYazIstegiSemasi = z.strictObject({ metin: metinSemasi, surum: z.number().int().min(0), gerekce: gerekceSemasi });

export interface YasalMetin { surum: number; metin: string; guncellemeAt: string }
/** GET /yasal-metinler/aydinlatma (girişsiz) */
export interface AydinlatmaYaniti { metin: YasalMetin | null }
/** GET /yasal-metinler/yonetim */
export interface YasalMetinYonetimi { metinler: Record<YasalMetinTuru, YasalMetin | null> }

export const okudumIstegiSemasi = z.strictObject({ surum: z.number().int().positive() });
/** `izin: false` her zaman kabul edilir; `true` yalnız güncel sürüm için. */
export const kayitIzniIstegiSemasi = z.strictObject({ ogrenciId: kimlikSemasi, izin: z.boolean(), surum: z.number().int().positive() });

export interface KayitIzniKisisi {
  ogrenciId: string;
  ad: string;
  /** Öğrencinin kendisi (18 yaş ve üzeri); değilse velisi olunan çocuk. */
  kendisi: boolean;
  /** Son karar "verildi" ve güncel metne ait. */
  izin: boolean;
}
/** GET /yasal-metinler/durumum: giriş sonrası bildirim ve Profilim. Öğretmen ve yönetimde `aydinlatmaBekliyor` false, kişi listesi boştur. */
export interface YasalMetinDurumu {
  aydinlatmaBekliyor: boolean;
  kayitIzni: { metin: YasalMetin; kisiler: KayitIzniKisisi[] } | null;
}

/** `DOGRULAMA_HATASI` / `CAKISMA` için `parametreler.kural` değerleri. */
export const YASAL_KURALLAR = {
  /** 409: metin bu arada değişti; ekran yenilenmeli. */
  metinDegisti: "METIN_DEGISTI",
  /** 400: ders başlamadı, süresi geçti, iptal ya da katılımcısı yok. */
  kayitUygunDegil: "DERS_KAYDI_UYGUN_DEGIL",
  /** 400: bütün katılımcıların izni yok. */
  kayitIzinEksik: "DERS_KAYDI_IZIN_EKSIK",
  /** 400: kayıt yok, süresi doldu ya da izin geri alındı. */
  kayitYok: "DERS_KAYDI_YOK",
} as const;

/** Kayıt bağlantısı ders bitiminden bu kadar gün sonra silinir. DB (0033) ile aynı. */
export const DERS_KAYDI_GUN = 30;

/** Yalnız Zoom ve Google Drive (Meet kayıtları Drive'a düşer) paylaşım bağlantısı; DB CHECK ile aynı. Dönüş: normalize adres ya da null. */
export function dersKaydiBaglantisi(ham: string): string | null {
  let u: URL;
  try { u = new URL(ham.trim()); } catch { return null; }
  if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
  if (!/^(([a-z0-9-]+\.)*zoom\.us|drive\.google\.com)$/.test(u.hostname) || u.pathname.length < 2) return null;
  return u.href.length <= 500 ? u.href : null;
}
export const dersKaydiYazIstegiSemasi = z.strictObject({
  baglanti: z.string().max(600).transform((s, c) => {
    const b = dersKaydiBaglantisi(s);
    if (b === null) { c.addIssue({ code: "custom", message: "baglanti" }); return z.NEVER; }
    return b;
  }),
});

/** Öğretmen ve yönetim: kayıt alınabilir mi, eklenmiş mi. İzni eksik öğrencinin kimliği dönmez, yalnız sayı. Bağlantı değeri de dönmez. */
export interface DersKaydiDurumu {
  /** İzin metni girilmemişse ders kaydı özelliği kapalıdır. */
  acik: boolean;
  katilimci: number;
  izinEksik: number;
  kayitVar: boolean;
  /** Şu an bağlantı eklenebilir. */
  eklenebilir: boolean;
  bitisAt: string;
}
