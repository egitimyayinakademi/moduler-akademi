/**
 * Hak defteri: yalnız-ekleme. Bakiye daima satırlardan hesaplanır.
 *
 * İŞARET SÖZLEŞMESİ (veritabanı `paket.hak_defteri.adet` sütunuyla BİREBİR aynı, db/migrations/0004):
 *  - `adet` sıfırdan farklı TAMSAYI ve İŞARETLİDİR; (+) hak ekler, (-) hak düşürür.
 *  - Bakiye = sum(adet). Yön, türden çıkarılmaz; satırın kendi işaretinden okunur.
 *  - Tür başına işaret kuralı (DB CHECK `hak_defteri_yon` ile aynı):
 *      pozitif zorunlu : verildi, iade, telafi, aktarim_giris, acilis
 *      negatif zorunlu : kullanildi (daima -1 ders), aktarim_cikis, sure_sonu, para_iade (0024: para iadesine çevrilen ders; tutar ve ödeme zorunlu)
 *      serbest (+/-)   : fark, duzeltme
 *  - Depo katmanı (apps/api/src/moduller/paket/hak-defteri-depo.ts) satırı bu işaretle yazar/okur: hakHarca -1 yazar,
 *    `satirlar()` DB değerini aynen döner; bu paketin fonksiyonları o satırları dönüştürmeden alır.
 */
export const HAK_SATIR_TURLERI = [
  "verildi",
  "kullanildi",
  "iade",
  "telafi",
  "aktarim_cikis",
  "aktarim_giris",
  "fark",
  "duzeltme",
  "acilis",
  "sure_sonu",
  "para_iade",
] as const;
export type HakSatirTuru = (typeof HAK_SATIR_TURLERI)[number];

export type HakIsaretKurali = "pozitif" | "negatif" | "serbest";

/** Tür başına işaret kuralı (DB `hak_defteri_yon` CHECK'iyle aynı). */
export const HAK_ISARET_KURALI: Readonly<Record<HakSatirTuru, HakIsaretKurali>> = {
  verildi: "pozitif",
  iade: "pozitif",
  telafi: "pozitif",
  aktarim_giris: "pozitif",
  acilis: "pozitif",
  kullanildi: "negatif",
  aktarim_cikis: "negatif",
  sure_sonu: "negatif",
  para_iade: "negatif",
  fark: "serbest",
  duzeltme: "serbest",
};

/** `adet` işaretlidir (bkz. dosya başındaki sözleşme). */
export interface HakSatiri {
  tur: HakSatirTuru;
  adet: number;
  /** Yalnız `satirGecerliMi` okur (DB CHECK hak_defteri_donus_iptal / hak_defteri_iptal_randevulu). */
  randevuId?: string | null;
  iptalId?: string | null;
}

/**
 * Satır sözleşmeye uygun mu? (tamsayı, sıfır değil, türün işaret kuralına uyuyor; DB CHECK ile birebir):
 * iade/telafi iptalId ister; iptalId randevuId ister.
 */
export function satirGecerliMi(s: HakSatiri): boolean {
  if (!Number.isSafeInteger(s.adet) || s.adet === 0) return false;
  const kural = HAK_ISARET_KURALI[s.tur];
  if (kural === undefined) return false;
  if ((s.tur === "iade" || s.tur === "telafi") && !s.iptalId) return false;
  if (s.iptalId && !s.randevuId) return false;
  if (kural === "pozitif") return s.adet > 0;
  if (kural === "negatif") return s.adet < 0;
  return true;
}

function satirDogrula(s: HakSatiri): void {
  if (!Number.isSafeInteger(s.adet)) throw new RangeError("Hak adedi tamsayı olmalı");
  if (s.adet === 0) throw new RangeError(`${s.tur} adedi 0 olamaz`);
  const kural = HAK_ISARET_KURALI[s.tur];
  if (kural === undefined) throw new RangeError(`Bilinmeyen hak satırı türü: ${String(s.tur)}`);
  if (kural === "pozitif" && s.adet < 0) throw new RangeError(`${s.tur} adedi pozitif olmalı`);
  if (kural === "negatif" && s.adet > 0) throw new RangeError(`${s.tur} adedi negatif olmalı`);
}

/** Satırın bakiyeye etkisi = işaretli adedin kendisi (doğrulandıktan sonra). */
export function hakEtkisi(s: HakSatiri): number {
  satirDogrula(s);
  return s.adet;
}

/** Bakiye = sum(adet); her satır önce işaret sözleşmesine göre doğrulanır. */
export function bakiyeHesapla(satirlar: readonly HakSatiri[]): number {
  return satirlar.reduce((t, s) => t + hakEtkisi(s), 0);
}
