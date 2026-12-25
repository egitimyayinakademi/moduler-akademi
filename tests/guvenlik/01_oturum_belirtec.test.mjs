// Oturum sabitleme, cikis sonrasi belirtec, mobil belirtece donusturme, cerez bayraklari. Gercek server.ts.
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { Kosum, cerezDegeri, rastgele, sha256 } from './yardimci.mjs';

const k = new Kosum();
before(() => k.baslat());
after(() => k.durdur());
beforeEach(() => k.sinirlariSifirla());

const ben = (o) => k.cag('/oturum/ben', o);
const WEB = { 'x-istemci': 'web' };

test('sabitleme: istekte onceden konan cerez kabul edilmez, yeni belirtec uretilir', async () => {
  const u = await k.kullaniciEkle();
  const sabit = `sabit${rastgele(16)}`;
  const { bilet, kod } = await k.biletAl(u);
  const r = await k.cag('/oturum/kod', { yontem: 'POST', govde: { girisBileti: bilet, kod }, cerez: `akademi_oturum=${sabit}`, baslik: WEB });
  assert.equal(r.durum, 200);
  const yeni = cerezDegeri(r.cerezler[0]);
  assert.ok(yeni.length >= 43 && yeni !== sabit, 'yeni belirtec uretilmeli');
  assert.equal((await ben({ cerez: `akademi_oturum=${sabit}` })).durum, 401, 'sabitlenen deger oturum olmamali');
  const [{ n }] = await k.m`SELECT count(*)::int AS n FROM kimlik.oturum WHERE belirtec_ozet = ${sha256(sabit)}`;
  assert.equal(n, 0);
});

test('sabitleme: saldirganin GECERLI oturum cerezi kurbanin tarayicisinda iken kurban girince cerez degisir', async () => {
  const saldirgan = await k.kullaniciEkle();
  const kurban = await k.kullaniciEkle();
  const s = await k.girisYap(saldirgan);
  const { bilet, kod } = await k.biletAl(kurban);
  const r = await k.cag('/oturum/kod', { yontem: 'POST', govde: { girisBileti: bilet, kod }, cerez: s.cerez, baslik: WEB });
  assert.equal(r.durum, 200);
  assert.equal(r.veri.kullanici.id, kurban.id);
  const yeni = cerezDegeri(r.cerezler[0]);
  assert.notEqual(sha256(yeni), sha256(s.belirtec));
  assert.equal((await ben({ cerez: `akademi_oturum=${yeni}` })).veri.kullanici.id, kurban.id);
  assert.equal((await ben({ cerez: s.cerez })).veri.kullanici.id, saldirgan.id, 'saldirganin belirteci kurbana baglanmaz');
});

test('cikis: cerez belirteci sonra 401 OTURUM_YOK, DB iptal_at dolu, cerez siliniyor', async () => {
  const u = await k.kullaniciEkle();
  const s = await k.girisYap(u);
  assert.equal((await ben({ cerez: s.cerez })).durum, 200);
  const c = await k.cag('/oturum/cikis', { yontem: 'POST', cerez: s.cerez, baslik: WEB });
  assert.equal(c.durum, 204);
  assert.match(c.cerezler[0], /^akademi_oturum=; /);
  assert.match(c.cerezler[0], /Max-Age=0/);
  const r = await ben({ cerez: s.cerez });
  assert.equal(r.durum, 401);
  assert.equal(r.veri.kod, 'OTURUM_YOK');
  assert.equal((await k.cag('/oturum/cikis', { yontem: 'POST', cerez: s.cerez, baslik: WEB })).durum, 401, 'ikinci cikis');
  const [o] = await k.m`SELECT iptal_at FROM kimlik.oturum WHERE belirtec_ozet = ${sha256(s.belirtec)}`;
  assert.ok(o.iptal_at);
});

test('cikis: bearer belirteci yeniden kullanilamaz; cerez olarak da gecmez', async () => {
  const u = await k.kullaniciEkle();
  const s = await k.girisYap(u, { mobil: true });
  assert.equal((await ben({ bearer: s.belirtec })).durum, 200);
  assert.equal((await k.cag('/oturum/cikis', { yontem: 'POST', bearer: s.belirtec })).durum, 204);
  assert.equal((await ben({ bearer: s.belirtec })).durum, 401);
  assert.equal((await ben({ cerez: `akademi_oturum=${s.belirtec}` })).durum, 401);
});

test('cikis yalniz o oturumu kapatir', async () => {
  const u = await k.kullaniciEkle();
  const a = await k.girisYap(u);
  const b = await k.girisYap(u);
  await k.cag('/oturum/cikis', { yontem: 'POST', cerez: a.cerez, baslik: WEB });
  assert.equal((await ben({ cerez: b.cerez })).durum, 200);
});

