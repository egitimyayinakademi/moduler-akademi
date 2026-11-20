// (4) E-posta buyuk/kucuk harf tekilligi - es zamanli ve bicim kisitlari.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { appBaglan, semaHazir, paralel, uuid } from './yardimci.mjs';

let sql; let havuz;
before(async () => { await semaHazir(); sql = appBaglan(); havuz = appBaglan({ max: 40 }); });
after(async () => { await havuz.end(); await sql.end(); });

const ekle = (c, eposta, telefon = null) =>
  c`INSERT INTO kimlik.kullanici (eposta, telefon, ad, soyad, durum) VALUES (${eposta}, ${telefon}, 'QA', 'Kullanici', CASE WHEN kimlik.telefon_normalize(${telefon}::text) IS NULL THEN 'pasif' ELSE 'aktif' END) RETURNING id`;
const kod = async (fn) => { try { await fn(); return 'YOK'; } catch (e) { return e.code; } };

test('ardisik: ayni adres farkli harf boyutuyla reddedilir (23505)', async () => {
  const t = uuid().slice(0, 8);
  await ekle(sql, `Ali.${t}@Ornek.com`);
  assert.equal(await kod(() => ekle(sql, `ali.${t}@ornek.com`)), '23505');
  assert.equal(await kod(() => ekle(sql, `ALI.${t}@ORNEK.COM`)), '23505');
});

test('ESZAMANLI: ayni adresin 20 harf-boyutu varyanti paralel -> tam 1 kayit', async () => {
  const t = uuid().slice(0, 8);
  const taban = `varyant.${t}@ornek.com`;
  const varyantlar = Array.from({ length: 20 }, (_, i) =>
    [...taban].map((ch, j) => ((i >> (j % 5)) & 1) || (j % (i + 2) === 0) ? ch.toUpperCase() : ch).join(''));
  assert.ok(new Set(varyantlar).size > 5, 'varyantlar yeterince farkli degil');
  const s = await paralel(20, (i) => ekle(havuz, varyantlar[i]));
  assert.equal(s.ok, 1, JSON.stringify(s.kodlar));
  assert.deepEqual(s.kodlar, { 23505: 19 });
  const [n] = await sql`SELECT count(*)::int AS n FROM kimlik.kullanici WHERE lower(eposta) = ${taban.toLowerCase()}`;
  assert.equal(n.n, 1);
});

test('ESZAMANLI: 40 paralel istek, ayni adres x 2 varyant x 20 farkli adres -> 20 kayit (yanlis pozitif yok)', async () => {
  const t = uuid().slice(0, 8);
  const s = await paralel(40, (i) => ekle(havuz, i % 2 ? `K${i >> 1}.${t}@ornek.com` : `k${i >> 1}.${t}@ORNEK.com`));
  assert.equal(s.ok, 20, JSON.stringify(s.kodlar));
  assert.deepEqual(s.kodlar, { 23505: 20 });
});

test('bicim: bas/son bosluk ve @ olmayan adres reddedilir (23514); NULL e-posta cok kez serbest', async () => {
  assert.equal(await kod(() => ekle(sql, ` bosluk.${uuid()}@ornek.com`)), '23514');
  assert.equal(await kod(() => ekle(sql, `bosluk.${uuid()}@ornek.com `)), '23514');
  assert.equal(await kod(() => ekle(sql, `etyok${uuid()}`)), '23514');
  assert.equal(await kod(() => ekle(sql, `@${uuid()}.com`)), '23514');
  await ekle(sql, null); await ekle(sql, null); // girissiz / telefonla kayit
});

test('Turkce I/i davranisi: ICU en-US lower(): I ile i ayni, I-noktali (U+0130) AYRI; uygulama normalize etmeli', async () => {
  const t = uuid().slice(0, 8);
  await ekle(sql, `ILKER.${t}@ornek.com`);
  assert.equal(await kod(() => ekle(sql, `ilker.${t}@ornek.com`)), '23505');           // I == i (beklenen)
  assert.equal(await kod(() => ekle(sql, `İlker.${t}@ornek.com`)), 'YOK');        // İ != i: DB ayirir (uygulama kurali)
});

// --- BILINEN BOSLUKLAR ---
test('Unicode: bilesik (NFC) ve ayrik (NFD) ayni gorunen adres cakismali',
  { todo: 'Tekillik indeksi lower(eposta); NFC/NFD esdegeri DB\'de yok, yalniz uygulama normalize ederse korunur (rapor B-9)' },
  async () => {
    const t = uuid().slice(0, 8);
    await ekle(sql, `josé.${t}@ornek.com`.normalize('NFC'));
    assert.equal(await kod(() => ekle(sql, `josé.${t}@ornek.com`.normalize('NFD'))), '23505');
  });

test('ayni telefon iki farkli hesapta bulunamamali (QA 2.1: cift kayit engeli)',
  async () => {
    const tel = '+90555' + String(Math.floor(Math.random() * 1e7)).padStart(7, '0');
    await ekle(sql, `tel1.${uuid()}@ornek.com`, tel);
    assert.equal(await kod(() => ekle(sql, `tel2.${uuid()}@ornek.com`, tel)), '23505');
  });
