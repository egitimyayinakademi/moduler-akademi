// Faz 1 P4 QA kapisi: ders oturumu, seri, takvim (karar 12). Gercek oturum, gercek sunucu, gercek PG (akademi_test_qa). Kod sonrasi bagimsiz denetim.
//  D1 Baglanti (G-16, 04/24): deger yalniz ayrintida ve ogretmen.goruntule sahibine; liste/yazma/hata/gunluk/denetim/idempotency taramasinda yok.
//  D2 Yetki: 8 kimlik x 6 yazma ucu; 401/403 govdesi veri sizdirmaz; yazma yan etkisiz.
//  D3 Yarislar (gercek PG): ayni saate tasima, takas, paralel seri, pasiflestirme yarisi, cift iptal/yayin; 40P01 ve 5xx yok; EXCLUDE invariyanti.
//  D4 Is kurallari: 24 saat siniri, gun/hafta siniri (yaz saatli tarihler dahil), seri 2-16, bireysel, iptal, yetkinlik.
//  D5 Girdi: bilinmeyen alan, bicimsiz kimlik, uzun/SQL/HTML metin, bozuk govde, uc tarihler; hata govdesinde kisit adi/DETAIL yok.
//  D6 Performans: 1001 satirlik pencere (kesildi), p95, indeks kullanimi.
// Parola, kod, belirtec ve baglanti degeri assert iletisine yazilmaz: karsilastirmalar boolean yapilir.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { GEREKCE, Kosum13, rastgele, WEB, YOK } from './13_yardimci.mjs';

const k = new Kosum13();
const rol = {};
const ROLLER = ['super_yonetici', 'yonetici', 'planlama', 'destek', 'finans', 'ogretmen', 'ogrenci', 'veli'];
const BAGLANTI_GORENLER = ['super_yonetici', 'yonetici', 'planlama', 'destek'];
const SAAT = 3_600_000;
const SENTINEL = new Set();

before(async () => {
  await k.baslat();
  await k.sinirlariSifirla();
  for (const r of ROLLER) rol[r] = await k.hazir([r]);
}, { timeout: 180000 });
after(async () => { await k.durdur(); });

const sayi = (n) => Array.from({ length: n }, () => Math.floor(Math.random() * 10)).join('');
const harf = (n) => Array.from({ length: n }, () => String.fromCharCode(97 + Math.floor(Math.random() * 26))).join('');
function zoomUret() { const t = sayi(11); SENTINEL.add(t); return `https://zoom.us/j/${t}`; }
function meetUret() { const a = harf(3); const b = harf(4); const c = harf(3); SENTINEL.add(`${a}-${b}-${c}`); return `https://meet.google.com/${a}-${b}-${c}`; }
const sonra = (saat) => new Date(Date.now() + saat * SAAT).toISOString();
function pazartesi(n) {
  const d = new Date(Date.now() + n * 86_400_000);
  while (d.getUTCDay() !== 1) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}
