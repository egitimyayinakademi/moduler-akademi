/** Ders bağlantısı (G-16; karar 04/24, L-32; ekip/kararlar/16_acilis_eksikleri.md). Değer listede ve ayrıntıda dönmez, yalnız kişi "Derse katıl" deyince ayrı istekle verilir. */

/** Bağlantı öğrenci ve veliye dersten bu kadar dakika önce açılır, ders bitince kapanır. DB `ders.baglanti_alindi` (0031) ile aynı. */
export const BAGLANTI_ACILIS_DK = 30;

/** `DOGRULAMA_HATASI` için `parametreler.kural` değerleri. */
export const BAGLANTI_KURALLARI = {
  /** 400 (+`acilisAt`): derse 30 dakikadan çok var. */
  acilmadi: "BAGLANTI_ACILMADI",
  /** 400: ders bitti, iptal edildi ya da randevu onaylı değil. */
  kapali: "BAGLANTI_KAPALI",
  /** 400: derse ya da öğretmenin odasına bağlantı girilmemiş. */
  eklenmemis: "BAGLANTI_EKLENMEMIS",
} as const;

export interface DersBaglantisi { baglanti: string }

/** Ders başlangıcından bağlantının açılacağı an. */
export const baglantiAcilisAni = (baslangicAt: string): string => new Date(new Date(baslangicAt).getTime() - BAGLANTI_ACILIS_DK * 60_000).toISOString();
