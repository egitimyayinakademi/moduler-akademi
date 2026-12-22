import { z } from "zod";
import { HESAP_TURLERI, type HesapTuru } from "./yetki";

/** /oturum API sözleşmesi (ekip/kararlar/07_giris_oturum.md). */
// Kenar boşlukları sunucuda kırpılır. Türkçe harf serbest; iç boşluk, kontrol karakteri (NUL dahil) ve eksik @/alan adı reddedilir.
// Doğrusal (B-18): alan adının ilk karakterinden sonraki İLK noktaya kadar nokta geçmez, böylece geri izleme karesel olamaz.
// Kabul kümesi eski "X+@X+\.X+" deseniyle birebir aynıdır (test: packages/shared/test/shared.test.ts).
export const EPOSTA_BICIMI = /^[^\s@\p{Cc}]+@[^\s@\p{Cc}][^\s@\p{Cc}.]*\.[^\s@\p{Cc}]+$/u;

export const girisIstegiSemasi = z.object({
  eposta: z.string().min(1).max(320).refine((e) => EPOSTA_BICIMI.test(e.trim())),
  parola: z.string().min(1).max(1024),
});

export const kodIstegiSemasi = z.object({
  girisBileti: z.string().min(1).max(128),
  kod: z.string().min(1).max(16),
});

export const yenidenDogrulaIstegiSemasi = z.object({
  parola: z.string().min(1).max(1024),
});

export const oturumKullanicisiSemasi = z.object({
  id: z.string(),
  adSoyad: z.string(),
  hesapTuru: z.enum(HESAP_TURLERI),
  roller: z.array(z.string()),
  izinler: z.array(z.string()),
});
export type OturumKullanicisi = z.infer<typeof oturumKullanicisiSemasi>;

/** GET /oturum/profil: hesabın kendi iletişim bilgisi. Yalnız sahibine döner. */
export interface HesapProfili { adSoyad: string; eposta: string | null; telefon: string | null }

const HESAP_TURU_ONCELIGI: readonly HesapTuru[] = ["yonetici", "ogretmen", "veli", "ogrenci"];

/** Çok rollü hesapta (örn. öğretmen + veli) açılış paneli için tek tür; yetki yine izinlerden gelir. */
export function birincilHesapTuru(turler: readonly string[]): HesapTuru | null {
  return HESAP_TURU_ONCELIGI.find((t) => turler.includes(t)) ?? null;
}
