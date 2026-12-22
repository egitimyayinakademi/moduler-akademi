// Yetki, rol iptali, pasif kullanici, yeniden dogrulama. qa-sunucu: gercek buildApp + izinli test rotalari.
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { Kosum, KOK, ORTAK_PAROLA, sha256 } from './yardimci.mjs';

const k = new Kosum();
before(() => k.baslat({ qa: true }));
after(() => k.durdur());
beforeEach(() => k.sinirlariSifirla());

const WEB = { 'x-istemci': 'web' };
const hassas = (s, yol = '/qa/hassas') => k.cag(yol, { yontem: 'POST', cerez: s.cerez, baslik: WEB });
const dogrula = (s, parola = ORTAK_PAROLA) => k.cag('/oturum/yeniden-dogrula', { yontem: 'POST', cerez: s.cerez, baslik: WEB, govde: { parola } });

for (const rol of ['ogrenci', 'veli', 'ogretmen', 'planlama']) {
  test(`${rol}: finans rotasi 403 YETKISIZ, izin adi sizmaz`, async () => {
    const s = await k.girisYap(await k.kullaniciEkle({ roller: [rol] }));
    const r = await k.cag('/qa/finans', { cerez: s.cerez });
    assert.equal(r.durum, 403);
    assert.deepEqual(r.veri, { kod: 'YETKISIZ', parametreler: {} });
  });
}

test('finans, destek: finans rotasi 200 (matris gorsel degil gercek)', async () => {
  for (const rol of ['finans', 'destek', 'yonetici', 'super_yonetici']) {
    const s = await k.girisYap(await k.kullaniciEkle({ roller: [rol] }));
    assert.equal((await k.cag('/qa/finans', { cerez: s.cerez })).durum, 200, rol);
  }
});

test('ogrenci: kendi izinli rotasina erisir, personel/onay rotalarina erisemez; ogretmen ve veli o rotaya erisemez', async () => {
  const o = await k.girisYap(await k.kullaniciEkle({ roller: ['ogrenci'] }));
  assert.equal((await k.cag('/qa/ogrenci-randevu', { cerez: o.cerez })).durum, 200);
  assert.equal((await k.cag('/qa/personel', { cerez: o.cerez })).durum, 403);
  assert.equal((await k.cag('/qa/hak-onay', { cerez: o.cerez })).durum, 403);
  for (const rol of ['ogretmen', 'veli']) {
    const s = await k.girisYap(await k.kullaniciEkle({ roller: [rol] }));
    assert.equal((await k.cag('/qa/ogrenci-randevu', { cerez: s.cerez })).durum, 403, rol);
  }
});

test('oturumsuz: izinli rota 401 KIMLIK_GEREKLI; ayarsiz rota kapali', async () => {
  const r = await k.cag('/qa/finans');
  assert.equal(r.durum, 401);
  assert.equal(r.veri.kod, 'KIMLIK_GEREKLI');
  const s = await k.girisYap(await k.kullaniciEkle({ roller: ['super_yonetici'] }));
  assert.equal((await k.cag('/qa/izinsiz-rota', { cerez: s.cerez })).durum, 403);
});

test('rol iptali mevcut oturuma ANINDA yansir (bitis_at ve satir silme); izinler listesi tazelenir', async () => {
  const u = await k.kullaniciEkle({ roller: ['finans', 'ogrenci'] });
  const s = await k.girisYap(u);
  assert.equal((await k.cag('/qa/finans', { cerez: s.cerez })).durum, 200);
  await k.m`UPDATE kimlik.kullanici_rol SET bitis_at = now() WHERE kullanici_id = ${u.id} AND rol_kod = 'finans'`;
  assert.equal((await k.cag('/qa/finans', { cerez: s.cerez })).durum, 403);
  const b = await k.cag('/oturum/ben', { cerez: s.cerez });
  assert.equal(b.veri.kullanici.hesapTuru, 'ogrenci');
  assert.ok(!b.veri.kullanici.izinler.includes('finans.goruntule'));
  await k.m`DELETE FROM kimlik.kullanici_rol WHERE kullanici_id = ${u.id}`;
  const c = await k.cag('/oturum/ben', { cerez: s.cerez });
  assert.equal(c.durum, 401, 'rolsuz kalan hesap oturum tasiyamaz');
});