const gunEkle = (g, n) => new Date(Date.parse(`${g}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const trAn = (gun, saat) => `${gun}T${saat}:00+03:00`;
const SIZINTI = /\boturum_(ogretmen_cakisma|yetkinlik|seri_sira_uq|sure|bitis|tur|kontenjan|kapanis|durum|durum_alanlari|link_modu|link|ozel_link_bicim|seri_birlikte|surum)\b|\bseri_(hafta_sayisi|sure)\b|violates|DETAIL|Key \(|23P01|23514|23505|\bpg_[a-z]|ders\.ders_oturumu|kisi\.ogretmen|node_modules|at \S+ \(.*:\d+:\d+\)/;
const temiz = (r, ad) => assert.ok(!SIZINTI.test(r.metin), `${ad}: yanit kisit adi/DETAIL/iz tasiyor`);
const sunucuHatasiYok = (r, ad) => assert.ok(r.durum < 500, `${ad}: ${r.durum} ${r.veri?.kod ?? ''}`);

async function hazirla(ek = {}) {
  const p = rol.planlama;
  const brans = await k.bransEkle(p);
  const link = ek.sabitLink === null ? null : (ek.sabitLink ?? zoomUret());
  const og = await k.y(p, '/ogretmenler', 'POST', k.ogretmenVerisi([brans.id], { sabitLink: link }));
  assert.equal(og.durum, 201, `ogretmen ${og.veri?.kod}`);
  const ku = await k.y(p, '/kurslar', 'POST', { bransId: brans.id, ad: `Qa Kurs ${rastgele(4)}`, varsayilanTur: 'grup', varsayilanSureDk: 60, varsayilanMin: 2, varsayilanMax: 8 });
  assert.equal(ku.durum, 201, `kurs ${ku.veri?.kod}`);
  return { brans, ogretmen: og.veri.ogretmen, kurs: ku.veri.kurs, link };
}
async function digerOgretmen(h) {
  const og = await k.y(rol.planlama, '/ogretmenler', 'POST', k.ogretmenVerisi([h.brans.id], { sabitLink: zoomUret() }));
  assert.equal(og.durum, 201);
  return og.veri.ogretmen;
}
const govde = (h, ek = {}) => ({ kursId: h.kurs.id, ogretmenId: h.ogretmen.id, baslangicAt: trAn(pazartesi(60), '10:00'), ...ek });
const ac = (h, ek = {}, aktor = rol.planlama) => k.y(aktor, '/ders-oturumlari', 'POST', govde(h, ek));
async function olustur(h, ek = {}) {
  const r = await ac(h, ek);
  assert.equal(r.durum, 201, `olustur ${r.veri?.kod} ${JSON.stringify(r.veri?.parametreler ?? {})}`);
  return r.veri.oturum;
}
const seriGovde = (h, ek = {}) => ({ kursId: h.kurs.id, ogretmenId: h.ogretmen.id, ilkGun: pazartesi(200), yerelSaat: '10:00', haftaSayisi: 4, ...ek });
const satir = async (id) => (await k.m`SELECT * FROM ders.ders_oturumu WHERE id = ${id}`)[0];
const cakismaSayisi = async (ogretmenId) => (await k.m`
  SELECT count(*)::int AS n FROM ders.ders_oturumu a JOIN ders.ders_oturumu b ON a.ogretmen_id = b.ogretmen_id AND a.id < b.id
  WHERE a.ogretmen_id = ${ogretmenId} AND a.durum <> 'iptal' AND b.durum <> 'iptal' AND a.zaman_araligi && b.zaman_araligi`)[0].n;
const yarisKodlari = (yanitlar) => yanitlar.map((r) => `${r.durum}:${r.veri?.kod ?? ''}`);

// ---------------------------------------------------------------- D1 baglanti sizintisi
test('D1 baglanti: deger yalniz ayrintida ve ogretmen.goruntule sahibine; liste, yazma yaniti, hata yaniti ve Finans/ogretmen/ogrenci/veli yanitinda yok', { timeout: 180000 }, async () => {
  const h = await hazirla();
  const ozelUrl = meetUret();
  const g = pazartesi(70);
  const a = await olustur(h, { baslangicAt: trAn(g, '10:00'), durum: 'yayinda' });
  const b = await olustur(h, { baslangicAt: trAn(g, '12:00'), durum: 'yayinda', linkModu: 'derse_ozel', ozelLink: ozelUrl });
  const t = await olustur(h, { baslangicAt: trAn(g, '14:00') });
  const parcalar = [h.link, ozelUrl].map((u) => u.split('/').pop());
  const tara = (r, ad) => { for (const p of parcalar) assert.ok(!r.metin.includes(p), `${ad}: baglanti degeri yanitta`); };

  for (const r of ['super_yonetici', 'yonetici', 'planlama', 'destek', 'finans']) {
    const l = await k.y(rol[r], `/ders-oturumlari?gun=${g}&ogretmenId=${h.ogretmen.id}`, 'GET');
    assert.equal(l.durum, 200, r);
    tara(l, `liste ${r}`);
    assert.ok(l.veri.oturumlar.every((o) => o.baglantiVar === true && !('baglanti' in o) && !('ozelLink' in o) && !('sabitLink' in o)), `liste ${r} alan`);
  }
  for (const r of BAGLANTI_GORENLER) {
    const x = await k.y(rol[r], `/ders-oturumlari/${a.id}`, 'GET');
    assert.equal(x.veri.oturum.baglanti === h.link, true, `${r} sabit`);
    const y = await k.y(rol[r], `/ders-oturumlari/${b.id}`, 'GET');
    assert.equal(y.veri.oturum.baglanti === ozelUrl, true, `${r} ozel`);
  }
  const f = await k.y(rol.finans, `/ders-oturumlari/${b.id}`, 'GET');
  assert.equal(f.durum, 200);
  assert.equal(f.veri.oturum.baglanti, null);
  tara(f, 'finans ayrinti');
  for (const r of ['ogretmen', 'ogrenci', 'veli']) {
    const x = await k.y(rol[r], `/ders-oturumlari/${b.id}`, 'GET');
    assert.equal(x.durum, 403, r);
    tara(x, `ayrinti ${r}`);
    assert.deepEqual(x.veri, { kod: 'YETKISIZ', parametreler: {} }, r);
  }
  const anonim = await k.cag(`/ders-oturumlari/${b.id}`, { baslik: WEB });
  assert.equal(anonim.durum, 401);
  tara(anonim, 'anonim');

  const put = await k.y(rol.planlama, `/ders-oturumlari/${t.id}`, 'PUT', { surum: 1, linkModu: 'derse_ozel', ozelLink: ozelUrl });
  assert.equal(put.durum, 200);
  tara(put, 'PUT');
  const yay = await k.y(rol.planlama, `/ders-oturumlari/${t.id}/yayinla`, 'POST', { surum: 2 });
  assert.equal(yay.durum, 200);
  tara(yay, 'yayinla');
  tara(await k.y(rol.planlama, `/ders-oturumlari/${t.id}`, 'PUT', { surum: 1, max: 4 }), 'eski surum');
  const kotu = await k.y(rol.planlama, '/ders-oturumlari', 'POST', govde(h, { linkModu: 'derse_ozel', ozelLink: 'https://meet.google.com.evil-qa.example/x' }));
  assert.equal(kotu.durum, 400);
  assert.ok(!kotu.metin.includes('evil-qa'), 'gecersiz baglanti degeri hata govdesinde yankilanmis');
  const cakisan = await ac(h, { baslangicAt: trAn(g, '10:30'), linkModu: 'derse_ozel', ozelLink: ozelUrl });
  assert.equal(cakisan.durum, 409);
  tara(cakisan, 'cakisma');
  const seri = await k.y(rol.planlama, '/ders-serileri', 'POST', seriGovde(h, { linkModu: 'derse_ozel', ozelLink: ozelUrl, ilkGun: pazartesi(210) }));
  assert.equal(seri.durum, 201);
  tara(seri, 'seri olustur');
  tara(await k.y(rol.planlama, '/ders-serileri/onizleme', 'POST', seriGovde(h, { linkModu: 'derse_ozel', ozelLink: ozelUrl, ilkGun: pazartesi(210) })), 'seri onizleme');
  tara(await k.y(rol.planlama, `/ders-oturumlari/${a.id}/iptal`, 'POST', { gerekce: GEREKCE }), 'iptal');
});

test('D1b Finans ayrintiyi okurken baglanti_goruntulendi denetimi YAZILMAZ; izinli rol her okumada tek satir yazar; denetimde deger yok', { timeout: 60000 }, async () => {
  const h = await hazirla();
  const o = await olustur(h, { baslangicAt: trAn(pazartesi(75), '10:00'), durum: 'yayinda' });
  const say = async () => (await k.nesneDenetimi(o.id)).filter((x) => x.eylem === 'ders_oturumu.baglanti_goruntulendi');
  await k.y(rol.finans, `/ders-oturumlari/${o.id}`, 'GET');
  assert.equal((await say()).length, 0);
  await k.y(rol.destek, `/ders-oturumlari/${o.id}`, 'GET');
  await k.y(rol.destek, `/ders-oturumlari/${o.id}`, 'GET');
  const s = await say();
  assert.equal(s.length, 2);
  assert.ok(s.every((x) => x.aktor_id && x.aktor_rol), 'aktor bos');
  assert.ok(!JSON.stringify(s).includes(h.link.split('/').pop()));
});

// ---------------------------------------------------------------- D2 yetki
test('D2 yetki: gercek kaynakla yazma uclari; izinsiz 403 YETKISIZ ve yan etkisiz, anonim 401; liste ogretmen/ogrenci/veli 403', { timeout: 240000 }, async () => {
  const h = await hazirla();
  const o = await olustur(h, { baslangicAt: trAn(pazartesi(80), '10:00') });
  const denemeler = (r) => [
    ['POST', '/ders-oturumlari', govde(h, { baslangicAt: trAn(pazartesi(81), '10:00') })],
    ['PUT', `/ders-oturumlari/${o.id}`, { surum: 1, max: 5 }],
    ['POST', `/ders-oturumlari/${o.id}/yayinla`, { surum: 1 }],
    ['POST', `/ders-oturumlari/${o.id}/iptal`, { gerekce: `${GEREKCE} ${r}` }],
    ['POST', '/ders-serileri/onizleme', seriGovde(h)],
    ['POST', '/ders-serileri', seriGovde(h, { ilkGun: pazartesi(220) })],
  ];
  const once = (await k.m`SELECT count(*)::int AS n FROM ders.ders_oturumu WHERE ogretmen_id = ${h.ogretmen.id}`)[0].n;
  const seriOnce = (await k.m`SELECT count(*)::int AS n FROM ders.ders_serisi WHERE ogretmen_id = ${h.ogretmen.id}`)[0].n;
  for (const r of ['destek', 'finans', 'ogretmen', 'ogrenci', 'veli']) {
    for (const [y, yol, g] of denemeler(r)) {
      const x = await k.y(rol[r], yol, y, g);
      assert.equal(x.durum, 403, `${r} ${y} ${yol.replace(o.id, ':id')}`);
      assert.deepEqual(x.veri, { kod: 'YETKISIZ', parametreler: {} });
    }
  }
  for (const [y, yol, g] of denemeler('anonim')) {
    const x = await k.cag(yol, { yontem: y, govde: g, baslik: WEB });
    assert.equal(x.durum, 401, `anonim ${y}`);
  }
  assert.equal((await k.m`SELECT count(*)::int AS n FROM ders.ders_oturumu WHERE ogretmen_id = ${h.ogretmen.id}`)[0].n, once);
  assert.equal((await k.m`SELECT count(*)::int AS n FROM ders.ders_serisi WHERE ogretmen_id = ${h.ogretmen.id}`)[0].n, seriOnce);
  const s = await satir(o.id);
  assert.equal(s.durum, 'taslak');
  assert.equal(s.surum, 1);
  assert.equal((await k.nesneDenetimi(o.id)).filter((x) => x.eylem !== 'ders_oturumu.olusturuldu').length, 0);
  for (const r of ['super_yonetici', 'yonetici', 'planlama']) {
    assert.equal((await k.y(rol[r], '/ders-serileri/onizleme', 'POST', seriGovde(h))).durum, 200, r);
  }
  for (const r of ['destek', 'finans']) assert.equal((await k.y(rol[r], `/ders-oturumlari?gun=${pazartesi(80)}`, 'GET')).durum, 200, r);
  for (const r of ['ogretmen', 'ogrenci', 'veli']) {
    const l = await k.y(rol[r], `/ders-oturumlari?gun=${pazartesi(80)}&ogretmenId=${h.ogretmen.id}`, 'GET');
    assert.equal(l.durum, 403, r);
    assert.deepEqual(l.veri, { kod: 'YETKISIZ', parametreler: {} });
  }
});

test('D2b rolu bitirilen planlama, acik oturumuyla ders yazamaz ve okuyamaz', { timeout: 60000 }, async () => {
  const h = await hazirla();
  const p = await k.hazir(['planlama']);
  assert.equal((await ac(h, { baslangicAt: trAn(pazartesi(85), '10:00') }, p)).durum, 201);
  await k.m`UPDATE kimlik.kullanici_rol SET bitis_at = clock_timestamp() WHERE kullanici_id = ${p.id} AND rol_kod = 'planlama'`;
  const x = await ac(h, { baslangicAt: trAn(pazartesi(86), '10:00') }, p);
  assert.ok([401, 403].includes(x.durum), `rolu bitmis planlama yazma ${x.durum}`);
  const o = await k.y(p, `/ders-oturumlari?gun=${pazartesi(85)}`, 'GET');
  assert.ok([401, 403].includes(o.durum), `rolu bitmis planlama okuma ${o.durum}`);
});

// ---------------------------------------------------------------- D3 yarislar
test('D3a 10 farkli taslak ders ayni saate paralel tasinir: tam 1 basari, digerleri OGRETMEN_CAKISMA, 5xx ve 40P01 yok, EXCLUDE invariyanti', { timeout: 120000 }, async () => {
  const h = await hazirla();
  const g = pazartesi(90);
  const dersler = [];
  for (let i = 0; i < 10; i += 1) dersler.push(await olustur(h, { baslangicAt: trAn(gunEkle(g, i), '10:00') }));
  const hedef = trAn(gunEkle(g, 20), '15:00');
  const y = await Promise.all(dersler.map((d) => k.y(rol.planlama, `/ders-oturumlari/${d.id}`, 'PUT', { surum: d.surum, baslangicAt: hedef })));
  assert.equal(y.filter((r) => r.durum === 200).length, 1, yarisKodlari(y).join(','));
  for (const r of y.filter((x) => x.durum !== 200)) { assert.equal(r.durum, 409); assert.equal(r.veri.kod, 'OGRETMEN_CAKISMA'); temiz(r, 'yaris'); }
  assert.equal(await cakismaSayisi(h.ogretmen.id), 0);
});

test('D3b 10 farkli ders FARKLI bos saatlere paralel tasinir: hepsi basarili (kilitlenme yok)', { timeout: 120000 }, async () => {
  const h = await hazirla();
  const g = pazartesi(100);
  const dersler = [];
  for (let i = 0; i < 10; i += 1) dersler.push(await olustur(h, { baslangicAt: trAn(gunEkle(g, i), '10:00') }));
  const y = await Promise.all(dersler.map((d, i) => k.y(rol.planlama, `/ders-oturumlari/${d.id}`, 'PUT', { surum: d.surum, baslangicAt: trAn(gunEkle(g, i), '16:00') })));
  assert.deepEqual(y.map((r) => r.durum), Array(10).fill(200), yarisKodlari(y).join(','));
  assert.equal(await cakismaSayisi(h.ogretmen.id), 0);
});

test('D3c 12 kesisen olusturma paralel (30 dk kayan): hicbir iki ders kesismez, 5xx yok, yalniz OGRETMEN_CAKISMA', { timeout: 120000 }, async () => {
  const h = await hazirla();
  const g = pazartesi(110);
  const saatler = ['10:00', '10:30', '11:00', '11:30', '12:00', '12:30', '10:15', '10:45', '11:15', '13:00', '13:30', '10:00'];
  const y = await Promise.all(saatler.map((s) => ac(h, { baslangicAt: trAn(g, s) })));
  for (const r of y) { sunucuHatasiYok(r, 'olustur'); assert.ok(r.durum === 201 || r.veri.kod === 'OGRETMEN_CAKISMA', `${r.durum}:${r.veri?.kod}`); }
  assert.ok(y.filter((r) => r.durum === 201).length >= 3);
  assert.equal(await cakismaSayisi(h.ogretmen.id), 0);
});

test('D3d takas: A<->B ogretmen degisimi karsilikli (saatler ayri ve ayni, 4 tur); kilitlenme yok', { timeout: 180000 }, async () => {
  for (let tur = 0; tur < 4; tur += 1) {
    const h = await hazirla();
    const b = await digerOgretmen(h);
    const g = pazartesi(120 + tur);
    const ayniSaat = tur % 2 === 0;
    const la = await olustur(h, { baslangicAt: trAn(g, '10:00') });
    const lb = await k.y(rol.planlama, '/ders-oturumlari', 'POST', { kursId: h.kurs.id, ogretmenId: b.id, baslangicAt: trAn(g, ayniSaat ? '10:00' : '13:00') });
    assert.equal(lb.durum, 201);
    const y = await Promise.all([
      k.y(rol.planlama, `/ders-oturumlari/${la.id}`, 'PUT', { surum: la.surum, ogretmenId: b.id }),
      k.y(rol.planlama, `/ders-oturumlari/${lb.veri.oturum.id}`, 'PUT', { surum: 1, ogretmenId: h.ogretmen.id }),
    ]);
    for (const r of y) { sunucuHatasiYok(r, 'takas'); assert.ok(r.durum === 200 || r.veri.kod === 'OGRETMEN_CAKISMA', `${r.durum}:${r.veri?.kod}`); }
    if (ayniSaat) assert.deepEqual(y.map((r) => r.durum), [409, 409], 'ayni saatte takas ikisi de cakisir');
    else assert.deepEqual(y.map((r) => r.durum), [200, 200]);
    assert.equal((await cakismaSayisi(h.ogretmen.id)) + (await cakismaSayisi(b.id)), 0);
  }
});

test('D3e 6 paralel ayni seri (ayni ogretmen, ayni tarihler): tam 1 basari, 5xx yok, toplam ders sayisi seri uzunlugu, kesisme yok', { timeout: 120000 }, async () => {
  const h = await hazirla();
  const y = await Promise.all(Array.from({ length: 6 }, () => k.y(rol.planlama, '/ders-serileri', 'POST', seriGovde(h, { ilkGun: pazartesi(230), haftaSayisi: 6 }))));
  for (const r of y) { sunucuHatasiYok(r, 'seri'); assert.ok(r.durum === 201 || r.veri.kod === 'OGRETMEN_CAKISMA', `${r.durum}:${r.veri?.kod}`); }
  assert.equal(y.filter((r) => r.durum === 201).length, 1);
  assert.equal((await k.m`SELECT count(*)::int AS n FROM ders.ders_oturumu WHERE ogretmen_id = ${h.ogretmen.id}`)[0].n, 6);
  assert.equal((await k.m`SELECT count(*)::int AS n FROM ders.ders_serisi WHERE ogretmen_id = ${h.ogretmen.id}`)[0].n, 1);
  assert.equal(await cakismaSayisi(h.ogretmen.id), 0);
});

test('D3f yarislar: seri/ders acma ile pasiflestirme (8 tur); ikisi birden basaramaz, pasif ogretmende gelecek ders kalmaz', { timeout: 240000 }, async () => {
  for (let i = 0; i < 8; i += 1) {
    const h = await hazirla();
    const islemler = i % 2 === 0
      ? [k.y(rol.planlama, '/ders-serileri', 'POST', seriGovde(h, { ilkGun: pazartesi(240 + i) })), k.y(rol.planlama, `/ogretmenler/${h.ogretmen.id}/pasiflestir`, 'POST', { gerekce: GEREKCE })]
      : [ac(h, { baslangicAt: sonra(100 + i) }), k.y(rol.planlama, `/ogretmenler/${h.ogretmen.id}/pasiflestir`, 'POST', { gerekce: GEREKCE })];
    const [acma, pas] = await Promise.all(islemler);
    for (const r of [acma, pas]) sunucuHatasiYok(r, 'yaris');
    assert.equal(acma.durum < 300 && pas.durum === 200, false, `tur ${i}: ders acildi VE ogretmen pasiflesti`);
    const [n] = await k.m`SELECT count(*)::int AS n FROM ders.ders_oturumu o JOIN kisi.ogretmen_profili p ON p.id = o.ogretmen_id
      WHERE o.ogretmen_id = ${h.ogretmen.id} AND p.durum = 'pasif' AND o.durum IN ('taslak','yayinda') AND o.baslangic_at > now()`;
    assert.equal(n.n, 0, `tur ${i}: pasif ogretmende gelecek ders`);
  }
});

test('D3g yarislar: dersi baska ogretmene tasima ile hedef ogretmeni pasiflestirme (6 tur)', { timeout: 240000 }, async () => {
  for (let i = 0; i < 6; i += 1) {
    const h = await hazirla();
    const b = await digerOgretmen(h);
    const la = await olustur(h, { baslangicAt: trAn(pazartesi(300 + i), '10:00') });
    const [tasi, pas] = await Promise.all([
      k.y(rol.planlama, `/ders-oturumlari/${la.id}`, 'PUT', { surum: la.surum, ogretmenId: b.id }),
      k.y(rol.planlama, `/ogretmenler/${b.id}/pasiflestir`, 'POST', { gerekce: GEREKCE }),
    ]);
    sunucuHatasiYok(tasi, 'tasi'); sunucuHatasiYok(pas, 'pasif');
    assert.equal(tasi.durum === 200 && pas.durum === 200, false, `tur ${i}: pasif ogretmene ders tasindi`);
    const [n] = await k.m`SELECT count(*)::int AS n FROM ders.ders_oturumu o JOIN kisi.ogretmen_profili p ON p.id = o.ogretmen_id WHERE o.id = ${la.id} AND p.durum = 'pasif'`;
    assert.equal(n.n, 0, `tur ${i}: ders pasif ogretmende`);
  }
});

test('D3h cift gonderim: 6 paralel yayinla tek denetim; 6 paralel iptal tek denetim; PUT ile iptal yarisi tek son durum', { timeout: 120000 }, async () => {
  const h = await hazirla();
  const o = await olustur(h, { baslangicAt: trAn(pazartesi(310), '10:00') });
  const yy = await Promise.all(Array.from({ length: 6 }, () => k.y(rol.planlama, `/ders-oturumlari/${o.id}/yayinla`, 'POST', { surum: 1 })));
  for (const r of yy) sunucuHatasiYok(r, 'yayinla');
  assert.equal(yy.filter((r) => r.durum === 200).length, 1, yarisKodlari(yy).join(','));
  for (const r of yy.filter((x) => x.durum !== 200)) assert.equal(r.veri.kod, 'CAKISMA');
  assert.equal((await k.nesneDenetimi(o.id)).filter((x) => x.eylem === 'ders_oturumu.yayinlandi').length, 1);
  const ii = await Promise.all(Array.from({ length: 6 }, () => k.y(rol.planlama, `/ders-oturumlari/${o.id}/iptal`, 'POST', { gerekce: GEREKCE })));
  for (const r of ii) { sunucuHatasiYok(r, 'iptal'); assert.equal(r.durum, 200); }
  assert.equal((await k.nesneDenetimi(o.id)).filter((x) => x.eylem === 'ders_oturumu.iptal_edildi').length, 1);
  const p = await olustur(h, { baslangicAt: trAn(pazartesi(311), '10:00') });
  const [put, ip] = await Promise.all([
    k.y(rol.planlama, `/ders-oturumlari/${p.id}`, 'PUT', { surum: 1, max: 5 }),
    k.y(rol.planlama, `/ders-oturumlari/${p.id}/iptal`, 'POST', { gerekce: GEREKCE }),
  ]);
  sunucuHatasiYok(put, 'put'); sunucuHatasiYok(ip, 'iptal');
  assert.equal(ip.durum, 200);
  assert.equal((await satir(p.id)).durum, 'iptal');
});

// ---------------------------------------------------------------- D4 is kurallari
test('D4a 24 saat siniri: yayinda 23 sa 48 dk kala gerekce ister, 25 sa 30 dk kala gerekcesiz serbest; taslak her zaman serbest; max degisimi bagli degil', { timeout: 60000 }, async () => {
  const h = await hazirla();
  const yakin = await olustur(h, { baslangicAt: sonra(23.8), durum: 'yayinda' });
  const uzak = await olustur(h, { baslangicAt: sonra(25.5), durum: 'yayinda' });
  const taslak = await olustur(h, { baslangicAt: sonra(2) });
  const r1 = await k.y(rol.planlama, `/ders-oturumlari/${yakin.id}`, 'PUT', { surum: 1, baslangicAt: sonra(30) });
  assert.equal(r1.durum, 400); assert.equal(r1.veri.parametreler.kural, 'GEREKCE_GEREKLI');
  const r1b = await k.y(rol.planlama, `/ders-oturumlari/${yakin.id}`, 'PUT', { surum: 1, ogretmenId: (await digerOgretmen(h)).id });
  assert.equal(r1b.durum, 400); assert.equal(r1b.veri.parametreler.kural, 'GEREKCE_GEREKLI', 'ogretmen degisimi de 24 saat kuralina bagli');
  const r2 = await k.y(rol.planlama, `/ders-oturumlari/${uzak.id}`, 'PUT', { surum: 1, baslangicAt: sonra(40) });
  assert.equal(r2.durum, 200);
  assert.ok(r2.veri.oturum.planDegistiAt);
  const r3 = await k.y(rol.planlama, `/ders-oturumlari/${taslak.id}`, 'PUT', { surum: 1, baslangicAt: sonra(5) });
  assert.equal(r3.durum, 200);
  assert.equal(r3.veri.oturum.planDegistiAt, null, 'taslakta plan_degisti_at yazilmaz');
  assert.equal((await k.y(rol.planlama, `/ders-oturumlari/${yakin.id}`, 'PUT', { surum: 1, max: 6 })).durum, 200);
  const bos = await k.y(rol.planlama, `/ders-oturumlari/${yakin.id}`, 'PUT', { surum: 2, baslangicAt: sonra(30), gerekce: '   ' });
  assert.equal(bos.durum, 400, 'yalniz bosluk gerekce kabul edildi');
});

test('D4b gun/hafta siniri tam sinirda (00:00 TR, 23:xx TR, 1 ms); 42 gun sinir; yaz saatli tarihte gun 23 saat, kis gecisinde 25 saat', { timeout: 60000 }, async () => {
  const h = await hazirla();
  const pzt = pazartesi(130);
  const pazar = gunEkle(pzt, -1);
  const a = await olustur(h, { baslangicAt: trAn(pazar, '23:00'), sureDk: 45 });
  const b = await olustur(h, { baslangicAt: trAn(pzt, '00:00') });
  const q = async (s) => (await k.y(rol.finans, `/ders-oturumlari?ogretmenId=${h.ogretmen.id}&${s}`, 'GET')).veri.oturumlar.map((x) => x.id);
  assert.deepEqual(await q(`gun=${pazar}`), [a.id]);
  assert.deepEqual(await q(`gun=${pzt}`), [b.id]);
  assert.deepEqual(await q(`hafta=${pzt}`), [b.id]);
  assert.deepEqual(await q(`hafta=${gunEkle(pzt, 6)}`), [b.id]);
  assert.deepEqual(await q(`hafta=${pazar}`), [a.id]);
  const bit = Date.parse(b.baslangicAt);
  const iso = (ms) => encodeURIComponent(new Date(ms).toISOString());
  assert.deepEqual(await q(`baslangic=${iso(bit)}&bitis=${iso(bit + 1000)}`), [b.id]);
  assert.deepEqual(await q(`baslangic=${iso(bit + 1)}&bitis=${iso(bit + 1000)}`), []);
  const g0 = Date.parse(`${pzt}T00:00:00Z`);
  assert.equal((await k.y(rol.planlama, `/ders-oturumlari?baslangic=${iso(g0)}&bitis=${iso(g0 + 42 * 86_400_000)}`, 'GET')).durum, 200);
  assert.equal((await k.y(rol.planlama, `/ders-oturumlari?baslangic=${iso(g0)}&bitis=${iso(g0 + 42 * 86_400_000 + 1)}`, 'GET')).durum, 400);
  assert.equal((await k.y(rol.planlama, `/ders-oturumlari?baslangic=${iso(g0)}&bitis=${iso(g0)}`, 'GET')).durum, 400);
  // Gun siniri yazilimda 24 saat eklenerek degil veritabani kurallariyla hesaplanir (Turkiye 2016 oncesi yaz saati uyguladi).
  const yaz = (await k.y(rol.planlama, '/ders-oturumlari?gun=2013-03-31', 'GET')).veri;
  assert.equal(Date.parse(yaz.bitisAt) - Date.parse(yaz.baslangicAt), 23 * SAAT, `2013-03-31 TR gunu 23 saat: ${yaz.baslangicAt}`);
  const kis = (await k.y(rol.planlama, '/ders-oturumlari?gun=2013-10-27', 'GET')).veri;
  assert.equal(Date.parse(kis.bitisAt) - Date.parse(kis.baslangicAt), 25 * SAAT, `2013-10-27 TR gunu 25 saat: ${kis.baslangicAt}`);
  const gunuz = (await k.y(rol.planlama, '/ders-oturumlari?gun=2030-06-15', 'GET')).veri;
  assert.equal(gunuz.baslangicAt, '2030-06-14T21:00:00.000Z');
  assert.equal(gunuz.bitisAt, '2030-06-15T21:00:00.000Z');
});

test('D4c seri: 2 ve 16 hafta gecerli, 16 hafta boyunca duvar saati 10:00 TR (07:00Z), kapanis on dakikasi; gecersiz hafta/sure/sira 400', { timeout: 120000 }, async () => {
  const h = await hazirla();
  const ilk = pazartesi(400);
  const s16 = await k.y(rol.planlama, '/ders-serileri', 'POST', seriGovde(h, { ilkGun: ilk, haftaSayisi: 16, kapanisOnceDk: 90 }));
  assert.equal(s16.durum, 201, `${s16.veri?.kod}`);
  assert.equal(s16.veri.oturumlar.length, 16);
  s16.veri.oturumlar.forEach((o, i) => {
    assert.equal(o.baslangicAt, `${gunEkle(ilk, 7 * i)}T07:00:00.000Z`, `sira ${i + 1}`);
    assert.equal(Date.parse(o.baslangicAt) - Date.parse(o.rezervasyonKapanisAt), 90 * 60_000);
  });
  const h2 = await hazirla();
  const s2 = await k.y(rol.planlama, '/ders-serileri', 'POST', seriGovde(h2, { haftaSayisi: 2 }));
  assert.equal(s2.durum, 201);
  assert.equal(s2.veri.oturumlar.length, 2);
  for (const n of [0, 1, 17, 100, -1, 2.5, '4']) assert.equal((await k.y(rol.planlama, '/ders-serileri', 'POST', seriGovde(h2, { haftaSayisi: n }))).durum, 400, `hafta ${n}`);
  assert.equal((await k.y(rol.planlama, '/ders-serileri', 'POST', seriGovde(await hazirla(), { siralar: [9] }))).durum, 400, 'kapsam disi sira');
  for (const sureDk of [44, 61, 0, 120]) assert.equal((await k.y(rol.planlama, '/ders-serileri', 'POST', seriGovde(h2, { sureDk, ilkGun: pazartesi(500) }))).durum, 400, `sure ${sureDk}`);
  const bir = await k.y(rol.planlama, '/ders-serileri', 'POST', seriGovde(await hazirla(), { tur: 'bireysel', min: 2, max: 2 }));
  assert.equal(bir.durum, 400);
  assert.equal(bir.veri.parametreler.kural, 'KONTENJAN_TUTARSIZ');
  assert.equal((await k.y(rol.planlama, '/ders-serileri', 'POST', seriGovde(await hazirla(), { kapanisOnceDk: 10081 }))).durum, 400);
});

test('D4d seri: ilk tarih gecmiste 400 ve hicbir satir yazilmaz', { timeout: 60000 }, async () => {
  const h = await hazirla();
  const dun = gunEkle(new Date().toISOString().slice(0, 10), -1);
  const r = await k.y(rol.planlama, '/ders-serileri', 'POST', seriGovde(h, { ilkGun: dun }));
  assert.equal(r.durum, 400);
  assert.equal(r.veri.parametreler.kural, 'GECMIS_ZAMAN');
  assert.equal((await k.m`SELECT count(*)::int AS n FROM ders.ders_serisi WHERE ogretmen_id = ${h.ogretmen.id}`)[0].n, 0);
  assert.equal((await k.m`SELECT count(*)::int AS n FROM ders.ders_oturumu WHERE ogretmen_id = ${h.ogretmen.id}`)[0].n, 0);
});

test('D4e iptal: gerekce eksik/bos/uzun 400; iptal edilen saat yeniden kullanilir; donus yok (yayinla/PUT 400); gerekce ayrintida ve denetimde', { timeout: 60000 }, async () => {
  const h = await hazirla();
  const o = await olustur(h, { baslangicAt: trAn(pazartesi(140), '10:00'), durum: 'yayinda' });
  for (const g of [undefined, '', '  ', 'a'.repeat(5000)]) {
    const r = await k.y(rol.planlama, `/ders-oturumlari/${o.id}/iptal`, 'POST', g === undefined ? {} : { gerekce: g });
    assert.equal(r.durum, 400, `gerekce ${String(g).length}`);
    temiz(r, 'iptal gerekce');
  }
  assert.equal((await satir(o.id)).durum, 'yayinda');
  const ip = await k.y(rol.planlama, `/ders-oturumlari/${o.id}/iptal`, 'POST', { gerekce: 'Ogretmen hasta' });
  assert.equal(ip.durum, 200);
  const d = await k.y(rol.destek, `/ders-oturumlari/${o.id}`, 'GET');
  assert.equal(d.veri.oturum.iptalGerekce, 'Ogretmen hasta');
  assert.equal(d.veri.oturum.iptalKaynak, 'yonetim');
  assert.equal((await olustur(h, { baslangicAt: trAn(pazartesi(140), '10:00') })).durum, 'taslak');
  assert.equal((await k.y(rol.planlama, `/ders-oturumlari/${o.id}/yayinla`, 'POST', { surum: 2 })).veri.parametreler.kural, 'OTURUM_DURUMU_UYGUN_DEGIL');
  assert.equal((await k.y(rol.planlama, `/ders-oturumlari/${o.id}`, 'PUT', { surum: 2, max: 3 })).veri.parametreler.kural, 'OTURUM_DURUMU_UYGUN_DEGIL');
  const den = (await k.nesneDenetimi(o.id)).find((x) => x.eylem === 'ders_oturumu.iptal_edildi');
  assert.equal(den.gerekce, 'Ogretmen hasta');
});

test('D4f yetkinlik: yetkisiz ogretmenle olusturma, seri, onizleme, ogretmen degisimi 409 OGRETMEN_YETKIN_DEGIL; yetkinlik taslakta kapanirsa yayin 409', { timeout: 120000 }, async () => {
  const h = await hazirla();
  const baska = await hazirla();
  assert.deepEqual((await ac(h, { ogretmenId: baska.ogretmen.id })).veri, { kod: 'OGRETMEN_YETKIN_DEGIL', parametreler: {} });
  assert.equal((await k.y(rol.planlama, '/ders-serileri', 'POST', seriGovde(h, { ogretmenId: baska.ogretmen.id }))).veri.kod, 'OGRETMEN_YETKIN_DEGIL');
  assert.equal((await k.y(rol.planlama, '/ders-serileri/onizleme', 'POST', seriGovde(h, { ogretmenId: baska.ogretmen.id }))).veri.kod, 'OGRETMEN_YETKIN_DEGIL');
  const o = await olustur(h, { baslangicAt: trAn(pazartesi(150), '10:00') });
  assert.equal((await k.y(rol.planlama, `/ders-oturumlari/${o.id}`, 'PUT', { surum: 1, ogretmenId: baska.ogretmen.id })).veri.kod, 'OGRETMEN_YETKIN_DEGIL');
  const diger = await k.bransEkle(rol.planlama);
  const bd = await k.y(rol.planlama, `/ogretmenler/${h.ogretmen.id}/branslar`, 'PUT', { branslar: [diger.id], surum: h.ogretmen.surum });
  assert.equal(bd.durum, 200);
  const yay = await k.y(rol.planlama, `/ders-oturumlari/${o.id}/yayinla`, 'POST', { surum: 1 });
  assert.equal(yay.durum, 409);
  assert.deepEqual(yay.veri, { kod: 'OGRETMEN_YETKIN_DEGIL', parametreler: {} });
  temiz(yay, 'yetkin');
});

// ---------------------------------------------------------------- D5 girdi
test('D5a bilinmeyen alan her yazma ve okuma ucunda 400; bicimsiz kimlik her :id ucunda 404 (bilinmeyen kimlikle ayni govde)', { timeout: 120000 }, async () => {
  const h = await hazirla();
  const o = await olustur(h, { baslangicAt: trAn(pazartesi(160), '10:00') });
  const bas = trAn(pazartesi(161), '10:00');
  const tum = [
    ['POST', '/ders-oturumlari', govde(h, { baslangicAt: bas, ekstra: 1 })],
    ['POST', '/ders-oturumlari', govde(h, { baslangicAt: bas, olusturanId: YOK })],
    ['POST', '/ders-oturumlari', govde(h, { baslangicAt: bas, durum: 'tamamlandi' })],
    ['POST', '/ders-oturumlari', govde(h, { baslangicAt: bas, durum: 'iptal' })],
    ['POST', '/ders-oturumlari', govde(h, { baslangicAt: bas, tur: 'toplu' })],
    ['POST', '/ders-oturumlari', govde(h, { baslangicAt: bas, surum: 5 })],
    ['PUT', `/ders-oturumlari/${o.id}`, { surum: 1, max: 5, tur: 'bireysel' }],
    ['PUT', `/ders-oturumlari/${o.id}`, { surum: 1, max: 5, durum: 'yayinda' }],
    ['PUT', `/ders-oturumlari/${o.id}`, { surum: 1, max: 5, seriId: YOK }],
    ['PUT', `/ders-oturumlari/${o.id}`, { surum: 1, max: 5, sureDk: 90 }],
    ['PUT', `/ders-oturumlari/${o.id}`, { surum: 1, max: 5, kursId: YOK }],
    ['POST', `/ders-oturumlari/${o.id}/yayinla`, { surum: 1, durum: 'iptal' }],
    ['POST', `/ders-oturumlari/${o.id}/iptal`, { gerekce: GEREKCE, kaynak: 'akademi' }],
    ['POST', '/ders-serileri', seriGovde(h, { ilkGun: pazartesi(260), ekstra: 1 })],
    ['POST', '/ders-serileri/onizleme', seriGovde(h, { ekstra: 1 })],
  ];
  for (const [y, yol, g] of tum) {
    const r = await k.y(rol.planlama, yol, y, g);
    assert.equal(r.durum, 400, `${y} ${yol.replace(o.id, ':id')} ${Object.keys(g).slice(-1)}`);
    temiz(r, 'bilinmeyen alan');
  }
  assert.equal((await satir(o.id)).surum, 1);
  assert.equal((await k.y(rol.planlama, '/ders-oturumlari?gun=2030-01-01&bilinmeyen=1', 'GET')).durum, 400);
  const kotuIdler = ['xyz', '%27%20OR%201%3D1--', '%3Cscript%3E', '0'.repeat(36), 'A'.repeat(3000), '00000000-0000-4000-8000-00000000000g', '..%2F..%2Fetc'];
  const yollar = (id) => [['GET', `/ders-oturumlari/${id}`], ['PUT', `/ders-oturumlari/${id}`, { surum: 1, max: 4 }], ['POST', `/ders-oturumlari/${id}/yayinla`, { surum: 1 }], ['POST', `/ders-oturumlari/${id}/iptal`, { gerekce: GEREKCE }]];
  const bilinmeyen = new Map();
  for (const [y, yol, g] of yollar(YOK)) bilinmeyen.set(y + yol.replace(YOK, ':id'), (await k.y(rol.planlama, yol, y, g)).metin);
  for (const id of kotuIdler) {
    for (const [y, yol, g] of yollar(id)) {
      const r = await k.y(rol.planlama, yol, y, g);
      if (id.length > 1000) { assert.ok([404, 414].includes(r.durum), `${y} cok uzun kimlik -> ${r.durum}`); continue; }
      assert.equal(r.durum, 404, `${y} ${id.slice(0, 12)} -> ${r.durum}`);
      assert.equal(r.metin, bilinmeyen.get(y + yol.replace(id, ':id')), `${y} ${id.slice(0, 12)}: bicimsiz kimlik, bilinmeyen kimlikten farkli yanit verdi`);
    }
  }
  for (const kursId of ['x', 'Ä', '\u0000', 'a'.repeat(5000), null, 5, {}, []]) {
    const r = await ac(h, { kursId, baslangicAt: trAn(pazartesi(162), '10:00') });
    assert.ok(r.durum === 400 || r.durum === 404, `kursId ${JSON.stringify(kursId)?.slice(0, 10)} -> ${r.durum}`);
    temiz(r, 'kursId');
  }
});

test('D5b metin alanlari: SQL ve HTML aynen saklanir, tablo bozulmaz, JSON olarak doner; cok uzun metin 400; sahte konuk adresleri 400; bozuk/devasa govde 4xx', { timeout: 120000 }, async () => {
  const h = await hazirla();
  const zararli = ["'); DROP TABLE ders.ders_oturumu;--", '<script>alert(1)</script><img src=x onerror=alert(1)>', '"; SELECT pg_sleep(5);--'];
  for (let i = 0; i < zararli.length; i += 1) {
    const o = await olustur(h, { baslangicAt: trAn(pazartesi(170 + i), '10:00'), durum: 'yayinda' });
    const ip = await k.y(rol.planlama, `/ders-oturumlari/${o.id}/iptal`, 'POST', { gerekce: zararli[i] });
    sunucuHatasiYok(ip, 'zararli');
    assert.ok(ip.durum === 200 || ip.durum === 400, `gerekce ${i}: ${ip.durum}`);
    if (ip.durum === 200) {
      assert.equal((await satir(o.id)).iptal_gerekce, zararli[i]);
      const d = await k.y(rol.destek, `/ders-oturumlari/${o.id}`, 'GET');
      assert.match(d.baslik.get('content-type'), /^application\/json/);
      assert.equal(d.baslik.get('x-content-type-options'), 'nosniff');
      assert.equal(d.veri.oturum.iptalGerekce, zararli[i]);
    }
  }
  assert.equal((await k.m`SELECT to_regclass('ders.ders_oturumu') IS NOT NULL AS v`)[0].v, true);
  const o = await olustur(h, { baslangicAt: trAn(pazartesi(180), '10:00') });
  const uzun = await k.y(rol.planlama, `/ders-oturumlari/${o.id}/iptal`, 'POST', { gerekce: 'a'.repeat(100_000) });
  assert.ok(uzun.durum === 400 || uzun.durum === 413, `uzun gerekce ${uzun.durum}`);
  const uzunLink = await ac(h, { baslangicAt: trAn(pazartesi(181), '10:00'), linkModu: 'derse_ozel', ozelLink: `https://zoom.us/j/${'1'.repeat(600)}` });
  assert.equal(uzunLink.durum, 400);
  for (const link of ['javascript:alert(1)', 'data:text/html,<script>', 'https://zoom.us.evil.example/j/1', 'https://evilzoom.us/j/1', 'https://zoom.us@evil.example/j/1', 'https://user:p@zoom.us/j/1', 'https://zoom.us:8443/j/1', 'https://zoom.us\\@evil.example/', 'http://zoom.us/j/1', 'https://meet.google.com.evil.example/a', 'https://zoom.us./j/1x y', ' https://evil.example']) {
    const r = await ac(h, { baslangicAt: trAn(pazartesi(182), '10:00'), linkModu: 'derse_ozel', ozelLink: link });
    assert.equal(r.durum, 400, `link ${link.slice(0, 30)} kabul edildi`);
  }
  const ham = (g, ek = {}) => k.cag('/ders-oturumlari', { yontem: 'POST', ham: g, cerez: rol.planlama.cerez, baslik: { ...WEB, 'content-type': 'application/json', ...ek } });
  for (const g of ['{bozuk', '[]', 'null', '"x"', '123', '']) {
    const r = await ham(g);
    assert.ok(r.durum >= 400 && r.durum < 500, `ham ${g.slice(0, 6)} -> ${r.durum}`);
    temiz(r, 'ham govde');
  }
  const dev = await ham(JSON.stringify({ ...govde(h), x: 'a'.repeat(1_100_000) }));
  assert.ok(dev.durum === 400 || dev.durum === 413, `1 MiB govde ${dev.durum}`);
  const tip = await k.cag('/ders-oturumlari', { yontem: 'POST', ham: JSON.stringify(govde(h)), cerez: rol.planlama.cerez, baslik: { ...WEB, 'content-type': 'text/plain' } });
  assert.ok(tip.durum >= 400 && tip.durum < 500, `text/plain ${tip.durum}`);
});

