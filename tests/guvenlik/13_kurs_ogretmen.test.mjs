// Faz 1 P2 guvenlik: gercek oturum, gercek sunucu, gercek PG. Kabul olcutu G-01, G-02, L-11, karar 04/24, 04/30. Kod oncesi yazildi.
//  K1 L-11: Planlama ve Yonetici, personel rollu hedefin telefonunu degistiremez: ikinci etken el degistirmez.
//  K2 B-43: telefon duzeltme acik oturumu ve kodu kapatir, eski oturum aninda 401.
//  K3 Davetle gelen ogretmen: giris yapar, yalniz ogretmen izinleri; yonetim uclari 403.
//  K4 Kendi yetkisini yukseltme yok: Planlama + ogretmen kendi kaydina dokunamaz; rol kacagi 400.
//  K5 Sizinti: yanit, denetim, gunluk telefon/e-posta/baglanti/kisit adi/DETAIL tasimaz.
//  K6 Numaralandirma: ogrenci/veli hesabi kimligi ile bilinmeyen ayni yanit.
//  K7 Saklanan veri: kaçış. API JSON doner; zararli kurs adi aynen saklanir ama script baslik tipi sizmaz.
import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { GEREKCE, Kosum13, rastgele, telefonUret, WEB, YOK } from './13_yardimci.mjs';
import { ORTAK_PAROLA } from './yardimci.mjs';

const k = new Kosum13();
before(async () => { await k.baslat(); }, { timeout: 60000 });
after(async () => { await k.durdur(); });
beforeEach(async () => { await k.sinirlariSifirla(); });

const ZOOM = 'https://zoom.us/j/9988776655';

async function ogretmenAc(s, ek = {}) {
  const b = await k.bransEkle(s);
  const v = k.ogretmenVerisi([b.id], ek);
  const r = await k.y(s, '/ogretmenler', 'POST', v);
  assert.equal(r.durum, 201, r.veri?.kod);
  return { ...r.veri, veri: v, brans: b };
}

test('K1 L-11: personel rollu hedefte Planlama ve Yonetici telefon degistiremez, davet yenileyemez, pasiflestiremez; Super yapar', { timeout: 120000 }, async () => {
  const [p, y, sup] = [await k.hazir(['planlama']), await k.hazir(['yonetici']), await k.hazir(['super_yonetici'])];
  const o = await ogretmenAc(p);
  await k.m`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES (${o.ogretmen.kullaniciId}, 'yonetici')`;
  const id = o.ogretmen.id;
  const istek = [
    [`/ogretmenler/${id}`, 'PUT', { telefon: telefonUret(), surum: 1, gerekce: GEREKCE }],
    [`/ogretmenler/${id}/davet`, 'POST', { gerekce: GEREKCE }],
    [`/ogretmenler/${id}/pasiflestir`, 'POST', { gerekce: GEREKCE }],
    [`/ogretmenler/${id}/branslar`, 'PUT', { branslar: [o.brans.id], surum: 1 }],
  ];
  for (const aktor of [p, y]) {
    for (const [yol, yontem, g] of istek) {
      const r = await k.y(aktor, yol, yontem, g);
      assert.equal(r.durum, 403, yol);
      assert.equal(r.veri.parametreler.kural, 'PERSONEL_HEDEFI', yol);
    }
  }
  const once = await k.hesap(o.ogretmen.kullaniciId);
  assert.equal(once.telefon, o.veri.telefon);
  const r = await k.y(sup, `/ogretmenler/${id}`, 'PUT', { telefon: telefonUret(), surum: 1, gerekce: GEREKCE });
  assert.equal(r.durum, 200, r.veri?.kod);
});

test('K2 B-43: telefon duzeltme eski oturumu aninda keser, yeni oturum yeni numarayla gerekir', { timeout: 120000 }, async () => {
  const p = await k.hazir(['planlama']);
  const o = await ogretmenAc(p);
  const kabul = await k.kabul(o.davetBelirteci, ORTAK_PAROLA);
  assert.equal(kabul.durum, 204);
  const hesap = await k.hesap(o.ogretmen.kullaniciId);
  const ogr = await k.girisYap({ id: o.ogretmen.kullaniciId, eposta: hesap.eposta, parola: ORTAK_PAROLA });
  assert.equal((await k.y(ogr, '/oturum/ben')).durum, 200);
  const r = await k.y(p, `/ogretmenler/${o.ogretmen.id}`, 'PUT', { telefon: telefonUret(), surum: hesap.surum, gerekce: GEREKCE });
  assert.equal(r.durum, 200, r.veri?.kod);
  assert.equal((await k.y(ogr, '/oturum/ben')).durum, 401);
});

test('K3 davetle gelen ogretmen: yalniz ogretmen izinleri; yonetim uclarina 403', { timeout: 120000 }, async () => {
  const p = await k.hazir(['planlama']);
  const o = await ogretmenAc(p);
  assert.equal((await k.kabul(o.davetBelirteci, ORTAK_PAROLA)).durum, 204);
  const hesap = await k.hesap(o.ogretmen.kullaniciId);
  const ogr = await k.girisYap({ id: o.ogretmen.kullaniciId, eposta: hesap.eposta, parola: ORTAK_PAROLA });
  const [y] = await k.m`SELECT izinler FROM kimlik.kullanici_yetki WHERE kullanici_id = ${o.ogretmen.kullaniciId}`;
  assert.deepEqual([...y.izinler].sort(), ['ogretmen.kendi.baglanti', 'oturum.kendi.goruntule', 'oturum.kendi.yapamadi', 'yoklama.kendi.gir']);
  for (const [yol, yontem, g] of [['/ogretmenler', 'GET'], ['/branslar', 'POST', { ad: 'Yasak Brans' }], ['/personel', 'GET'], ['/denetim', 'GET']]) {
    assert.equal((await k.y(ogr, yol, yontem, g)).durum, 403, yol);
  }
});

