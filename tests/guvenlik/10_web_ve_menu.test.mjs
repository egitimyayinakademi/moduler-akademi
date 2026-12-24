// Web: parola/kod depolama, konsol, URL (statik + davranissal) ve menu izinleri PLAN karsilastirmasi. API gerektirmez.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { KOK, TSX_LOADER } from './yardimci.mjs';

const WEB = path.join(KOK, 'apps', 'web', 'src');
const dolas = (d) => readdirSync(d).flatMap((a) => {
  const p = path.join(d, a);
  return statSync(p).isDirectory() ? dolas(p) : [p];
});
const uretimDosyalari = dolas(WEB).filter((p) => /\.tsx?$/.test(p) && !/\.test\.|[\\/]test[\\/]/.test(p));
const oku = (...p) => readFileSync(path.join(WEB, ...p), 'utf8');

test('uretim web kodunda depolama yalniz tema ve bildirimi acan hesabin kimligi icin; konsola yazim yok; document.cookie yok', () => {
  for (const p of uretimDosyalari) {
    const s = readFileSync(p, 'utf8');
    const ad = path.relative(WEB, p);
    // Karar 22: bildirimi bu tarayicida acan hesabin kimligi (UUID) tutulur ki baska hesap acilinca onun adina abone olunmasin. Baska deger ve anahtar yasak.
    if (ad.split(path.sep).join('/') === 'features/bildirim/cihaz.ts') {
      assert.deepEqual([...s.matchAll(/(?:localStorage|sessionStorage|indexedDB)[^;)]*\)?/g)].map((m) => m[0]),
        ['localStorage.getItem(SAHIP)', 'localStorage.setItem(SAHIP, id)', 'localStorage.removeItem(SAHIP)'], ad);
      assert.deepEqual([...s.matchAll(/sahipYaz\(([^)]*)\);/g)].map((m) => m[1]), ['kullaniciId', 'null'], ad);
    } else if (!ad.endsWith('tema.tsx')) assert.doesNotMatch(s, /localStorage|sessionStorage|indexedDB/, ad);
    assert.doesNotMatch(s, /console\.(log|info|warn|error|debug)/, ad);
    assert.doesNotMatch(s, /document\.cookie/, ad);
  }
  assert.doesNotMatch(oku('app', 'tema.tsx'), /parola|bilet|kod\b/i);
});

test('giris formlari: name ozniteligi yok, action yok, GET ile adrese dusmez; kod/parola autoComplete dogru', () => {
  for (const f of [['features', 'giris', 'web', 'GirisWeb.tsx'], ['features', 'giris', 'mobile', 'GirisMobil.tsx']]) {
    const s = oku(...f);
    assert.doesNotMatch(s, /\bname=/, 'name olursa JS hatasinda form GET ile sorguya dusebilir');
    assert.doesNotMatch(s, /\baction=/);
    assert.match(s, /autoComplete="current-password"/);
    assert.match(s, /autoComplete="one-time-code"/);
    assert.match(s, /preventDefault|kimlikGonder\(e\)/);
  }
});

test('giris cekirdegi: bilet useRef, parola adim gecince siliniyor, gezinme/sorgu yok', () => {
  const s = oku('features', 'giris', 'hooks.ts');
  assert.match(s, /useRef<string \| null>\(null\)/);
  assert.match(s, /bilet\.current = y\.girisBileti;\s*setParola\(""\)/);
  // Kod adimi gecici kapaliyken (GIRIS_KODU_KAPALI) oturum dogrudan acilir: sifre orada da once silinir.
  assert.match(s, /setParola\(""\);\s*return oturumAc\(y\.kullanici\)/);
  assert.doesNotMatch(s, /navigate|searchParams|location/);
  const a = oku('shared', 'api.ts');
  assert.match(a, /credentials: "include"/);
  assert.match(a, /"X-Istemci": "web"/);
  assert.doesNotMatch(a, /console|URLSearchParams|encodeURI/);
  assert.doesNotMatch(oku('app', 'oturumApi.ts'), /\?/.source ? /\?(eposta|parola|kod|bilet)/ : /x^/);
});

