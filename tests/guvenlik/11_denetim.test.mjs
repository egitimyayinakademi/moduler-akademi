// /denetim: izin, imlec kurcalama, SQL enjeksiyonu, limit, gizli alan, baskasinin verisi, performans.
// denetim.oku hicbir PLAN rolune bagli degil: izin yalniz teste ozel rolle verilir ve sonunda silinir.
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { IPTAL, Kosum11, TUM_ROLLER, WEB } from './11_yardimci.mjs';
import { rastgele, sha256 } from './yardimci.mjs';

const k = new Kosum11();
let rol; let okur;
const imlec = (m) => Buffer.from(m, 'utf8').toString('base64url');
const oku = (s = '', cerez = okur.cerez) => k.cag(`/denetim${s}`, { cerez });
const q = (o) => `?${new URLSearchParams(o)}`;

before(async () => {
  await k.baslat();
  rol = await k.testRolu('denetim.oku');
  okur = await k.personel([rol]);
});
after(async () => { await k.rolSil(rol); await k.ayarSifirla(); await k.durdur(); });
beforeEach(() => k.sinirlariSifirla());

test('izin (karar 10): yalniz Super yonetici ve Yonetici okur; digerleri 403; kimliksiz 401; HEAD ayni', async () => {
  for (const r of ['super_yonetici', 'yonetici']) {
    const s = await k.personel([r]);
    assert.equal((await oku('', s.cerez)).durum, 200, r);
    assert.equal((await k.cag('/denetim', { yontem: 'HEAD', cerez: s.cerez })).durum, 200, `HEAD ${r}`);
  }
  for (const r of TUM_ROLLER.filter((x) => !['super_yonetici', 'yonetici'].includes(x))) {
    const s = await k.personel([r]);
    const g = await oku('', s.cerez);
    assert.equal(g.durum, 403, r);
    assert.deepEqual(g.veri, { kod: 'YETKISIZ', parametreler: {} });
    assert.equal((await k.cag('/denetim', { yontem: 'HEAD', cerez: s.cerez })).durum, 403, `HEAD ${r}`);
  }
  assert.equal((await k.cag('/denetim')).durum, 401);
  assert.equal((await oku()).durum, 200);
  assert.deepEqual(Object.keys((await oku()).veri).sort(), ['kayitlar', 'sonrakiImlec']);
});

test('izin geri alininca aninda 403', async () => {
  const r2 = await k.testRolu('denetim.oku');
  const s = await k.personel([r2, 'ogrenci']);
  assert.equal((await oku('', s.cerez)).durum, 200);
  await k.m`UPDATE kimlik.kullanici_rol SET bitis_at = now() WHERE kullanici_id = ${s.id} AND rol_kod = ${r2}`;
  assert.equal((await oku('', s.cerez)).durum, 403);
  await k.rolSil(r2);
});

test('SQL enjeksiyonu: filtreler parametreli; enjeksiyon 400, 500 yok, tablo yerinde', async () => {
  const yukler = ["' OR '1'='1", "x'; DROP TABLE sistem.denetim_kaydi; --", "x' UNION SELECT 1,2,3,4,5,6,7,8--", '%', '\\', 'a b', "1'||pg_sleep(3)||'", '\u0000', 'a'.repeat(101)];
  const once = Number((await k.m`SELECT count(*) n FROM sistem.denetim_kaydi`)[0].n);
  const t0 = Date.now();
  for (const y of yukler) {
    for (const alan of ['eylem', 'nesne', 'aktor', 'baslangic', 'bitis', 'limit']) {
      const r = await oku(q({ [alan]: y }));
      assert.equal(r.durum, 400, `${alan}: ${r.durum}`);
    }
  }
  assert.ok(Date.now() - t0 < 15000, 'pg_sleep calismamali');
  // Karakter sinifinin gecirdigi metin LIKE gibi davranmaz: _ joker degil, tam esleme.
  assert.equal((await oku(q({ eylem: 'oturum' }))).veri.kayitlar.length, 0, 'tam esleme');
  assert.equal((await oku(q({ eylem: 'oturum_giris_basarili' }))).veri.kayitlar.length, 0, '_ joker degil');
  assert.equal((await oku(q({ eylem: 'nonexistent:a-b.c_d' }))).veri.kayitlar.length, 0);
  assert.ok(Number((await k.m`SELECT count(*) n FROM sistem.denetim_kaydi`)[0].n) >= once);
});

