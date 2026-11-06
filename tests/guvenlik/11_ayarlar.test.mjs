// /ayarlar: yetki, yeniden dogrulama, surum yarisi, write skew, tur/aralik, gerekce, denetim atomikligi.
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { IPTAL, KONTROL, Kosum11, TUM_ROLLER, VARSAYILAN, WEB } from './11_yardimci.mjs';
import { rastgele, sha256 } from './yardimci.mjs';
import { appBaglan } from '../pg/yardimci.mjs';

const k = new Kosum11();
before(() => k.baslat());
after(async () => { await k.ayarSifirla(); await k.durdur(); });
beforeEach(async () => { await k.sinirlariSifirla(); await k.ayarSifirla(); });

const iste = (deger, surum = 1, gerekce = 'QA denemesi') => ({ deger, surum, gerekce });
const denetimSay = async (id) => Number((await k.m`SELECT count(*) n FROM sistem.denetim_kaydi WHERE aktor_id = ${id} AND eylem = 'ayar.guncellendi'`)[0].n);

test('rol matrisi: GET ve PUT yalniz Super yonetici ve Yonetici; digerlerine 403, govdede izin adi yok; reauth izni atlatmaz', async () => {
  for (const rol of TUM_ROLLER) {
    const s = await k.personel([rol]);
    const yetkili = rol === 'super_yonetici' || rol === 'yonetici';
    const g = await k.cag('/ayarlar', { cerez: s.cerez });
    assert.equal(g.durum, yetkili ? 200 : 403, `GET ${rol}`);
    await k.dogrula(s);
    const surum = (await k.ayarDurumu())['telafi.gecerlilik_gun'].surum;
    const p = await k.put(s, 'telafi.gecerlilik_gun', iste(60 + TUM_ROLLER.indexOf(rol) + 1, surum));
    assert.equal(p.durum, yetkili ? 200 : 403, `PUT ${rol}`);
    if (!yetkili) assert.deepEqual(p.veri, { kod: 'YETKISIZ', parametreler: {} });
  }
  assert.equal((await k.cag('/ayarlar')).durum, 401);
  assert.equal((await k.cag(`/ayarlar/${IPTAL}`, { yontem: 'PUT', govde: iste(7) })).durum, 401);
});

test('yeniden dogrulama atlatma: dogrulamasiz, yanlis sifre, baska oturum, suresi gecmis, mobil Bearer hepsi 403; yazim ve denetim yok', async () => {
  const u = await k.kullaniciEkle({ roller: ['yonetici'] });
  const a = await k.girisYap(u);
  const b = await k.girisYap(u);
  const m = await k.girisYap(u, { mobil: true });
  const once = await k.ayarDurumu();
  assert.equal((await k.put(a, IPTAL, iste(7))).veri.kod, 'YENIDEN_DOGRULAMA_GEREKLI');
  assert.notEqual((await k.dogrula(a, 'yanlis-parola-qa')).durum, 204);
  assert.equal((await k.put(a, IPTAL, iste(7))).veri.kod, 'YENIDEN_DOGRULAMA_GEREKLI');
  assert.equal((await k.dogrula(a)).durum, 204);
  assert.equal((await k.put(b, IPTAL, iste(7))).veri.kod, 'YENIDEN_DOGRULAMA_GEREKLI', 'baska web oturumu');
  const mr = await k.cag(`/ayarlar/${IPTAL}`, { yontem: 'PUT', bearer: m.belirtec, govde: iste(7) });
  assert.equal(mr.veri.kod, 'YENIDEN_DOGRULAMA_GEREKLI', 'mobil oturum');
  await k.m`UPDATE kimlik.oturum SET yeniden_dogrulama_at = now() - interval '301 seconds' WHERE belirtec_ozet = ${sha256(a.belirtec)}`;
  assert.equal((await k.put(a, IPTAL, iste(7))).veri.kod, 'YENIDEN_DOGRULAMA_GEREKLI', 'suresi gecen');
  assert.deepEqual(await k.ayarDurumu(), once);
  assert.equal(await denetimSay(u.id), 0);
});

