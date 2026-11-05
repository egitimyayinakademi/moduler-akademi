// Uretim acilisi (NODE_ENV) ve gelistirme kullanici betiginin korumalari.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { Kosum, KOK, ADRES, PORT, SERVER_TS, acilisBekle, surecBaslat, temizOrtam, rastgele } from './yardimci.mjs';
import { appUrl } from '../pg/yardimci.mjs';

// Kosum yalniz advisory lock ve DB icin; sunucu her testte ayrica baslatilir.
const k = new Kosum();
before(async () => { await k.baslat(); await k.sunucuKapat(); });
after(() => k.durdur());

const IZLE = pathToFileURL(path.resolve(KOK, 'tests', 'guvenlik', 'loadenv-izle.mjs')).href;
const BETIK = path.join(KOK, 'scripts', 'gelistirme-kullanicilari.mjs');

async function sunucu(nodeEnv) {
  const ortam = temizOrtam({ DATABASE_URL: appUrl(), PORT: String(PORT), HOST: '127.0.0.1', ...(nodeEnv === undefined ? {} : { NODE_ENV: nodeEnv }) });
  const s = surecBaslat(SERVER_TS, ortam, ['--import', IZLE]);
  const acildi = await acilisBekle(s, 12000);
  const sonuc = { acildi, s };
  return sonuc;
}
async function kapat(s) { if (s.kod === undefined) { s.c.kill(); await s.bitti; } }

for (const deger of ['production', 'PRODUCTION', ' Production ']) {
  test(`NODE_ENV="${deger}": API acilmaz, .env.local okunmaz, cikti adres/sir icermez`, async () => {
    const { acildi, s } = await sunucu(deger);
    await kapat(s);
    assert.equal(acildi, false);
    assert.notEqual(s.kod, 0);
    const c = s.cikti + s.hata;
    assert.ok(!c.includes('QA_LOADENV_CAGRILDI'), '.env.local okundu');
    assert.ok(c.includes('Üretimde geliştirme kod göndericisi'), 'acik hata iletisi');
    assert.ok(!c.includes(appUrl()) && !/postgres(ql)?:\/\//.test(c), 'adres sizdi');
  });
}

test('gelistirmede .env.local okunur (izleyici gercekten calisiyor kaniti)', async () => {
  const { acildi, s } = await sunucu('development');
  await kapat(s);
  assert.equal(acildi, true);
  assert.ok(s.cikti.includes('QA_LOADENV_CAGRILDI'));
});

test('BULGU: NODE_ENV tanimsizken gelistirme gondericisi acilmamali (fail-closed)', async () => {
  const { acildi, s } = await sunucu(undefined);
  await kapat(s);
  assert.equal(acildi, false);
});

for (const deger of ['prod', 'staging', 'productıon']) {
  test(`BULGU: NODE_ENV="${deger}" gelistirme kabul edilmemeli`, async () => {
    const { acildi, s } = await sunucu(deger);
    await kapat(s);
    assert.equal(acildi, false);
  });
}

test('uretim dali (sahte gercek saglayici): Secure cerez, HSTS; gelistirme gondericisi reddedilir', async () => {
  const ku = new Kosum();
  ku.m = k.m;
  await ku.sunucuAc({ qa: true, ortam: { QA_URETIM: '1' } });
  try {
    await k.m`TRUNCATE kimlik.giris_siniri`;
    const u = await k.kullaniciEkle();
    const s = await ku.girisYap(u);
    assert.match(s.yanit.cerezler[0], /; Secure/);
    assert.match(s.yanit.baslik.get('strict-transport-security') ?? '', /max-age=/);
    const c = await ku.cag('/oturum/cikis', { yontem: 'POST', cerez: s.cerez, baslik: { 'x-istemci': 'web' } });
    assert.match(c.cerezler[0], /; Secure/);
  } finally { await ku.sunucuKapat(); }
});

const betikCalistir = (ortam) => spawnSync(process.execPath, ['--no-warnings', BETIK], { cwd: KOK, env: temizOrtam(ortam), encoding: 'utf8' });
const kullaniciSay = async () => (await k.m`SELECT count(*)::int AS n FROM kimlik.kullanici WHERE eposta LIKE '%@gelistirme.test'`)[0].n;

function hedefUrl(db) {
  const u = new URL(appUrl());
  u.pathname = `/${db}`;
  return u.toString();
}

for (const deger of ['production', ' PRODUCTION ']) {
  test(`betik: NODE_ENV="${deger}" reddeder, DB'ye yazmaz`, async () => {
    const once = await kullaniciSay();
    const r = betikCalistir({ NODE_ENV: deger, DATABASE_URL: appUrl(), GELISTIRME_IZINLI_DB: 'akademi_test_qa' });
    assert.equal(r.status, 1);
    assert.equal(await kullaniciSay(), once);
    assert.ok(!(r.stdout + r.stderr).includes(appUrl()));
  });
}

test('betik: NODE_ENV bos olsa da hedef veritabani akademi_dev degilse reddeder (yalniz NODE_ENVe guvenmiyor)', async () => {
  const once = await kullaniciSay();
  const r = betikCalistir({ DATABASE_URL: appUrl() });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Hedef veritabani beklenenden farkli/);
  assert.equal(await kullaniciSay(), once);
});

test('BULGU: GELISTIRME_IZINLI_DB ad korumasini herhangi bir veritabanina acmamali', async () => {
  // Var olmayan ad + 127.0.0.1: koruma gecilirse baglanti hatasi alinir, hicbir veriye dokunulmaz.
  const db = `akademi_uretim_${rastgele(3)}`;
  const r = betikCalistir({ DATABASE_URL: hedefUrl(db), GELISTIRME_IZINLI_DB: db });
  assert.match(r.stderr, /Hedef veritabani beklenenden farkli/, 'uretim benzeri ad ad korumasina takilmali');
});

test('betik: izinli test modunda parola stdouta basilmaz, dosyaya yazilir, adres sizmaz', async () => {
  const d = mkdtempSync(path.join(os.tmpdir(), 'qa-betik-'));
  const dosya = path.join(d, 'env');
  try {
    const r = betikCalistir({ DATABASE_URL: appUrl(), GELISTIRME_IZINLI_DB: 'akademi_test_qa', GELISTIRME_ENV_DOSYASI: dosya });
    assert.equal(r.status, 0, 'betik calismali');
    assert.ok(existsSync(dosya));
    assert.ok(!(r.stdout + r.stderr).includes(appUrl()));
    assert.ok(!/GELISTIRME_PAROLASI=\S/.test(r.stdout + r.stderr), 'parola ekrana basildi');
    assert.equal(await kullaniciSay() >= 8, true);
  } finally {
    rmSync(d, { recursive: true, force: true });
    assert.ok(ADRES.startsWith('http://127.0.0.1'));
  }
});
