import { z } from "zod";
import { gerekceSemasi } from "./ayar";

/** /branslar, /kurslar sözleşmesi (G-01, ekip/kararlar/11_faz1_cekirdek.md). */

export const DERS_TURLERI = ["bireysel", "grup"] as const;
export type DersTuru = (typeof DERS_TURLERI)[number];
export const DERS_SURELERI = [45, 60, 90] as const;
export const KONTENJAN_EN_COK = 200;

/** Kullanıcı karşısında kural kodları: hata `{kod: DOGRULAMA_HATASI, parametreler: {kural}}`. */
export const DERS_KURALLARI = {
  /** 400: pasif branşa kurs eklenmez, öğretmen atanmaz. */
  bransPasif: "BRANS_PASIF",
  /** 400: aktif kursu olan branş pasifleşmez; önce kurslar. */
  bransAktifKursVar: "BRANS_AKTIF_KURS_VAR",
} as const;

const UUID_BICIMI = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Küçük harfe iner: büyük harfli kimlik aynı kaydı başka biri gibi gösteremez. */
export const kimlikSemasi = z.string().regex(UUID_BICIMI).transform((k) => k.toLowerCase());

const KONTROL = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}]/u;
const adSemasi = z.string().trim().min(2).max(120).refine((a) => !KONTROL.test(a)).transform((a) => a.replace(/\s+/g, " "));
const surumSemasi = z.number().int().positive();

export const bransEkleIstegiSemasi = z.strictObject({ ad: adSemasi });
export const bransGuncelleIstegiSemasi = z.strictObject({ ad: adSemasi, surum: surumSemasi });
export const dersGerekceIstegiSemasi = z.strictObject({ gerekce: gerekceSemasi });

const kursAlanlari = {
  ad: adSemasi,
  varsayilanTur: z.enum(DERS_TURLERI),
  varsayilanSureDk: z.union([z.literal(45), z.literal(60), z.literal(90)]),
  varsayilanMin: z.number().int().min(1).max(KONTENJAN_EN_COK),
  varsayilanMax: z.number().int().min(1).max(KONTENJAN_EN_COK),
};

/** Veritabanı CHECK `kurs_kontenjan` ile aynı: max >= min, bireyselde min = max = 1. */
const kontenjanTutarli = (k: { varsayilanTur: DersTuru; varsayilanMin: number; varsayilanMax: number }) =>
  k.varsayilanMax >= k.varsayilanMin && (k.varsayilanTur === "grup" || (k.varsayilanMin === 1 && k.varsayilanMax === 1));
const kontenjanHatasi = { path: ["varsayilanMax"] };

export const kursEkleIstegiSemasi = z.strictObject({ bransId: kimlikSemasi, ...kursAlanlari }).refine(kontenjanTutarli, kontenjanHatasi);
/** Branş değişmez: K-6 kararıyla hak eşleşmesi branşa bağlı, geçmiş dersler o branşta açıldı. */
export const kursGuncelleIstegiSemasi = z.strictObject({ ...kursAlanlari, surum: surumSemasi }).refine(kontenjanTutarli, kontenjanHatasi);

const bosIseYok = (v: unknown) => (v === "" ? undefined : v);
/** GET /kurslar, GET /ogretmenler. Bilinmeyen parametre 400. */
export const dersSuzgecSemasi = z.strictObject({
  bransId: z.preprocess(bosIseYok, kimlikSemasi.optional()),
  aktif: z.preprocess(bosIseYok, z.enum(["true", "false"]).optional()).transform((v) => (v === undefined ? undefined : v === "true")),
});

export const bransGorunumuSemasi = z.object({ id: z.string(), ad: z.string(), aktif: z.boolean(), surum: z.number() });
export type BransGorunumu = z.infer<typeof bransGorunumuSemasi>;

export const kursGorunumuSemasi = z.object({
  id: z.string(),
  bransId: z.string(),
  ad: z.string(),
  varsayilanTur: z.enum(DERS_TURLERI),
  varsayilanSureDk: z.number(),
  varsayilanMin: z.number(),
  varsayilanMax: z.number(),
  aktif: z.boolean(),
  surum: z.number(),
});
export type KursGorunumu = z.infer<typeof kursGorunumuSemasi>;

/** Karar 04/24: yalnız Zoom ve Meet. Veritabanı yalnız `^https://` denetler; alan adı listesi burada. */
export const BAGLANTI_ALANLARI = ["zoom.us", "meet.google.com"] as const;

function baglantiGecerliMi(m: string): boolean {
  // Ters bölü ve boşlukta tarayıcı ile `URL` farklı ana makine görebilir.
  if (/[\s\\\p{Cc}\p{Cf}]/u.test(m)) return false;
  let u: URL;
  try { u = new URL(m); } catch { return false; }
  if (u.protocol !== "https:" || u.username || u.password || u.port) return false;
  const h = u.hostname.toLowerCase();
  return h === "zoom.us" || h.endsWith(".zoom.us") || h === "meet.google.com";
}

export const dersBaglantisiSemasi = z.string().trim().min(1).max(500).refine(baglantiGecerliMi);
