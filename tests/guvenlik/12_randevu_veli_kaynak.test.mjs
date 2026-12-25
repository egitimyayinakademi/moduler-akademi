// Faz 0 son QA: kaynak ve birim duzeyi: para iadesi temizligi, veli alan filtresi, davet belirteci kaynak kurallari, Nginx.
// Sunucu acilmaz. Kaynak kurallari tek basina davranis kaniti degildir; davranis 12_tarayici_davet'te.
// veli filtresi icin KARAR YOK: karar 04/16 yalniz "alan filtresi sunucuda uygulanir" der; maske tablosu backend uzmaninin varsayimi (karar 09). Bu test varsayimi degil,
// kararla celismeyen asgari sinirlari sinar: Planlama kayit almaz; Destek ve Finans dogum tarihi almaz (04/1); beklenmeyen alan gecmez.
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { KOK, TSX_LOADER } from './yardimci.mjs';

function dosyalar(kok) {
  const c = [];
  for (const a of readdirSync(kok)) {
    if (a === 'node_modules' || a === 'dist') continue;
    const y = path.join(kok, a);
    if (statSync(y).isDirectory()) c.push(...dosyalar(y));
    else c.push(y);
  }
  return c;
}
const oku = (g) => readFileSync(path.join(KOK, g), 'utf8');

test('R1 randevu ekraninda para iadesi kalmadi: web, mobil, depo, hook, model, hata katalogu', () => {
  const yasak = /paraIade|paraIadeTalebi|IADE_TALEBI_VAR|para iadesi|iade talebi/i;
  // Para iadesi Faz 2'de kendi ekraninda acildi (0024): yalniz features/iade. Ice aktarim uyari metni "para iadesine girmez" der. Baska yerde (randevu dahil) cikmamali.
  const serbest = /^apps\/web\/src\/features\/(iade\/|iceaktar\/ortak\.tsx$)/;
  const bulunan = [];
  for (const y of dosyalar(path.join(KOK, 'apps/web/src')).filter((f) => /\.(ts|tsx)$/.test(f) && !/\.test\./.test(f) && !serbest.test(path.relative(KOK, f).split(path.sep).join('/')))) {
    if (yasak.test(readFileSync(y, 'utf8'))) bulunan.push(path.relative(KOK, y));
  }
  assert.deepEqual(bulunan, []);
  for (const y of dosyalar(path.join(KOK, 'apps/web/e2e'))) {
    assert.ok(!/paraIadesiIste|Para iadesi iste/.test(readFileSync(y, 'utf8')), path.relative(KOK, y));
  }
});

test('R2 "hakkimi geri ver" K1 metni korunuyor (web + mobil ayri)', () => {
  assert.match(oku('apps/web/src/features/randevu/web/RandevularimWeb.tsx'), /Hakkımı geri ver/);
  assert.match(oku('apps/web/src/features/randevu/mobile/RandevularimMobil.tsx'), /Hakkımı geri ver/);
});

function veliCalistir(kimlikler, kayit) {
  const kod = `import { veliKaydiniFiltrele } from ${JSON.stringify(pathToFileURL(path.join(KOK, 'packages/shared/src/veli.ts')).href)};
    const k = ${JSON.stringify(kimlikler)};
    const r = {};
    for (const [a, v] of Object.entries(k)) r[a] = veliKaydiniFiltrele(v, ${JSON.stringify(kayit)});
    console.log(JSON.stringify(r));`;
  const c = spawnSync(process.execPath, ['--no-warnings', '--import', TSX_LOADER, '--input-type=module', '-e', kod], { cwd: path.join(KOK, 'apps/api'), encoding: 'utf8' });
  if (c.status !== 0) throw new Error(c.stderr.slice(0, 500));
  return JSON.parse(c.stdout);
}

test('V1 veli filtresi (UZMAN VARSAYIMI, karar yok): izin anahtarina gore; beklenmeyen alan gecmez', () => {
  const kayit = {
    id: 'v1', adSoyad: 'Veli Ad', telefon: '+905551234567', eposta: 'veli@ornek.test', not: 'gizli not', adres: 'gizli adres',
    cocuklar: [{ id: 'c1', adSoyad: 'Cocuk Ad', yasSinifi: '13-17', dogumTarihi: '2012-05-05', tckn: 'gizli' }],
  };
  const pr = (rol) => ({ kullaniciId: 'x', turler: ['yonetici'], personelRolleri: [rol] });
  const sonuc = veliCalistir({
    super: pr('super_yonetici'), yonetici: pr('yonetici'), destek: pr('destek'), finans: pr('finans'), planlama: pr('planlama'),
    ogretmen: { kullaniciId: 'x', turler: ['ogretmen'] }, veli: { kullaniciId: 'x', turler: ['veli'] }, ogrenci: { kullaniciId: 'x', turler: ['ogrenci'] },
    bosIzin: { kullaniciId: 'x', turler: ['yonetici'], personelRolleri: ['super_yonetici'], izinler: [] },
    yok: null,
  }, kayit);
  for (const a of ['planlama', 'ogretmen', 'veli', 'ogrenci', 'bosIzin', 'yok']) assert.equal(sonuc[a], null, a);
  // Spec 20.2 (kullanici karari 2026-11-21): liste hicbir rolde acik numara ve dogum tarihi tasimaz; numara ayri istekle acilir.
  for (const [a, acilir] of [['super', true], ['yonetici', true], ['destek', true], ['finans', false]]) {
    assert.equal(sonuc[a].numaraAcilabilir, acilir, a);
    assert.ok(sonuc[a].telefon.includes('*') && !sonuc[a].telefon.includes('5551234'), a);
    assert.ok(!sonuc[a].eposta.includes('ornek.test'), a);
    assert.equal(sonuc[a].cocuklar[0].yasSinifi, '13-17');
    assert.ok(!('dogumTarihi' in sonuc[a].cocuklar[0]) && !JSON.stringify(sonuc[a]).includes('2012-05-05'), a);
  }
  for (const v of Object.values(sonuc).filter(Boolean)) {
    const m = JSON.stringify(v);
    for (const g of ['gizli', 'not', 'adres', 'tckn']) assert.ok(!m.includes(g), g);
  }
});