test('rol eklenince mevcut oturum yeni izni aninda alir (veritabani tek kaynak)', async () => {
  const u = await k.kullaniciEkle({ roller: ['ogrenci'] });
  const s = await k.girisYap(u);
  await k.m`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES (${u.id}, 'finans')`;
  assert.equal((await k.cag('/qa/finans', { cerez: s.cerez })).durum, 200);
});

for (const durum of ['pasif', 'kilitli', 'davet_bekliyor']) {
  test(`${durum} kullanicinin canli oturumu duser, bearer dahil`, async () => {
    const u = await k.kullaniciEkle();
    const c = await k.girisYap(u);
    const b = await k.girisYap(u, { mobil: true });
    await k.m`UPDATE kimlik.kullanici SET durum = ${durum} WHERE id = ${u.id}`;
    assert.equal((await k.cag('/oturum/ben', { cerez: c.cerez })).durum, 401);
    assert.equal((await k.cag('/oturum/ben', { bearer: b.belirtec })).durum, 401);
  });
}

test('silinmis kullanicinin oturumu duser', async () => {
  const u = await k.kullaniciEkle();
  const c = await k.girisYap(u);
  await k.m`UPDATE kimlik.kullanici SET silindi_at = now() WHERE id = ${u.id}`;
  assert.equal((await k.cag('/oturum/ben', { cerez: c.cerez })).durum, 401);
});

test('kod adimi: parola sonrasi pasife alinan hesap dogru kodla oturum acamaz', async () => {
  const u = await k.kullaniciEkle();
  const { bilet, kod } = await k.biletAl(u);
  await k.m`UPDATE kimlik.kullanici SET durum = 'pasif' WHERE id = ${u.id}`;
  const r = await k.cag('/oturum/kod', { yontem: 'POST', govde: { girisBileti: bilet, kod } });
  assert.equal(r.durum, 401);
  assert.equal(r.veri.kod, 'KOD_GECERSIZ');
});

test('BULGU: pasiften aktife donen hesabin eski oturumlari dirilmemeli', async () => {
  const u = await k.kullaniciEkle();
  const c = await k.girisYap(u);
  await k.m`UPDATE kimlik.kullanici SET durum = 'pasif' WHERE id = ${u.id}`;
  await k.m`UPDATE kimlik.kullanici SET durum = 'aktif' WHERE id = ${u.id}`;
  assert.equal((await k.cag('/oturum/ben', { cerez: c.cerez })).durum, 401);
});

test('BULGU: tum rolleri alinip sonra rol verilen hesabin eski oturumu dirilmemeli', async () => {
  const u = await k.kullaniciEkle({ roller: ['finans'] });
  const c = await k.girisYap(u);
  await k.m`DELETE FROM kimlik.kullanici_rol WHERE kullanici_id = ${u.id}`;
  await k.m`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES (${u.id}, 'finans')`;
  assert.equal((await k.cag('/oturum/ben', { cerez: c.cerez })).durum, 401);
});

test('yeniden dogrulama: yoksa 403, yanlis parola gecmez, dogru parola bu oturum icin gecer', async () => {
  const s = await k.girisYap(await k.kullaniciEkle());
  let r = await hassas(s);
  assert.equal(r.durum, 403);
  assert.equal(r.veri.kod, 'YENIDEN_DOGRULAMA_GEREKLI');
  r = await dogrula(s, 'yanlis');
  assert.equal(r.durum, 401);
  assert.equal(r.veri.kod, 'GIRIS_BASARISIZ');
  assert.equal((await hassas(s)).durum, 403);
  assert.equal((await dogrula(s)).durum, 204);
  assert.equal((await hassas(s)).durum, 200);
});

