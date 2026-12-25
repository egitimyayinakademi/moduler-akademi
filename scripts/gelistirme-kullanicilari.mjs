#!/usr/bin/env node
// Gelistirme veritabani icin rol basina birer kullanici olusturur: <rol_kod>@gelistirme.test (8 rol). Her hesaba sabit, uydurma telefon verilir
// (giris kodu telefonsuz hesaba gitmez, karar 04/14); gelistirme gondericisi numaraya ileti atmaz.
//
// Kullanim: node scripts/gelistirme-kullanicilari.mjs   (kok .env.local'den DATABASE_URL okunur)
//
// Tum gelistirme kullanicilari TEK rastgele parolayi paylasir; parola git disi .env.local'e GELISTIRME_PAROLASI
// anahtariyla yazilir ve ekrana BASILMAZ. Yeniden calistirmak parolayi yeniler ve bu kullanicilarin oturumlarini kapatir.
// Reddeder: NODE_ENV tanimli ve development/test disindaysa; hedef sunucu yerel degilse; hedef veritabani akademi_dev degilse.
// GELISTIRME_IZINLI_DB: yalniz otomatik test icin, yalniz _test / _test_qa sonekli ad kabul edilir ve yalniz gercek
// ortamdan okunur (.env.local bu korumayi degistiremez).
// GELISTIRME_ENV_DOSYASI: yazilacak dosyayi degistirir (yalniz otomatik test icin).

import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';
import { parolaOzetle } from '../apps/api/src/moduller/kimlik/parola.ts';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ENV_LOCAL = path.join(KOK, '.env.local');
const ANAHTAR = 'GELISTIRME_PAROLASI';
const ROLLER = [
  ['super_yonetici', 'Süper Yönetici'], ['yonetici', 'Yönetici'], ['finans', 'Finans'], ['planlama', 'Planlama'],
  ['destek', 'Destek'], ['ogretmen', 'Öğretmen'], ['ogrenci', 'Öğrenci'], ['veli', 'Veli'],
];
const gelistirmeTelefonu = (sira) => `+90500000000${sira + 1}`;

function dur(ileti) {
  console.error(`HATA: ${ileti}`);
  process.exit(1);
}

// Bos NODE_ENV burada kabul edilir (geliştirici betigi dogrudan calistirir); koruma asagidaki sunucu ve ad denetimidir.
function ortamReddedilir() {
  const d = process.env.NODE_ENV;
  return Boolean(d) && d !== 'development' && d !== 'test';
}

if (ortamReddedilir()) dur('NODE_ENV yalniz development/test olabilir: gelistirme kullanicilari uretimde olusturulamaz.');
// Ad korumasini kaldiran deger dosyadan gelemez: .env.local okunmadan once alinir.
const testVeritabani = process.env.GELISTIRME_IZINLI_DB;
if (existsSync(ENV_LOCAL)) process.loadEnvFile(ENV_LOCAL);
if (ortamReddedilir()) dur('NODE_ENV yalniz development/test olabilir: gelistirme kullanicilari uretimde olusturulamaz.');

const url = process.env.DATABASE_URL;
if (!url) dur('DATABASE_URL tanimli degil.');
const hedef = new URL(url);
const YEREL = new Set(['localhost', '127.0.0.1', '[::1]']);
// host/hostaddr sorgu parametresi adresteki sunucuyu degistirebilir.
if (!YEREL.has(hedef.hostname) || hedef.searchParams.has('host') || hedef.searchParams.has('hostaddr')) {
  dur('Hedef sunucu yerel degil: gelistirme kullanicilari yalniz localhost uzerinde olusturulur.');
}
const dbAdi = decodeURIComponent(hedef.pathname.replace(/^\//, ''));
const izinliDb = testVeritabani && /_test(_qa)?$/.test(testVeritabani) ? testVeritabani : 'akademi_dev';
if (dbAdi !== izinliDb) dur(`Hedef veritabani beklenenden farkli (${dbAdi}).`);

/** Anahtari degistirir ya da ekler; diger satirlara ve satir sonlarina dokunmaz. Yazim atomiktir. */
function envYaz(dosya, anahtar, deger) {
  const ham = existsSync(dosya) ? readFileSync(dosya, 'utf8') : '';
  const desen = new RegExp(`^${anahtar}=.*$`, 'm');
  const satir = `${anahtar}=${deger}`;
  let yeni;
  if (desen.test(ham)) yeni = ham.replace(desen, () => satir);
  else {
    const eol = ham.includes('\r\n') ? '\r\n' : '\n';
    yeni = `${ham}${ham && !ham.endsWith('\n') ? eol : ''}${satir}${eol}`;
  }
  const gecici = `${dosya}.gecici`;
  writeFileSync(gecici, yeni, { encoding: 'utf8', mode: 0o600 });
  renameSync(gecici, dosya);
}

const parola = randomBytes(24).toString('base64url');
const ozet = await parolaOzetle(parola);
const sql = postgres(url, { max: 1, onnotice: () => {} });
try {
  await sql.begin(async (tx) => {
    for (const [sira, [rol, ad]] of ROLLER.entries()) {
      const eposta = `${rol}@gelistirme.test`;
      const telefon = gelistirmeTelefonu(sira);
      const [mevcut] = await tx`SELECT id FROM kimlik.kullanici WHERE lower(eposta) = ${eposta}`;
      const [k] = mevcut
        ? await tx`UPDATE kimlik.kullanici
                      SET parola_hash = ${ozet}, telefon = ${telefon}, ad = ${ad}, soyad = 'Geliştirme', durum = 'aktif', silindi_at = NULL, guncelleme_at = now()
                    WHERE id = ${mevcut.id} RETURNING id`
        : await tx`INSERT INTO kimlik.kullanici (eposta, telefon, parola_hash, ad, soyad, durum)
                   VALUES (${eposta}, ${telefon}, ${ozet}, ${ad}, 'Geliştirme', 'aktif') RETURNING id`;
      await tx`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES (${k.id}, ${rol})
               ON CONFLICT (kullanici_id, rol_kod) DO UPDATE SET bitis_at = NULL`;
      await tx`UPDATE kimlik.oturum SET iptal_at = now() WHERE kullanici_id = ${k.id} AND iptal_at IS NULL`;
    }
  });
  envYaz(process.env.GELISTIRME_ENV_DOSYASI ?? ENV_LOCAL, ANAHTAR, parola);
  console.log(`${ROLLER.length} gelistirme kullanicisi hazir (<rol_kod>@gelistirme.test). Parola: .env.local ${ANAHTAR}.`);
} catch (e) {
  // Baglanti adresi sizmasin: yalniz hata kodu ve mesaji; mesajda adres gecerse maskelenir.
  dur(`${e.code ?? ''} ${String(e.message).split(url).join('<url>')}`);
} finally {
  await sql.end({ timeout: 5 });
}