test('imlec kurcalama: bozuk, negatif, sifir, tasma, enjeksiyon, baska surum, cok uzun 400; 500 yok; imlec yetki kazandirmaz', async () => {
  const kotu = ['zzz', imlec('v1:abc'), imlec('v1:-1'), imlec('v1:0'), imlec('v1:1 OR 1=1'), imlec("v1:1';--"), imlec('v1:99999999999999999999'),
    imlec('v1:9223372036854775808'), imlec('v2:5'), imlec('5'), imlec('v1:'), imlec('v1:1\u0000'), imlec('v1:٥'), 'x'.repeat(65), '%00', '../../etc/passwd'];
  for (const i of kotu) {
    const r = await oku(q({ imlec: i }));
    assert.equal(r.durum, 400, `${i.slice(0, 20)}: ${r.durum}`);
  }
  assert.equal((await oku(q({ imlec: imlec('v1:9223372036854775807') }))).durum, 200);
  assert.equal((await oku(q({ imlec: imlec('v1:1') }))).veri.kayitlar.length, 0);
  const izinsiz = await k.personel(['ogrenci']);
  assert.equal((await oku(q({ imlec: imlec('v1:9223372036854775807') }), izinsiz.cerez)).durum, 403);
});

test('limit: 0, negatif, 101, kesir, metin, sonsuz, tekrar 400; 100 ve 1 uyar; sonrakiImlec dogru', async () => {
  for (const l of ['0', '-1', '101', '1.5', 'abc', 'Infinity', '1e400', ' ']) {
    assert.equal((await oku(`?limit=${encodeURIComponent(l)}`)).durum, 400, l);
  }
  assert.equal((await oku('?limit=1&limit=2')).durum, 400, 'tekrar');
  assert.equal((await oku('?eylem=a&eylem=b')).durum, 400, 'dizi');
  assert.equal((await oku('?bilinmeyen=1')).durum, 400, 'fazla alan');
  assert.equal((await oku('?__proto__=1')).durum, 400, 'proto');
  const bir = await oku('?limit=1');
  assert.equal(bir.durum, 200);
  assert.equal(bir.veri.kayitlar.length, 1);
  assert.ok(bir.veri.sonrakiImlec);
  assert.ok((await oku('?limit=100')).veri.kayitlar.length <= 100);
});

test('tarih: saat dilimsiz, ters aralik, bozuk tarih 400; +03:00 bicimi (web gonderir) kabul', async () => {
  for (const b of ['2026-11-01', '2026-11-01T00:00:00', '2026-13-01T00:00:00Z', '2026-02-30T00:00:00Z', 'dun']) {
    assert.equal((await oku(q({ baslangic: b }))).durum, 400, b);
  }
  assert.equal((await oku(q({ baslangic: '2026-11-02T00:00:00Z', bitis: '2026-11-01T00:00:00Z' }))).durum, 400);
  assert.equal((await oku(q({ baslangic: '2026-11-01T00:00:00+03:00', bitis: '2026-11-07T00:00:00+03:00' }))).durum, 200);
});

test('BULGU B-26: uc tarihler 500 uretmemeli (yil 0000, 9999 + eksi ofset)', async () => {
  for (const b of ['0000-01-01T00:00:00Z', '0001-01-01T00:00:00+14:00', '9999-12-31T23:59:59-23:59']) {
    const r = await oku(q({ baslangic: b }));
    assert.ok(r.durum === 200 || r.durum === 400, `${b}: ${r.durum}`);
  }
});

test('gizli alan sizintisi: gercek akis sonrasi tum yanit: gerekce, IP, cihaz, e-posta, ozet yok; yalniz 7 alan', async () => {
  const canary = rastgele(8);
  const ua = `qa-ua-${canary}`;
  const y = await k.personel(['yonetici']);
  await k.dogrula(y);
  const gerekce = `gizli-gerekce-${canary}`;
  assert.equal((await k.put(y, IPTAL, { deger: 7, surum: (await k.ayarDurumu())[IPTAL].surum, gerekce }, { 'user-agent': ua })).durum, 200);
  const eposta = `bilinmeyen-${canary}@ornek.test`;
  await k.cag('/oturum/giris', { yontem: 'POST', govde: { eposta, parola: 'qa-yanlis-parola' }, baslik: { 'user-agent': ua } });
  await k.csv(y, `ad,soyad,dogum_tarihi\nCanary${canary},Soyad,2000-01-01\n`);
  await k.cag('/oturum/cikis', { yontem: 'POST', cerez: y.cerez, baslik: { ...WEB, 'user-agent': ua } });
  const r = await oku('?limit=100');
  assert.equal(r.durum, 200);
  assert.ok(!r.metin.includes(canary), 'canary');
  assert.ok(!r.metin.includes(sha256(eposta)), 'e-posta ozeti');
  assert.ok(!r.metin.includes(y.eposta), 'e-posta');
  assert.ok(!r.metin.includes('127.0.0.1'), 'ip');
  assert.ok(!r.metin.includes(y.belirtec) && !r.metin.includes(sha256(y.belirtec)), 'belirtec');
  for (const a of r.veri.kayitlar) assert.deepEqual(Object.keys(a).sort(), ['aktorAd', 'eylem', 'id', 'nesneId', 'nesneTur', 'ozet', 'zaman']);
  assert.equal(r.veri.kayitlar.find((a) => a.eylem === 'ayar.guncellendi').ozet, '6 -> 7');
  assert.equal(r.veri.kayitlar.find((a) => a.eylem === 'ice_aktarim.on_izleme').ozet, 'toplam=1 gecerli=1 hatali=0');
});