test('reauth yoksa gecersiz govde de 403 (dogrulama kahini yok); yontem ve yol oyunlari yazmaz', async () => {
  const s = await k.personel(['yonetici']);
  assert.equal((await k.put(s, IPTAL, { deger: 'x' })).veri.kod, 'YENIDEN_DOGRULAMA_GEREKLI');
  await k.dogrula(s);
  const once = await k.ayarDurumu();
  const denemeler = [
    { yol: `/ayarlar/${IPTAL}`, yontem: 'POST', ek: { 'x-http-method-override': 'PUT' } },
    { yol: `/ayarlar/${IPTAL}`, yontem: 'PATCH' },
    { yol: `/ayarlar/${IPTAL}?_method=PUT`, yontem: 'POST' },
    { yol: `/ayarlar/${IPTAL}/`, yontem: 'PUT' },
    { yol: `//ayarlar/${IPTAL}`, yontem: 'PUT' },
    { yol: `/AYARLAR/${IPTAL}`, yontem: 'PUT' },
    { yol: '/ayarlar', yontem: 'PUT' },
  ];
  for (const d of denemeler) {
    const r = await k.cag(d.yol, { yontem: d.yontem, cerez: s.cerez, baslik: { ...WEB, ...d.ek }, govde: iste(7) });
    assert.ok(r.durum === 404 || r.durum === 403, `${d.yontem} ${d.yol}: ${r.durum}`);
  }
  assert.deepEqual(await k.ayarDurumu(), once);
});

test('CSRF: X-Istemci yoksa, izinsiz Origin ise, text/plain ve text/csv ile PUT yazilamaz', async () => {
  const s = await k.personel(['yonetici']);
  await k.dogrula(s);
  const yaz = (baslik, gv = { govde: iste(7) }) => k.cag(`/ayarlar/${IPTAL}`, { yontem: 'PUT', cerez: s.cerez, baslik, ...gv });
  assert.equal((await yaz({})).veri.kod, 'ISTEMCI_BASLIGI_GEREKLI');
  assert.equal((await yaz({ ...WEB, origin: 'https://kotu.example' })).veri.kod, 'KOKEN_REDDEDILDI');
  assert.equal((await yaz({ ...WEB, 'content-type': 'text/plain' }, { ham: JSON.stringify(iste(7)) })).durum, 400, 'text/plain');
  assert.equal((await yaz({ ...WEB, 'content-type': 'text/csv' }, { ham: JSON.stringify(iste(7)) })).durum, 400, 'text/csv');
  assert.equal((await k.ayarDurumu())[IPTAL].surum, 1);
});

test('surum yarisi: 15 paralel PUT ayni surumle: tam 1 basari, digerleri 409 guncelSurum; tek denetim', async () => {
  const s = await k.personel(['yonetici']);
  await k.dogrula(s);
  const r = await Promise.all(Array.from({ length: 15 }, (_, i) => k.put(s, 'telafi.gecerlilik_gun', iste(100 + i))));
  assert.equal(r.filter((x) => x.durum === 200).length, 1);
  const red = r.filter((x) => x.durum !== 200);
  assert.ok(red.every((x) => x.durum === 409 && x.veri.kod === 'CAKISMA' && x.veri.parametreler.guncelSurum === 2));
  assert.equal(await denetimSay(s.id), 1);
  assert.equal((await k.ayarDurumu())['telafi.gecerlilik_gun'].surum, 2);
});

test('write skew: iptal ve min kontrol ayni anda degisince [KARAR] (kontrol > iptal) 30 turda delinmez', async () => {
  const s = await k.personel(['yonetici']);
  await k.dogrula(s);
  for (let i = 0; i < 30; i++) {
    await k.ayarSifirla();
    // Her biri tek basina gecerli (iptal 20 < kontrol 24; kontrol 8 > iptal 6), birlikte kurali deler (8 <= 20).
    const [a, b] = await Promise.all([k.put(s, IPTAL, iste(20)), k.put(s, KONTROL, iste(8))]);
    const d = await k.ayarDurumu();
    assert.ok(d[KONTROL].deger > d[IPTAL].deger, `tur ${i}: kural delindi`);
    assert.equal([a, b].filter((x) => x.durum === 200).length, 1, `tur ${i}`);
    const red = a.durum === 200 ? b : a;
    assert.equal(red.durum, 400);
    assert.equal(red.veri.parametreler.kural, 'MIN_KONTROL_IPTALDEN_UZUN_OLMALI');
  }
});

test('alti anahtara paralel yazim kilitlenmez (deadlock yok), hepsi 200', async () => {
  const s = await k.personel(['yonetici']);
  await k.dogrula(s);
  const yeni = { [IPTAL]: 5, 'telafi.gecerlilik_gun': 61, [KONTROL]: 25, 'katilim.girme_sure_saat': 25, 'hak.bitis_bildirim_gun': [8, 2], 'hatirlatma.saat': [23, 2] };
  for (let t = 0; t < 5; t++) {
    await k.ayarSifirla();
    const r = await Promise.all(Object.entries(yeni).map(([a, d]) => k.put(s, a, iste(d))));
    assert.deepEqual(r.map((x) => x.durum), Array(6).fill(200));
  }
});

