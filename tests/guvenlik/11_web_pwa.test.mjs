// Web: service worker gercek derleme ciktisi uzerinde, vekil ayrimi, guvenlik onayi (gercek bilesen + jsdom), mavi ton taramasi.
// API gerektirmez. Kabul olcutleri: web ve mobil icin ayri asagida, gorunum farki e2e'de lider tarafindan kosuldu.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { pathToFileURL } from 'node:url';
import { KOK, TSX_LOADER } from './yardimci.mjs';

const WEB = path.join(KOK, 'apps', 'web');
let cikti;
const tsx = (betik, argv = []) => spawnSync(process.execPath, ['--no-warnings', '--import', TSX_LOADER, betik, ...argv], { cwd: WEB, encoding: 'utf8', windowsHide: true, timeout: 180000 });

before(() => {
  // Derleme depo disina: apps/web/dist yazilmaz.
  cikti = mkdtempSync(path.join(tmpdir(), 'akademi-qa11-'));
  const r = spawnSync(process.execPath, [path.join(WEB, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--outDir', cikti, '--emptyOutDir', '--logLevel', 'error'], { cwd: WEB, encoding: 'utf8', windowsHide: true, timeout: 180000 });
  assert.equal(r.status, 0, `vite build: ${r.stderr.slice(0, 500)}`);
});
after(() => { if (cikti) rmSync(cikti, { recursive: true, force: true }); });

function swYukle() {
  const kaynak = readFileSync(path.join(cikti, 'sw.js'), 'utf8');
  const dinle = {};
  const koyulan = [];
  const fetchler = [];
  const onbellek = { addAll: async () => {}, match: async () => new Response('kabuk'), put: async (...a) => { koyulan.push(a); }, add: async (...a) => { koyulan.push(a); } };
  const cagir = {
    self: { addEventListener: (a, f) => { dinle[a] = f; }, location: { origin: 'http://uygulama.test' }, clients: { claim: async () => {} }, skipWaiting: () => {} },
    caches: { open: async () => onbellek, keys: async () => [], delete: async () => true, match: async () => undefined },
    fetch: async (i) => { fetchler.push(i); return new Response('ag'); },
    URL, Set, Promise, Response, console,
  };
  vm.createContext(cagir);
  vm.runInContext(kaynak, cagir);
  const olay = (url, { method = 'GET', mode = 'cors' } = {}) => {
    let yanit = null;
    dinle.fetch({ request: { url, method, mode }, respondWith: (p) => { yanit = p; } });
    return yanit;
  };
  return { kaynak, olay, koyulan, fetchler, dinle };
}

const DIS = 'http://uygulama.test';
const API_ISTEKLERI = ['/oturum/ben', '/oturum/giris', '/ayarlar', '/ayarlar/iptal.ucretsiz_sure_saat', '/denetim', '/denetim?limit=50', '/denetim?imlec=abc', '/ice-aktarim/ogrenci/on-izleme', '/randevularim', '/saglik'];

test('SW: gercek derleme ciktisi: cache.put yok, tum liste diskte, API yolu ve harita dosyasi yok', () => {
  const { kaynak } = swYukle();
  assert.doesNotMatch(kaynak, /\.put\(|\.add\(/, 'calisma aninda onbellege yazim');
  const liste = JSON.parse(/const VARLIKLAR = (\[.*?\]);/s.exec(kaynak)[1]);
  assert.ok(liste.includes('/index.html'), 'kabuk listede');
  for (const v of liste) {
    assert.ok(existsSync(path.join(cikti, v)), `eksik: ${v} (addAll tumden basarisiz olur, SW kurulmaz)`);
    assert.doesNotMatch(v, /\.map$|^\/(oturum|ayarlar|denetim|ice-aktarim)(\/|$)|^\/sw\.js$/);
  }
});

test('SW: API ve veri istekleri (fetch) hic yakalanmaz, onbellege girmez', async () => {
  const s = swYukle();
  for (const y of API_ISTEKLERI) {
    assert.equal(s.olay(`${DIS}${y}`), null, `fetch yakalandi: ${y}`);
    assert.equal(s.olay(`${DIS}${y}`, { method: 'HEAD' }), null);
  }
  for (const m of ['POST', 'PUT', 'DELETE', 'PATCH']) assert.equal(s.olay(`${DIS}/ayarlar/x`, { method: m }), null, m);
  assert.equal(s.olay('https://baska.example/ayarlar'), null, 'baska koken');
  assert.equal(s.koyulan.length, 0);
});

test('SW: gezinme once agdan, yaniti saklamaz; ag yoksa yalniz kabuk; liste varligi sorgu ile aldatilamaz', async () => {
  const s = swYukle();
  const y = s.olay(`${DIS}/ayarlar`, { mode: 'navigate' });
  assert.ok(y);
  await y;
  assert.equal(s.fetchler.length, 1, 'ag');
  assert.equal(s.koyulan.length, 0);
  const liste = JSON.parse(/const VARLIKLAR = (\[.*?\]);/s.exec(s.kaynak)[1]);
  const js = liste.find((v) => v.endsWith('.js'));
  assert.ok(s.olay(`${DIS}${js}`), 'statik varlik onbellekten');
  assert.equal(s.olay(`${DIS}${js}?x=1`), null, 'sorgulu');
});

test('SW: index kabugu kisisel veri tasimaz; onbellek adi surumlu', () => {
  const html = readFileSync(path.join(cikti, 'index.html'), 'utf8');
  assert.doesNotMatch(html, /belirtec|parola|gelistirmeKodu|@gelistirme/i);
  assert.match(readFileSync(path.join(cikti, 'sw.js'), 'utf8'), /const SURUM = "[0-9a-f]{16}"/);
});

test('vekil ayrimi: yalniz GET/HEAD + text/html sayfa; JSON, */*, Accept yok, POST/PUT API gider', async () => {
  const betik = path.join(WEB, 'pwa', 'vekil.ts');
  const r = spawnSync(process.execPath, ['--no-warnings', '--import', TSX_LOADER, '--input-type=module', '-e', `
    import { sayfaIstegiMi, API_YOLLARI } from ${JSON.stringify(pathToFileURL(betik).href)};
    const t = (method, accept) => sayfaIstegiMi({ method, headers: accept === undefined ? {} : { accept } });
    console.log(JSON.stringify({ html: t('GET','text/html,application/xhtml+xml'), head: t('HEAD','text/html'), json: t('GET','application/json'), yildiz: t('GET','*/*'), yok: t('GET'),
      postHtml: t('POST','text/html'), putHtml: t('PUT','text/html'), karma: t('GET','application/json, text/html'), yollar: API_YOLLARI }));
  `], { cwd: WEB, encoding: 'utf8', windowsHide: true });
  assert.equal(r.status, 0, r.stderr.slice(0, 300));
  const v = JSON.parse(r.stdout);
  assert.equal(v.html, true);
  assert.equal(v.head, true);
  assert.equal(v.json, false);
  assert.equal(v.yildiz, false);
  assert.equal(v.yok, false);
  assert.equal(v.postHtml, false);
  assert.equal(v.putHtml, false);
  assert.deepEqual([...v.yollar].sort(), ['/ayarlar', '/bildirimlerim', '/branslar', '/cocuklarim', '/denetim', '/ders-bul', '/ders-oturumlari', '/ders-serileri', '/duyurular', '/finans-ayarlari', '/hak-duzeltmeleri', '/iade-taleplerim', '/iadeler', '/ice-aktarim', '/is-listesi', '/kurslar', '/odemeler', '/odemelerim', '/odevlerim', '/ogrenciler', '/ogretmen', '/ogretmenler', '/oturum', '/paketler', '/paketlerim', '/personel', '/randevular', '/randevularim', '/rapor', '/satislar', '/veliler', '/yasal-metinler']);
});

test('B-34: uretim ters vekili Accept ayrimini yapmali: dagitim yapilandirmasi depoda olmali', () => {
  const dolas = (d) => (existsSync(d) ? readdirSync(d).flatMap((a) => (a === 'node_modules' || a === '.git' || a === 'arsiv' ? [] : statSync(path.join(d, a)).isDirectory() ? dolas(path.join(d, a)) : [path.join(d, a)])) : []);
  const adaylar = [...dolas(path.join(KOK, 'deploy')), ...dolas(path.join(KOK, 'ops')), ...dolas(path.join(KOK, 'infra')), ...dolas(path.join(KOK, 'scripts'))];
  assert.ok(adaylar.some((p) => /nginx|\.conf$/i.test(p) && /proxy_pass/.test(readFileSync(p, 'utf8'))), 'proxy_pass tanimi yok');
});

test('guvenlik onayi (gercek bilesen, jsdom): parola gonderimde DOMdan silinir, kapaninca yok; odak tuzagi 12 Tabda kacmaz; mesgulken Escape kapatabilir mi', () => {
  const r = tsx(path.join(KOK, 'tests', 'guvenlik', '11_web_fikstur.tsx'));
  assert.equal(r.status, 0, r.stderr.slice(0, 800));
  const f = JSON.parse(r.stdout.trim().split('\n').at(-1));
  assert.equal(f.ilkOdakSifrede, true);
  assert.equal(f.inputAdi, null);
  assert.equal(f.autocomplete, 'current-password');
  assert.equal(f.odakTuzagiKacak, 0);
  assert.equal(f.gonderilenDogru, true);
  assert.equal(f.gonderimdeDegerBos, true);
  assert.equal(f.gonderimdeDomda, false);
  assert.equal(f.rettenSonraDomda, false);
  assert.equal(f.rettenSonraDeger, '');
  assert.equal(f.kapaninciDomda, false);
});

test('B-35: parola yazilirken DOM value ozniteligine yansimamali', () => {
  const r = tsx(path.join(KOK, 'tests', 'guvenlik', '11_web_fikstur.tsx'));
  const f = JSON.parse(r.stdout.trim().split('\n').at(-1));
  assert.equal(f.yazilirkenOznitelikte, false, 'value ozniteligi');
  assert.equal(f.yazilirkenOuterHtmlde, false, 'outerHTML');
});

test('mavi ton: web kaynak, ikon ve manifestte mavi/indigo/turkuaz renk yok', () => {
  const dolas = (d) => readdirSync(d).flatMap((a) => (statSync(path.join(d, a)).isDirectory() ? dolas(path.join(d, a)) : [path.join(d, a)]));
  const dosyalar = [...dolas(path.join(WEB, 'src')), ...dolas(path.join(WEB, 'public')), path.join(WEB, 'index.html')]
    .filter((p) => /\.(css|tsx?|svg|webmanifest|html)$/.test(p) && !/\.test\./.test(p));
  const ton = (h) => {
    const n = h.length <= 4 ? h.slice(1).split('').map((c) => parseInt(c + c, 16)) : [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const [r, g, b] = n.map((x) => x / 255);
    const mx = Math.max(r, g, b); const mn = Math.min(r, g, b); const d = mx - mn;
    if (d === 0) return { h: 0, s: 0 };
    const l = (mx + mn) / 2;
    const s = d / (1 - Math.abs(2 * l - 1));
    let x = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    x *= 60; if (x < 0) x += 360;
    return { h: x, s };
  };
  const ihlal = [];
  for (const p of dosyalar) {
    const metin = readFileSync(p, 'utf8');
    for (const m of metin.matchAll(/#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g)) {
      const { h, s } = ton(m[0]);
      if (h >= 170 && h <= 265 && s > 0.08) ihlal.push(`${path.relative(WEB, p)} ${m[0]}`);
    }
    if (/\b(blue|indigo|teal|turquoise|cyan|navy|aqua)\b/i.test(metin.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ''))) ihlal.push(`${path.relative(WEB, p)} renk adi`);
  }
  assert.deepEqual(ihlal, []);
});

test('tarayici varsayilan mavileri: baglanti, odak, secim, accent bastirilmis', () => {
  const css = readFileSync(path.join(WEB, 'src', 'styles', 'global.css'), 'utf8');
  assert.match(css, /accent-color/);
  assert.match(css, /::selection/);
  assert.match(css, /tap-highlight/);
  assert.match(css, /:focus-visible/);
  // Tum <a>/<NavLink> sinif tasir (Kabuk, menu); ciplak a kurali yok: yeni bir ciplak baglanti tarayici mavisi alir (rapor Dusuk).
  const kabuk = readFileSync(path.join(WEB, 'src', 'styles', 'kabuk.css'), 'utf8');
  for (const sinif of ['menu-baglanti', 'sekme', 'mobil-menu-satir']) assert.match(kabuk, new RegExp(`\\.${sinif}[^{]*\\{[^}]*color:`), sinif);
  assert.match(css, /\.atla:focus[^{]*\{[^}]*color:/);
});
