import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

export const KOK = resolve(import.meta.dirname, "..", "..", "..");
/** Aynı makinede birden çok koşum: her biri kendi portu, TMPDIR ve *_test veritabanıyla (yoksa sabit varsayılanlar). */
export const API_PORT = Number(process.env.E2E_API_PORT ?? 3101);
export const WEB_PORT = Number(process.env.E2E_WEB_PORT ?? 5275);
export const API_KOKU = `http://127.0.0.1:${API_PORT}`;
export const WEB_KOKU = `http://127.0.0.1:${WEB_PORT}`;

/** Depo dışında geçici çalışma alanı: API günlüğü (kodlar) ve test parolası burada durur, sökümde silinir. */
export const CALISMA = join(tmpdir(), "akademi-e2e");
export const API_GUNLUGU = join(CALISMA, "api.log");
export const PAROLA_DOSYASI = join(CALISMA, "parola.env");

/** Kök .env.local'den DATABASE_TEST_URL; yalnız yerel ve _test sonekli veritabanı kabul edilir. Adres çıktıya yazılmaz. */
export function testVeritabaniAdresi(): { adres: string; ad: string } {
  let adres = process.env.DATABASE_TEST_URL;
  if (!adres) {
    const ham = readFileSync(join(KOK, ".env.local"), "utf8");
    adres = /^DATABASE_TEST_URL=(.+)$/m.exec(ham)?.[1]?.trim();
  }
  if (!adres) throw new Error("DATABASE_TEST_URL yok: uçtan uca testler akademi_dev'e yazmamak için durdu.");
  const u = new URL(adres);
  const ad = decodeURIComponent(u.pathname.slice(1));
  if (!["localhost", "127.0.0.1", "[::1]"].includes(u.hostname) || !/_test$/.test(ad)) {
    throw new Error("DATABASE_TEST_URL yerel bir *_test veritabanını göstermiyor: testler durdu.");
  }
  return { adres, ad };
}
