// PG idempotency: kullanici yalitimi, parmak izi, kilit suresi, hata sonrasi birakma, KVKK, suresi dolan satir.
// Gercek PgIdempotencyDeposu + gercek kimlik. Uretimde idempotent rota henuz yok: rotalar 11_qa_sunucu.ts icinde.
// Kilit suresi bu sunucuda 1500 ms (QA11_KILIT_MS); uretim varsayilani 60 sn.
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { Kosum11, WEB } from './11_yardimci.mjs';
import { KOK, rastgele, uyu } from './yardimci.mjs';

const KILIT_MS = 1500;
const k = new Kosum11();
before(() => k.baslat({ ortam: { QA11_KILIT_MS: String(KILIT_MS) } }));
after(() => k.durdur());
beforeEach(() => k.sinirlariSifirla());

const anahtar = () => `qa-${rastgele(8)}`;
const gonder = (s, yol, key, govde = { a: 1 }, ek = {}) => k.cag(yol, {
  yontem: 'POST', cerez: s?.cerez, govde, baslik: { ...WEB, ...(key === undefined ? {} : { 'idempotency-key': key }), ...ek },
});
const sayac = async (a) => (await k.cag('/qa11/sayac')).veri[a] ?? 0;
const satir = async (id, key) => (await k.m`SELECT * FROM sistem.idempotency_kaydi WHERE anahtar = ${`${id}:${key}`}`)[0];

test('anahtar bicimi: eksik, kisa, uzun, SQL, iki nokta 400; is yapilmaz', async () => {
  const s = await k.personel(['finans']);
  const once = await sayac('idem');
  for (const key of [undefined, 'kisa', 'x'.repeat(129), "a'; DROP TABLE x;--", 'qa:qa:qa:qa', 'qa qa qa qa']) {
    const r = await gonder(s, '/qa11/idem', key);
    assert.equal(r.durum, 400, String(key).slice(0, 10));
    assert.equal(r.veri.kod, 'IDEMPOTENCY_ANAHTARI_GEREKLI');
  }
  assert.equal(await sayac('idem'), once);
});

test('baska kullanici ayni anahtar: yanit gormez, kendi isi calisir; satirlar ayri', async () => {
  const a = await k.personel(['finans']);
  const b = await k.personel(['finans']);
  const key = anahtar();
  const ra = await gonder(a, '/qa11/idem', key);
  const rb = await gonder(b, '/qa11/idem', key);
  assert.equal(ra.durum, 200);
  assert.equal(rb.durum, 200);
  assert.equal(ra.veri.kullanici, a.id);
  assert.equal(rb.veri.kullanici, b.id);
  assert.notEqual(rb.baslik.get('idempotency-replayed'), 'true');
  assert.ok(await satir(a.id, key));
  assert.ok(await satir(b.id, key));
  // Tekrar kendi yanitini getirir.
  const ta = await gonder(a, '/qa11/idem', key);
  assert.equal(ta.baslik.get('idempotency-replayed'), 'true');
  assert.equal(ta.veri.kullanici, a.id);
});

test('yetki once gelir: izni olmayan baska anahtar alani acamaz; izni giden kullanici eski yanitini tekrar goremez', async () => {
  const o = await k.personel(['ogrenci']);
  const key = anahtar();
  assert.equal((await gonder(o, '/qa11/idem', key)).durum, 403);
  assert.equal(await satir(o.id, key), undefined);
  assert.equal((await gonder(null, '/qa11/idem', key)).durum, 401);
  const f = await k.personel(['finans']);
  assert.equal((await gonder(f, '/qa11/idem', key)).durum, 200);
  await k.m`UPDATE kimlik.kullanici_rol SET bitis_at = now() WHERE kullanici_id = ${f.id}`;
  assert.equal((await gonder(f, '/qa11/idem', key)).durum, 401, 'rolsuz hesabin oturumu duser');
});

test('yeniden dogrulama 403 kaydedilmez: dogrulamadan sonra ayni anahtarla is yapilir', async () => {
  const f = await k.personel(['finans']);
  const key = anahtar();
  assert.equal((await gonder(f, '/qa11/reauth', key)).veri.kod, 'YENIDEN_DOGRULAMA_GEREKLI');
  assert.equal(await satir(f.id, key), undefined);
  assert.equal((await k.dogrula(f)).durum, 204);
  assert.equal((await gonder(f, '/qa11/reauth', key)).durum, 200);
});

test('parmak izi: farkli govde ve farkli sorgu 422; uçusta da; ayni govde yeniden oynatilir, is 1 kez', async () => {
  const s = await k.personel(['finans']);
  const key = anahtar();
  const once = await sayac('idem');
  assert.equal((await gonder(s, '/qa11/idem', key, { a: 1 })).durum, 200);
  assert.equal((await gonder(s, '/qa11/idem', key, { a: 2 })).veri.kod, 'IDEMPOTENCY_CAKISMASI');
  assert.equal((await gonder(s, '/qa11/idem?x=1', key, { a: 1 })).veri.kod, 'IDEMPOTENCY_CAKISMASI');
  const t = await gonder(s, '/qa11/idem', key, { a: 1 });
  assert.equal(t.baslik.get('idempotency-replayed'), 'true');
  assert.equal(await sayac('idem'), once + 1);
  // Yanit basliklari replay'de de guvenli.
  assert.equal(t.baslik.get('cache-control'), 'no-store');
  const yk = anahtar();
  const uc = gonder(s, '/qa11/yavas?ms=500', yk, { a: 1 });
  await uyu(100);
  assert.equal((await gonder(s, '/qa11/yavas?ms=500', yk, { a: 2 })).durum, 422);
  await uc;
});

