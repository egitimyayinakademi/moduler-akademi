// Kapi 8 (ekip/tartisma/faz1_qa-security-engineer.md): "derleme ciktisinda tohum, sahte depo 0; apps/api/src metin taramasinda `verildi` uretimi 0".
// Tohum ret senaryolari (uretim bayragiyla 3 ret) 08_uretim_betik, `akademi_app` ile `verildi` yazma reddi tests/pg/09_qa_randevu_finans QA-B7'dedir; burada yalniz tarama.
// API'nin derleme adimi yok (tsx ile calisir): "derleme ciktisi" web `vite build` ciktisidir. Cikti depo disina yazilir. Veritabani gerekmez.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { KOK } from './yardimci.mjs';

const WEB = path.join(KOK, 'apps', 'web');
let cikti;
before(() => {
  cikti = mkdtempSync(path.join(tmpdir(), 'akademi-qa15-'));
  const r = spawnSync(process.execPath, [path.join(WEB, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--outDir', cikti, '--emptyOutDir', '--logLevel', 'error'], { cwd: WEB, encoding: 'utf8', windowsHide: true, timeout: 240000 });
  assert.equal(r.status, 0, `vite build: ${String(r.stderr).slice(0, 400)}`);
});
after(() => { if (cikti) rmSync(cikti, { recursive: true, force: true }); });

function dosyalar(kok, uzantilar) {
  const sonuc = [];
  for (const ad of readdirSync(kok)) {
    if (ad === 'node_modules' || ad === 'dist') continue;
    const yol = path.join(kok, ad);
    if (statSync(yol).isDirectory()) sonuc.push(...dosyalar(yol, uzantilar));
    else if (uzantilar.some((u) => ad.endsWith(u))) sonuc.push(yol);
  }
  return sonuc;
}
const goreli = (y, k) => path.relative(k, y).replaceAll('\\', '/');

// Tohum ve sahte depo izleri: gelistirme kullanicilari, test kimlik basligi, bellek/sahte depo ve gonderici sinif adlari, baglanti adresleri.
const YASAK = [
  ['gelistirme kullanici tohumu', /gelistirme\.test|gelistirme-kullanicilari|ogrenci@gelistirme|ogretmen@gelistirme/i],
  ['test kimlik basligi', /x-test-kullanici/i],
  ['sahte/bellek depo ve gonderici', /GelistirmeKodGonderici|BellekDepo|bellekDepolari|sahteOturumApi|sahteKullanici|testAktoruHazirla|TEST_AKTOR/],
  ['baglanti adresi ve ortam anahtari', /postgres(ql)?:\/\/|DATABASE_(TEST_|MIGRATE_)?URL|akademi_test|akademi_dev/],
];

test('web derleme ciktisi: tohum, sahte depo, test basligi, baglanti adresi 0 (js, css, html, json, sw)', () => {
  const dosya = dosyalar(cikti, ['.js', '.css', '.html', '.json', '.webmanifest', '.map', '.txt']);
  assert.ok(dosya.length > 0, 'derleme ciktisi bos');
  const bulgu = [];
  for (const d of dosya) {
    const m = readFileSync(d, 'utf8');
    for (const [ad, desen] of YASAK) if (desen.test(m)) bulgu.push(`${goreli(d, cikti)}: ${ad}`);
  }
  assert.deepEqual(bulgu, []);
});

test('apps/api/src: hak defterine `verildi` turu uretilmez (yalniz odeme webhook yolu, Faz 2); `verildi_at` kolonu serbest', () => {
  const src = path.join(KOK, 'apps', 'api', 'src');
  const bulgu = [];
  // 0033: ders kaydi izninin karari da 'verildi' adini tasir (kimlik.metin_onayi). Bu iki dosya hak defterine dokunmaz; dokunursa asagida bulgu olur.
  const IZIN_DOSYALARI = ['moduller/yasal/yasal-depo.ts', 'moduller/yasal/yasal-metin-servis.ts'];
  for (const f of IZIN_DOSYALARI) if (/hak_defteri|hakDefteri/.test(readFileSync(path.join(src, f), 'utf8'))) bulgu.push(f);
  for (const d of dosyalar(src, ['.ts'])) {
    if (IZIN_DOSYALARI.includes(goreli(d, src))) continue;
    const satirlar = readFileSync(d, 'utf8').split(/\r?\n/);
    satirlar.forEach((s, i) => { if ((/['"`]verildi['"`]/.test(s) && !/"okudum" \| "verildi"/.test(s)) || /\btur\s*[:=]\s*['"`]verildi/.test(s)) bulgu.push(`${goreli(d, src)}:${i + 1}`); });
  }
  assert.deepEqual(bulgu, []);
});

test('apps/api/src ve apps/web/src: tohum betigi ve test kimlik basligi uretim kodundan referanslanmaz', () => {
  const bulgu = [];
  for (const kok of [path.join(KOK, 'apps', 'api', 'src'), path.join(WEB, 'src')]) {
    for (const d of dosyalar(kok, ['.ts', '.tsx'])) {
      if (/\.test\.tsx?$/.test(d) || d.includes(`${path.sep}test${path.sep}`)) continue; // test yardimcilari uretime girmez (derleme taramasi ayrica kanitlar)
      const m = readFileSync(d, 'utf8').split(String.fromCharCode(10)).filter((x) => !/^\s*(\/\/|\*|\/\*)/.test(x)).join(String.fromCharCode(10)); // yorum satirlari (ornegin parola.ts: betigin kendisini anar) referans degildir
      if (/gelistirme-kullanicilari|x-test-kullanici|gelistirme\.test/i.test(m)) bulgu.push(goreli(d, KOK));
    }
  }
  assert.deepEqual(bulgu, []);
});
