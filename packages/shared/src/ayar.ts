import { z } from "zod";

/** /ayarlar API sözleşmesi (ekip/kararlar/08_ayar_denetim_csv.md). Varsayılanlar PLAN 4, 5 ve db/migrations/0009 tohumu ile aynıdır. */
export const AYAR_ANAHTARLARI = [
  "iptal.ucretsiz_sure_saat",
  "telafi.gecerlilik_gun",
  "min_katilimci.kontrol_saat",
  "katilim.girme_sure_saat",
  "hak.bitis_bildirim_gun",
  "hatirlatma.saat",
] as const;
export type AyarAnahtari = (typeof AYAR_ANAHTARLARI)[number];
export type AyarBirimi = "saat" | "gun";
export type AyarDegeri = number | number[];

const tamSayi = (enAz: number, enCok: number) => z.number().int().min(enAz).max(enCok);
/** Yinelenmeyen 1-5 öğe; büyükten küçüğe sıralanarak saklanır. */
const tamSayiListesi = (enAz: number, enCok: number) =>
  z.array(tamSayi(enAz, enCok)).min(1).max(5)
    .refine((l) => new Set(l).size === l.length)
    .transform((l) => [...l].sort((a, b) => b - a));

export const AYAR_TANIMLARI: Record<AyarAnahtari, { birim: AyarBirimi; varsayilan: AyarDegeri; sema: z.ZodType<AyarDegeri, unknown> }> = {
  "iptal.ucretsiz_sure_saat": { birim: "saat", varsayilan: 6, sema: tamSayi(1, 168) },
  "telafi.gecerlilik_gun": { birim: "gun", varsayilan: 60, sema: tamSayi(1, 365) },
  "min_katilimci.kontrol_saat": { birim: "saat", varsayilan: 24, sema: tamSayi(1, 336) },
  "katilim.girme_sure_saat": { birim: "saat", varsayilan: 24, sema: tamSayi(1, 168) },
  "hak.bitis_bildirim_gun": { birim: "gun", varsayilan: [7, 1], sema: tamSayiListesi(1, 90) },
  "hatirlatma.saat": { birim: "saat", varsayilan: [24, 1], sema: tamSayiListesi(1, 168) },
};

export function ayarAnahtariMi(a: string): a is AyarAnahtari {
  return (AYAR_ANAHTARLARI as readonly string[]).includes(a);
}

// Sekme ve satır sonu dışındaki kontrol karakterleri (NUL dahil) reddedilir: PostgreSQL text NUL kabul etmez.
const KONTROL_KARAKTERI = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

/** Hassas işlem gerekçesi: kırpılınca 3-500 karakter. */
export const gerekceSemasi = z.string().trim().min(3).max(500).refine((g) => !KONTROL_KARAKTERI.test(g));

export const ayarGuncelleIstegiSemasi = z.strictObject({
  deger: z.unknown(),
  surum: z.number().int().positive(),
  gerekce: gerekceSemasi,
});

export const ayarGorunumuSemasi = z.object({
  anahtar: z.enum(AYAR_ANAHTARLARI),
  deger: z.union([z.number(), z.array(z.number())]),
  birim: z.enum(["saat", "gun"]),
  surum: z.number(),
  guncellemeAt: z.string(),
});
export type AyarGorunumu = z.infer<typeof ayarGorunumuSemasi>;

export const AYAR_KURALI_MIN_KONTROL = "MIN_KONTROL_IPTALDEN_UZUN_OLMALI";

export interface AyarKuraliIhlali {
  kural: typeof AYAR_KURALI_MIN_KONTROL;
  minKontrolSaat: number;
  ucretsizIptalSaat: number;
}

/** [KARAR] PLAN 4/7: min katılımcı kontrol süresi, ücretsiz iptal süresinden uzun olmalıdır. Eşitlik de ihlaldir. */
export function ayarKuraliIhlali(degerler: Readonly<Partial<Record<AyarAnahtari, unknown>>>): AyarKuraliIhlali | null {
  const minKontrolSaat = degerler["min_katilimci.kontrol_saat"];
  const ucretsizIptalSaat = degerler["iptal.ucretsiz_sure_saat"];
  if (typeof minKontrolSaat !== "number" || typeof ucretsizIptalSaat !== "number") return null;
  return minKontrolSaat > ucretsizIptalSaat ? null : { kural: AYAR_KURALI_MIN_KONTROL, minKontrolSaat, ucretsizIptalSaat };
}