test('D5c sorgu ve uc tarihler: tekrar eden/dizi/bos/asiri deger ve 0001/9999 yillari 5xx uretmez', { timeout: 120000 }, async () => {
  const h = await hazirla();
  const sorgular = [
    'gun=2030-01-01&gun=2030-01-02', 'gun[]=2030-01-01', 'gun=', 'gun=2030-02-30', 'gun=0000-01-01', 'gun=9999-12-31', 'gun=10000-01-01', 'gun=-0001-01-01',
    'hafta=9999-12-31', 'hafta=1970-01-01', 'hafta=0001-01-01', 'ogretmenId=%27&gun=2030-01-01', 'durum=taslak&durum=iptal&gun=2030-01-01',
    `kursId=${'a'.repeat(5000)}&gun=2030-01-01`, 'baslangic=2030-01-01T00:00:00Z&bitis=9999-12-31T23:59:59Z', 'baslangic=0001-01-01T00:00:00Z&bitis=0001-02-01T00:00:00Z',
    'baslangic=2030-01-01T00:00:00%2B14:00&bitis=2030-01-02T00:00:00-12:00', 'baslangic=2030-01-01&bitis=2030-01-05',
  ];
  const bes = [];
  for (const s of sorgular) {
    const r = await k.y(rol.planlama, `/ders-oturumlari?${s}`, 'GET');
    if (r.durum >= 500) bes.push(`GET ?${s.slice(0, 40)} -> ${r.durum}`);
    temiz(r, 'sorgu');
  }
  for (const bas of ['9999-12-31T23:59:59+03:00', '0001-01-01T00:00:00+03:00', '2100-02-29T10:00:00+03:00', '2030-01-01T10:00:00.123456789+03:00', '2030-01-01T10:00:00+14:00', '2030-01-01T10:00:00-12:00']) {
    const r = await ac(h, { baslangicAt: bas });
    if (r.durum >= 500) bes.push(`POST baslangicAt ${bas} -> ${r.durum}`);
    temiz(r, 'uc yil');
  }
  for (const ilk of ['9999-12-31', '0001-01-01', '2030-02-30']) {
    for (const [yol, ad] of [['/ders-serileri/onizleme', 'onizleme'], ['/ders-serileri', 'olustur']]) {
      const r = await k.y(rol.planlama, yol, 'POST', seriGovde(h, { ilkGun: ilk }));
      if (r.durum >= 500) bes.push(`seri ${ad} ilkGun ${ilk} -> ${r.durum}`);
    }
  }
  assert.deepEqual(bes, [], '5xx veren girdiler');
  assert.equal((await ac(h, { baslangicAt: trAn(pazartesi(190), '10:00'), rezervasyonKapanisAt: trAn(pazartesi(190), '10:00') })).durum, 201);
  assert.equal((await ac(h, { baslangicAt: trAn(pazartesi(191), '10:00'), rezervasyonKapanisAt: trAn(pazartesi(191), '10:01') })).durum, 400);
  for (const m of [{ min: 0 }, { max: 0 }, { min: -1 }, { max: 1_000_000 }, { min: 1.5 }, { max: '8' }, { min: 9, max: 8 }]) {
    assert.equal((await ac(h, { baslangicAt: trAn(pazartesi(192), '10:00'), ...m })).durum, 400, JSON.stringify(m));
  }
});

