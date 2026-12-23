import { z } from "zod";
import { yerelGunSemasi } from "./ders-oturumu";

/** Ödev (0034; ekip/kararlar/18_tamamlama.md). Ders başına tek ödev; öğrenci "yaptım" işaretler. Not ya da puan yoktur. */
export const ODEV_METIN_EN_COK = 2000;

export const ODEV_KURALLARI = {
  /** 400: ders iptal ya da taslak. */
  uygunDegil: "ODEV_UYGUN_DEGIL",
  /** 400: son tarih ders gününden önce ya da bir yıldan uzak. */
  sonTarih: "ODEV_SON_TARIH",
} as const;

/** Satır sonu ve sekme dışında denetim karakteri kabul edilmez (düz metin). */
export const duzMetinSemasi = (enAz: number, enCok: number) => z.string().transform((m) => m.replace(/\r\n?/g, "\n").trim())
  .pipe(z.string().min(enAz).max(enCok).refine((m) => !/[^\P{Cc}\n\t]/u.test(m)));

export const odevYazIstegiSemasi = z.strictObject({ metin: duzMetinSemasi(1, ODEV_METIN_EN_COK), sonTarih: yerelGunSemasi.nullable() });
export const odevIsaretleIstegiSemasi = z.strictObject({ yapildi: z.boolean() });

/** Öğretmen ve yönetim görünümü. `ogrenciler` yalnız randevuları görebilene dolu gelir. */
export interface DersOdevi {
  verilebilir: boolean;
  odev: { metin: string; sonTarih: string | null; guncellemeAt: string } | null;
  ogrenciler: { ogrenciId: string; ad: string; yapildiAt: string | null }[];
}

/** Öğrenci ve veli görünümü. */
export interface OgrenciOdevi {
  oturumId: string;
  kursAd: string;
  ogretmenAd: string;
  dersAt: string;
  metin: string;
  sonTarih: string | null;
  yapildiAt: string | null;
  /** Öğrencinin kendisi ya da 13 yaş altı çocuğun velisi işaretler; diğer veli yalnız görür. */
  isaretlenebilir: boolean;
}
export interface OdevListesi { odevler: OgrenciOdevi[]; bugun: string }
