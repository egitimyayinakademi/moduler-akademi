// Faz 0 son QA: now() ve clock_timestamp() yarislari. Deterministik: kilitler elle tutulur, sira pg_stat_activity ile dogrulanir.
// Tuzak: READ COMMITTED'da now() islem baslangicidir. Islem T kilit beklerken, T'den SONRA baslayip biten islemin yazdigi bitis_at > T.now() olur;
// now() ile bakan T kapanmis rolu ya da daveti gecerli sanar.
// Olcut:
//  Y1 Kilit beklerken rolu alinan aktor: PersonelServisi reddeder.
//  Y2 Kilit beklerken bitirilen davet: davetTuket reddeder.
//  Y3 kullanici_yetki gorunumu: yetki kancasi tek deyim, rol bitince sonraki istekte izin gider.
//  Y4 Giris isleminde kullaniciOzeti ayni islemde okur: eski rol yanitta gorunebilir mi, kalici oturum yetkisi verir mi (gercek acik mi).
import { after, afterEach, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { migrateBaglan } from '../pg/yardimci.mjs';
import { GEREKCE, Kosum12, WEB } from './12_yardimci.mjs';
import { uyu } from './yardimci.mjs';

const k = new Kosum12();
let h1; let h2;
before(async () => { await k.baslat(); h1 = migrateBaglan(); h2 = migrateBaglan(); }, { timeout: 60000 });
after(async () => { await h1.end({ timeout: 5 }); await h2.end({ timeout: 5 }); await k.durdur(); });
beforeEach(async () => { await k.sinirlariSifirla(); });
afterEach(() => { for (const b of acikTutucular) b(); acikTutucular.clear(); });

/** fn kilidi tutan islem icinde calisir; birak() cagrilinca commit olur. */
const acikTutucular = new Set();
function isleminde(baglanti, ilk) {
  let birak;
  const bekle = new Promise((c) => { birak = c; });
  let hazir;
  const hazirSoz = new Promise((c) => { hazir = c; });
  const bitti = baglanti.begin(async (tx) => { await ilk(tx); hazir(); await bekle; });
  acikTutucular.add(birak);
  return { hazirSoz, bitti, birak };
}

test('Y1 kilit beklerken rolu alinan aktor: yazma reddedilir (aktorIzniVar clock_timestamp)', { timeout: 30000 }, async () => {
  await k.superleriBitir();
  const a = await k.superHazir();
  const c = await k.superHazir(); // sayim engeli olmasin
  assert.ok(c.id);
  const hedef = await k.kullaniciEkle({ roller: ['finans'] });
  const tut = isleminde(h1, (tx) => tx`SELECT pg_advisory_xact_lock(hashtextextended('kimlik.personel_yazma', 0))`);
  await tut.hazirSoz;
  const istek = k.y(a, `/personel/${hedef.id}/pasiflestir`, 'POST', { gerekce: GEREKCE });
  assert.ok(await k.kilitBekleyeni('advisory'), 'istek kilit beklemiyor');
  await uyu(50);
  // Bu islem istekten SONRA basladi: bitis_at = kendi now() > istegin now().
  await h2`UPDATE kimlik.kullanici_rol SET bitis_at = now() WHERE kullanici_id = ${a.id} AND rol_kod = 'super_yonetici'`;
  tut.birak();
  await tut.bitti;
  const r = await istek;
  assert.equal(r.durum, 403);
  assert.equal(r.veri.kod, 'YETKISIZ');
  assert.equal((await k.hesap(hedef.id)).durum, 'aktif');
});

test('Y1b kilit beklerken diger Super kaldirildi: son Super sayimi gorur', { timeout: 30000 }, async () => {
  await k.superleriBitir();
  const a = await k.superHazir();
  const b = await k.superHazir();
  const c = await k.superHazir();
  // Aktor sayilmasin (parolasiz): kural yalniz b ve c'ye bakar.
  await k.m`UPDATE kimlik.kullanici SET parola_hash = NULL WHERE id = ${a.id}`;
  const tut = isleminde(h1, (tx) => tx`SELECT pg_advisory_xact_lock(hashtextextended('kimlik.personel_yazma', 0))`);
  await tut.hazirSoz;
  const istek = k.y(a, `/personel/${b.id}/pasiflestir`, 'POST', { gerekce: GEREKCE });
  assert.ok(await k.kilitBekleyeni('advisory'));
  await uyu(50);
  await h2`UPDATE kimlik.kullanici_rol SET bitis_at = now() WHERE kullanici_id = ${c.id} AND rol_kod = 'super_yonetici'`;
  tut.birak();
  await tut.bitti;
  const r = await istek;
  assert.equal(r.durum, 400);
  assert.equal(r.veri.parametreler.kural, 'SON_SUPER_YONETICI');
  assert.equal((await k.hesap(b.id)).durum, 'aktif');
});

test('Y2 kabul hesap kilidini beklerken davet kapanir: belirtec harcanmaz, parola yazilmaz', { timeout: 30000 }, async () => {
  await k.superleriBitir();
  const s = await k.superHazir();
  const d = await k.davetliEkle(s);
  const tut = isleminde(h1, (tx) => tx`SELECT 1 FROM kimlik.kullanici WHERE id = ${d.id} FOR NO KEY UPDATE`);
  await tut.hazirSoz;
  const istek = k.kabul(d.belirtec, `Qa-${randomBytes(12).toString('hex')}`);
  assert.ok(await k.kilitBekleyeni('transactionid'));
  await uyu(50);
  await h2`UPDATE kimlik.personel_davet SET bitis_at = clock_timestamp() WHERE kullanici_id = ${d.id}`;
  tut.birak();
  await tut.bitti;
  const r = await istek;
  assert.equal(r.durum, 401);
  assert.equal(r.veri.kod, 'DAVET_GECERSIZ');
  assert.equal((await k.hesap(d.id)).parola_hash, null);
  assert.equal((await k.hesap(d.id)).durum, 'davet_bekliyor');
});

test('Y3 yetki kancasi: rol bitince sonraki istek izni kaybeder (10 tur, gorunum tek deyimde taze)', { timeout: 60000 }, async () => {
  const s = await k.personel(['yonetici', 'finans']);
  for (let i = 0; i < 10; i++) {
    await k.m`UPDATE kimlik.kullanici_rol SET bitis_at = NULL WHERE kullanici_id = ${s.id} AND rol_kod = 'yonetici'`;
    assert.equal((await k.y(s, '/ayarlar')).durum, 200, `tur ${i} once`);
    await k.m`UPDATE kimlik.kullanici_rol SET bitis_at = now() WHERE kullanici_id = ${s.id} AND rol_kod = 'yonetici'`;
    assert.equal((await k.y(s, '/ayarlar')).durum, 403, `tur ${i} sonra`);
  }
});

async function gecikmeliKod(s, fn) {
  // Yalniz akademi_test_qa: kod tuketme adimini (giris isleminin ilk yazmasi) yavaslatan gecici tetikleyici.
  await k.m.unsafe(`CREATE FUNCTION kimlik.qa12_gecik() RETURNS trigger LANGUAGE plpgsql AS $f$ BEGIN PERFORM pg_sleep(1.5); RETURN NEW; END $f$`);
  await k.m.unsafe(`CREATE TRIGGER qa12_gecik BEFORE UPDATE OF kullanildi_at ON kimlik.dogrulama_kodu FOR EACH ROW EXECUTE FUNCTION kimlik.qa12_gecik()`);
  try {
    return await fn();
  } finally {
    await k.m.unsafe(`DROP TRIGGER qa12_gecik ON kimlik.dogrulama_kodu`);
    await k.m.unsafe(`DROP FUNCTION kimlik.qa12_gecik()`);
  }
}

test('Y4 gercek acik mi: giris islemi basladiktan sonra alinan rol, yanitta bir kez eski gorunur; sonraki istekte yetki vermez', { timeout: 30000 }, async (t) => {
  const u = await k.kullaniciEkle({ roller: ['finans', 'yonetici'] });
  const { bilet, kod } = await k.biletAl(u);
  const sonuc = await gecikmeliKod(null, async () => {
    const giris = k.cag('/oturum/kod', { yontem: 'POST', govde: { girisBileti: bilet, kod }, baslik: WEB });
    await uyu(500); // kodTuket icinde uyuyor, islem coktan basladi
    await h2`UPDATE kimlik.kullanici_rol SET bitis_at = now() WHERE kullanici_id = ${u.id} AND rol_kod = 'yonetici'`;
    return giris;
  });
  assert.equal(sonuc.durum, 200);
  const yanittaEski = sonuc.veri.kullanici.roller.includes('yonetici');
  t.diagnostic(`/oturum/kod yanitinda alinmis rol: ${yanittaEski ? 'GORUNUYOR (eski)' : 'yok'}`);
  const cerez = sonuc.cerezler[0].split(';')[0];
  const ben = await k.cag('/oturum/ben', { cerez });
  assert.ok(!ben.veri.kullanici.roller.includes('yonetici'), 'sonraki istekte rol gitmeli');
  assert.equal((await k.cag('/ayarlar', { cerez })).durum, 403, 'sunucu yetki vermemeli');
});

test('B-54 (bilincli sinir): giris islemi sirasinda alinan rol /oturum/kod yanitinda ms duzeyinde eski gorunebilir (kullanici_yetki now() = islem basi); yetki sonraki istekte ve sunucuda dogrudur', { timeout: 30000 }, async (t) => {
  const u = await k.kullaniciEkle({ roller: ['finans', 'yonetici'] });
  const { bilet, kod } = await k.biletAl(u);
  const sonuc = await gecikmeliKod(null, async () => {
    const giris = k.cag('/oturum/kod', { yontem: 'POST', govde: { girisBileti: bilet, kod }, baslik: WEB });
    await uyu(500);
    await h2`UPDATE kimlik.kullanici_rol SET bitis_at = now() WHERE kullanici_id = ${u.id} AND rol_kod = 'yonetici'`;
    return giris;
  });
  assert.equal(sonuc.durum, 200);
  t.diagnostic(`yanitta eski rol: ${sonuc.veri.kullanici.roller.includes('yonetici')}`);
  const cerez = sonuc.cerezler[0].split(';')[0];
  assert.ok(!(await k.cag('/oturum/ben', { cerez })).veri.kullanici.roller.includes('yonetici'), 'sonraki istekte rol gitmeli');
  assert.equal((await k.cag('/ayarlar', { cerez })).durum, 403, 'sunucu eski rolle yetki vermemeli');
});

test('Y4b tek rol: giris sirasinda son rol alinirsa oturum satiri acik kalir ama kullanilamaz; rol geri gelince dirilmez', { timeout: 30000 }, async (t) => {
  const u = await k.kullaniciEkle({ roller: ['finans'] });
  const { bilet, kod } = await k.biletAl(u);
  const sonuc = await gecikmeliKod(null, async () => {
    const giris = k.cag('/oturum/kod', { yontem: 'POST', govde: { girisBileti: bilet, kod }, baslik: WEB });
    await uyu(500);
    await h2`UPDATE kimlik.kullanici_rol SET bitis_at = now() WHERE kullanici_id = ${u.id} AND rol_kod = 'finans'`;
    return giris;
  });
  t.diagnostic(`/oturum/kod durum: ${sonuc.durum}`);
  if (sonuc.durum !== 200) return;
  const cerez = sonuc.cerezler[0].split(';')[0];
  assert.equal((await k.cag('/oturum/ben', { cerez })).durum, 401, 'rolsuz oturum calismamali');
  const [{ acik }] = await k.m`SELECT count(*)::int AS acik FROM kimlik.oturum WHERE kullanici_id = ${u.id} AND iptal_at IS NULL`;
  t.diagnostic(`rolsuz hesapta acik oturum satiri: ${acik}`);
  await k.m`UPDATE kimlik.kullanici_rol SET bitis_at = NULL WHERE kullanici_id = ${u.id} AND rol_kod = 'finans'`;
  const dirildi = (await k.cag('/oturum/ben', { cerez })).durum;
  t.diagnostic(`rol geri gelince eski oturum: ${dirildi}`);
  assert.equal(dirildi, 401, 'rol geri gelince eski oturum dirilmemeli');
});