test('DB sizintisi: belirtec_ozet degeri belirtec olarak kullanilamaz; kurcalanmis belirtec gecmez', async () => {
  const u = await k.kullaniciEkle();
  const s = await k.girisYap(u);
  const [o] = await k.m`SELECT belirtec_ozet FROM kimlik.oturum WHERE kullanici_id = ${u.id}`;
  assert.equal((await ben({ bearer: o.belirtec_ozet })).durum, 401);
  assert.equal((await ben({ cerez: `akademi_oturum=${o.belirtec_ozet}` })).durum, 401);
  assert.equal((await ben({ cerez: `akademi_oturum=${s.belirtec}x` })).durum, 401);
});

test('suresi gecmis oturum reddedilir', async () => {
  const u = await k.kullaniciEkle();
  const s = await k.girisYap(u);
  await k.m`UPDATE kimlik.oturum SET bitis_at = now() - interval '1 second' WHERE kullanici_id = ${u.id}`;
  assert.equal((await ben({ cerez: s.cerez })).durum, 401);
});

test('mobil: X-Istemci: mobil ile cerez oturumu belirtece DONUSTURULEMEZ', async () => {
  const u = await k.kullaniciEkle();
  const s = await k.girisYap(u);
  const r = await ben({ cerez: s.cerez, baslik: { 'x-istemci': 'mobil' } });
  assert.equal(r.durum, 200);
  assert.equal(r.veri.belirtec, undefined);
  assert.equal(r.cerezler.length, 0);
  // Kod ucu bilet olmadan calismaz; cerez bilet yerine gecmez.
  const d = await k.cag('/oturum/kod', { yontem: 'POST', govde: { kod: '000000' }, cerez: s.cerez, baslik: { 'x-istemci': 'mobil' } });
  assert.equal(d.durum, 400);
  const e = await k.cag('/oturum/kod', { yontem: 'POST', govde: { girisBileti: s.belirtec, kod: '000000' }, cerez: s.cerez, baslik: { 'x-istemci': 'mobil' } });
  assert.equal(e.durum, 401, 'oturum belirteci bilet yerine gecmez');
  // Oturum basina tek satir: yeni oturum dogmadi.
  const [{ n }] = await k.m`SELECT count(*)::int AS n FROM kimlik.oturum WHERE kullanici_id = ${u.id}`;
  assert.equal(n, 1);
});

test('mobil yanit: belirtec govdede, Set-Cookie yok, Cache-Control no-store', async () => {
  const u = await k.kullaniciEkle();
  const s = await k.girisYap(u, { mobil: true });
  assert.equal(s.yanit.cerezler.length, 0);
  assert.equal(s.yanit.baslik.get('cache-control'), 'no-store');
  assert.ok(typeof s.belirtec === 'string' && s.belirtec.length >= 43);
  const [o] = await k.m`SELECT istemci FROM kimlik.oturum WHERE kullanici_id = ${u.id}`;
  assert.equal(o.istemci, 'mobil');
});

test('BULGU: tarayici koken bilgisiyle gelen istek "mobil" diyerek JS ile okunur 30 gunluk belirtec alamamali', async () => {
  const u = await k.kullaniciEkle();
  const { bilet, kod } = await k.biletAl(u);
  const r = await k.cag('/oturum/kod', {
    yontem: 'POST', govde: { girisBileti: bilet, kod },
    baslik: { 'x-istemci': 'mobil', origin: 'http://localhost:5173' },
  });
  assert.equal(typeof r.veri?.belirtec, 'undefined', 'web kokeninden belirtec donmemeli');
});

test('cerez bayraklari (gelistirme): HttpOnly, SameSite=Lax, Path=/, Max-Age 14 gun (ogrenci), Domain yok', async () => {
  const u = await k.kullaniciEkle();
  const s = await k.girisYap(u);
  const c = s.yanit.cerezler[0];
  assert.match(c, /; HttpOnly/);
  assert.match(c, /; SameSite=Lax/);
  assert.match(c, /; Path=\//);
  assert.match(c, /; Max-Age=1209600/);
  assert.doesNotMatch(c, /Domain=/i);
});

test('belirtec govdede donmez (web), yanit no-store ve guvenlik basliklari var', async () => {
  const u = await k.kullaniciEkle();
  const s = await k.girisYap(u);
  assert.equal(s.yanit.veri.belirtec, undefined);
  assert.ok(!s.yanit.metin.includes(s.belirtec), 'govdede belirtec olmamali');
  assert.equal(s.yanit.baslik.get('cache-control'), 'no-store');
  assert.equal(s.yanit.baslik.get('x-content-type-options'), 'nosniff');
  assert.equal(s.yanit.baslik.get('x-frame-options'), 'DENY');
});
