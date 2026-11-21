import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { CALISMA, KOK, PAROLA_DOSYASI, testVeritabaniAdresi } from "./ortam";
import { birikimiDenetle, sayaclariSifirla } from "./veri";

/**
 * Test kullanıcılarını akademi_test'e ekler: scripts/gelistirme-kullanicilari.mjs izin kuralları içinde
 * (GELISTIRME_IZINLI_DB yalnız _test soneki). Parola .env.local'e değil geçici dosyaya yazılır, ekrana basılmaz.
 */
export default async function kurulum() {
  const { adres, ad } = testVeritabaniAdresi();
  mkdirSync(CALISMA, { recursive: true });
  rmSync(PAROLA_DOSYASI, { force: true });
  const r = spawnSync(process.execPath, ["--no-warnings", join(KOK, "scripts", "gelistirme-kullanicilari.mjs")], {
    cwd: KOK,
    encoding: "utf8",
    env: { ...process.env, NODE_ENV: "test", DATABASE_URL: adres, GELISTIRME_IZINLI_DB: ad, GELISTIRME_ENV_DOSYASI: PAROLA_DOSYASI },
  });
  if (r.status !== 0) throw new Error(`Test kullanıcıları oluşturulamadı: ${r.stderr.split(adres).join("<adres>")}`);
  await sayaclariSifirla();
  await birikimiDenetle();
}
