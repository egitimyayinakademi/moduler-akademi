import { z } from "zod";

/** GET /denetim sözleşmesi (ekip/kararlar/08_ayar_denetim_csv.md). */
export const DENETIM_LIMIT_VARSAYILAN = 50;
export const DENETIM_LIMIT_EN_COK = 100;

// Boş sorgu parametresi ("eylem=") süzgeç yok demektir.
const bosIseYok = (v: unknown) => (v === "" ? undefined : v);
const secenek = <T extends z.ZodType>(s: T) => z.preprocess(bosIseYok, s.optional());
const kodMetni = z.string().max(100).regex(/^[\p{L}\p{N}_.:-]+$/u);
// PostgreSQL ve Date'in güvenle taşıdığı aralık; ofset uygulandıktan sonra denetlenir (B-26: uç tarih 500 üretmesin).
const TARIH_EN_AZ = Date.UTC(1900, 0, 1);
const TARIH_EN_COK = Date.UTC(3000, 0, 1);
const zamanMetni = z.iso.datetime({ offset: true }).refine((v) => {
  const t = new Date(v).getTime();
  return t >= TARIH_EN_AZ && t < TARIH_EN_COK;
});

export const denetimSorguSemasi = z.strictObject({
  eylem: secenek(kodMetni),
  nesne: secenek(kodMetni),
  aktor: secenek(z.uuid()),
  baslangic: secenek(zamanMetni),
  bitis: secenek(zamanMetni),
  imlec: secenek(z.string().max(64)),
  limit: secenek(z.coerce.number().int().min(1).max(DENETIM_LIMIT_EN_COK)),
});

export const denetimSatiriSemasi = z.object({
  id: z.string(),
  zaman: z.string(),
  eylem: z.string(),
  aktorAd: z.string().nullable(),
  nesneTur: z.string().nullable(),
  nesneId: z.string().nullable(),
  ozet: z.string().nullable(),
});
export type DenetimSatiri = z.infer<typeof denetimSatiriSemasi>;

/** GET /denetim/:id. Gerekçe yalnız burada döner (karar 04/13): listede ve aramada yok. */
export const denetimAyrintiSemasi = denetimSatiriSemasi.extend({ gerekce: z.string().nullable() });
export type DenetimAyrinti = z.infer<typeof denetimAyrintiSemasi>;