test('yeniden dogrulama baska oturuma tasinmaz (ayni kullanici, yeni web veya mobil oturum)', async () => {
  const u = await k.kullaniciEkle();
  const a = await k.girisYap(u);
  const b = await k.girisYap(u);
  const m = await k.girisYap(u, { mobil: true });
  await dogrula(a);
  assert.equal((await hassas(a)).durum, 200);
  assert.equal((await hassas(b)).durum, 403);
  assert.equal((await k.cag('/qa/hassas', { yontem: 'POST', bearer: m.belirtec })).durum, 403);
});

test('yeniden dogrulama suresi: 5 dk icinde gecerli, 5 dk 1 sn sonra 403', async () => {
  const s = await k.girisYap(await k.kullaniciEkle());
  await dogrula(s);
  const oz = sha256(s.belirtec);
  await k.m`UPDATE kimlik.oturum SET yeniden_dogrulama_at = now() - interval '4 minutes 50 seconds' WHERE belirtec_ozet = ${oz}`;
  assert.equal((await hassas(s)).durum, 200);
  await k.m`UPDATE kimlik.oturum SET yeniden_dogrulama_at = now() - interval '5 minutes 1 second' WHERE belirtec_ozet = ${oz}`;
  assert.equal((await hassas(s)).durum, 403);
});

test('yeniden dogrulama izni bypass etmez; izin yoksa dogrulama sonrasi da 403 YETKISIZ', async () => {
  const s = await k.girisYap(await k.kullaniciEkle({ roller: ['finans'] }));
  await dogrula(s);
  const r = await hassas(s, '/qa/hassas-izinli');
  assert.equal(r.durum, 403);
  assert.equal(r.veri.kod, 'YETKISIZ');
});

test('yeniden dogrulama cikistan sonra anlamsiz; yeni giriste tasinmaz', async () => {
  const u = await k.kullaniciEkle();
  const a = await k.girisYap(u);
  await dogrula(a);
  await k.cag('/oturum/cikis', { yontem: 'POST', cerez: a.cerez, baslik: WEB });
  assert.equal((await hassas(a)).durum, 401);
  const b = await k.girisYap(u);
  assert.equal((await hassas(b)).durum, 403);
});

test('yeniden dogrulama: X-Istemci yoksa cerezle 403', async () => {
  const s = await k.girisYap(await k.kullaniciEkle());
  const r = await k.cag('/oturum/yeniden-dogrula', { yontem: 'POST', cerez: s.cerez, govde: { parola: ORTAK_PAROLA } });
  assert.equal(r.durum, 403);
  assert.equal(r.veri.kod, 'ISTEMCI_BASLIGI_GEREKLI');
});

