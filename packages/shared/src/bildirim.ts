import { z } from "zod";

/**
 * Uygulama içi bildirim merkezi (Faz 3 dilim 1; ekip/faz3/01_bildirim_cekirdegi.md). Herkes yalnız KENDİ bildirimini görür (RLS + servis).
 * Yazma tek eylemdir: okundu işareti. Bildirim üretimi sunucudadır (tetikleyici ve ileride worker); istemci bildirim oluşturamaz.
 */
export const BILDIRIM_SAYFA_VARSAYILAN = 20;
export const BILDIRIM_SAYFA_EN_COK = 50;

export interface BildirimGorunumu {
  id: string;
  /** Olay anahtarı (örn. "ders.plan_degisti"); istemci simge/gruplama için kullanır, metin sunucudan gelir. */
  olay: string;
  baslik: string;
  metin: string;
  /** Uygulama içi göreli yol ("/randevularim"); yoksa null. Derin bağlantı yalnız bu yola gider. */
  hedefYol: string | null;
  olusmaAt: string;
  okunduAt: string | null;
}

export interface BildirimListesi {
  bildirimler: BildirimGorunumu[];
  /** Tüm okunmamışların sayısı (sayfadan bağımsız); rozet için. */
  okunmamisSayisi: number;
  /** Sonraki sayfa için `oncesi` değeri; sayfa dolu değilse null. */
  sonraki: string | null;
}

const bosIseYok = (v: unknown) => (v === "" ? undefined : v);

/** GET /bildirimlerim?okunmamis=true&limit=20&oncesi=<ISO zaman> */
export const bildirimSuzgecSemasi = z.strictObject({
  okunmamis: z.preprocess(bosIseYok, z.enum(["true", "false"]).optional()).transform((v) => v === "true"),
  limit: z.preprocess(bosIseYok, z.coerce.number().int().min(1).max(BILDIRIM_SAYFA_EN_COK).default(BILDIRIM_SAYFA_VARSAYILAN)),
  oncesi: z.preprocess(bosIseYok, z.string().datetime({ offset: true }).optional()),
});
export type BildirimSuzgeci = z.infer<typeof bildirimSuzgecSemasi>;