test('ozet: bilinmeyen eylem ve bicim disi once/sonra serbest metin sizdirmez', async () => {
  const c = `qa-ozet-${rastgele()}`;
  await k.m`INSERT INTO sistem.denetim_kaydi (eylem, nesne_tur, sonra, once) VALUES
    ('qa.bilinmeyen', 'qa', ${k.m.json({ eposta: c })}, ${k.m.json({ telefon: c })}),
    ('ayar.guncellendi', 'ayar', ${k.m.json({ deger: c })}, ${k.m.json({ deger: 1 })}),
    ('oturum.giris_basarisiz', 'kullanici', ${k.m.json({ neden: `${c}@x`, kapsam: 'A B' })}, null),
    ('ice_aktarim.on_izleme', 'ice_aktarim', ${k.m.json({ toplam: c, gecerli: 1, hatali: 1 })}, null)`;
  const r = await oku('?limit=10');
  assert.ok(!r.metin.includes(c));
  for (const a of r.veri.kayitlar.filter((x) => x.eylem === 'qa.bilinmeyen')) assert.equal(a.ozet, null);
});

test('sayfalama: 3 sayfada yineleme/atlama yok; eklenen yeni kayit araya girmez', async () => {
  const seri = rastgele(4);
  for (let i = 0; i < 7; i++) await k.m`INSERT INTO sistem.denetim_kaydi (eylem, nesne_tur) VALUES (${`qa.seri${seri}`}, 'qa')`;
  const f = { eylem: `qa.seri${seri}`, limit: '3' };
  const a = await oku(q(f));
  const b = await oku(q({ ...f, imlec: a.veri.sonrakiImlec }));
  await k.m`INSERT INTO sistem.denetim_kaydi (eylem, nesne_tur) VALUES (${`qa.seri${seri}`}, 'qa')`;
  const c = await oku(q({ ...f, imlec: b.veri.sonrakiImlec }));
  const id = [...a.veri.kayitlar, ...b.veri.kayitlar, ...c.veri.kayitlar].map((x) => BigInt(x.id));
  assert.equal(id.length, 7);
  assert.equal(new Set(id).size, 7);
  for (let i = 1; i < id.length; i++) assert.ok(id[i] < id[i - 1]);
  assert.equal(c.veri.sonrakiImlec, null);
});

test('aktor filtresi: yalniz o aktor; bicimsiz uuid 400', async () => {
  const y = await k.personel(['yonetici']);
  const r = await oku(q({ aktor: y.id, limit: '100' }));
  assert.equal(r.durum, 200);
  assert.ok(r.veri.kayitlar.length > 0);
  assert.ok(r.veri.kayitlar.every((a) => a.aktorAd === 'QA Guvenlik'));
  assert.equal((await oku(q({ aktor: 'abc' }))).durum, 400);
});

test('B-27: RFC disi uuid sunucuda temiz 400 alir; web filtresi kaldirildi, boyle istek gondermez', async () => {
  const r = await oku(q({ aktor: '00000000-0000-0000-0000-000000000001' }));
  assert.equal(r.durum, 400);
  assert.equal(r.veri.kod, 'DOGRULAMA_HATASI');
});

test('performans: 200 bin kayitta filtreli okuma 1 sn altinda (nadir filtre dahil)', { timeout: 180000 }, async (t) => {
  await k.m`INSERT INTO sistem.denetim_kaydi (eylem, nesne_tur, nesne_id, aktor_id, zaman, sonra)
    SELECT 'oturum.kod_gonderildi', 'kullanici', g::text, ${okur.id}, now() - (g || ' seconds')::interval, '{"kanal":"x"}'::jsonb FROM generate_series(1, 200000) g`;
  await k.m`ANALYZE sistem.denetim_kaydi`;
  const olc = async (ad, sorgu) => {
    const t0 = performance.now();
    const r = await oku(sorgu);
    const ms = Math.round(performance.now() - t0);
    assert.equal(r.durum, 200, ad);
    t.diagnostic(`${ad}: ${ms} ms, ${r.veri.kayitlar.length} satir`);
    return ms;
  };
  const sureler = [
    await olc('filtresiz', '?limit=100'),
    await olc('eylem-cok', q({ eylem: 'oturum.kod_gonderildi', limit: '100' })),
    await olc('eylem-nadir', q({ eylem: 'yok.yok', limit: '100' })),
    await olc('nesne-nadir', q({ nesne: 'yok', limit: '100' })),
    await olc('aktor-nadir', q({ aktor: '6f1e2d3c-4b5a-4c7d-8e9f-001122334455', limit: '100' })),
    await olc('aktor-cok', q({ aktor: okur.id, limit: '100' })),
    await olc('tarih-eski-dar', q({ baslangic: '2020-01-01T00:00:00Z', bitis: '2020-01-02T00:00:00Z', limit: '100' })),
  ];
  assert.ok(Math.max(...sureler) < 1000, `en yavas ${Math.max(...sureler)} ms`);
});
