// Giris bileti ve dogrulama kodu saldirilari. Gercek server.ts.
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { Kosum, yanlisKod } from './yardimci.mjs';

const k = new Kosum();
before(() => k.baslat());
after(() => k.durdur());
beforeEach(() => k.sinirlariSifirla());

const kodDene = (girisBileti, kod, baslik = {}) => k.cag('/oturum/kod', { yontem: 'POST', govde: { girisBileti, kod }, baslik });
const oturumSay = async (id) => (await k.m`SELECT count(*)::int AS n FROM kimlik.oturum WHERE kullanici_id = ${id}`)[0].n;

test('bilet baska hesabin koduyla, kod baska hesabin biletiyle gecmez; ayni 401', async () => {
  const a = await k.kullaniciEkle();
  const b = await k.kullaniciEkle();
  const ba = await k.biletAl(a);
  const bb = await k.biletAl(b);
  // Olasi cakisma (1/1e6) testi bozmasin diye: kodlar farkliysa capraz dene.
  if (ba.kod !== bb.kod) {
    const r1 = await kodDene(ba.bilet, bb.kod);
    const r2 = await kodDene(bb.bilet, ba.kod);
    assert.equal(r1.durum, 401);
    assert.equal(r1.veri.kod, 'KOD_GECERSIZ');
    assert.equal(r2.durum, 401);
    assert.deepEqual(r1.veri, r2.veri);
  }
  // Capraz deneme hesabi acmaz; dogru esleme hala calisir ve dogru hesabi acar.
  assert.equal(await oturumSay(a.id), 0);
  const r = await kodDene(ba.bilet, ba.kod);
  assert.equal(r.durum, 200);
  assert.equal(r.veri.kullanici.id, a.id);
});

test('suresi gecmis bilet dogru kodla reddedilir', async () => {
  const u = await k.kullaniciEkle();
  const { bilet, kod } = await k.biletAl(u);
  await k.m`UPDATE kimlik.dogrulama_kodu SET bitis_at = now() - interval '1 second' WHERE kullanici_id = ${u.id}`;
  const r = await kodDene(bilet, kod);
  assert.equal(r.durum, 401);
  assert.equal(r.veri.kod, 'KOD_GECERSIZ');
  assert.equal(await oturumSay(u.id), 0);
});

test('bilet ikinci kez kullanilamaz', async () => {
  const u = await k.kullaniciEkle();
  const { bilet, kod } = await k.biletAl(u);
  assert.equal((await kodDene(bilet, kod)).durum, 200);
  assert.equal((await kodDene(bilet, kod)).durum, 401);
  assert.equal(await oturumSay(u.id), 1);
});

test('bilet oturum belirteci ya da cerez yerine gecmez', async () => {
  const u = await k.kullaniciEkle();
  const { bilet } = await k.biletAl(u);
  assert.equal((await k.cag('/oturum/ben', { bearer: bilet })).durum, 401);
  assert.equal((await k.cag('/oturum/ben', { cerez: `akademi_oturum=${bilet}` })).durum, 401);
});

test('kod bicim oyunlari: bosluk, tam genislik rakam, eksik/uzun, dizi', async () => {
  const u = await k.kullaniciEkle();
  const { bilet, kod } = await k.biletAl(u);
  const tamGenislik = [...kod].map((c) => String.fromCodePoint(0xff10 + Number(c))).join('');
  assert.equal((await kodDene(bilet, `${kod} `)).durum, 401);
  assert.equal((await kodDene(bilet, tamGenislik)).durum, 401);
  // 400 dogrulama hatalari deneme harcamaz.
  assert.equal((await kodDene(bilet, '1'.repeat(17))).durum, 400);
  assert.equal((await kodDene(bilet, [kod])).durum, 400);
  assert.equal((await k.cag('/oturum/kod', { yontem: 'POST', govde: { girisBileti: bilet, kod: { $ne: 1 } } })).durum, 400);
  const [{ deneme_sayisi }] = await k.m`SELECT deneme_sayisi FROM kimlik.dogrulama_kodu WHERE kullanici_id = ${u.id}`;
  assert.equal(deneme_sayisi, 2);
  assert.equal((await kodDene(bilet, kod)).durum, 200);
});

