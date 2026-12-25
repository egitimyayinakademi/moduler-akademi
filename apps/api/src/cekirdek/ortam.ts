/** Yalnız TAM `development` veya `test`. Tanımsız, `prod`, `staging`, yazım hatası: geliştirme DEĞİL. */
export function gelistirmeOrtamiMi(ortam: Record<string, string | undefined> = process.env): boolean {
  return ortam.NODE_ENV === "development" || ortam.NODE_ENV === "test";
}

/** Güvenli varsayılan: açıkça geliştirme denmedikçe her ortam üretim sayılır (Secure çerez, HSTS, gerçek gönderici). */
export function uretimOrtamiMi(ortam: Record<string, string | undefined> = process.env): boolean {
  return !gelistirmeOrtamiMi(ortam);
}
