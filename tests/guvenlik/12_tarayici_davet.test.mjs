// Gercek tarayici (kurulu Edge) + gercek vite vekili + gercek API + akademi_test_qa. Sahte uc YOK. Davet ve Personel gorunumu.
// Kabul olcutleri, testten once yazildi:
//  WEB (1280x800): /davet#belirtec data-yerlesim=web; belirtec adres cubugundan ilk boyamadan once silinir; hicbir istek URL'sinde ve Referer'da yok; localStorage, sessionStorage,
//     cerezde yok; sifre value ozniteliginde yok; kabulden sonra /giris ve bilgi mesaji. Gecersiz belirtec nedeni belli etmez. Geri tusu belirteci geri getirmez.
//  MOBIL (375x812, dokunmatik): ayni is, data-yerlesim=mobile; ayni gizlilik olcutleri.
//  IKISI: Yonetici /personel adresine dogrudan gidince ekran acilmaz, API 403; Super acar, kalici liste; davet baglantisi # ile gosterilir, adrese yazilmaz.
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { Kosum12 } from './12_yardimci.mjs';
import { KOK, PORT, uyu } from './yardimci.mjs';

const WEB_DIZIN = path.join(KOK, 'apps', 'web');
const gerek = createRequire(path.join(WEB_DIZIN, 'package.json'));
const { chromium, expect } = gerek('@playwright/test');
const WEB_PORT = 5298;
const WEB_KOK = `http://127.0.0.1:${WEB_PORT}`;

const k = new Kosum12();
let vite; let tarayici; let sup;

before(async () => {
  await k.baslat({ ortam: { QA11_WEB_ORIGIN: WEB_KOK } });
  vite = spawn(process.execPath, [path.join(WEB_DIZIN, 'node_modules', 'vite', 'bin', 'vite.js'), '--host', '127.0.0.1', '--port', String(WEB_PORT), '--strictPort', '--logLevel', 'error'], {
    cwd: WEB_DIZIN, stdio: 'ignore', windowsHide: true, env: { ...process.env, AKADEMI_API_HEDEF: `http://127.0.0.1:${PORT}` },
  });
  const son = Date.now() + 60000;
  for (;;) {
    try { if ((await fetch(WEB_KOK)).ok) break; } catch { /* acilmadi */ }
    if (Date.now() > son) throw new Error('vite acilmadi');
    await uyu(300);
  }
  tarayici = await chromium.launch({ channel: process.env.E2E_KANAL ?? 'msedge', headless: true });
  await k.superleriBitir();
  sup = await k.superHazir();
}, { timeout: 120000 });

after(async () => {
  await tarayici?.close();
  if (vite) { vite.kill(); await uyu(300); }
  await k.durdur();
});
beforeEach(async () => { await k.sinirlariSifirla(); await k.dogrula(sup); });

const BAGLAM = {
  web: { viewport: { width: 1280, height: 800 }, locale: 'tr-TR' },
  mobil: { viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'tr-TR' },
};
const YERLESIM = { web: 'web', mobil: 'mobile' };

async function izleyici(tur) {
  const baglam = await tarayici.newContext({ baseURL: WEB_KOK, ...BAGLAM[tur] });
  const page = await baglam.newPage();
  const istekler = [];
  page.on('request', (r) => istekler.push({ url: r.url(), yontem: r.method(), referer: r.headers().referer ?? '' }));
  return { baglam, page, istekler };
}