test('kaba kuvvet: 5 yanlis sonra dogru kod da reddedilir', async () => {
  const u = await k.kullaniciEkle();
  const { bilet, kod } = await k.biletAl(u);
  for (let i = 0; i < 5; i++) assert.equal((await kodDene(bilet, yanlisKod(kod, i))).durum, 401);
  assert.equal((await kodDene(bilet, kod)).durum, 401);
  assert.equal(await oturumSay(u.id), 0);
});

test('kaba kuvvet: 4 yanlis + dogru gecer (sinir bir eksik degil)', async () => {
  const u = await k.kullaniciEkle();
  const { bilet, kod } = await k.biletAl(u);
  for (let i = 0; i < 4; i++) await kodDene(bilet, yanlisKod(kod, i));
  assert.equal((await kodDene(bilet, kod)).durum, 200);
});

test('sifirlama hilesi: yeni kod eski bileti oldurur; 10 giris x 5 deneme ustu 429', async () => {
  const u = await k.kullaniciEkle();
  const ilk = await k.biletAl(u);
  const ikinci = await k.biletAl(u);
  assert.equal((await kodDene(ilk.bilet, ilk.kod)).durum, 401, 'eski bilet ve eski kod olu');
  for (let i = 0; i < 5; i++) await kodDene(ikinci.bilet, yanlisKod(ikinci.kod, i));
  // 3..10. girisler de kabul edilir; 11. giris 429. Yani pencere basina en cok 10 bilet.
  for (let i = 3; i <= 10; i++) await k.biletAl(u);
  const r = await k.cag('/oturum/giris', { yontem: 'POST', govde: { eposta: u.eposta, parola: u.parola } });
  assert.equal(r.durum, 429, 'parolayi bilen de 11. kodu uretemez');
  assert.equal(r.veri.kod, 'COK_FAZLA_DENEME');
  const [{ n }] = await k.m`SELECT count(*)::int AS n FROM kimlik.dogrulama_kodu WHERE kullanici_id = ${u.id}`;
  assert.equal(n, 10);
  // Basarisiz kod sayaci sifirlamaz: yanlis kod hesap sayacini degistirmedi, tam giris olmadan azalmaz.
  const [{ acik }] = await k.m`SELECT count(*)::int AS acik FROM kimlik.dogrulama_kodu
    WHERE kullanici_id = ${u.id} AND kullanildi_at IS NULL AND bitis_at > now()`;
  assert.equal(acik, 1, 'ayni anda tek gecerli kod');
});

// Ilk surum 10 tur x 5 yanlis bekliyordu. Kilit (karar 07: 24 saatte 20 hata) 4 turda devreye girdigi icin 5. turda bilet
// alinamaz; beklenti kilit esigine cekildi. Parolayi bilmeyen kilidi goremez (numaralandirma yok).
test('BULGU: parolayi bilen saldirgan icin kumulatif kod hatasi sinirlanmali (pencere bitince sayac sifirdan)', async () => {
  const u = await k.kullaniciEkle();
  for (let tur = 0; tur < 4; tur++) {
    const { bilet, kod } = await k.biletAl(u);
    for (let i = 0; i < 5; i++) await kodDene(bilet, yanlisKod(kod, i));
  }
  await k.m`UPDATE kimlik.giris_siniri SET pencere_bitis = now() - interval '1 second'`;
  const r = await k.cag('/oturum/giris', { yontem: 'POST', govde: { eposta: u.eposta, parola: u.parola } });
  assert.notEqual(r.durum, 200, '20 hatali koddan sonra hesap ek engel gormeli');
  assert.equal(r.durum, 429);
  assert.ok(Number(r.veri.parametreler.retryAfter) > 3600, 'kilit pencereyle birlikte surer');
  const y = await k.cag('/oturum/giris', { yontem: 'POST', govde: { eposta: u.eposta, parola: 'yanlis' } });
  assert.equal(y.durum, 401, 'parolayi bilmeyen kilidi gormez');
  const eylemler = (await k.denetimler(u.id)).map((d) => d.eylem);
  assert.ok(eylemler.includes('oturum.kod_kilitlendi'));
});