test('K4 kendi yetkisi: Planlama + ogretmen kendi kaydina dokunamaz; POST rol kacagi 400', { timeout: 120000 }, async () => {
  const p = await k.hazir(['planlama', 'ogretmen']);
  const sup = await k.hazir(['super_yonetici']);
  const b = await k.bransEkle(sup);
  const m = await k.y(sup, '/ogretmenler', 'POST', { kullaniciId: p.id, branslar: [b.id], gerekce: GEREKCE });
  assert.equal(m.durum, 201, m.veri?.kod);
  const r = await k.y(p, `/ogretmenler/${m.veri.ogretmen.id}`, 'PUT', { telefon: telefonUret(), surum: m.veri.ogretmen.surum, gerekce: GEREKCE });
  assert.equal(r.durum, 403);
  const kacak = await k.y(p, '/ogretmenler', 'POST', k.ogretmenVerisi([b.id], { roller: ['super_yonetici'] }));
  assert.equal(kacak.durum, 400);
  // kullaniciId + kendi kimligi: 403, rol kurali.
  const kendi = await k.y(sup, '/ogretmenler', 'POST', { kullaniciId: sup.id, branslar: [b.id], gerekce: GEREKCE });
  assert.equal(kendi.durum, 403);
});

test('K5 sizinti: yanit, denetim ve gunluk telefon, e-posta, baglanti, belirtec, kisit adi tasimaz', { timeout: 120000 }, async () => {
  const p = await k.hazir(['planlama']);
  const imlec = k.gunluk().length;
  const o = await ogretmenAc(p, { sabitLink: ZOOM });
  const gizliler = [o.veri.telefon, o.veri.eposta, ZOOM, o.davetBelirteci];
  // Cakisma: uretilen 23505 yanita ve gunluge kisit adi, DETAIL tasimamali.
  const cak = await k.y(p, '/ogretmenler', 'POST', k.ogretmenVerisi([o.brans.id], { telefon: o.veri.telefon }));
  assert.equal(cak.durum, 409);
  assert.deepEqual(cak.veri, { kod: 'CAKISMA', parametreler: { alan: 'telefon' } });
  assert.ok(!cak.metin.includes('_uq'));
  const cakB = await k.y(p, '/branslar', 'POST', { ad: o.brans.ad });
  assert.deepEqual(cakB.veri, { kod: 'CAKISMA', parametreler: { alan: 'ad' } });
  // Ayrinti: deger doner, denetimde yok.
  const ay = await k.y(p, `/ogretmenler/${o.ogretmen.id}`);
  assert.equal(ay.durum, 200);
  assert.equal(ay.veri.ogretmen.sabitLink, ZOOM);
  const den = JSON.stringify(await k.nesneDenetimi(o.ogretmen.kullaniciId));
  for (const g of gizliler) assert.equal(den.includes(g), false, 'denetimde gizli deger');
  assert.ok(den.includes('ogretmen.ayrinti_goruntulendi'));
  await new Promise((c) => setTimeout(c, 200));
  const gunluk = k.gunluk().slice(imlec);
  for (const g of gizliler) assert.equal(gunluk.includes(g), false, 'gunlukte gizli deger');
  assert.equal(gunluk.includes('kullanici_telefon_uq') && gunluk.includes('Key ('), false, 'gunlukte DETAIL');
});

test('K6 numaralandirma: ogrenci, veli, bilinmeyen hesap kimligi ayni 404; ogretmen ayrintisinda da', { timeout: 60000 }, async () => {
  const sup = await k.hazir(['super_yonetici']);
  const b = await k.bransEkle(sup);
  const [ogrenci, veli] = [await k.kullaniciEkle({ roller: ['ogrenci'] }), await k.kullaniciEkle({ roller: ['veli'] })];
  const yan = [];
  for (const id of [ogrenci.id, veli.id, YOK]) {
    const r = await k.y(sup, '/ogretmenler', 'POST', { kullaniciId: id, branslar: [b.id], gerekce: GEREKCE });
    assert.equal(r.durum, 404);
    yan.push(r.metin);
  }
  assert.equal(new Set(yan).size, 1);
  const [a1, a2] = [await k.y(sup, `/ogretmenler/${ogrenci.id}`), await k.y(sup, `/ogretmenler/${YOK}`)];
  assert.equal(a1.durum, 404);
  assert.equal(a1.metin, a2.metin);
});

test('K7 saklanan girdi: JSON olarak doner, tip ve CSP degismez; 1 MiB govde 400/413, 500 yok', { timeout: 60000 }, async () => {
  const p = await k.hazir(['planlama']);
  const ad = `<script>alert(${rastgele(3)})</script>`;
  const r = await k.y(p, '/branslar', 'POST', { ad });
  assert.equal(r.durum, 201);
  assert.equal(r.veri.brans.ad, ad);
  const l = await k.y(p, '/branslar');
  assert.match(l.baslik.get('content-type'), /application\/json/);
  assert.match(l.baslik.get('content-security-policy'), /default-src 'none'/);
  const b = await k.y(p, '/branslar', 'POST', { ad: 'x'.repeat(1024 * 1024 + 10) });
  assert.ok([400, 413].includes(b.durum), `durum ${b.durum}`);
  for (const yanlis of [{ ad: null }, { ad: 1 }, [], 'metin']) {
    const c = await k.cag('/branslar', { yontem: 'POST', cerez: p.cerez, baslik: { ...WEB, 'content-type': 'application/json' }, ham: JSON.stringify(yanlis) });
    assert.equal(c.durum, 400, JSON.stringify(yanlis));
  }
});