function apiSenaryosu(kod) {
  const url = pathToFileURL(path.join(WEB, 'shared', 'api.ts')).href;
  const betik = `
    const { istek, oturumYokDinle } = await import(${JSON.stringify(url)});
    let haber = 0; oturumYokDinle(() => { haber++; });
    globalThis.fetch = async () => new Response(JSON.stringify({ kod: ${JSON.stringify(kod)}, parametreler: {} }), { status: 401 });
    try { await istek('/x'); } catch {}
    console.log('HABER=' + haber);`;
  const r = spawnSync(process.execPath, ['--no-warnings', '--import', TSX_LOADER, '--input-type=module', '-e', betik], { cwd: KOK, encoding: 'utf8' });
  return /HABER=(\d+)/.exec(r.stdout)?.[1];
}

test('istemci 401 OTURUM_YOK aldiginda girise doner', () => {
  assert.equal(apiSenaryosu('OTURUM_YOK'), '1');
});

test('izin rotasinda suresi biten oturum (401 KIMLIK_GEREKLI) da girise dondurur (B-07)', () => {
  assert.equal(apiSenaryosu('KIMLIK_GEREKLI'), '1');
});

function hataMetniSor(kod) {
  const url = pathToFileURL(path.join(WEB, 'shared', 'hata.ts')).href;
  const betik = `const { hataMetni } = await import(${JSON.stringify(url)}); console.log(JSON.stringify([hataMetni(${JSON.stringify(kod)}), hataMetni('BILINMEYEN')]));`;
  const r = spawnSync(process.execPath, ['--no-warnings', '--import', TSX_LOADER, '--input-type=module', '-e', betik], { cwd: KOK, encoding: 'utf8' });
  return JSON.parse(r.stdout);
}

for (const kod of ['YETKISIZ', 'ISTEMCI_BASLIGI_GEREKLI', 'KIMLIK_GEREKLI']) {
  test(`sunucu kodu ${kod} icin web'de ozel metin var (B-07)`, () => {
    const [m, b] = hataMetniSor(kod);
    assert.notEqual(m, b);
  });
}

// ---- Urun gozden gecirmesi: menu izinleri, rol_izin (PLAN 3) ile -----------------------------------------------
// navigasyon.ts yalniz "import type" icerdigi icin tsx ile tek basina yuklenebilir.
function menuYukle() {
  const url = pathToFileURL(path.join(WEB, 'app', 'navigasyon.ts')).href;
  const betik = `const { WEB_MENU } = await import(${JSON.stringify(url)});
    console.log(JSON.stringify(WEB_MENU.yonetici.flatMap((g) => g.ogeler.map((o) => [o.baslik, o.izin]))));`;
  const r = spawnSync(process.execPath, ['--no-warnings', '--import', TSX_LOADER, '--input-type=module', '-e', betik], { cwd: KOK, encoding: 'utf8' });
  return JSON.parse(r.stdout);
}

const PLAN = readFileSync(path.join(KOK, 'PLAN.md'), 'utf8');
const seviye = (satir, i) => new RegExp(`^\\| ${satir} \\|(.+)\\|\\s*$`, 'm').exec(PLAN)[1].split('|').map((x) => x.trim())[i];
const ROLLER = ['Süper yön.', 'Yönetici', 'Finans', 'Planlama', 'Destek'];

test('karar 16: Ogretmenler, Veliler, Raporlar kendi izinleriyle ve PLAN 3 matrisinde', (t) => {
  const menu = Object.fromEntries(menuYukle());
  assert.equal(menu['Öğretmenler'], 'ogretmen.goruntule');
  assert.equal(menu['Veliler'], 'veli.goruntule');
  assert.deepEqual(menu['Raporlar'], ['rapor.ders.goruntule', 'rapor.finans.goruntule']);
  for (const ad of ['Öğretmenler', 'Veliler', 'Ders raporu', 'Finans raporu']) assert.ok(PLAN.includes(`| ${ad} |`), ad); // karar 16
  const gorenler = (satir) => ROLLER.filter((_, i) => seviye(satir, i) !== 'yok').join(', ');
  t.diagnostic(`Ogretmenler/Veliler gorebilen: ${gorenler('Öğrenciler')}`);
  t.diagnostic(`Raporlar gorebilen: ${gorenler('Finans ve dekont onayı')}`);
});

test('karar 12: Personel kendi izniyle: Personel "yok" olan Yonetici menude Personel gormemeli', () => {
  const menu = menuYukle();
  assert.equal(seviye('Personel ve yetkiler', 1), 'yok');
  const personelli = menu.filter(([b]) => b.includes('Personel'));
  // Beklenen: Personel kalemi personel.* iznine bagli olmali.
  assert.ok(personelli.every(([, i]) => i?.startsWith('personel.')));
});