test('DB rol_izin, PLAN.md Bolum 3 matrisinden BAGIMSIZ turetilen beklentiyle birebir ayni', async () => {
  const plan = readFileSync(path.join(KOK, 'PLAN.md'), 'utf8');
  const ALAN = {
    'Öğrenciler': 'ogrenci', 'Takvim ve planlama': 'takvim', 'Randevular': 'randevu', 'Paketler ve ücretler': 'paket',
    'Finans ve dekont onayı': 'finans', 'İade onayı': 'iade', 'Hak düzeltme': 'hak_duzeltme', 'Bildirimler': 'bildirim',
    'Destek talepleri': 'destek', 'Ayarlar': 'ayar', 'Personel ve yetkiler': 'personel',
  };
  const ROLLER = ['super_yonetici', 'yonetici', 'finans', 'planlama', 'destek'];
  const SEVIYE = { 'yok': 0, 'görüntüle': 1, 'düzenle': 2, 'tam': 3 };
  const beklenen = Object.fromEntries(ROLLER.map((r) => [r, new Set()]));
  let satir = 0;
  for (const [ad, alan] of Object.entries(ALAN)) {
    const m = new RegExp(`^\\| ${ad} \\|(.+)\\|\\s*$`, 'm').exec(plan);
    assert.ok(m, `PLAN satiri: ${ad}`);
    satir++;
    m[1].split('|').map((x) => x.trim()).forEach((sv, i) => {
      const d = SEVIYE[sv];
      assert.notEqual(d, undefined);
      const b = beklenen[ROLLER[i]];
      if (d >= 1) b.add(`${alan}.goruntule`);
      if (d >= 2) b.add(`${alan}.duzenle`);
      if (d >= 3) b.add(`${alan}.tam`);
      if (d >= 2 && alan === 'iade') { b.add('iade.talep'); b.add('iade.onayla'); }
      if (d >= 2 && alan === 'hak_duzeltme') { b.add('hak.duzelt'); b.add('hak.duzelt.onayla'); }
    });
  }
  assert.equal(satir, 11);
  // Kullanici kararlari 10, 11, 16 (ekip/kararlar/04): uretim kodundan bagimsiz, karardan yazildi.
  const KARAR = {
    'denetim.oku': ['super_yonetici', 'yonetici'],
    'veli.baglanti': ['super_yonetici', 'yonetici', 'destek'],
    'ogretmen.goruntule': ['super_yonetici', 'yonetici', 'planlama', 'destek'],
    'veli.goruntule': ['super_yonetici', 'yonetici', 'destek', 'finans'],
    'rapor.ders.goruntule': ['super_yonetici', 'yonetici', 'planlama'],
    'rapor.finans.goruntule': ['super_yonetici', 'yonetici', 'finans'],
    // Karar 21, 26 ve 01/6 (ekip/kararlar/10): Faz 1 personel izinleri.
    'kurs.duzenle': ['super_yonetici', 'yonetici', 'planlama'],
    'ogretmen.duzenle': ['super_yonetici', 'yonetici', 'planlama'],
    'yoklama.duzenle': ['super_yonetici', 'yonetici', 'planlama'],
    // Faz 2 dilim 2 (karar 04/36): dekont yukleme.
    'odeme.dekont.yukle': ['super_yonetici', 'yonetici', 'finans'],
    // 0031 (ekip/kararlar/16): sifre yenileme baglantisi. Matristen turemez; lider karari.
    'hesap.parola_baglantisi': ['super_yonetici', 'yonetici'],
    'randevu.istisna': ['super_yonetici', 'yonetici'],
  };
  for (const [izin, roller] of Object.entries(KARAR)) for (const r of roller) beklenen[r].add(izin);
  for (const r of ROLLER) {
    const db = await k.m`SELECT izin_kod FROM kimlik.rol_izin WHERE rol_kod = ${r} ORDER BY izin_kod`;
    assert.deepEqual(db.map((x) => x.izin_kod).sort(), [...beklenen[r]].sort(), r); // DB harmanlamasi degil, JS sirasi
  }
  // faz1/01 bolum 6 ve G-20: ogretmen kendi dersi ve kendi sabit baglantisi; personel rolleri bunlari ALMAZ (sahiplik serviste).
  const og = (await k.m`SELECT izin_kod FROM kimlik.rol_izin WHERE rol_kod = 'ogretmen'`).map((x) => x.izin_kod);
  for (const i of ['oturum.kendi.yapamadi', 'ogretmen.kendi.baglanti']) {
    assert.ok(og.includes(i), `ogretmen: ${i}`);
    const baska = await k.m`SELECT rol_kod FROM kimlik.rol_izin WHERE izin_kod = ${i} AND rol_kod <> 'ogretmen'`;
    assert.deepEqual(baska.map((x) => x.rol_kod), [], `${i} yalniz ogretmende`);
  }
});

test('karar 10: super yonetici denetim kaydini okuyabilir (PLAN 13, MVP-A denetim kaydi)', async () => {
  const s = await k.girisYap(await k.kullaniciEkle({ roller: ['super_yonetici'] }));
  assert.equal((await k.cag('/qa/denetim', { cerez: s.cerez })).durum, 200);
});

test('karar 11: yonetim veli-ogrenci baglantisi kurabilir (PLAN 4/7: "ikinci veliyi yonetim ekler")', async () => {
  const s = await k.girisYap(await k.kullaniciEkle({ roller: ['super_yonetici'] }));
  const r = await k.cag('/qa/veli-bagla', { yontem: 'POST', cerez: s.cerez, baslik: WEB });
  assert.equal(r.durum, 200);
});
