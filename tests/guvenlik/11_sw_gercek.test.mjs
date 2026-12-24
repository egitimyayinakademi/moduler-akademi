// Gercek service worker: uretim derlemesi + vite preview (vekil) + gercek tarayici + gercek API. Geliştirme sunucusunda SW yoktur;
// bu yuzden pnpm e2e SW'yi hic calistirmaz, bu dosya calistirir. WEB ve MOBIL ayni SW'yi kullanir, iki baglamda denenir.
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Kosum11 } from './11_yardimci.mjs';
import { KOK, PORT, uyu } from './yardimci.mjs';

const WEB_DIZIN = path.join(KOK, 'apps', 'web');
const gerek = createRequire(path.join(WEB_DIZIN, 'package.json'));
const { chromium, expect } = gerek('@playwright/test');
const WEB_PORT = 5298;
const WEB_KOK = `http://127.0.0.1:${WEB_PORT}`;
const VITE = path.join(WEB_DIZIN, 'node_modules', 'vite', 'bin', 'vite.js');

const k = new Kosum11();
let onizleme; let tarayici; let cikti;

before(async () => {
  cikti = mkdtempSync(path.join(tmpdir(), 'akademi-qa11-sw-'));
  const r = spawnSync(process.execPath, [VITE, 'build', '--outDir', cikti, '--emptyOutDir', '--logLevel', 'error'], { cwd: WEB_DIZIN, encoding: 'utf8', windowsHide: true, timeout: 180000 });
  assert.equal(r.status, 0, r.stderr.slice(0, 400));
  await k.baslat({ ortam: { QA11_WEB_ORIGIN: WEB_KOK } });
  onizleme = spawn(process.execPath, [VITE, 'preview', '--outDir', cikti, '--host', '127.0.0.1', '--port', String(WEB_PORT), '--strictPort', '--logLevel', 'error'], {
    cwd: WEB_DIZIN, stdio: 'ignore', windowsHide: true, env: { ...process.env, AKADEMI_API_HEDEF: `http://127.0.0.1:${PORT}` },
  });
  const son = Date.now() + 60000;
  for (;;) {
    try { if ((await fetch(WEB_KOK, { headers: { accept: 'text/html' } })).ok) break; } catch { /* acilmadi */ }
    if (Date.now() > son) throw new Error('preview acilmadi');
    await uyu(300);
  }
  tarayici = await chromium.launch({ channel: process.env.E2E_KANAL ?? 'msedge', headless: true });
}, { timeout: 240000 });

after(async () => {
  await tarayici?.close();
  if (onizleme) { onizleme.kill(); await uyu(500); }
  await k.durdur();
  if (cikti) rmSync(cikti, { recursive: true, force: true, maxRetries: 3 });
});
beforeEach(() => k.sinirlariSifirla());

const BAGLAM = {
  web: { viewport: { width: 1280, height: 800 }, locale: 'tr-TR' },
  mobil: { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, locale: 'tr-TR' },
};

const onbellekListesi = (page) => page.evaluate(async () => {
  const sonuc = [];
  for (const ad of await caches.keys()) {
    const c = await caches.open(ad);
    for (const i of await c.keys()) sonuc.push(new URL(i.url).pathname + new URL(i.url).search);
  }
  return sonuc;
});

for (const tur of ['web', 'mobil']) {
  test(`${tur}: SW kurulu ve denetimde; giris, /ayarlar, /oturum/ben sonrasi onbellekte yalniz statik varlik; API yaniti SW den gelmez`, { timeout: 120000 }, async () => {
    const u = await k.kullaniciEkle({ roller: ['yonetici'] });
    const baglam = await tarayici.newContext({ baseURL: WEB_KOK, ...BAGLAM[tur] });
    const page = await baglam.newPage();
    try {
      await page.goto('/');
      await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
      await page.reload();
      await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 20000 }).toBe(true);
      await page.getByLabel('E-posta').fill(u.eposta);
      await page.getByLabel('Şifre', { exact: true }).fill(u.parola);
      const imlec = k.s.cikti.length;
      await page.getByRole('button', { name: 'Devam et' }).click();
      await expect(page.getByRole('heading', { name: 'Kodu girin' })).toBeVisible();
      await page.getByLabel('Doğrulama kodu').fill(await k.kodOku(u.id, imlec));
      await page.getByRole('button', { name: 'Giriş yap' }).click();
      await expect(page.getByRole('navigation').first()).toBeVisible();

      // Hedefli uclar uygulama fetch'i ile: SW'den gecmeli ama saklanmamali.
      const yanitlar = [];
      page.on('response', (y) => { if (/\/(ayarlar|oturum)/.test(new URL(y.url()).pathname)) yanitlar.push({ yol: new URL(y.url()).pathname, sw: y.fromServiceWorker() }); });
      await page.goto('/ayarlar');
      await expect(page.getByRole('heading', { name: 'Ayarlar' })).toBeVisible();
      await expect.poll(() => yanitlar.filter((y) => y.yol === '/ayarlar' || y.yol === '/oturum/ben').length).toBeGreaterThanOrEqual(2);
      const veri = yanitlar.filter((y) => y.yol === '/oturum/ben');
      assert.ok(veri.length > 0);
      assert.ok(veri.every((y) => y.sw === false), '/oturum/ben SW den geldi');

      const liste = await onbellekListesi(page);
      assert.ok(liste.length > 0, 'statik onbellek bos');
      assert.deepEqual(liste.filter((y) => /^\/(oturum|ayarlar|denetim|ice-aktarim)(\/|\?|$)/.test(y)), []);
      assert.ok(liste.every((y) => /\.(js|css|html|svg|png|webmanifest|woff2)$/.test(y)), `statik disi: ${liste.join()}`);

      // Cevrimdisi: kabuk acilir, kisisel veri/ayar degeri gorunmez, oturum varmis gibi veri gosterilmez.
      await baglam.setOffline(true);
      await page.reload().catch(() => {});
      await expect(page.locator('body')).not.toContainText(u.eposta);
      await expect(page.locator('body')).not.toContainText('Ücretsiz iptal süresi');
      assert.equal(await page.evaluate(() => fetch('/oturum/ben', { headers: { accept: 'application/json' } }).then(() => 'geldi', () => 'ag-hatasi')), 'ag-hatasi', 'cevrimdisi API yaniti onbellekten geldi');
      await baglam.setOffline(false);
    } finally { await baglam.close(); }
  });
}
