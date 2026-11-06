// Gercek tarayici (kurulu Edge) + gercek vite vekili + gercek API + akademi_test_qa. Sahte uc YOK.
// ekranlar-sahte.spec'in taklit ettigi akislarin gercek sozlesmeyle calistigini WEB ve MOBIL icin ayri dogrular.
// Kabul olcutleri:
//  WEB  (1280x800): sol menu, gruplu form + yan panel, ortada pencere; ayar kaydi gercek reauth ile; denetim tablo.
//  MOBIL (375x812, dokunmatik): alt gezinme, satir -> alt sayfa, tablo yok; ayni is ayni sonuc; denetim gun gruplu liste + filtre alt sayfasi.
//  Ikisi: yanlis sifre reddedilir ve DOM'da kalmaz; denetim satiri yazilir; yenileme JSON gostermez; mavi ton yok (acik ve koyu tema).
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { IPTAL, Kosum11 } from './11_yardimci.mjs';
import { KOK, ORTAK_PAROLA, PORT, uyu } from './yardimci.mjs';

const WEB_DIZIN = path.join(KOK, 'apps', 'web');
const gerek = createRequire(path.join(WEB_DIZIN, 'package.json'));
const { chromium, expect } = gerek('@playwright/test');
const WEB_PORT = 5299;
const WEB_KOK = `http://127.0.0.1:${WEB_PORT}`;
const KANAL = process.env.E2E_KANAL ?? 'msedge';

const k = new Kosum11();
let vite; let tarayici;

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
  tarayici = await chromium.launch({ channel: KANAL, headless: true });
}, { timeout: 120000 });

after(async () => {
  await tarayici?.close();
  if (vite) { vite.kill(); await uyu(300); }
  await k.ayarSifirla();
  await k.durdur();
});
beforeEach(async () => { await k.sinirlariSifirla(); await k.ayarSifirla(); });

const BAGLAM = {
  web: { viewport: { width: 1280, height: 800 }, locale: 'tr-TR', timezoneId: 'Europe/Istanbul' },
  mobil: { viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'tr-TR', timezoneId: 'Europe/Istanbul' },
};

async function sayfaAc(tur, u, ek = {}) {
  const baglam = await tarayici.newContext({ baseURL: WEB_KOK, ...BAGLAM[tur], ...ek });
  const page = await baglam.newPage();
  await page.goto('/');
  await page.getByLabel('E-posta').fill(u.eposta);
  await page.getByLabel('Şifre', { exact: true }).fill(u.parola);
  const imlec = k.s.cikti.length;
  await page.getByRole('button', { name: 'Devam et' }).click();
  await expect(page.getByRole('heading', { name: 'Kodu girin' })).toBeVisible();
  await page.getByLabel('Doğrulama kodu').fill(await k.kodOku(u.id, imlec));
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page.getByRole('navigation').first()).toBeVisible();
  return { baglam, page };
}

const guvenlikAdimi = async (page, tap) => {
  const g = page.getByRole('dialog', { name: 'Güvenlik onayı' });
  const alan = g.getByLabel('Şifre');
  const onay = g.getByRole('button', { name: 'Onayla ve devam et' });
  const bas = (l) => (tap ? l.tap() : l.click());
  await expect(g).toBeVisible();
  await expect(alan).toBeFocused();
  await alan.fill('qa-yanlis-parola');
  await bas(onay);
  await expect(g.getByRole('alert')).toBeVisible();
  await expect(alan).toHaveValue('');
  const domda = await page.evaluate(() => document.documentElement.outerHTML.includes('qa-yanlis-parola'));
  assert.equal(domda, false, 'yanlis sifre DOM da kaldi');
  await alan.fill(ORTAK_PAROLA);
  await bas(onay);
};

