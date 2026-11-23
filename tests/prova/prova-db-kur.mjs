#!/usr/bin/env node
// Canlı sunucudaki durumun (migrasyon 0001-0015 + grants) yerel provası için TEK KULLANIMLIK veritabanı `akademi_prova` kurar.
// Kullanım: node tests/prova/prova-db-kur.mjs [kur|sil]
// Yalnız `akademi_prova` adı kabul edilir; test/dev/prod veritabanlarına dokunmaz. Adres ve parola ekrana yazılmaz.
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const AD = 'akademi_prova';
const komut = process.argv[2] ?? 'kur';
const ham = readFileSync(path.join(KOK, '.env.local'), 'utf8').replace(/^﻿/, '');
const al = (k) => { const m = new RegExp(`^\\s*${k}\\s*=\\s*(.*?)\\s*$`, 'm').exec(ham); return m ? m[1].replace(/^"(.*)"$/, '$1') : null; };
const migUrl = new URL(al('DATABASE_MIGRATE_URL'));
const sup = new URL(migUrl.toString());
sup.username = 'postgres'; sup.password = al('POSTGRES_SUPERUSER_PASSWORD'); sup.pathname = '/postgres';
const sql = postgres(sup.toString(), { max: 1, onnotice: () => {} });
try {
  await sql.unsafe(`DROP DATABASE IF EXISTS ${AD}`);
  if (komut === 'sil') { console.log(`${AD} silindi.`); process.exit(0); }
  const [{ sahip }] = await sql`SELECT current_user AS sahip`; void sahip;
  await sql.unsafe(`CREATE DATABASE ${AD} OWNER ${decodeURIComponent(migUrl.username)}`);
  console.log(`${AD} olusturuldu.`);
} finally { await sql.end(); }

const url = new URL(migUrl.toString()); url.pathname = '/' + AD;
const env = { ...process.env, DATABASE_URL: url.toString() };
const mig = (...a) => spawnSync(process.execPath, [path.join(KOK, 'scripts', 'migrate.mjs'), ...a], { cwd: KOK, env, encoding: 'utf8' });
let r = mig('up', '--to', '0015');
console.log((r.stdout ?? '').split('\n').slice(-4).join('\n'), r.status === 0 ? '' : (r.stderr ?? '').slice(0, 500));
if (r.status !== 0) process.exit(1);
// Grants: canlıda 0015 sonrası `akademi_app.sql` verilmişti (bu daldaki dosya 0020'ye göredir; prova sonrası yeniden verilir).
const s2 = postgres(url.toString(), { max: 1, onnotice: () => {} });
try { await s2.unsafe(readFileSync(path.join(KOK, 'db', 'grants', 'akademi_app.sql'), 'utf8')); console.log('grants verildi'); }
catch (e) { console.log('grants (0015 durumunda kismi hata beklenir):', String(e.message).slice(0, 160)); }
finally { await s2.end(); }