test('[KARAR] kural sinirlari: esitlik ihlal, bir fazla gecer, her iki yonden', async () => {
  const s = await k.personel(['yonetici']);
  await k.dogrula(s);
  assert.equal((await k.put(s, KONTROL, iste(6))).veri.parametreler.kural, 'MIN_KONTROL_IPTALDEN_UZUN_OLMALI');
  assert.equal((await k.put(s, IPTAL, iste(24))).veri.parametreler.kural, 'MIN_KONTROL_IPTALDEN_UZUN_OLMALI');
  assert.equal((await k.put(s, KONTROL, iste(7))).durum, 200);
  assert.equal((await k.put(s, IPTAL, iste(7))).durum, 400);
  assert.equal((await k.put(s, IPTAL, iste(5))).durum, 200);
});

test('tur/aralik kacaklari: hepsi 400, yazim yok; sunucu 500 vermez', async () => {
  const s = await k.personel(['yonetici']);
  await k.dogrula(s);
  const once = await k.ayarDurumu();
  const tek = ['6', 6.5, null, true, false, [6], {}, 0, -1, 169, 1e308, '', 'NaN', { $gt: 0 }];
  for (const v of tek) assert.equal((await k.put(s, IPTAL, iste(v))).durum, 400, `tek ${JSON.stringify(v)}`);
  const liste = [[], [1, 1], [1, 2, 3, 4, 5, 6], [91], [0], ['7'], 7, [1.5], [[7]], [null], '7,1', { 0: 7 }];
  for (const v of liste) assert.equal((await k.put(s, 'hak.bitis_bildirim_gun', iste(v))).durum, 400, `liste ${JSON.stringify(v)}`);
  for (const su of [0, -1, '1', 1.5, 1e21, null]) assert.equal((await k.put(s, IPTAL, { deger: 7, surum: su, gerekce: 'QA denemesi' })).durum, 400, `surum ${su}`);
  assert.equal((await k.put(s, IPTAL, { deger: 7, surum: 1, gerekce: 'QA denemesi', ek: 1 })).durum, 400, 'fazla alan');
  assert.equal((await k.put(s, IPTAL, [])).durum, 400);
  assert.equal((await k.put(s, IPTAL, 'metin')).durum, 400);
  const json = { ...WEB, 'content-type': 'application/json' };
  const proto = await k.cag(`/ayarlar/${IPTAL}`, { yontem: 'PUT', cerez: s.cerez, baslik: json, ham: '{"__proto__":{"x":1},"deger":7,"surum":1,"gerekce":"QA denemesi"}' });
  assert.equal(proto.durum, 400, '__proto__');
  for (const a of ['__proto__', 'constructor', 'toString', 'IPTAL.UCRETSIZ_SURE_SAAT', 'x%00y', 'iptal.ucretsiz_sure_saat%20']) {
    assert.equal((await k.put(s, a, iste(7))).durum, 404, a);
  }
  const derin = `{"deger":${'['.repeat(100000)}${']'.repeat(100000)},"surum":1,"gerekce":"QA denemesi"}`;
  const dr = await k.cag(`/ayarlar/${IPTAL}`, { yontem: 'PUT', cerez: s.cerez, baslik: json, ham: derin });
  assert.equal(dr.durum, 400, 'cok derin JSON');
  assert.equal((await k.cag('/saglik')).durum, 200);
  assert.deepEqual(await k.ayarDurumu(), once);
});

test('gerekce zorunlu: eksik, bos, kisa, 501, tur, NUL ve kontrol karakteri 400; 3 ve 500 sinirlari gecer ve kirpilir', async () => {
  const s = await k.personel(['yonetici']);
  await k.dogrula(s);
  for (const g of [undefined, null, '', '   ', 'ab', '  a  ', 'x'.repeat(501), 5, ['abc'], 'abc\u0000def', 'abc\u0007def']) {
    const r = await k.put(s, IPTAL, { deger: 7, surum: 1, ...(g === undefined ? {} : { gerekce: g }) });
    assert.equal(r.durum, 400, JSON.stringify(g)?.slice(0, 20));
  }
  assert.equal((await k.ayarDurumu())[IPTAL].surum, 1);
  assert.equal((await k.put(s, IPTAL, iste(7, 1, '  abc  '))).durum, 200);
  const [d] = await k.m`SELECT gerekce FROM sistem.denetim_kaydi WHERE aktor_id = ${s.id} AND eylem = 'ayar.guncellendi' ORDER BY id DESC LIMIT 1`;
  assert.equal(d.gerekce, 'abc');
  assert.equal((await k.put(s, IPTAL, iste(8, 2, 'y'.repeat(500)))).durum, 200);
});

