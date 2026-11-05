import { UygulamaHatasi } from "./hata";

/** Kimlik karşılaştırması için normalize: Unicode NFC, kenar boşlukları atılır, küçük harf (UUID büyük/küçük harf duyarsızdır). */
export function kimlikNormalle(id: string): string {
  return id.normalize("NFC").trim().toLowerCase();
}

/**
 * Dört göz: talep eden ve onaylayan aynıysa IKINCI_ONAY_GEREKLI ile reddeder (tutar fark etmez).
 * Karşılaştırma normalize edilmiş kimlikle yapılır: büyük/küçük harf ve boşluk farkı atlatma sayılmaz.
 */
export function ikinciOnayGerekli(talepEdenId: string, onaylayanId: string): void {
  const a = typeof talepEdenId === "string" ? kimlikNormalle(talepEdenId) : "";
  const b = typeof onaylayanId === "string" ? kimlikNormalle(onaylayanId) : "";
  if (!a || !b || a === b) {
    throw new UygulamaHatasi("IKINCI_ONAY_GEREKLI", {});
  }
}