test('esszamanli: 30 paralel yanlis kod deneme sayacini 5te tutar, sonra dogru kod da gecmez', async () => {
  const u = await k.kullaniciEkle();
  const { bilet, kod } = await k.biletAl(u);
  const s = await Promise.all(Array.from({ length: 30 }, (_, i) => kodDene(bilet, yanlisKod(kod, i))));
  assert.ok(s.every((r) => r.durum === 401));
  const [{ deneme_sayisi }] = await k.m`SELECT deneme_sayisi FROM kimlik.dogrulama_kodu WHERE kullanici_id = ${u.id}`;
  assert.equal(deneme_sayisi, 5);
  assert.equal((await kodDene(bilet, kod)).durum, 401);
});

test('esszamanli: 12 paralel dogru kod yalniz BIR oturum acar', async () => {
  const u = await k.kullaniciEkle();
  const { bilet, kod } = await k.biletAl(u);
  const s = await Promise.all(Array.from({ length: 12 }, () => kodDene(bilet, kod)));
  assert.equal(s.filter((r) => r.durum === 200).length, 1);
  assert.equal(s.filter((r) => r.durum === 401).length, 11);
  assert.equal(await oturumSay(u.id), 1);
});

test('esszamanli: yanlis ve dogru karisik; 5 deneme hakki hic asilmaz', async () => {
  const u = await k.kullaniciEkle();
  const { bilet, kod } = await k.biletAl(u);
  // Dogru kod sirada 20. olarak gonderilir; yanlislar hakki bitirdiyse gecmemesi beklenir.
  const dizi = Array.from({ length: 20 }, (_, i) => (i === 19 ? kod : yanlisKod(kod, i)));
  await Promise.all(dizi.map((c) => kodDene(bilet, c)));
  const [{ deneme_sayisi }] = await k.m`SELECT deneme_sayisi FROM kimlik.dogrulama_kodu WHERE kullanici_id = ${u.id}`;
  assert.ok(deneme_sayisi <= 5);
  assert.ok((await oturumSay(u.id)) <= 1);
});

// ARALIKLI yaris (duzeltme oncesi 28 turda 1 kez goruldu): tek tur kanit degildir, dongude de calistirin.
test('BULGU: esszamanli girislerde de ayni anda tek gecerli kod olmali', async () => {
  const u = await k.kullaniciEkle();
  const s = await Promise.all(Array.from({ length: 8 }, () => k.cag('/oturum/giris', { yontem: 'POST', govde: { eposta: u.eposta, parola: u.parola } })));
  assert.ok(s.every((r) => r.durum === 200), 'yarisi kaybeden istek hata almamali');
  const [{ acik }] = await k.m`SELECT count(*)::int AS acik FROM kimlik.dogrulama_kodu
    WHERE kullanici_id = ${u.id} AND kullanildi_at IS NULL AND bitis_at > now()`;
  assert.equal(acik, 1);
});

test('DB sizintisi: kod_ozet ve bilet_ozet duz kod/bilet icermez; bilinen kod ozetten dogrulanamaz', async () => {
  const u = await k.kullaniciEkle();
  const { bilet, kod } = await k.biletAl(u);
  const [d] = await k.m`SELECT bilet_ozet, kod_ozet FROM kimlik.dogrulama_kodu WHERE kullanici_id = ${u.id}`;
  assert.ok(!d.kod_ozet.includes(kod) && !d.bilet_ozet.includes(bilet));
  assert.match(d.kod_ozet, /^[0-9a-f]{64}$/);
  // bilet_ozet bilet yerine gecmez.
  assert.equal((await kodDene(d.bilet_ozet, kod)).durum, 401);
});
