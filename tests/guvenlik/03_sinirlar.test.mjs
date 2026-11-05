// 429 sinirlari: XFF sahteciligi, e-posta varyantlari, TRUST_PROXY, hesap kilitleme kotuye kullanimi.
import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Kosum, KOK, ORTAK_PAROLA, SERVER_TS, acilisBekle, rastgele, sha256, surecBaslat, temizOrtam, yanlisKod, PORT } from './yardimci.mjs';
import { appUrl } from '../pg/yardimci.mjs';

const k = new Kosum();
const giris = (eposta, parola, baslik = {}) => k.cag('/oturum/giris', { yontem: 'POST', govde: { eposta, parola }, baslik });
const sayac = async (kapsam, anahtar) => (await k.m`SELECT sayac FROM kimlik.giris_siniri WHERE kapsam = ${kapsam} AND anahtar_ozet = ${sha256(anahtar)}`)[0]?.sayac ?? 0;

before(() => k.baslat());
after(() => k.durdur());
beforeEach(() => k.sinirlariSifirla());

describe('gercek server.ts (TRUST_PROXY bos)', () => {
  test('X-Forwarded-For/X-Real-IP sahteciligi hesap sinirini atlatamaz', async () => {
    const u = await k.kullaniciEkle();
    for (let i = 0; i < 10; i++) {
      const r = await giris(u.eposta, 'yanlis', { 'x-forwarded-for': `10.0.0.${i}`, 'x-real-ip': `10.0.1.${i}`, 'true-client-ip': `10.0.2.${i}` });
      assert.equal(r.durum, 401);
    }
    const r = await giris(u.eposta, u.parola, { 'x-forwarded-for': '203.0.113.9' });
    assert.equal(r.durum, 429);
    assert.equal(r.veri.kod, 'COK_FAZLA_DENEME');
    assert.ok(Number(r.veri.parametreler.retryAfter) > 0);
    assert.equal(r.baslik.get('retry-after'), String(r.veri.parametreler.retryAfter));
  });

  test('XFF sahteciligi IP sinirini atlatamaz: 100 denemeden sonra her e-postaya 429', async () => {
    const E = Array.from({ length: 101 }, () => `yok-${rastgele()}@guvenlik.test`);
    // 15 paralel: scrypt kuyrugu yuzunden 101 ardisik istek uzun surer.
    const durumlar = [];
    for (let i = 0; i < E.length; i += 15) {
      const dilim = E.slice(i, i + 15).map((e, j) => giris(e, 'x', { 'x-forwarded-for': `198.51.100.${(i + j) % 255}` }));
      for (const r of await Promise.all(dilim)) durumlar.push(r.durum);
    }
    assert.equal(durumlar.filter((d) => d === 401).length, 100);
    assert.equal(durumlar.filter((d) => d === 429).length, 1);
    assert.equal(await sayac('giris_ip', '127.0.0.1'), 101);
  });

  test('denetim kaydindaki IP sahte basligi degil soket adresini yazar', async () => {
    const u = await k.kullaniciEkle();
    await giris(u.eposta, 'yanlis', { 'x-forwarded-for': '203.0.113.77' });
    const [d] = await k.denetimler(u.id);
    assert.equal(d.ip, '127.0.0.1');
  });

  test('e-posta varyantlari ayni sayaca yazar (buyuk harf, kenar boslugu, NBSP, Kelvin isareti, NFD)', async () => {
    const taban = `qak${rastgele()}ş@guvenlik.test`; // k ve s-cedilla iceren adres
    const u = await k.kullaniciEkle({ eposta: taban });
    const varyant = [
      taban.toUpperCase(), ` ${taban}`, `${taban} `, `\t${taban}\n`, ` ${taban} `,
      taban.replace('k', 'K'), taban.normalize('NFD'), taban.toUpperCase().normalize('NFD'),
      `  ${taban.toUpperCase()}\t`, taban,
    ];
    for (const v of varyant) assert.equal((await giris(v, 'yanlis')).durum, 401);
    assert.equal(await sayac('giris_hesap', taban), 10);
    const [{ n }] = await k.m`SELECT count(*)::int AS n FROM kimlik.giris_siniri WHERE kapsam = 'giris_hesap'`;
    assert.equal(n, 1, 'tum varyantlar tek anahtar');
    assert.equal((await giris(taban, u.parola)).durum, 429);
  });

  test('hesaba ulasmayan varyantlar (Turkce I, tam genislik harf) oturum vermez ve hesabi tuketmez', async () => {
    const u = await k.kullaniciEkle({ eposta: `ali${rastgele()}@guvenlik.test` });
    const v = [u.eposta.replace('i', 'İ'), u.eposta.replace('l', 'ｌ'), u.eposta.replace('a', 'ａ')];
    for (const e of v) assert.equal((await giris(e, u.parola)).durum, 401);
    assert.equal(await sayac('giris_hesap', u.eposta), 0);
  });

  test('sinir parallel asilamaz: 30 esszamanli denemede yalniz 10 islenir', async () => {
    const u = await k.kullaniciEkle();
    const s = await Promise.all(Array.from({ length: 30 }, () => giris(u.eposta, 'yanlis')));
    assert.equal(s.filter((r) => r.durum === 401).length, 10);
    assert.equal(s.filter((r) => r.durum === 429).length, 20);
  });

  test('429 ve bilinen/bilinmeyen e-posta ayni gorunur (sinir numaralandirma vermez)', async () => {
    const u = await k.kullaniciEkle();
    const yok = `yok-${rastgele()}@guvenlik.test`;
    let a; let b;
    for (let i = 0; i < 11; i++) { a = await giris(u.eposta, 'x'); b = await giris(yok, 'x'); }
    assert.equal(a.durum, 429);
    assert.equal(b.durum, 429);
    assert.equal(a.veri.kod, b.veri.kod);
    assert.ok(Math.abs(a.veri.parametreler.retryAfter - b.veri.parametreler.retryAfter) <= 2);
  });

  test('limit asimini surdurmek pencereyi uzatmaz (Retry-After artmaz)', async () => {
    const u = await k.kullaniciEkle();
    for (let i = 0; i < 11; i++) await giris(u.eposta, 'x');
    const a = await giris(u.eposta, 'x');
    const b = await giris(u.eposta, 'x');
    assert.ok(b.veri.parametreler.retryAfter <= a.veri.parametreler.retryAfter);
  });

  test('tam giris: giris_ip net 0, hesap sayaci 0', async () => {
    const u = await k.kullaniciEkle();
    await k.girisYap(u);
    assert.equal(await sayac('giris_ip', '127.0.0.1'), 0);
    assert.equal(await sayac('giris_hesap', u.eposta), 0);
  });

  test('BULGU: tam giris kod_ip sayacini da dusurmeli (okul NAT tukenmesi)', async () => {
    const u = await k.kullaniciEkle();
    await k.girisYap(u);
    assert.equal(await sayac('kod_ip', '127.0.0.1'), 0, 'basarili kod denemesi IP butcesini tuketmemeli');
  });

  // Ilk surum sayaci 100'e kurup 101. girisin 200 almasini bekliyordu. Duzeltmeden sonra basarili giris sayaci artirmaz: 100'u
  // yalniz 100 BASARISIZ deneme doldurur ve o durumda 429 dogrudur ("kod ucu 100 denemeden sonra 429"). Bu yuzden butcenin son
  // hakki (99) ile art arda tam giris sinanir; duzeltme oncesi ikinci giris 429 alirdi.
  test('BULGU: basarili girisler kod_ip butcesini tuketmemeli: ayni NAT arkasinda son hakla art arda giris gecer', async () => {
    const u = await k.kullaniciEkle();
    await k.m`INSERT INTO kimlik.giris_siniri (kapsam, anahtar_ozet, sayac, pencere_bitis)
      VALUES ('kod_ip', ${sha256('127.0.0.1')}, 99, now() + interval '15 minutes')`;
    for (let i = 0; i < 3; i++) {
      const { bilet, kod } = await k.biletAl(u);
      const r = await k.cag('/oturum/kod', { yontem: 'POST', govde: { girisBileti: bilet, kod } });
      assert.equal(r.durum, 200);
    }
    assert.equal(await sayac('kod_ip', '127.0.0.1'), 99);
  });

  test('BULGU: uretim acilisi TRUST_PROXY bosken reddedilmeli ya da uyarmali (server.ts statik)', () => {
    const s = readFileSync(SERVER_TS, 'utf8');
    assert.match(s, /uretim[^\n]*TRUST_PROXY|TRUST_PROXY[^\n]*uretim/, 'uretimde TRUST_PROXY zorunlulugu aranir');
    assert.ok(path.isAbsolute(KOK));
  });

  test('yeniden dogrulama sayaci hesap genelinde: bir oturum digerini 429a dusurur (bilinen bedel)', async () => {
    const u = await k.kullaniciEkle();
    const a = await k.girisYap(u);
    const b = await k.girisYap(u);
    for (let i = 0; i < 10; i++) {
      await k.cag('/oturum/yeniden-dogrula', { yontem: 'POST', govde: { parola: 'yanlis' }, cerez: a.cerez, baslik: { 'x-istemci': 'web' } });
    }
    const r = await k.cag('/oturum/yeniden-dogrula', { yontem: 'POST', govde: { parola: ORTAK_PAROLA }, cerez: b.cerez, baslik: { 'x-istemci': 'web' } });
    assert.equal(r.durum, 429);
  });

  test('kod ucu 100 denemeden sonra 429 (rastgele biletler)', async () => {
    let son;
    for (let i = 0; i < 101; i++) son = await k.cag('/oturum/kod', { yontem: 'POST', govde: { girisBileti: rastgele(20), kod: '000000' } });
    assert.equal(son.durum, 429);
  });

  test('yanlis kod denemeleri hesabin giris sayacini kullanmaz; dogru kod denemesi sifirlar', async () => {
    const u = await k.kullaniciEkle();
    const { bilet, kod } = await k.biletAl(u);
    await k.cag('/oturum/kod', { yontem: 'POST', govde: { girisBileti: bilet, kod: yanlisKod(kod) } });
    assert.equal(await sayac('giris_hesap', u.eposta), 1);
    await k.cag('/oturum/kod', { yontem: 'POST', govde: { girisBileti: bilet, kod } });
    assert.equal(await sayac('giris_hesap', u.eposta), 0);
  });
});

