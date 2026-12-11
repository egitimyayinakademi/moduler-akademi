#!/usr/bin/env node
// Test veritabanini sifirlar: down (hepsi) -> up -> db/grants/akademi_app.sql. K-D6 / L-6: yalniz TEST verisi.
// Kullanim: node scripts/test-db-sifirla.mjs akademi_test      (veya akademi_test_qa)
// akademi_dev ve baska ad REDDEDILIR. Baglanti .env.local icindeki DATABASE_MIGRATE_URL'den kurulur (yalniz veritabani adi degistirilir);
// adres/parola ekrana yazilmaz.
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const IZINLI = ['akademi_test', 'akademi_test_qa'];
const hedef = process.argv[2];
if (!IZINLI.includes(hedef)) {
  console.error(`Reddedildi: yalniz ${IZINLI.join(' veya ')} sifirlanabilir (verilen: ${hedef ?? 'yok'}).`);
  process.exit(2);
}
const ham = readFileSync(path.join(KOK, '.env.local'), 'utf8').replace(/^\uFEFF/, '');
const m = /^\s*DATABASE_MIGRATE_URL\s*=\s*(.*?)\s*$/m.exec(ham);
if (!m) { console.error('DATABASE_MIGRATE_URL .env.local icinde yok'); process.exit(2); }
const u = new URL(m[1].replace(/^"(.*)"$/, '$1'));
u.pathname = '/' + hedef;
const url = u.toString();
const calistir = (...args) => {
  const r = spawnSync(process.execPath, [path.join(KOK, 'scripts', 'migrate.mjs'), ...args], { cwd: KOK, env: { ...process.env, DATABASE_URL: url }, encoding: 'utf8' });
  return r;
};
const calistirZorunlu = (...args) => {
  const r = spawnSync(process.execPath, [path.join(KOK, 'scripts', 'migrate.mjs'), ...args], { cwd: KOK, env: { ...process.env, DATABASE_URL: url }, encoding: 'utf8' });
  if (r.status !== 0) { console.error(`migrate ${args.join(' ')} basarisiz:\n${String(r.stderr + r.stdout).split(url).join('<url>')}`); process.exit(1); }
};
// 0014 down, zincirli hak satiri varsa eski tekil indeksi kuramaz ve hatayla durur (veri korunur). Test veritabaninda sert sifirlama: DROP SCHEMA CASCADE.
const once = calistir('down', '--to', '0000', '--yes');
const sql0 = postgres(url, { max: 1, onnotice: () => {} });
if (once.status !== 0) {
  console.log('down durdu (zincirli hak satiri beklenir); sert sifirlama: DROP SCHEMA ... CASCADE');
  try { await sql0.unsafe('DROP SCHEMA IF EXISTS bildirim, ders, paket, sistem, kisi, kimlik CASCADE; DROP EXTENSION IF EXISTS btree_gist; DROP TABLE IF EXISTS public.sema_gecmisi;'); } finally { await sql0.end(); }
} else { await sql0.end(); }
calistirZorunlu('up');
const sql = postgres(url, { max: 1, onnotice: () => {} });
try { await sql.unsafe(readFileSync(path.join(KOK, 'db', 'grants', 'akademi_app.sql'), 'utf8')); } finally { await sql.end(); }
console.log(`${hedef} sifirlandi: down -> up -> grants.`);