test('gerekce saklama: yalniz denetim_kaydi.gerekce sutununda; GET /ayarlar, PUT yaniti ve gunlukte yok; SQL/HTML metin olarak kalir', async () => {
  const s = await k.personel(['yonetici']);
  await k.dogrula(s);
  const canary = `qa'canary-${rastgele()}<script>"; DROP TABLE sistem.ayar; --`;
  const r = await k.put(s, IPTAL, iste(7, 1, canary));
  assert.equal(r.durum, 200);
  assert.ok(!r.metin.includes('canary'), 'PUT yaniti');
  assert.deepEqual(Object.keys(r.veri.ayar).sort(), ['anahtar', 'birim', 'deger', 'guncellemeAt', 'surum']);
  assert.ok(!(await k.cag('/ayarlar', { cerez: s.cerez })).metin.includes('canary'), 'GET');
  const [d] = await k.m`SELECT gerekce, once, sonra, aktor_rol, ip, istek_id, nesne_id FROM sistem.denetim_kaydi WHERE aktor_id = ${s.id} AND eylem = 'ayar.guncellendi'`;
  assert.equal(d.gerekce, canary);
  assert.deepEqual(d.once, { deger: 6, surum: 1 });
  assert.deepEqual(d.sonra, { deger: 7, surum: 2 });
  assert.equal(d.aktor_rol, 'yonetici');
  assert.ok(d.ip && d.istek_id);
  assert.equal(d.nesne_id, IPTAL);
  assert.ok(!k.gunluk().includes('canary'), 'gunluk');
});

test('denetim atomikligi: denetim INSERT yetkisi yokken PUT 500, deger ve surum degismez', async () => {
  const s = await k.personel(['yonetici']);
  await k.dogrula(s);
  await k.m`REVOKE INSERT ON sistem.denetim_kaydi FROM akademi_app`;
  try {
    const r = await k.put(s, IPTAL, iste(7));
    assert.equal(r.durum, 500);
    assert.deepEqual(r.veri, { kod: 'SUNUCU_HATASI', parametreler: {} });
    const d = (await k.ayarDurumu())[IPTAL];
    assert.equal(d.deger, 6);
    assert.equal(d.surum, 1);
  } finally {
    await k.m`GRANT INSERT ON sistem.denetim_kaydi TO akademi_app`;
  }
  assert.equal((await k.put(s, IPTAL, iste(7))).durum, 200);
});

test('liste normalize: buyukten kucuge saklanir; yanitlar no-store', async () => {
  const s = await k.personel(['yonetici']);
  await k.dogrula(s);
  const r = await k.put(s, 'hatirlatma.saat', iste([1, 48, 24]));
  assert.deepEqual(r.veri.ayar.deger, [48, 24, 1]);
  assert.equal(r.baslik.get('cache-control'), 'no-store');
  const g = await k.cag('/ayarlar', { cerez: s.cerez });
  assert.equal(g.baslik.get('cache-control'), 'no-store');
  assert.deepEqual(Object.keys(VARSAYILAN).sort(), g.veri.ayarlar.map((a) => a.anahtar).sort());
});

test('uygulama rolu ayar satiri ekleyemez/silemez, anahtar degistiremez (grant)', async () => {
  const a = appBaglan();
  try {
    await assert.rejects(a`INSERT INTO sistem.ayar (anahtar, deger, birim) VALUES ('x.y', '1', 'saat')`, { code: '42501' });
    await assert.rejects(a`DELETE FROM sistem.ayar`, { code: '42501' });
    await assert.rejects(a`UPDATE sistem.ayar SET anahtar = 'x.y' WHERE anahtar = ${IPTAL}`, { code: '42501' });
  } finally { await a.end({ timeout: 5 }); }
});

test('BULGU B-24: ayni deger icin PUT no-op olmali (surum artmamali, denetim sismemeli)', async () => {
  const s = await k.personel(['yonetici']);
  await k.dogrula(s);
  const r = await k.put(s, IPTAL, iste(6));
  assert.equal(r.durum, 200);
  assert.equal((await k.ayarDurumu())[IPTAL].surum, 1, 'degismeyen deger surum artirmamali');
});

test('BULGU B-25: [KARAR] kurali veritabaninda da korunmali (uygulama rolu elle SQL ile delemez)', { todo: 'B-25 karar 08 bilincli sinir; savunma derinligi' }, async () => {
  const a = appBaglan();
  try {
    await assert.rejects(a`UPDATE sistem.ayar SET deger = '1' WHERE anahtar = ${KONTROL}`);
  } finally {
    await a.end({ timeout: 5 });
    await k.ayarSifirla();
  }
});
