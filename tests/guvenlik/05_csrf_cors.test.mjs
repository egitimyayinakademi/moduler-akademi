// CSRF (X-Istemci atlatma) ve CORS. Gercek server.ts (WEB_ORIGIN varsayilan http://localhost:5173).
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { Kosum, rastgele } from './yardimci.mjs';

const k = new Kosum();
before(() => k.baslat());
after(() => k.durdur());
beforeEach(() => k.sinirlariSifirla());

const IZINLI = 'http://localhost:5173';
const canli = async (cerez) => (await k.cag('/oturum/ben', { cerez })).durum === 200;

test('cerezli POST: X-Istemci yok/bos/bosluk 403, oturum acik kalir', async () => {
  const u = await k.kullaniciEkle();
  const s = await k.girisYap(u);
  for (const baslik of [{}, { 'x-istemci': '' }, { 'x-istemci': '   ' }]) {
    const r = await k.cag('/oturum/cikis', { yontem: 'POST', cerez: s.cerez, baslik });
    assert.equal(r.durum, 403);
    assert.equal(r.veri.kod, 'ISTEMCI_BASLIGI_GEREKLI');
  }
  assert.ok(await canli(s.cerez));
});

test('sahte Bearer + cerez: CSRF muafiyeti cerezi yetkili kilmaz, oturum kapanmaz', async () => {
  const u = await k.kullaniciEkle();
  const s = await k.girisYap(u);
  for (const a of ['Bearer sahte', 'bearer sahte', 'BEARER   sahte']) {
    const r = await k.cag('/oturum/cikis', { yontem: 'POST', cerez: s.cerez, baslik: { authorization: a } });
    assert.equal(r.durum, 401, a);
  }
  assert.ok(await canli(s.cerez));
});

test('bozuk Authorization + cerez: muafiyet yok, 403', async () => {
  const u = await k.kullaniciEkle();
  const s = await k.girisYap(u);
  for (const a of ['Basic eHg6eXk=', 'Bearer', 'Bearer ', 'Bearer a b', 'Token x']) {
    const r = await k.cag('/oturum/cikis', { yontem: 'POST', cerez: s.cerez, baslik: { authorization: a } });
    assert.equal(r.durum, 403, a);
  }
  assert.ok(await canli(s.cerez));
});

test('cerez adi oyunlari: ikinci/ve benzer ad, bos deger', async () => {
  const u = await k.kullaniciEkle();
  const s = await k.girisYap(u);
  // Ilk gecerli deger okunur; bos ilk deger cerez yok sayilir: iki kod yolu ayni fonksiyonu kullanir.
  assert.equal((await k.cag('/oturum/ben', { cerez: `AKADEMI_OTURUM=${s.belirtec}` })).durum, 401);
  assert.equal((await k.cag('/oturum/ben', { cerez: `x_akademi_oturum=${s.belirtec}` })).durum, 401);
  const cift = `akademi_oturum=sahte; ${s.cerez}`;
  assert.equal((await k.cag('/oturum/ben', { cerez: cift })).durum, 401);
  const r = await k.cag('/oturum/cikis', { yontem: 'POST', cerez: cift });
  assert.equal(r.durum, 403);
  assert.ok(await canli(s.cerez));
});

test('siteler arasi "basit" govde turleri girise ulasamaz (login CSRF): text/plain, form, multipart', async () => {
  const u = await k.kullaniciEkle();
  const j = JSON.stringify({ eposta: u.eposta, parola: u.parola });
  for (const [tur, ham] of [
    ['text/plain', j],
    ['application/x-www-form-urlencoded', `eposta=${encodeURIComponent(u.eposta)}&parola=x`],
    ['multipart/form-data; boundary=x', '--x--'],
  ]) {
    const r = await k.cag('/oturum/giris', { yontem: 'POST', ham, baslik: { 'content-type': tur, origin: 'http://kotu.test' } });
    assert.equal(r.durum, 400, tur);
    assert.equal(r.veri.kod, 'DOGRULAMA_HATASI');
    assert.equal(r.baslik.get('access-control-allow-origin'), null);
  }
});

test('oturum uclarinda GET ile durum degisikligi yok (SameSite=Lax ust duzey gezinme)', async () => {
  const u = await k.kullaniciEkle();
  const s = await k.girisYap(u);
  const r = await k.cag('/oturum/cikis', { cerez: s.cerez, baslik: { 'x-http-method-override': 'POST' } });
  assert.ok(r.durum >= 400);
  const r2 = await k.cag('/oturum/cikis?_method=POST', { cerez: s.cerez });
  assert.ok(r2.durum >= 400);
  assert.ok(await canli(s.cerez));
});

test('CORS: izinli koken kimlik bilgili basliklari alir', async () => {
  const r = await k.cag('/oturum/ben', { baslik: { origin: IZINLI } });
  assert.equal(r.baslik.get('access-control-allow-origin'), IZINLI);
  assert.equal(r.baslik.get('access-control-allow-credentials'), 'true');
  assert.match(r.baslik.get('vary') ?? '', /origin/i);
  const o = await k.cag('/oturum/cikis', { yontem: 'OPTIONS', baslik: { origin: IZINLI, 'access-control-request-method': 'POST', 'access-control-request-headers': 'x-istemci' } });
  assert.equal(o.durum, 204);
  assert.match(o.baslik.get('access-control-allow-headers'), /X-Istemci/);
});

for (const koken of ['null', 'http://kotu.test', `${IZINLI}.kotu.test`, 'http://localhost:51730', 'https://localhost:5173', 'HTTP://LOCALHOST:5173', 'http://127.0.0.1:5173', `${IZINLI}/`, `${IZINLI}, http://kotu.test`]) {
  test(`CORS: izinsiz koken yansitilmaz: ${koken}`, async () => {
    const r = await k.cag('/oturum/ben', { baslik: { origin: koken } });
    assert.equal(r.baslik.get('access-control-allow-origin'), null);
    assert.equal(r.baslik.get('access-control-allow-credentials'), null);
    const o = await k.cag('/oturum/cikis', { yontem: 'OPTIONS', baslik: { origin: koken, 'access-control-request-method': 'POST', 'access-control-request-headers': 'x-istemci' } });
    assert.equal(o.baslik.get('access-control-allow-origin'), null, 'on kontrol izni yok');
    assert.equal(o.baslik.get('access-control-allow-headers'), null);
  });
}

test('izinsiz kokenin on kontrol olmadan yapabilecegi istek: cerez + basit POST, X-Istemci yok -> 403', async () => {
  const u = await k.kullaniciEkle();
  const s = await k.girisYap(u);
  const r = await k.cag('/oturum/cikis', { yontem: 'POST', cerez: s.cerez, ham: '{}', baslik: { 'content-type': 'text/plain', origin: 'http://kotu.test' } });
  assert.equal(r.durum, 403);
  assert.ok(await canli(s.cerez));
});

test('BULGU: sunucu izinsiz Origin ile gelen cerezli yazmayi reddetmeli (savunma derinligi)', async () => {
  const u = await k.kullaniciEkle();
  const s = await k.girisYap(u);
  const r = await k.cag('/oturum/cikis', { yontem: 'POST', cerez: s.cerez, baslik: { 'x-istemci': 'web', origin: `http://kotu-${rastgele(2)}.test` } });
  assert.equal(r.durum, 403);
});
