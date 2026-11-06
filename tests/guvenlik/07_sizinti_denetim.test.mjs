// Hata govdesi ve gunluk sizintisi, denetim kaydi butunlugu. qa-sunucu (SQL hatasi rotasi icin).
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { Kosum, ORTAK_PAROLA, rastgele, sha256, yanlisKod, uyu } from './yardimci.mjs';
import { appBaglan } from '../pg/yardimci.mjs';

const k = new Kosum();
before(() => k.baslat({ qa: true }));
after(() => k.durdur());
beforeEach(() => k.sinirlariSifirla());

const WEB = { 'x-istemci': 'web' };
const ICERMEZ = /scrypt|postgres|syntax error|SELECT |INSERT |kimlik\.|stack|\.ts:|node_modules|division by zero/i;

test('hata govdeleri yalniz {kod, parametreler}; girdi yansitilmaz, SQL/iz yok', async () => {
  const canary = `CANARY${rastgele()}`;
  const dizi = [
    { yol: '/oturum/giris', ham: `{bozuk json ${canary}`, b: { 'content-type': 'application/json' } },
    { yol: '/oturum/giris', govde: { eposta: canary } },
    { yol: '/oturum/giris', govde: { eposta: { $gt: '' }, parola: canary } },
    { yol: '/oturum/giris', govde: { eposta: 'a@b.test', parola: 'x'.repeat(1025) } },
    { yol: '/oturum/giris', govde: { eposta: `' OR 1=1 --${canary}`, parola: `'; DROP TABLE kimlik.oturum; --${canary}` } },
    { yol: '/oturum/giris', ham: JSON.stringify({ __proto__x: 1, constructor: { prototype: { canary } } }), b: { 'content-type': 'application/json' } },
    { yol: '/oturum/kod', govde: { girisBileti: canary, kod: `' OR '1'='1` } },
    { yol: '/oturum/giris', ham: canary, b: { 'content-type': 'application/xml' } },
    { yol: '/oturum/giris', ham: 'x'.repeat(1_100_000), b: { 'content-type': 'application/json' } },
  ];
  for (const d of dizi) {
    let r;
    try {
      r = await k.cag(d.yol, { yontem: 'POST', govde: d.govde, ham: d.ham, baslik: d.b ?? {} });
    } catch (e) {
      // Sinir asan govdede sunucu 400 donup baglantiyi kapatirken istemci hala yaziyor olabilir (60 denemede 2 kez olculdu).
      // Bu durumda yanit yok, sizinti da yok; sunucunun ayakta kaldigi asagida dogrulanir.
      if (d.ham?.length > 1_000_000 && e.cause?.code === 'ECONNRESET') continue;
      throw e;
    }
    assert.ok(r.durum >= 400 && r.durum < 500, `durum ${r.durum}`);
    assert.deepEqual(Object.keys(r.veri).sort(), ['kod', 'parametreler']);
    assert.ok(!r.metin.includes(canary), 'girdi yansimamali');
    assert.ok(!ICERMEZ.test(r.metin), 'ic ayrinti olmamali');
  }
  assert.equal((await k.cag('/saglik')).durum, 200, 'buyuk govde sonrasi sunucu ayakta olmali');
});

test('SQL hatasi: 500 SUNUCU_HATASI, govdede ayrinti yok', async () => {
  const r = await k.cag('/qa/sql-hata');
  assert.equal(r.durum, 500);
  assert.deepEqual(r.veri, { kod: 'SUNUCU_HATASI', parametreler: {} });
});

test('BULGU: e-postadaki NUL bayti 400 olmali, 500 degil', async () => {
  const r = await k.cag('/oturum/giris', { yontem: 'POST', govde: { eposta: 'a\u0000@guvenlik.test', parola: 'x' } });
  assert.equal(r.durum, 400);
});

test('NUL bayti (B-09 sonrasi 400): gunlukte e-posta ve parola yok, govde genel', async () => {
  const e = `nul-${rastgele()}\u0000@guvenlik.test`;
  const imlec = k.s.cikti.length;
  const r = await k.cag('/oturum/giris', { yontem: 'POST', govde: { eposta: e, parola: ORTAK_PAROLA } });
  await uyu(150);
  const g = k.s.cikti.slice(imlec);
  assert.ok(!g.includes(e.split('\u0000')[0]), 'e-posta gunlukte');
  assert.ok(!g.includes(ORTAK_PAROLA), 'parola gunlukte');
  assert.ok(!r.metin.includes('nul-'));
});