describe('qa-sunucu (TRUST_PROXY=loopback)', () => {
  before(async () => {
    await k.sunucuKapat();
    await k.sunucuAc({ qa: true, ortam: { QA_TRUST_PROXY: 'loopback' } });
  });

  test('vekil arkasinda en sagdaki guvenilmeyen IP alinir; istemcinin soldaki sahte degeri etkisiz', async () => {
    const u = await k.kullaniciEkle();
    await giris(u.eposta, 'yanlis', { 'x-forwarded-for': '1.2.3.4, 198.51.100.7' });
    const [d] = await k.denetimler(u.id);
    assert.equal(d.ip, '198.51.100.7');
  });

  test('sahte sol deger IP sinirini atlatmaz: gercek istemci IP sabit, 101. deneme 429', async () => {
    let son;
    for (let i = 0; i < 101; i += 1) {
      son = await k.cag('/oturum/kod', {
        yontem: 'POST', govde: { girisBileti: rastgele(20), kod: '000000' },
        baslik: { 'x-forwarded-for': `10.9.${i % 200}.1, 198.51.100.8` },
      });
    }
    assert.equal(son.durum, 429);
  });

  test('BULGU: baska IPdeki saldirgan 10 yanlis parolayla mesru kullaniciyi kilitleyememeli', async () => {
    const u = await k.kullaniciEkle();
    for (let i = 0; i < 10; i++) await giris(u.eposta, 'yanlis', { 'x-forwarded-for': '203.0.113.50' });
    const r = await giris(u.eposta, u.parola, { 'x-forwarded-for': '198.51.100.20' });
    assert.equal(r.durum, 200, 'kurban kendi IPsinden dogru parolayla girebilmeli');
  });

  test('kilitleme mevcut oturumu dusurmez', async () => {
    const u = await k.kullaniciEkle();
    const s = await k.girisYap(u, { baslik: { 'x-forwarded-for': '198.51.100.21' } });
    for (let i = 0; i < 12; i++) await giris(u.eposta, 'yanlis', { 'x-forwarded-for': '203.0.113.51' });
    assert.equal((await k.cag('/oturum/ben', { cerez: s.cerez })).durum, 200);
  });

  test('kilitleme: farkli IP den tek saldirgan butcesi 100/10 = 10 hesap / 15 dk ile sinirli', async () => {
    const kurbanlar = await Promise.all(Array.from({ length: 11 }, () => k.kullaniciEkle()));
    const ip = '203.0.113.52';
    for (const v of kurbanlar.slice(0, 10)) {
      for (let i = 0; i < 10; i++) await giris(v.eposta, 'x', { 'x-forwarded-for': ip });
    }
    const on = await giris(kurbanlar[10].eposta, 'x', { 'x-forwarded-for': ip });
    assert.equal(on.durum, 429);
    assert.equal(await sayac('giris_hesap', kurbanlar[10].eposta), 0, 'IP siniri once: 11. kurban sayaci artmaz');
  });
});

test('TRUST_PROXY gecersiz deger ("true") acilista reddedilir, sessizce guvenmez', async () => {
  await k.sunucuKapat();
  const s = surecBaslat(SERVER_TS, temizOrtam({ DATABASE_URL: appUrl(), PORT: String(PORT), HOST: '127.0.0.1', NODE_ENV: 'development', TRUST_PROXY: 'true' }));
  const acildi = await acilisBekle(s, 8000);
  if (acildi) { s.c.kill(); await s.bitti; }
  assert.equal(acildi, false, 'TRUST_PROXY=true ile acilmamali');
  assert.match(s.hata, /invalid/i, 'ret nedeni gecersiz vekil adresi olmali');
});
