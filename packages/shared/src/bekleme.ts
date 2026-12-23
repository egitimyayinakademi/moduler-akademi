import { z } from "zod";

/** Bekleme listesi (0035; ekip/kararlar/18_tamamlama.md). Yer açılınca bekleyen herkese bildirim gider, randevu otomatik alınmaz. */
export const BEKLEME_KURALLARI = {
  /** 400: ders randevuya kapandı ya da iptal. */
  kapali: "RANDEVU_KAPALI",
  /** 409 `CAKISMA`: öğrencinin bu derste zaten randevusu var. */
  randevuVar: "ZATEN_RANDEVU",
  /** 409 `CAKISMA`: derste yer var, beklemek yerine randevu alınır. */
  yerVar: "BEKLEME_YER_VAR",
  /** 409 `CAKISMA`: aynı anda en çok 10 ders beklenir. */
  sinir: "BEKLEME_SINIRI",
} as const;

export interface Bekleyen { ogrenciId: string; ad: string; eklenmeAt: string; bildirildiAt: string | null }

/** Listeye girme (true) ve çıkma (false). */
export const beklemeIstegiSemasi = z.strictObject({ beklemede: z.boolean() });
