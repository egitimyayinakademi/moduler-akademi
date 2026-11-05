// akademi_app rolunun oturum/kod tablolarindaki yetkisi: katalog + gercek deneme.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { Kosum } from './yardimci.mjs';
import { appBaglan } from '../pg/yardimci.mjs';

const k = new Kosum();
let a;
let u;
before(async () => {
  await k.baslat();
  a = appBaglan();
  await k.sinirlariSifirla();
  u = await k.kullaniciEkle();
  await k.girisYap(u);
  await k.biletAl(u);
});
after(async () => { await a?.end({ timeout: 5 }); await k.durdur(); });

const reddedilir = (s) => assert.rejects(s, (e) => e.code === '42501');
const tablo = async (t, y) => (await k.m`SELECT has_table_privilege('akademi_app', ${t}, ${y}) AS v`)[0].v;
const kolon = async (t, c, y) => (await k.m`SELECT has_column_privilege('akademi_app', ${t}, ${c}, ${y}) AS v`)[0].v;

for (const t of ['kimlik.oturum', 'kimlik.dogrulama_kodu', 'kimlik.giris_siniri']) {
  test(`${t}: DELETE, TRUNCATE, REFERENCES, TRIGGER yok`, async () => {
    for (const y of ['DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) assert.equal(await tablo(t, y), false, y);
  });
}

test('kolon yetkileri tam olarak beklenen kume (izlenen yalniz gerekli kolonlar)', async () => {
  const b = {
    'kimlik.oturum': ['son_kullanim_at', 'iptal_at', 'yeniden_dogrulama_at'],
    'kimlik.dogrulama_kodu': ['deneme_sayisi', 'bitis_at', 'kullanildi_at'],
    'kimlik.giris_siniri': ['sayac', 'pencere_bitis'],
  };
  for (const [t, izinli] of Object.entries(b)) {
    const [sc, ad] = t.split('.');
    const kolonlar = await k.m`SELECT column_name FROM information_schema.columns WHERE table_schema = ${sc} AND table_name = ${ad}`;
    for (const { column_name: c } of kolonlar) {
      assert.equal(await kolon(t, c, 'UPDATE'), izinli.includes(c), `${t}.${c}`);
    }
  }
});

test('gercek deneme: ozet/kullanici/bitis degistirilemez, satir silinemez', async () => {
  await reddedilir(a`UPDATE kimlik.oturum SET bitis_at = now() + interval '10 years'`);
  await reddedilir(a`UPDATE kimlik.oturum SET belirtec_ozet = repeat('0', 64)`);
  await reddedilir(a`UPDATE kimlik.oturum SET kullanici_id = ${u.id}`);
  await reddedilir(a`DELETE FROM kimlik.oturum`);
  await reddedilir(a`UPDATE kimlik.dogrulama_kodu SET kod_ozet = repeat('0', 64)`);
  await reddedilir(a`UPDATE kimlik.dogrulama_kodu SET bilet_ozet = repeat('0', 64)`);
  await reddedilir(a`UPDATE kimlik.dogrulama_kodu SET kullanici_id = ${u.id}`);
  await reddedilir(a`DELETE FROM kimlik.dogrulama_kodu`);
  await reddedilir(a`DELETE FROM kimlik.giris_siniri`);
  await reddedilir(a`TRUNCATE kimlik.oturum`);
  await reddedilir(a`INSERT INTO kimlik.rol_izin (rol_kod, izin_kod) VALUES ('ogrenci', 'personel.tam')`);
  await reddedilir(a`UPDATE kimlik.rol SET personel = true`);
  // Hesaplanmis kolon: PG yetkiden once "cannot update column" (0A000) ile reddeder; yetki katalogdan da denetlenir.
  await assert.rejects(a`UPDATE kimlik.kullanici_yetki SET izinler = '{}'`);
  assert.equal(await tablo('kimlik.kullanici_yetki', 'UPDATE'), false);
});

test('uygulama rolu semada nesne olusturamaz', async () => {
  await reddedilir(a.unsafe('CREATE TABLE kimlik.qa_arka_kapi (id int)'));
  await reddedilir(a.unsafe('ALTER TABLE kimlik.oturum DISABLE TRIGGER ALL'));
});

test('BULGU: yumusak silme politikasinda uygulama rolu kullanici/rol satirini DELETE edememeli', async () => {
  assert.equal(await tablo('kimlik.kullanici', 'DELETE'), false);
  assert.equal(await tablo('kimlik.kullanici_rol', 'DELETE'), false);
  await reddedilir(a`DELETE FROM kimlik.kullanici WHERE id = ${u.id}`);
  await reddedilir(a`DELETE FROM kimlik.kullanici_rol WHERE kullanici_id = ${u.id}`);
});