test('25 paralel ayni istek: is tam 1 kez; digerleri 409 ya da yeniden oynatma', async () => {
  const s = await k.personel(['finans']);
  const key = anahtar();
  const once = await sayac('yavas');
  const r = await Promise.all(Array.from({ length: 25 }, () => gonder(s, '/qa11/yavas?ms=300', key)));
  assert.equal(await sayac('yavas'), once + 1);
  assert.equal(r.filter((x) => x.durum === 200 && x.baslik.get('idempotency-replayed') !== 'true').length, 1);
  assert.ok(r.every((x) => x.durum === 200 || (x.durum === 409 && x.veri.kod === 'IDEMPOTENCY_ISLENIYOR')));
});

test('5xx sonrasi birakilir: ayni anahtarla yeniden denenir ve kaydedilir', async () => {
  const s = await k.personel(['finans']);
  const key = anahtar();
  const r = await gonder(s, '/qa11/bes-yuz', key);
  assert.equal(r.durum, 500);
  assert.equal((await satir(s.id, key)).tamamlandi, false);
  assert.equal((await gonder(s, '/qa11/bes-yuz', key)).durum, 200);
  assert.equal((await gonder(s, '/qa11/bes-yuz', key)).baslik.get('idempotency-replayed'), 'true');
});

test('4xx kaydedilir: is tekrar calismaz, ayni hata', async () => {
  const s = await k.personel(['finans']);
  const key = anahtar();
  const once = await sayac('dortyuz');
  assert.equal((await gonder(s, '/qa11/dort-yuz', key)).durum, 404);
  const t = await gonder(s, '/qa11/dort-yuz', key);
  assert.equal(t.durum, 404);
  assert.equal(t.baslik.get('idempotency-replayed'), 'true');
  assert.equal(await sayac('dortyuz'), once + 1);
});

test('BULGU B-21: gecici 429 kaydedilmemeli: istemci ayni anahtarla 24 saat boyunca 429 gormemeli', async () => {
  const s = await k.personel(['finans']);
  const key = anahtar();
  assert.equal((await gonder(s, '/qa11/sinir', key)).durum, 429);
  const r = await gonder(s, '/qa11/sinir', key);
  assert.equal(r.durum, 200, `tekrar ${r.durum}, replayed=${r.baslik.get('idempotency-replayed')}`);
});

test('BULGU B-20: kilit suresi asilinca ikinci istek isi ikinci kez yapmamali', async () => {
  const s = await k.personel(['finans']);
  const key = anahtar();
  const once = await sayac('yavas');
  const ilk = gonder(s, `/qa11/yavas?ms=${KILIT_MS + 1500}`, key);
  await uyu(KILIT_MS + 300);
  const ikinci = await gonder(s, `/qa11/yavas?ms=${KILIT_MS + 1500}`, key);
  await ilk;
  // Dayanan kisim: eski sahip yanit yazamaz (bu assert raporda ayrica kanitlanir).
  assert.equal(await sayac('yavas'), once + 1, `is ${await sayac('yavas') - once} kez yapildi, ikinci durum ${ikinci.durum}`);
});

// B-20 sonrasi: is surerken kilit uzatilir, ikinci istek isi yeniden yapmaz. Eski sahibin yazamamasi depo duzeyinde sinanir (apps/api/test/yonetim-pg).
test('kilit suresi asilsa da is surerken ikinci istek 409 alir; tekrar ilk yaniti getirir', async () => {
  const s = await k.personel(['finans']);
  const key = anahtar();
  const yol = `/qa11/yavas?ms=${KILIT_MS + 800}`;
  const ilk = gonder(s, yol, key);
  await uyu(KILIT_MS + 300);
  const ikinci = gonder(s, yol, key);
  const [a, b] = await Promise.all([ilk, ikinci]);
  assert.equal(a.durum, 200);
  assert.equal(b.durum, 409);
  assert.equal(b.veri.kod, 'IDEMPOTENCY_ISLENIYOR');
  const t = await gonder(s, yol, key);
  assert.equal(t.baslik.get('idempotency-replayed'), 'true');
  assert.equal(t.veri.say, a.veri.say, 'kayitli yanit ilk istegin yaniti olmali');
});