test('BULGU: denetim yazilamazsa yeniden dogrulama hakki verilmemeli', async () => {
  const u = await k.kullaniciEkle();
  const { bilet, kod } = await k.biletAl(u);
  const r = await k.cag('/oturum/kod', { yontem: 'POST', govde: { girisBileti: bilet, kod } });
  const c = `akademi_oturum=${/akademi_oturum=([^;]+)/.exec(r.cerezler[0])[1]}`;
  await k.m`REVOKE INSERT ON sistem.denetim_kaydi FROM akademi_app`;
  let d;
  try {
    d = await k.cag('/oturum/yeniden-dogrula', { yontem: 'POST', cerez: c, baslik: WEB, govde: { parola: ORTAK_PAROLA } });
  } finally {
    await k.m`GRANT INSERT ON sistem.denetim_kaydi TO akademi_app`;
  }
  assert.equal(d.durum, 500);
  assert.equal((await k.cag('/qa/hassas', { yontem: 'POST', cerez: c, baslik: WEB })).durum, 403, 'denetimsiz hak acik kalmamali');
});

test('denetim yazilamazsa tam giris atomik: oturum acilmaz, kod tuketilmez', async () => {
  const u = await k.kullaniciEkle();
  const { bilet, kod } = await k.biletAl(u);
  await k.m`REVOKE INSERT ON sistem.denetim_kaydi FROM akademi_app`;
  let d;
  try {
    d = await k.cag('/oturum/kod', { yontem: 'POST', govde: { girisBileti: bilet, kod } });
  } finally {
    await k.m`GRANT INSERT ON sistem.denetim_kaydi TO akademi_app`;
  }
  assert.equal(d.durum, 500);
  const [{ n }] = await k.m`SELECT count(*)::int AS n FROM kimlik.oturum WHERE kullanici_id = ${u.id}`;
  assert.equal(n, 0);
  assert.equal((await k.cag('/oturum/kod', { yontem: 'POST', govde: { girisBileti: bilet, kod } })).durum, 200);
});

test('tum akis gunlugu: parola, bilet, belirtec, ozet, Authorization ve Cookie degeri yazilmaz; kod yalniz gelistirmeKodu satirinda', async () => {
  const u = await k.kullaniciEkle();
  const imlec = k.s.cikti.length;
  const { bilet, kod } = await k.biletAl(u);
  await k.cag('/oturum/kod', { yontem: 'POST', govde: { girisBileti: bilet, kod: yanlisKod(kod) } });
  const r = await k.cag('/oturum/kod', { yontem: 'POST', govde: { girisBileti: bilet, kod } });
  const belirtec = /akademi_oturum=([^;]+)/.exec(r.cerezler[0])[1];
  const c = `akademi_oturum=${belirtec}`;
  await k.cag('/oturum/yeniden-dogrula', { yontem: 'POST', cerez: c, baslik: WEB, govde: { parola: ORTAK_PAROLA } });
  await k.cag('/oturum/yeniden-dogrula', { yontem: 'POST', cerez: c, baslik: WEB, govde: { parola: 'yanlis-QA-parola' } });
  await k.cag('/oturum/ben', { bearer: belirtec });
  await k.cag('/oturum/ben', { cerez: c, baslik: { 'proxy-authorization': `Basic ${belirtec}`, 'x-auth-token': belirtec } });
  await k.cag('/qa/sql-hata');
  await uyu(200);
  const g = k.s.cikti.slice(imlec);
  assert.ok(!g.includes(ORTAK_PAROLA), 'parola gunlukte');
  assert.ok(!g.includes('yanlis-QA-parola'), 'yanlis parola gunlukte');
  assert.ok(!g.includes(bilet), 'bilet gunlukte');
  assert.ok(!g.includes(belirtec), 'belirtec gunlukte');
  assert.ok(!g.includes(sha256(belirtec)), 'belirtec ozeti gunlukte');
  assert.ok(!g.includes('scrypt$'), 'parola ozeti gunlukte');
  assert.ok(!g.includes(u.eposta), 'e-posta gunlukte');
  const kodSatirlari = g.split('\n').filter((s) => s.includes(kod));
  assert.ok(kodSatirlari.every((s) => s.includes('gelistirmeKodu')), 'kod baska satirda');
  assert.ok(g.includes('beklenmeyen hata'), 'SQL hatasi gunluge duser');
});

