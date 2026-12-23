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

/** Şifre değiştirme ve yenileme (ekip/kararlar/16_acilis_eksikleri.md). Politika: `parolaPolitikaIhlali`. */
export const parolaKoduIstegiSemasi = z.strictObject({ eposta: girisIstegiSemasi.shape.eposta });
export const parolaYenileIstegiSemasi = z.strictObject({ bilet: z.string().min(1).max(128), kod: z.string().min(1).max(16), parola: z.string().min(1).max(1024) });
export const parolaBaglantiIstegiSemasi = z.strictObject({ belirtec: z.string().min(1).max(128), parola: z.string().min(1).max(1024) });
export const parolaDegistirIstegiSemasi = z.strictObject({ mevcutParola: z.string().min(1).max(1024), yeniParola: z.string().min(1).max(1024) });
/** Şifre değiştirme: yeni şifre eskisiyle aynı (400). */
export const PAROLA_AYNI = "PAROLA_AYNI";
/** Yönetimin ürettiği bağlantı: hedef hesap uygun değil (400): giriş hesabı yok, etkin değil ya da personel hesabı. */
export const PAROLA_BAGLANTISI_KURALLARI = { hesapUygunDegil: "HESAP_UYGUN_DEGIL", personelHesabi: "PERSONEL_HESABI" } as const;
/** GET /oturum/parola-yenileme: kodla yenileme açık mı (e-posta kapalıyken kapalı). Hesaba bağlı bilgi taşımaz. */
export interface ParolaYenilemeDurumu { kodAcik: boolean }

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

/** GET /oturum/oturumlar: hesabın açık oturumları, son kullanım sırasıyla. IP ve belirteç dönmez. */
export interface AcikOturum { id: string; istemci: "web" | "mobil"; cihaz: string | null; olusmaAt: string; sonKullanimAt: string; buOturum: boolean }

const HESAP_TURU_ONCELIGI: readonly HesapTuru[] = ["yonetici", "ogretmen", "veli", "ogrenci"];

/** Çok rollü hesapta (örn. öğretmen + veli) açılış paneli için tek tür; yetki yine izinlerden gelir. */
export function birincilHesapTuru(turler: readonly string[]): HesapTuru | null {
  return HESAP_TURU_ONCELIGI.find((t) => turler.includes(t)) ?? null;
}