test('surec olumu: birakilmayan kilit: farkli istek reddedilir, sure dolunca ayni istek yeniden kapar', async () => {
  const s = await k.personel(['finans']);
  const key = anahtar();
  const yol = '/qa11/yavas?ms=5000';
  const asili = gonder(s, yol, key).catch(() => null);
  await uyu(200);
  await k.sunucuKapat();
  await asili;
  await k.sunucuAc({ ortam: { QA11_KILIT_MS: String(KILIT_MS) } });
  const r1 = await gonder(s, '/qa11/yavas?ms=10', key);
  assert.ok(r1.durum === 422 || r1.durum === 409, 'farkli URL kapamaz');
  await uyu(KILIT_MS + 100);
  const r2 = gonder(s, yol, key);
  await uyu(100);
  assert.equal((await satir(s.id, key)).tamamlandi, false);
  assert.equal((await r2).durum, 200);
});

test('suresi dolan kayit: ayni istek yeniden isler (bilinçli); farkli istek 422; eski govde sizmaz', async () => {
  const s = await k.personel(['finans']);
  const key = anahtar();
  assert.equal((await gonder(s, '/qa11/idem', key)).durum, 200);
  await k.m`UPDATE sistem.idempotency_kaydi SET bitis_at = now() - interval '1 second' WHERE anahtar = ${`${s.id}:${key}`}`;
  const farkli = await gonder(s, '/qa11/idem', key, { a: 9 });
  assert.equal(farkli.durum, 422);
  assert.ok(!farkli.metin.includes('QaKisiAdi'));
  const once = await sayac('idem');
  const ayni = await gonder(s, '/qa11/idem', key);
  assert.equal(ayni.durum, 200);
  assert.notEqual(ayni.baslik.get('idempotency-replayed'), 'true');
  assert.equal(await sayac('idem'), once + 1);
});

test('uygulama rolu: anahtar ve parmak izi degistirilemez, satir silinemez (grant)', async () => {
  const { appBaglan } = await import('../pg/yardimci.mjs');
  const a = appBaglan();
  try {
    await assert.rejects(a`UPDATE sistem.idempotency_kaydi SET parmak_izi = 'x'`, { code: '42501' });
    await assert.rejects(a`UPDATE sistem.idempotency_kaydi SET anahtar = 'x'`, { code: '42501' });
    await assert.rejects(a`DELETE FROM sistem.idempotency_kaydi`, { code: '42501' });
  } finally { await a.end({ timeout: 5 }); }
});

test('KVKK: parmak izi yalniz ozet; istek govdesi ve Idempotency basligi gunluge yazilmaz', async () => {
  const s = await k.personel(['finans']);
  const key = anahtar();
  const canary = `qa-girdi-${rastgele()}`;
  assert.equal((await gonder(s, '/qa11/idem', key, { telefon: canary })).durum, 200);
  const r = await satir(s.id, key);
  assert.match(r.parmak_izi, /^[0-9a-f]{64}$/);
  assert.ok(!k.gunluk().includes(canary), 'gunluk');
  assert.ok(!r.govde.includes(canary), 'istek govdesi yanitta yoksa kayitta da yok');
});

test('BULGU B-19: yanit govdesi kisisel veriyi duz metin saklamamali (KVKK)', async () => {
  const s = await k.personel(['finans']);
  const key = anahtar();
  assert.equal((await gonder(s, '/qa11/idem', key)).durum, 200);
  const r = await satir(s.id, key);
  assert.ok(!r.govde.includes('+905550001122'), 'telefon idempotency_kaydi.govde icinde duz metin');
});

test('B-19: suresi dolan satirlari temizleyen is olmali (kayit icinde tutulan veri suresiz kalmamali)', () => {
  const dolas = (d) => readdirSync(d).flatMap((a) => {
    if (a === 'node_modules' || a === 'dist') return [];
    const p = path.join(d, a);
    return statSync(p).isDirectory() ? dolas(p) : [p];
  });
  const kod = [...dolas(path.join(KOK, 'apps', 'api', 'src')), ...dolas(path.join(KOK, 'scripts')), ...dolas(path.join(KOK, 'db', 'migrations'))]; // Temizlik isi 0010'da; zamanlamasi worker ile gelecek.
  assert.ok(kod.some((p) => /DELETE\s+FROM\s+sistem\.idempotency_kaydi/i.test(readFileSync(p, 'utf8'))), 'temizlik yok');
});

test('B-22: anonim idempotent rota baskasinin yanitini yeniden oynatmamali (anahtar "-" alani ortak)', async () => {
  const key = anahtar();
  const a = await gonder(null, '/qa11/acik', key);
  const b = await gonder(null, '/qa11/acik', key);
  assert.equal(a.durum, 401, 'kimliksiz idempotent istek reddedilir');
  assert.equal(b.durum, 401);
  assert.notEqual(b.baslik.get('idempotency-replayed'), 'true', 'ikinci anonim istemci ilkin yanitini aldi');
});

test('BULGU B-23: dizgi disi yanit (Buffer) kaydedilmeli: yeniden isleme olmamali', async () => {
  const s = await k.personel(['finans']);
  const key = anahtar();
  const once = await sayac('tampon');
  await gonder(s, '/qa11/tampon', key);
  await gonder(s, '/qa11/tampon', key);
  assert.equal(await sayac('tampon'), once + 1);
});