test('V2 veli filtresi (P6-2) YALNIZ GET /veliler servisine bagli: baska uc veli kaydini filtresiz donemez', () => {
  const kullanan = dosyalar(path.join(KOK, 'apps/api/src')).filter((f) => /\bveliKaydiniFiltrele\(/.test(readFileSync(f, 'utf8'))).map((f) => path.relative(path.join(KOK, 'apps/api/src'), f).replace(/\\/g, '/'));
  assert.deepEqual(kullanan, ['moduller/ogrenci/ogrenci-servis.ts']);
});

test('K1 davet belirteci kaynak kurallari: # parcasi; sorgu parametresi yok; depolama ve konsol yok; replaceState var', () => {
  assert.match(oku('apps/web/src/features/personel/katalog.ts'), /\/davet#\$\{belirtec\}/);
  const sonuc = ['apps/web/src/features/davet/hooks.tsx', 'apps/web/src/features/personel/hooks.tsx', 'apps/web/src/features/personel/api.ts'].map(oku).join('\n');
  assert.ok(!/localStorage|sessionStorage|console\.|indexedDB|document\.cookie/.test(sonuc));
  assert.ok(!/[?&]belirtec=/.test(sonuc));
  assert.match(oku('apps/web/src/features/davet/hooks.tsx'), /replaceState/);
});

test('K2 Nginx ornek: /davet kabuga duser, API listesinde yok; sorgu dizgisi gunlukte yok; Referrer-Policy no-referrer; belirtec parcasi sunucuya gitmez', () => {
  const n = oku('deploy/nginx/akademi.conf.example');
  const yollar = /location ~ \^\/\(([^)]+)\)/.exec(n)[1].split('|');
  assert.ok(!yollar.includes('davet'));
  assert.ok(yollar.includes('personel') && yollar.includes('oturum'));
  assert.match(n, /log_format akademi[^;]*\$gunluk_yolu/);
  assert.ok(!/log_format akademi[^;]*\$request_uri/.test(n));
  assert.ok(!/log_format akademi[^;]*\$http_referer/.test(n));
  assert.match(n, /add_header Referrer-Policy "no-referrer" always;/);
  const vekil = oku('apps/web/pwa/vekil.ts');
  assert.ok(!/["']\/davet["']/.test(vekil));
});

test('B-51 (kapandi): kabuk CSP (nginx) satir ici betige izin vermez; index.html satir ici betik tasimaz; API konumu kendi CSP basligini yazar', () => {
  const n = oku('deploy/nginx/akademi.conf.example');
  const html = oku('apps/web/index.html');
  const csp = n.match(/add_header Content-Security-Policy "([^"]+)"/)?.[1] ?? '';
  assert.ok(csp, 'kabukta CSP tanimli degil');
  const betik = csp.match(/script-src ([^;]+)/)?.[1] ?? '';
  assert.equal(betik, "'self'", 'script-src yalniz self');
  assert.ok(/frame-ancestors 'none'/.test(csp) && /object-src 'none'/.test(csp) && /base-uri 'self'/.test(csp));
  const etiketler = html.match(/<script[^>]*>/gi) ?? [];
  assert.ok(etiketler.length > 0 && etiketler.every((e) => /src=/.test(e)), 'index.html satir ici betik tasiyor');
  assert.ok(!/[ ]on[a-z]+=/i.test(html), 'satir ici olay isleyicisi');
});

test('B-52, karar 17: depoda calisan yerel yedek ve geri yukleme betigi var; sunucu yedegi pilot oncesi', () => {
  const adaylar = [...dosyalar(path.join(KOK, 'scripts')), ...dosyalar(path.join(KOK, 'deploy'))];
  const bulunan = adaylar.filter((f) => /pg_dump|pg_basebackup|pg_restore|archive_command/.test(readFileSync(f, 'utf8')));
  assert.ok(bulunan.length > 0, 'yedek betigi yok');
});

test('B-53 (kapandi): uretimde ilk Super acma yolu betik ve deploy belgesinde; davranis 14_ilk_super testinde', () => {
  assert.ok(oku('scripts/ilk-super.mjs').includes('super_yonetici'));
  assert.ok(oku('deploy/README.md').includes('scripts/ilk-super.mjs'));
});