// ---------------------------------------------------------------- D6 performans
test('D6 performans: 1001 satirlik pencere kesildi=true (1000 satir); hafta p95 < 300 ms (500 ders); aralik sorgusu indeks kullanabilir', { timeout: 300000 }, async () => {
  const h = await hazirla();
  const pzt = pazartesi(600);
  await k.m`
    INSERT INTO ders.ders_oturumu (kurs_id, ogretmen_id, baslangic_at, sure_dk, bitis_at, tur, min_kontenjan, max_kontenjan, rezervasyon_kapanis_at)
    SELECT ${h.kurs.id}, ${h.ogretmen.id}, t.bas, 60, t.bas + interval '60 minutes', 'grup', 2, 8, t.bas
    FROM (SELECT ((${pzt}::date)::timestamp AT TIME ZONE 'Europe/Istanbul') + make_interval(hours => g) AS bas FROM generate_series(0, 1000) AS g) t`;
  const g0 = Date.parse(`${pzt}T00:00:00Z`) - 3 * SAAT;
  const iso = (ms) => encodeURIComponent(new Date(ms).toISOString());
  const t0 = Date.now();
  const r = await k.y(rol.planlama, `/ders-oturumlari?baslangic=${iso(g0)}&bitis=${iso(g0 + 42 * 86_400_000)}&ogretmenId=${h.ogretmen.id}`, 'GET');
  const sure = Date.now() - t0;
  assert.equal(r.durum, 200);
  assert.equal(r.veri.oturumlar.length, 1000);
  assert.equal(r.veri.kesildi, true);
  console.log(`# D6 1000 satir ${sure} ms, govde ${r.metin.length} bayt`);
  assert.ok(sure < 1500, `1000 satirlik yanit ${sure} ms`);

  const ogretmenler = [];
  for (let i = 0; i < 5; i += 1) ogretmenler.push(await hazirla());
  const baslangic = pazartesi(700);
  for (const o of ogretmenler) {
    await k.m`
      INSERT INTO ders.ders_oturumu (kurs_id, ogretmen_id, baslangic_at, sure_dk, bitis_at, tur, min_kontenjan, max_kontenjan, rezervasyon_kapanis_at)
      SELECT ${o.kurs.id}, ${o.ogretmen.id}, t.bas, 60, t.bas + interval '60 minutes', 'grup', 2, 8, t.bas
      FROM (SELECT (((${baslangic}::date) + g)::timestamp + time '10:00') AT TIME ZONE 'Europe/Istanbul' AS bas FROM generate_series(0, 99) AS g) t`;
  }
  const olc = [];
  for (let i = 0; i < 30; i += 1) {
    const t = Date.now();
    const x = await k.y(rol.planlama, `/ders-oturumlari?hafta=${gunEkle(baslangic, (i % 12) * 7)}`, 'GET');
    olc.push(Date.now() - t);
    assert.equal(x.durum, 200);
  }
  olc.sort((a, b) => a - b);
  const p95 = olc[Math.floor(olc.length * 0.95) - 1];
  console.log(`# D6 hafta takvimi p95=${p95} ms, ortanca=${olc[15]} ms`);
  assert.ok(p95 < 300, `p95 ${p95} ms`);

  const plan = await k.m.begin(async (tx) => {
    await tx`SET LOCAL enable_seqscan = off`;
    return tx`EXPLAIN SELECT o.id FROM ders.ders_oturumu o WHERE o.baslangic_at >= now() AND o.baslangic_at < now() + interval '7 days' ORDER BY o.baslangic_at, o.id LIMIT 1001`;
  });
  const metin = plan.map((x) => x['QUERY PLAN']).join('\n');
  assert.match(metin, /ders_oturumu_(baslangic|kurs|durum)_idx|ders_oturumu_pkey/, metin);
});