test('gunluk: izlenen sorgu parametreleri (kod, parola, token) maskelenir', async () => {
  const c = `MASK${rastgele()}`;
  const imlec = k.s.cikti.length;
  await k.cag(`/oturum/ben?kod=${c}&parola=${c}&token=${c}&sifre=${c}`);
  await uyu(150);
  assert.ok(!k.s.cikti.slice(imlec).includes(c));
});

test('BULGU: belirtec, bilet ve e-posta sorgu parametreleri de gunlukte maskelenmeli', async () => {
  const c = `MASK${rastgele()}`;
  const imlec = k.s.cikti.length;
  await k.cag(`/oturum/ben?belirtec=${c}&girisBileti=${c}&eposta=${c}`);
  await uyu(150);
  assert.ok(!k.s.cikti.slice(imlec).includes(c));
});

test('BULGU: X-Giris-Bileti/X-Belirtec gibi ozel basliklar gunlukte maskelenmeli', async () => {
  const c = `MASK${rastgele()}`;
  const imlec = k.s.cikti.length;
  await k.cag('/oturum/ben', { baslik: { 'x-giris-bileti': c, 'x-belirtec': c } });
  await uyu(150);
  assert.ok(!k.s.cikti.slice(imlec).includes(c));
});

test('denetim: basarili/basarisiz olaylarin hepsi gercekten yazilir; ip, cihaz, istek_id dolu', async () => {
  const u = await k.kullaniciEkle();
  await k.cag('/oturum/giris', { yontem: 'POST', govde: { eposta: u.eposta, parola: 'yanlis' }, baslik: { 'user-agent': 'QA-Tarayici/1' } });
  const { bilet, kod } = await k.biletAl(u, { 'user-agent': 'QA-Tarayici/1' });
  await k.cag('/oturum/kod', { yontem: 'POST', govde: { girisBileti: bilet, kod: yanlisKod(kod) }, baslik: { 'user-agent': 'QA-Tarayici/1' } });
  const r = await k.cag('/oturum/kod', { yontem: 'POST', govde: { girisBileti: bilet, kod }, baslik: { 'user-agent': 'QA-Tarayici/1' } });
  const c = `akademi_oturum=${/akademi_oturum=([^;]+)/.exec(r.cerezler[0])[1]}`;
  await k.cag('/oturum/yeniden-dogrula', { yontem: 'POST', cerez: c, baslik: WEB, govde: { parola: 'yanlis' } });
  await k.cag('/oturum/yeniden-dogrula', { yontem: 'POST', cerez: c, baslik: WEB, govde: { parola: ORTAK_PAROLA } });
  await k.cag('/oturum/cikis', { yontem: 'POST', cerez: c, baslik: WEB });
  const d = await k.denetimler(u.id);
  const sira = d.map((x) => x.eylem);
  assert.deepEqual(sira, [
    'oturum.giris_basarisiz', 'oturum.kod_gonderildi', 'oturum.kod_hatasi', 'oturum.giris_basarili',
    'oturum.yeniden_dogrulama_basarisiz', 'oturum.yeniden_dogrulama_basarili', 'oturum.cikis',
  ]);
  assert.ok(d.every((x) => x.ip === '127.0.0.1' && x.istek_id));
  assert.ok(d.slice(0, 4).every((x) => x.cihaz === 'QA-Tarayici/1'));
  assert.equal(d[0].sonra.neden, 'parola');
  const metin = JSON.stringify(d);
  assert.ok(!metin.includes(ORTAK_PAROLA) && !metin.includes(bilet) && !metin.includes(kod), 'denetimde gizli deger');
});

