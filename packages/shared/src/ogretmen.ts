import { z } from "zod";
import { gerekceSemasi } from "./ayar";
import { dersBaglantisiSemasi, kimlikSemasi } from "./ders";
import { adSoyadSemasi, epostaSemasi, PERSONEL_DURUMLARI, telefonSemasi } from "./personel";

/** /ogretmenler sözleşmesi (G-02, L-11, ekip/kararlar/11_faz1_cekirdek.md). */

export const OGRETMEN_KURALLARI = {
  /** 403 YETKISIZ, L-11: hedef öğretmen dışı personel rolü taşıyor, `personel.duzenle` gerekir. */
  personelHedefi: "PERSONEL_HEDEFI",
  /** 403 YETKISIZ: kimse kendi telefonunu, e-postasını, öğretmen kaydını bu uçtan değiştiremez. */
  kendiHesabi: "KENDI_HESABI",
  /** 400: bilinmeyen ya da pasif branş. */
  bransGecersiz: "BRANS_GECERSIZ",
} as const;

const bransListesiSemasi = z.array(kimlikSemasi).min(1).max(30).transform((l) => [...new Set(l)]);
const sabitLinkSecenek = dersBaglantisiSemasi.nullish().transform((v) => v ?? null);

const ogretmenYeniSemasi = z.strictObject({
  adSoyad: adSoyadSemasi,
  eposta: epostaSemasi,
  telefon: telefonSemasi,
  branslar: bransListesiSemasi,
  sabitLink: sabitLinkSecenek,
  gerekce: gerekceSemasi,
});

const ogretmenMevcutSemasi = z.strictObject({
  kullaniciId: kimlikSemasi,
  branslar: bransListesiSemasi,
  sabitLink: sabitLinkSecenek,
  gerekce: gerekceSemasi,
});

export type OgretmenEkleIstegi =
  | ({ tur: "yeni" } & z.infer<typeof ogretmenYeniSemasi>)
  | ({ tur: "mevcut" } & z.infer<typeof ogretmenMevcutSemasi>);

/** POST /ogretmenler: `kullaniciId` varsa var olan personele öğretmen rolü (G-02), yoksa yeni hesap + davet. Ayrı şema: hata alanı net kalsın. */
export function ogretmenEkleIstegiCoz(govde: unknown): OgretmenEkleIstegi {
  if (typeof govde === "object" && govde !== null && "kullaniciId" in govde) return { tur: "mevcut", ...ogretmenMevcutSemasi.parse(govde) };
  return { tur: "yeni", ...ogretmenYeniSemasi.parse(govde) };
}

export const ogretmenGuncelleIstegiSemasi = z.strictObject({
  adSoyad: adSoyadSemasi.optional(),
  eposta: epostaSemasi.optional(),
  telefon: telefonSemasi.optional(),
  /** `null` sabit odayı kaldırır. */
  sabitLink: dersBaglantisiSemasi.nullable().optional(),
  surum: z.number().int().positive(),
  gerekce: gerekceSemasi,
}).refine((g) => g.adSoyad !== undefined || g.eposta !== undefined || g.telefon !== undefined || g.sabitLink !== undefined);

export const ogretmenBranslarIstegiSemasi = z.strictObject({
  branslar: bransListesiSemasi,
  surum: z.number().int().positive(),
});

export const OGRETMEN_DURUMLARI = ["aktif", "pasif"] as const;

/** Liste: telefon, e-posta, bağlantı yok (karar 04/24, 04/30: görüntüleme denetime yazılır, listede bu yüzden dönmez). */
export const ogretmenGorunumuSemasi = z.object({
  id: z.string(),
  kullaniciId: z.string(),
  adSoyad: z.string(),
  durum: z.enum(OGRETMEN_DURUMLARI),
  hesapDurumu: z.enum(PERSONEL_DURUMLARI),
  branslar: z.array(z.object({ id: z.string(), ad: z.string() })),
  baglantiVar: z.boolean(),
  surum: z.number(),
});
export type OgretmenGorunumu = z.infer<typeof ogretmenGorunumuSemasi>;

/** GET /ogretmenler/:id. Her okuma denetime yazılır, değer yazılmaz. */
export const ogretmenAyrintisiSemasi = ogretmenGorunumuSemasi.extend({
  eposta: z.string().nullable(),
  telefon: z.string().nullable(),
  sabitLink: z.string().nullable(),
});
export type OgretmenAyrintisi = z.infer<typeof ogretmenAyrintisiSemasi>;
