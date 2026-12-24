import { z } from "zod";

/** Aranacaklar ve paket isteği (0039; ekip/kararlar/20_gemini_tartismasi.md). Sorgudur; eşikler DB işlevinde: 10 gün, 60 gün, 14 gün. */
export const ARAMA_NEDENLERI = ["sure_doluyor", "hak_bitti", "derse_gelmiyor"] as const;
export type AramaNedeni = (typeof ARAMA_NEDENLERI)[number];

export const ARAMA_SONUCLARI = ["gorusuldu", "ulasilamadi"] as const;
export type AramaSonucu = (typeof ARAMA_SONUCLARI)[number];

/** Telefon yok: numara yalnız kişi "Ara"ya basınca denetimli uçlardan açılır. */
export interface Aranacak {
  ogrenciId: string;
  ad: string;
  neden: AramaNedeni;
  /** `sure_doluyor`: süresi dolacak hak; `derse_gelmiyor`: kullanılabilir hak; `hak_bitti`: 0. */
  hak: number;
  bitisAt: string | null;
  sonDersAt: string | null;
  sonAramaAt: string | null;
  sonAramaSonucu: AramaSonucu | null;
}

/** `gorusuldu` 3 gün, `ulasilamadi` ertesi güne kadar listeden düşürür. null: işareti geri al. */
export const aramaIsaretiSemasi = z.strictObject({ sonuc: z.enum(ARAMA_SONUCLARI).nullable() });

export interface PaketIstegi { ogrenciId: string; ad: string; olusmaAt: string; veliIstedi: boolean; kalanHak: number }
/** Öğrencinin ya da velinin gördüğü durum: açık istek yoksa null. */
export interface PaketIstegiDurumu { istekAt: string | null }

export const PAKET_ISTEGI_KURALLARI = {
  /** 409 `CAKISMA`: satış açılmış, ödemesi bekleniyor; yeniden istemek yerine ödeme tamamlanır. */
  odemeVar: "PAKET_ISTEGI_ODEME_VAR",
} as const;
