import { z } from "zod";

/**
 * Temel raporlar (Faz 3 dilim 3; ekip/faz3/03_temel_raporlar.md). Yalnız okuma. Gün sınırı Europe/Istanbul takvim günüdür;
 * aralık [bas, bit] iki uç dahil. Para kuruştur (tamsayı). Ders raporu `rapor.ders.goruntule`, finans raporu `rapor.finans.goruntule` ister.
 */
export const RAPOR_EN_COK_GUN = 92;

const gunMu = (s: string): boolean => {
  const [y, a, g] = s.split("-").map(Number);
  const d = new Date(Date.UTC(y!, a! - 1, g!));
  return d.getUTCFullYear() === y && d.getUTCMonth() === a! - 1 && d.getUTCDate() === g;
};
const gun = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(gunMu, "gecersiz tarih");
const bosIseYok = (v: unknown) => (v === "" ? undefined : v);

/** GET /raporlar/ders|finans?bas=YYYY-MM-DD&bit=YYYY-MM-DD. İkisi de yoksa bugün (Europe/Istanbul); yalnız biri verilirse diğeri ona eşitlenir. */
export const raporAralikSemasi = z
  .strictObject({ bas: z.preprocess(bosIseYok, gun.optional()), bit: z.preprocess(bosIseYok, gun.optional()) })
  .refine((v) => !v.bas || !v.bit || v.bas <= v.bit, { message: "bas bit'ten sonra olamaz", path: ["bas"] })
  .refine((v) => !v.bas || !v.bit || (Date.parse(v.bit) - Date.parse(v.bas)) / 86_400_000 < RAPOR_EN_COK_GUN, { message: "aralik cok genis", path: ["bit"] });
export type RaporAraligi = z.infer<typeof raporAralikSemasi>;

export interface DersRaporuGun {
  gun: string;
  /** Yayında (henüz tamamlanmamış, iptal olmamış) ders sayısı. */
  planli: number;
  tamamlanan: number;
  iptal: number;
  /** Günün aktif (iptal olmayan) derslerindeki yer tutan randevu sayısı. */
  randevu: number;
}
export interface DersRaporuOgretmen { ogretmenId: string; ad: string; planli: number; tamamlanan: number; iptal: number }
export interface DersRaporu {
  bas: string;
  bit: string;
  gunler: DersRaporuGun[];
  toplam: { planli: number; tamamlanan: number; iptal: number; randevu: number; minKatilimciIptali: number };
  ogretmenler: DersRaporuOgretmen[];
}

/** `adet`/`kurus`: o gün onaylanan ödemeler (brüt). `iadeAdet`/`iadeKurus`: o gün bankadan yapılıp tamamlandı işaretlenen iadeler. */
export interface FinansRaporuGun { gun: string; adet: number; kurus: number; iadeAdet: number; iadeKurus: number }
export interface FinansRaporuYontem { yontem: string; adet: number; kurus: number }
export interface FinansRaporu {
  bas: string;
  bit: string;
  /** Brüt tahsilat: aralıkta onaylanan (karar günü) ödemeler; sonradan iade edilenler de dahildir. */
  tahsilat: { adet: number; kurus: number };
  /** Aralıkta tamamlanan (tamamlanma günü) para iadeleri. Ödemesi aralıktan önce alınmış olabilir; açık talepler sayılmaz. */
  iade: { adet: number; kurus: number };
  /** tahsilat - iade. Eski ödemelerin iadesi aralığın tahsilatını aşarsa eksi olur. */
  netKurus: number;
  gunler: FinansRaporuGun[];
  yontemler: FinansRaporuYontem[];
  /** Aralıktan bağımsız, şu an açık (karara bağlanmamış) ödemeler. */
  bekleyen: { adet: number; kurus: number; enEskiAt: string | null };
}