for (const tur of ['web', 'mobil']) {
  test(`${tur}: ayar degisikligi gercek API ve gercek yeniden dogrulama ile; yanlis sifre reddi; denetim; yenileme`, { timeout: 90000 }, async () => {
    const u = await k.kullaniciEkle({ roller: ['yonetici'] });
    const { baglam, page } = await sayfaAc(tur, u);
    try {
      await page.goto('/ayarlar');
      if (tur === 'web') {
        await expect(page.getByRole('table')).toHaveCount(0);
        const panel = page.getByRole('complementary', { name: 'Değişiklik özeti' });
        await page.getByLabel('Ücretsiz iptal süresi (saat)').fill('12');
        await expect(panel).toContainText('6 saat → 12 saat');
        await panel.getByRole('button', { name: 'Değişiklikleri kaydet' }).click();
        const onay = page.getByRole('dialog', { name: 'Değişiklikleri onayla' });
        await onay.getByLabel('Gerekçe').fill('Gercek tarayici web');
        await onay.getByRole('button', { name: 'Ayarı kaydet' }).click();
        await guvenlikAdimi(page, false);
      } else {
        await expect(page.getByRole('complementary')).toHaveCount(0);
        await page.getByRole('button', { name: /Ücretsiz iptal süresi/ }).tap();
        const sayfa = page.getByRole('dialog', { name: 'Ücretsiz iptal süresi' });
        await sayfa.getByLabel('Yeni değer (saat)').fill('12');
        await sayfa.getByRole('button', { name: 'Devam et' }).tap();
        const onay = page.getByRole('dialog', { name: 'Değişikliği onayla' });
        await onay.getByLabel('Gerekçe').fill('Gercek tarayici mobil');
        await onay.getByRole('button', { name: 'Ayarı kaydet' }).tap();
        await guvenlikAdimi(page, true);
      }
      await expect(page.getByRole('status')).toContainText('Ayar kaydedildi');
      const d = (await k.ayarDurumu())[IPTAL];
      assert.equal(d.deger, 12);
      assert.equal(d.surum, 2);
      const [den] = await k.m`SELECT gerekce FROM sistem.denetim_kaydi WHERE aktor_id = ${u.id} AND eylem = 'ayar.guncellendi'`;
      assert.match(den.gerekce, /Gercek tarayici/);

      await page.reload();
      await expect(page.getByRole('heading', { name: 'Ayarlar' })).toBeVisible();
      assert.ok(!(await page.locator('body').innerText()).includes('"ayarlar"'), 'yenilemede ham JSON');
    } finally { await baglam.close(); }
  });

  test(`${tur}: baskasi degistirdiyse 409 CAKISMA gercek akista gorunur, deger ezilmez`, { timeout: 90000 }, async () => {
    const u = await k.kullaniciEkle({ roller: ['yonetici'] });
    const { baglam, page } = await sayfaAc(tur, u);
    try {
      await page.goto('/ayarlar');
      const tap = tur === 'mobil';
      const bas = (l) => (tap ? l.tap() : l.click());
      if (tap) {
        await bas(page.getByRole('button', { name: /Ücretsiz iptal süresi/ }));
        const sayfa = page.getByRole('dialog', { name: 'Ücretsiz iptal süresi' });
        await sayfa.getByLabel('Yeni değer (saat)').fill('12');
        await bas(sayfa.getByRole('button', { name: 'Devam et' }));
      } else {
        await page.getByLabel('Ücretsiz iptal süresi (saat)').fill('12');
        await bas(page.getByRole('complementary', { name: 'Değişiklik özeti' }).getByRole('button', { name: 'Değişiklikleri kaydet' }));
      }
      await k.m`UPDATE sistem.ayar SET deger = '9', surum = 5 WHERE anahtar = ${IPTAL}`;
      const onay = page.getByRole('dialog', { name: tap ? 'Değişikliği onayla' : 'Değişiklikleri onayla' });
      await onay.getByLabel('Gerekçe').fill('QA cakisma');
      await bas(onay.getByRole('button', { name: 'Ayarı kaydet' }));
      await guvenlikAdimi(page, tap);
      await expect(page.getByRole('alert').first()).toContainText('başka biri tarafından değiştirildi');
      const d = (await k.ayarDurumu())[IPTAL];
      assert.equal(d.deger, 9);
      assert.equal(d.surum, 5);
    } finally { await baglam.close(); }
  });

  test(`${tur}: denetim ekrani gercek API ile (izin yalniz test rolu): satirlar, filtre, tarih, kimlik yok`, { timeout: 90000 }, async () => {
    const rol = await k.testRolu('denetim.oku');
    const u = await k.kullaniciEkle({ roller: [rol] });
    const y = await k.personel(['yonetici']);
    await k.dogrula(y);
    assert.equal((await k.put(y, IPTAL, { deger: 7, surum: 1, gerekce: 'QA gizli gerekce metni' })).durum, 200);
    const { baglam, page } = await sayfaAc(tur, u);
    try {
      await page.goto('/denetim');
      const govde = page.locator('main, #icerik, body').first();
      await expect(govde).toContainText('Ayar değiştirildi');
      await expect(govde).toContainText('Ücretsiz iptal süresi: 6 → 7 saat');
      const metin = await page.locator('body').innerText();
      assert.ok(!metin.includes('QA gizli gerekce'), 'gerekce ekranda');
      assert.ok(!metin.includes('ayar.guncellendi'), 'ham kod ekranda');
      if (tur === 'web') {
        await expect(page.getByRole('table')).toBeVisible();
        await page.getByLabel('İşlem').selectOption('ayar.guncellendi');
        const b = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
        await page.getByLabel('Başlangıç').fill(b);
        await page.getByRole('button', { name: 'Uygula' }).click();
        await expect(page.getByRole('table')).not.toContainText('Giriş yapıldı');
        await expect(page.getByRole('table')).toContainText('Ayar değiştirildi');
      } else {
        await expect(page.getByRole('table')).toHaveCount(0);
        await page.getByRole('button', { name: 'Filtre', exact: true }).tap();
        const s = page.getByRole('dialog', { name: 'Filtreler' });
        await s.getByLabel('İşlem').selectOption('ayar.guncellendi');
        await s.getByRole('button', { name: 'Filtreleri uygula' }).tap();
        await expect(page.getByRole('dialog')).toHaveCount(0);
        await expect(page.locator('body')).toContainText('Ayar değiştirildi');
        await expect(page.locator('body')).not.toContainText('Giriş yapıldı');
      }
    } finally {
      await baglam.close();
      await k.m`UPDATE kimlik.kullanici_rol SET bitis_at = now() WHERE kullanici_id = ${u.id}`;
      await k.rolSil(rol);
    }
  });

  for (const tema of ['light', 'dark']) {
    test(`${tur} ${tema}: islenmis ekranda mavi/turkuaz hesaplanmis renk yok (ayarlar, denetim)`, { timeout: 90000 }, async () => {
      const rol = await k.testRolu('denetim.oku');
      const u = await k.kullaniciEkle({ roller: ['super_yonetici', rol] });
      const { baglam, page } = await sayfaAc(tur, u, { colorScheme: tema });
      const tara = () => page.evaluate(() => {
        const mavi = (c) => {
          const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/.exec(c);
          if (!m || m[4] === '0') return false;
          const [r, g, b] = [m[1], m[2], m[3]].map((x) => Number(x) / 255);
          const mx = Math.max(r, g, b); const mn = Math.min(r, g, b); const d = mx - mn;
          if (d < 0.06) return false;
          let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
          h *= 60; if (h < 0) h += 360;
          return h >= 170 && h <= 265;
        };
        const bulunan = new Set();
        for (const e of document.querySelectorAll('body, body *')) {
          // Ekran disindaki atlama baglantisi gorunmez; odaklaninca ayrica taranir.
          const kutu = e.getBoundingClientRect();
          if (kutu.right < 0 || kutu.bottom < 0) continue;
          const s = getComputedStyle(e);
          for (const a of ['color', 'backgroundColor', 'borderTopColor', 'borderBottomColor', 'outlineColor', 'accentColor', 'caretColor', 'fill', 'stroke']) {
            if (mavi(s[a])) bulunan.add(`${e.tagName}.${(e.className?.baseVal ?? e.className ?? '').toString().slice(0, 30)} ${a} ${s[a]}`);
          }
        }
        return [...bulunan];
      });
      try {
        await page.goto('/ayarlar');
        await expect(page.getByRole('heading', { name: 'Ayarlar' })).toBeVisible();
        assert.deepEqual(await tara(), [], 'ayarlar');
        if (tur === 'web') {
          await page.keyboard.press('Tab');
          await expect(page.locator('.atla')).toBeFocused();
          assert.deepEqual(await tara(), [], 'odakli atlama baglantisi');
        }
        await page.goto('/denetim');
        await expect(page.locator('body')).toContainText('Giriş yapıldı');
        assert.deepEqual(await tara(), [], 'denetim');
      } finally {
        await baglam.close();
        await k.m`UPDATE kimlik.kullanici_rol SET bitis_at = now() WHERE kullanici_id = ${u.id} AND rol_kod = ${rol}`;
        await k.rolSil(rol);
      }
    });
  }

  test(`B-35 (${tur}): giris formunda parola yazilirken value ozniteliginde ve HTML'de gorunmemeli`, { timeout: 90000 }, async () => {
    const baglam = await tarayici.newContext({ baseURL: WEB_KOK, ...BAGLAM[tur] });
    const page = await baglam.newPage();
    try {
      await page.goto('/');
      const alan = page.getByLabel('Şifre', { exact: true });
      await alan.fill('qa-oznitelik-denemesi');
      await expect(alan).toHaveValue('qa-oznitelik-denemesi');
      assert.equal(await alan.getAttribute('value'), null, 'value ozniteliginde parola');
      assert.equal(await page.evaluate(() => document.documentElement.outerHTML.includes('qa-oznitelik-denemesi')), false, 'HTML de parola');
    } finally { await baglam.close(); }
  });

  test(`B-35 (${tur}): guvenlik onayinda parola yazilirken gercek tarayicida value ozniteliginde gorunmemeli`, { timeout: 90000 }, async () => {
    const u = await k.kullaniciEkle({ roller: ['yonetici'] });
    const { baglam, page } = await sayfaAc(tur, u);
    try {
      await page.goto('/ayarlar');
      const tap = tur === 'mobil';
      const bas = (l) => (tap ? l.tap() : l.click());
      if (tap) {
        await bas(page.getByRole('button', { name: /Ücretsiz iptal süresi/ }));
        const sayfa = page.getByRole('dialog', { name: 'Ücretsiz iptal süresi' });
        await sayfa.getByLabel('Yeni değer (saat)').fill('12');
        await bas(sayfa.getByRole('button', { name: 'Devam et' }));
      } else {
        await page.getByLabel('Ücretsiz iptal süresi (saat)').fill('12');
        await bas(page.getByRole('complementary', { name: 'Değişiklik özeti' }).getByRole('button', { name: 'Değişiklikleri kaydet' }));
      }
      const onay = page.getByRole('dialog', { name: tap ? 'Değişikliği onayla' : 'Değişiklikleri onayla' });
      await onay.getByLabel('Gerekçe').fill('QA oznitelik');
      await bas(onay.getByRole('button', { name: 'Ayarı kaydet' }));
      const alan = page.getByRole('dialog', { name: 'Güvenlik onayı' }).getByLabel('Şifre');
      await alan.fill('qa-oznitelik-denemesi');
      assert.equal(await alan.getAttribute('value'), null, 'value ozniteliginde parola');
    } finally { await baglam.close(); }
  });
}