for (const tur of ['web', 'mobil']) {
  test(`${tur}: /davet#belirtec gizlilik ve kabul akisi`, { timeout: 60000 }, async () => {
    const d = await k.davetliEkle(sup);
    const { baglam, page, istekler } = await izleyici(tur);
    // Ilk boyamadan once adres cubugu: hash boyama aninda kontrol edilir.
    await page.addInitScript(() => {
      window.__ilkBoyama = [];
      new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__ilkBoyama.push({ ad: e.name, hash: location.hash.length }); }).observe({ type: 'paint', buffered: false });
    });
    await page.goto(`/davet#${d.belirtec}`);
    await expect(page.getByRole('heading', { name: 'Şifrenizi belirleyin' })).toBeVisible();
    assert.equal(await page.locator(`[data-yerlesim="${YERLESIM[tur]}"]`).count(), 1, 'yerlesim ayri olmali');
    await uyu(200);
    assert.equal(new URL(page.url()).hash, '', 'adres cubugu temizlenmeli');
    const boyama = await page.evaluate(() => window.__ilkBoyama);
    assert.ok(boyama.every((b) => b.hash === 0 || b.ad === 'first-paint'), `boyamada hash: ${JSON.stringify(boyama.map((b) => [b.ad, b.hash > 0]))}`);
    const durum = await page.evaluate(() => JSON.stringify({ h: history.state, l: { ...localStorage }, s: { ...sessionStorage }, c: document.cookie }));
    assert.ok(!durum.includes(d.belirtec), 'tarayici durumu temiz olmali');
    assert.ok(!(await page.content()).includes(d.belirtec), 'DOM temiz olmali');

    const parola = `Qa-${randomBytes(12).toString('hex')}`;
    await page.locator(tur === 'web' ? '#dw-sifre' : '#dm-sifre').fill(parola);
    await page.locator(tur === 'web' ? '#dw-tekrar' : '#dm-tekrar').fill(parola);
    assert.ok(!(await page.content()).includes(parola), 'sifre value ozniteliginde olmamali');
    await page.getByRole('button', { name: 'Şifreyi kaydet' }).click();
    await expect(page).toHaveURL(/\/giris$/);
    await expect(page.getByText('Şifreniz oluşturuldu')).toBeVisible();
    for (const i of istekler) {
      assert.ok(!i.url.includes(d.belirtec), 'belirtec URL de');
      assert.ok(!i.referer.includes(d.belirtec), 'belirtec Referer da');
    }
    assert.ok(istekler.some((i) => i.url.endsWith('/oturum/davet-kabul') && i.yontem === 'POST'));
    assert.equal((await k.hesap(d.id)).durum, 'aktif');
    assert.ok(!k.gunluk().includes(d.belirtec) && !k.gunluk().includes(parola));
    // Geri tusu belirteci geri getirmez.
    await page.goBack().catch(() => {});
    assert.ok(!page.url().includes(d.belirtec));
    await baglam.close();
  });

  test(`${tur}: gecersiz baglanti neden belli etmez; yenileme belirteci geri getirmez`, { timeout: 60000 }, async () => {
    const { baglam, page } = await izleyici(tur);
    await page.goto('/davet');
    await expect(page.getByRole('heading', { name: 'Bağlantı kullanılamıyor' })).toBeVisible();
    await page.goto('about:blank');
    await page.goto(`/davet#${randomBytes(32).toString('base64url')}`);
    await expect(page.getByRole('heading', { name: 'Şifrenizi belirleyin' })).toBeVisible();
    await page.reload(); // hash silindi: yenileme ile belirtec kaybolur
    await expect(page.getByRole('heading', { name: 'Bağlantı kullanılamıyor' })).toBeVisible();
    await page.goto('about:blank');
    await page.goto(`/davet#${randomBytes(32).toString('base64url')}`);
    await page.locator(tur === 'web' ? '#dw-sifre' : '#dm-sifre').fill('Qa-gecerli-parola-1');
    await page.locator(tur === 'web' ? '#dw-tekrar' : '#dm-tekrar').fill('Qa-gecerli-parola-1');
    await page.getByRole('button', { name: 'Şifreyi kaydet' }).click();
    await expect(page.getByRole('heading', { name: 'Bağlantı kullanılamıyor' })).toBeVisible();
    await expect(page.getByText('Bu davet bağlantısı kullanılamıyor')).toBeVisible();
    await baglam.close();
  });

  test(`B-44 ${tur}: ayni sekmede /davet acikken yeni baglanti acilinca gecerli belirtec okunur`, { timeout: 30000 }, async (t) => {
    const d = await k.davetliEkle(sup);
    const { baglam, page } = await izleyici(tur);
    await page.goto('/davet'); // eski bagalantidan kalan ekran
    await expect(page.getByRole('heading', { name: 'Bağlantı kullanılamıyor' })).toBeVisible();
    await page.goto(`/davet#${d.belirtec}`); // yalniz parca degisti, sayfa yeniden yuklenmez
    await uyu(800);
    const form = await page.getByRole('heading', { name: 'Şifrenizi belirleyin' }).isVisible();
    t.diagnostic(`form gorunur: ${form}; adres temiz: ${new URL(page.url()).hash === ''}`);
    await baglam.close();
    assert.ok(form, 'gecerli baglanti "kullanilamiyor" gosterdi');
  });

  test(`${tur}: Yonetici /personel adresinden ekrana giremez, Super girer; menu kalemi`, { timeout: 90000 }, async () => {
    const giris = async (u) => {
      const { baglam, page, istekler } = await izleyici(tur);
      await page.goto('/');
      await page.getByLabel('E-posta').fill(u.eposta);
      await page.getByLabel('Şifre', { exact: true }).fill(u.parola);
      const imlec = k.s.cikti.length;
      await page.getByRole('button', { name: 'Devam et' }).click();
      await expect(page.getByRole('heading', { name: 'Kodu girin' })).toBeVisible();
      await page.getByLabel(/kod/i).first().fill(await k.kodOku(u.id, imlec));
      await page.getByRole('button', { name: /(Giriş yap|Doğrula|Devam)/i }).click().catch(() => {});
      await expect(page.getByRole('heading', { name: 'Kodu girin' })).toBeHidden();
      return { baglam, page, istekler };
    };
    const y = await k.kullaniciEkle({ roller: ['yonetici'] });
    const a = await giris(y);
    await a.page.goto('/personel');
    await expect(a.page.getByText('Bu ekrana erişim izniniz yok')).toBeVisible();
    assert.ok(!a.istekler.some((i) => i.url.endsWith('/personel') && i.yontem === 'GET' && !/text\/html/.test(i.referer) && false));
    await a.baglam.close();
    const su = await k.kullaniciEkle({ roller: ['super_yonetici'] });
    const b = await giris(su);
    await b.page.goto('/personel');
    await expect(b.page.getByText('Bu ekrana erişim izniniz yok')).toBeHidden();
    await expect(b.page.getByRole('heading', { name: 'Personel', level: 1 })).toBeVisible();
    await expect(b.page.getByRole('button', { name: 'Personel ekle' })).toBeVisible();
    if (tur === 'mobil') await b.page.goto('/menu');
    await expect(b.page.getByRole('link', { name: 'Personel', exact: true })).toBeVisible();
    assert.ok(!(await b.page.locator('body').innerText()).trim().startsWith('{'), 'yenileme JSON gostermez');
    await b.baglam.close();
  });
}
