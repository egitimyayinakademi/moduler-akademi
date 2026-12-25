/**
 * Kabuğun tarayıcı ilkesi (CSP). Üretimde deploy/docker/Caddyfile.web yazar; `vite preview` aynı metni verir ki uçtan uca testler
 * derlenmiş uygulamayı bu ilkeyle koşabilsin (E2E_DERLEME=1). pwa.test.ts metinlerin aynı olduğunu denetler.
 * Geliştirme sunucusunda yoktur: Vite'ın canlı yenilemesi satır içi betik kullanır.
 */
export const KABUK_ILKESI = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";