// ---------------------------------------------------------------- D7 son taramalar
test('D7 sizinti taramasi: sunucu gunlugu, denetim, idempotency kayitlari hicbir baglanti degeri tasimaz; 40P01/deadlock ve 5xx yok', { timeout: 120000 }, async () => {
  assert.ok(SENTINEL.size >= 4, 'sentinel degerleri uretilmedi');
  const cikti = k.s.cikti;
  for (const t of SENTINEL) assert.ok(!cikti.includes(t), 'sunucu gunlugu baglanti degeri tasiyor');
  assert.ok(!/40P01|deadlock/i.test(cikti), 'sunucu gunlugunde kilitlenme');
  for (const t of SENTINEL) {
    const d = await k.m`SELECT count(*)::int AS n FROM sistem.denetim_kaydi t WHERE to_jsonb(t)::text LIKE ${'%' + t + '%'}`;
    assert.equal(d[0].n, 0, 'denetim baglanti degeri tasiyor');
    const i = await k.m`SELECT count(*)::int AS n FROM sistem.idempotency_kaydi t WHERE to_jsonb(t)::text LIKE ${'%' + t + '%'}`;
    assert.equal(i[0].n, 0, 'idempotency baglanti degeri tasiyor');
  }
  const m = [...cikti.matchAll(/"statusCode":(5\d\d)/g)].map((x) => x[1]);
  assert.deepEqual(m, [], `sunucu gunlugunde 5xx: ${m.join(',')}`);
});

// ---------------------------------------------------------------- Bulgular (sahibine iletildi; duzelene dek todo)
test('P4-B1 sabit oda silinince (sabitLink=null) baglantisi cozulemeyen YAYINDAKI gelecek dersler kalir: servis reddetmeli ya da bildirmeli', async () => {
  const h = await hazirla();
  const o = await olustur(h, { baslangicAt: trAn(pazartesi(800), '10:00'), durum: 'yayinda' });
  const r = await k.y(rol.planlama, `/ogretmenler/${h.ogretmen.id}`, 'PUT', { sabitLink: null, surum: h.ogretmen.surum, gerekce: GEREKCE });
  const d = await k.y(rol.planlama, `/ders-oturumlari/${o.id}`, 'GET');
  assert.ok(r.durum >= 400 || d.veri.oturum.baglantiVar === true, `sabit oda silindi (${r.durum}); yayindaki ders baglantisiz: baglantiVar=${d.veri.oturum.baglantiVar}`);
});