test('denetim: bilinmeyen e-posta duz yazilmaz, nedeni kayitta; pasif/rolsuz nedenleri ayri', async () => {
  const e = `yok-${rastgele()}@guvenlik.test`;
  const imza = `QA-${rastgele()}`;
  await k.cag('/oturum/giris', { yontem: 'POST', govde: { eposta: e, parola: 'x' }, baslik: { 'user-agent': imza } });
  const [s] = await k.m`SELECT sonra::text AS t, sonra FROM sistem.denetim_kaydi WHERE cihaz = ${imza}`;
  assert.equal(s.sonra.neden, 'bilinmeyen_eposta');
  assert.equal(s.sonra.epostaOzet, sha256(e));
  assert.ok(!s.t.includes(e));
  const p = await k.kullaniciEkle({ durum: 'pasif' });
  await k.cag('/oturum/giris', { yontem: 'POST', govde: { eposta: p.eposta, parola: p.parola } });
  assert.equal((await k.denetimler(p.id))[0].sonra.neden, 'hesap_durumu');
  const n = await k.kullaniciEkle({ roller: [] });
  await k.cag('/oturum/giris', { yontem: 'POST', govde: { eposta: n.eposta, parola: n.parola } });
  assert.equal((await k.denetimler(n.id))[0].sonra.neden, 'rolsuz');
});

test('denetim: sinir asimi limit basina bir kez yazilir (kayit tablosu sisirilemez)', async () => {
  const imza = `QA-${rastgele()}`;
  const u = await k.kullaniciEkle();
  for (let i = 0; i < 14; i++) await k.cag('/oturum/giris', { yontem: 'POST', govde: { eposta: u.eposta, parola: 'x' }, baslik: { 'user-agent': imza } });
  const s = await k.m`SELECT sonra FROM sistem.denetim_kaydi WHERE cihaz = ${imza} AND eylem = 'oturum.sinir_asildi'`;
  assert.equal(s.length, 1);
  // B-06 sonrasi tek IP'den ilk asilan sinir hesap+IP sayacidir; tam hesap sayaci bu denemelerle dolmaz.
  assert.equal(s[0].sonra.kapsam, 'giris_hesap_ip');
});

test('BULGU: sinir_asildi kaydi hangi hesabin hedef alindigini (ozetle) gostermeli', async () => {
  const imza = `QA-${rastgele()}`;
  const u = await k.kullaniciEkle();
  for (let i = 0; i < 11; i++) await k.cag('/oturum/giris', { yontem: 'POST', govde: { eposta: u.eposta, parola: 'x' }, baslik: { 'user-agent': imza } });
  const [s] = await k.m`SELECT aktor_id, nesne_id, sonra FROM sistem.denetim_kaydi WHERE cihaz = ${imza} AND eylem = 'oturum.sinir_asildi'`;
  assert.ok(s.aktor_id === u.id || s.nesne_id === u.id || s.sonra.epostaOzet === sha256(u.eposta));
});

test('denetim kaydi uygulama rolunce degistirilemez/silinemez', async () => {
  const a = appBaglan();
  try {
    await assert.rejects(a`UPDATE sistem.denetim_kaydi SET eylem = 'x'`, (e) => e.code === '42501');
    await assert.rejects(a`DELETE FROM sistem.denetim_kaydi`, (e) => e.code === '42501');
    await assert.rejects(a`TRUNCATE sistem.denetim_kaydi`, (e) => e.code === '42501');
  } finally { await a.end({ timeout: 5 }); }
});

test('veritabaninda duz parola, kod, bilet, belirtec yok', async () => {
  const u = await k.kullaniciEkle();
  const { bilet, kod } = await k.biletAl(u);
  const r = await k.cag('/oturum/kod', { yontem: 'POST', govde: { girisBileti: bilet, kod } });
  const belirtec = /akademi_oturum=([^;]+)/.exec(r.cerezler[0])[1];
  const [o] = await k.m`SELECT row_to_json(o)::text AS t FROM kimlik.oturum o WHERE kullanici_id = ${u.id}`;
  const [d] = await k.m`SELECT row_to_json(d)::text AS t FROM kimlik.dogrulama_kodu d WHERE kullanici_id = ${u.id}`;
  assert.ok(!o.t.includes(belirtec));
  assert.ok(!d.t.includes(bilet) && !d.t.includes(`"${kod}"`));
});
