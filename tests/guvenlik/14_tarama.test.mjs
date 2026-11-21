// Faz 1 kapısı madde 7 (link taraması) ve 9 (gizlilik taraması): gerçekçi bir Faz 1 akışı (öğretmen, kurs, ders, öğrenci, veli, randevu, hatalar)
// işaretçi (sentinel) değerlerle koşulur; sonra yanıtlar, hata gövdeleri, sunucu günlüğü, denetim ve idempotency kayıtları taranır.
// İşaretçiler: öğretmen sabit odası, derse özel bağlantı, telefonlar, e-postalar, doğum tarihi, davet belirteçleri. Değerler assert iletisine yazılmaz.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { Kosum13, rastgele } from './13_yardimci.mjs';

const k = new Kosum13();
const rol = {};
const ROLLER = ['super_yonetici', 'yonetici', 'planlama', 'destek', 'finans', 'ogretmen', 'ogrenci'];
const KAYIT = []; // { rol, yontem, yol, durum, metin }
const SAAT = 3_600_000;

const sayi = (n) => Array.from({ length: n }, () => Math.floor(Math.random() * 10)).join('');
const telefonUret = () => `+905${sayi(9)}`;
const M = {
  ogretmenLink: `https://zoom.us/j/${sayi(11)}`,
  dersLink: `https://zoom.us/j/${sayi(11)}`,
  ogretmenTelefon: telefonUret(),
  ogrenciTelefon: telefonUret(),
  veliTelefon: telefonUret(),
  ogretmenEposta: `og-${rastgele(4)}@tarama.test`,
  ogrenciEposta: `ogr-${rastgele(4)}@tarama.test`,
  veliEposta: `veli-${rastgele(4)}@tarama.test`,
  dogum: null,
  belirtecler: [],
};
const jeton = (l) => l.split('/').pop();
const linkJetonlari = () => [jeton(M.ogretmenLink), jeton(M.dersLink)];

before(async () => {
  await k.baslat();
  await k.sinirlariSifirla();
  for (const r of ROLLER) rol[r] = await k.hazir([r]);
  // Tüm uygulama isteklerini kaydet (rol adıyla).
  const orijinal = k.y.bind(k);
  k.y = async (s, yol, yontem = 'GET', govde, baslik = {}) => {
    const r = await orijinal(s, yol, yontem, govde, baslik);
    const adi = Object.keys(rol).find((x) => rol[x] === s) ?? '?';
    KAYIT.push({ rol: adi, yontem, yol: yol.split('?')[0], durum: r.durum, metin: r.metin ?? '' });
    const b = r.veri?.davetBelirteci;
    if (typeof b === 'string') M.belirtecler.push(b);
    return r;
  };
}, { timeout: 240000 });
after(async () => { await k.durdur(); });

const pazartesi = (n) => {
  const d = new Date(Date.now() + n * 86_400_000);
  while (d.getUTCDay() !== 1) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};
const trAn = (gun, saat) => `${gun}T${saat}:00+03:00`;

test('Faz 1 akışı: kayıtlar oluşur (tarama ön koşulu)', { timeout: 240000 }, async () => {
  const p = rol.planlama;
  const brans = await k.bransEkle(p);
  const og = await k.y(p, '/ogretmenler', 'POST', k.ogretmenVerisi([brans.id], { sabitLink: M.ogretmenLink, telefon: M.ogretmenTelefon, eposta: M.ogretmenEposta }));
  assert.equal(og.durum, 201, `ogretmen ${og.veri?.kod}`);
  const ku = await k.y(p, '/kurslar', 'POST', { bransId: brans.id, ad: `Tarama Kurs ${rastgele(4)}`, varsayilanTur: 'grup', varsayilanSureDk: 60, varsayilanMin: 1, varsayilanMax: 5 });
  assert.equal(ku.durum, 201);
  const gun = pazartesi(70);
  const d1 = await k.y(p, '/ders-oturumlari', 'POST', {
    kursId: ku.veri.kurs.id, ogretmenId: og.veri.ogretmen.id, baslangicAt: trAn(gun, '10:00'), linkModu: 'derse_ozel', ozelLink: M.dersLink, durum: 'yayinda',
  });
  assert.equal(d1.durum, 201, `ders ${d1.veri?.kod}`);
  // Çakışan ders: 23P01 sızıntısı sınanır.
  const cakisan = await k.y(p, '/ders-oturumlari', 'POST', { kursId: ku.veri.kurs.id, ogretmenId: og.veri.ogretmen.id, baslangicAt: trAn(gun, '10:30') });
  assert.equal(cakisan.durum, 409);
  // Öğrenci (15 yaş: veli zorunlu, telefon yok: kod veliye gider) + yeni veli.
  const yil = new Date().getUTCFullYear() - 15;
  M.dogum = `${yil}-07-23`;
  const bugun = new Date().toISOString().slice(0, 10);
  const kayit = await k.y(rol.destek, '/ogrenciler', 'POST', {
    adSoyad: `Tarama Ogrenci ${rastgele(3)}`, dogumTarihi: M.dogum, eposta: M.ogrenciEposta,
    veliler: [{ adSoyad: `Tarama Veli ${rastgele(3)}`, telefon: M.veliTelefon, eposta: M.veliEposta, iliski: 'anne' }], kvkkOnay: true, kvkkTarihi: bugun,
  });
  assert.equal(kayit.durum, 201, `ogrenci ${kayit.veri?.kod} ${JSON.stringify(kayit.veri?.parametreler ?? {})}`);
  const ogrenciId = kayit.veri.ogrenci?.id ?? kayit.veri.id;
  assert.ok(ogrenciId, 'ogrenci kimligi');
  // Hak: tablo sahibi rolle (uygulama rolu hak veremez).
  const [tanim] = await k.m`INSERT INTO paket.paket_tanimi (kod, ad, tur, ders_sayisi, gecerlilik_gun, fiyat_kurus) VALUES (${`T-${rastgele(4)}`}, 'Tarama paketi', 'grup', 10, 90, 100000) RETURNING id`;
  const [paket] = await k.m`INSERT INTO paket.ogrenci_paketi (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, net_tutar_kurus, baslangic_at, bitis_at, ders_turu)
    VALUES (${ogrenciId}, ${tanim.id}, 10, 100000, now(), now() + interval '90 days', 'grup') RETURNING id`;
  await k.m`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, neden) VALUES (${paket.id}, 'acilis', 10, 'tarama acilis')`;
  const anahtar = `tarama-${rastgele(8)}`;
  const r1 = await k.y(rol.destek, '/randevular', 'POST', { oturumId: d1.veri.oturum.id, ogrenciId }, { 'Idempotency-Key': anahtar });
  assert.equal(r1.durum, 201, `randevu ${r1.veri?.kod}`);
  const r2 = await k.y(rol.destek, '/randevular', 'POST', { oturumId: d1.veri.oturum.id, ogrenciId }, { 'Idempotency-Key': anahtar });
  assert.ok([200, 201].includes(r2.durum));
  const zaten = await k.y(rol.destek, '/randevular', 'POST', { oturumId: d1.veri.oturum.id, ogrenciId }, { 'Idempotency-Key': `tarama-${rastgele(8)}` });
  assert.equal(zaten.durum, 409);

  // Okumalar: her rol aynı uçları dener (yetkisiz 403 da taramaya girer).
  for (const r of ROLLER) {
    const s = rol[r];
    await k.y(s, '/ders-oturumlari?hafta=' + gun);
    await k.y(s, `/ders-oturumlari/${d1.veri.oturum.id}`);
    await k.y(s, `/ders-oturumlari/${d1.veri.oturum.id}/etkilenenler`);
    await k.y(s, `/randevular?oturumId=${d1.veri.oturum.id}`);
    await k.y(s, '/ogrenciler');
    await k.y(s, `/ogrenciler/${ogrenciId}`);
    await k.y(s, '/veliler');
    await k.y(s, '/ogretmenler');
    await k.y(s, `/ogretmenler/${og.veri.ogretmen.id}`);
    await k.y(s, '/is-listesi');
    await k.y(s, '/ogretmen/dersler');
    await k.y(s, '/ders-bul');
    await k.y(s, '/randevularim');
  }
  // Hata biçimleri: bozuk kimlik, bilinmeyen alan, telefon yansıtma denemesi.
  await k.y(rol.destek, '/ogrenciler/xyz');
  await k.y(rol.destek, '/ogrenciler', 'POST', { adSoyad: 'X', dogumTarihi: M.dogum, telefon: M.ogrenciTelefon, bilinmeyen: M.veliTelefon });
  await k.y(rol.destek, '/veliler/ara', 'POST', { telefon: M.veliTelefon });
  await k.y(rol.destek, '/veliler/ara', 'POST', { telefon: 'degil' });
});

// ---------------------------------------------------------------- 7. Link taraması
test('M7 bağlantı değeri yalnız izinli ayrıntı uçlarında ve izinli rollerde; liste, yazma, hata, Finans, öğretmen, öğrenci yanıtlarında yok', () => {
  const BAGLANTI_GOREN = ['super_yonetici', 'yonetici', 'planlama', 'destek'];
  const IZINLI = /^\/(ders-oturumlari|ogretmenler)\/[0-9a-f-]{36}$/;
  const ihlal = [];
  for (const x of KAYIT) {
    for (const j of linkJetonlari()) {
      if (!x.metin.includes(j)) continue;
      const izinli = x.yontem === 'GET' && IZINLI.test(x.yol) && BAGLANTI_GOREN.includes(x.rol) && x.durum === 200;
      if (!izinli) ihlal.push(`${x.rol} ${x.yontem} ${x.yol.replace(/[0-9a-f-]{36}/g, ':id')} ${x.durum}`);
    }
  }
  assert.deepEqual(ihlal, [], 'bağlantı beklenmeyen yerde');
});

test('M7 Finans, öğretmen ve öğrenci hiçbir yanıtta bağlantı görmez', () => {
  for (const x of KAYIT.filter((y) => ['finans', 'ogretmen', 'ogrenci'].includes(y.rol))) {
    for (const j of linkJetonlari()) assert.ok(!x.metin.includes(j), `${x.rol} ${x.yol.replace(/[0-9a-f-]{36}/g, ':id')}`);
  }
});

test('M7 sunucu günlüğü, denetim ve idempotency kayıtlarında bağlantı değeri yok', async () => {
  const cikti = k.gunluk();
  for (const j of linkJetonlari()) {
    assert.ok(!cikti.includes(j), 'günlük bağlantı tutuyor');
    assert.equal((await k.m`SELECT count(*)::int AS n FROM sistem.denetim_kaydi t WHERE to_jsonb(t)::text LIKE ${'%' + j + '%'}`)[0].n, 0, 'denetim');
    assert.equal((await k.m`SELECT count(*)::int AS n FROM sistem.idempotency_kaydi t WHERE to_jsonb(t)::text LIKE ${'%' + j + '%'}`)[0].n, 0, 'idempotency');
  }
});

// ---------------------------------------------------------------- 9. Gizlilik taraması
const HASSAS = () => [M.ogretmenTelefon, M.ogrenciTelefon, M.veliTelefon, M.ogretmenEposta, M.ogrenciEposta, M.veliEposta, M.dogum, ...M.belirtecler, ...linkJetonlari()];
const TELEFON_DESENI = /\+?90\s?5\d{9}\b|\b05\d{9}\b/;
const ISARET_YOK = (v) => v.filter(Boolean);

test('M9 sunucu günlüğü: telefon, e-posta, doğum tarihi, davet belirteci ve telefon deseni yok', () => {
  const cikti = k.gunluk();
  for (const h of ISARET_YOK(HASSAS())) assert.ok(!cikti.includes(h), 'günlük hassas değer tutuyor');
  const satirlar = cikti.split('\n').filter((s) => !/gelistirmeKodu/.test(s));
  const telefonlu = satirlar.filter((s) => TELEFON_DESENI.test(s));
  assert.deepEqual(telefonlu.map((s) => s.slice(0, 60)), [], 'günlükte telefon deseni');
});

test('M9 denetim kaydında telefon, e-posta, doğum tarihi, belirteç değeri yok; kayıt metni telefon deseni taşımaz', async () => {
  for (const h of ISARET_YOK(HASSAS())) {
    const n = (await k.m`SELECT count(*)::int AS n FROM sistem.denetim_kaydi t WHERE to_jsonb(t)::text LIKE ${'%' + h + '%'}`)[0].n;
    assert.equal(n, 0, 'denetim hassas değer tutuyor');
  }
  const sorgu = await k.m`SELECT eylem FROM sistem.denetim_kaydi t WHERE to_jsonb(t)::text ~ ${'\\+?90 ?5[0-9]{9}'} LIMIT 5`;
  assert.deepEqual(sorgu.map((x) => x.eylem), [], 'denetimde telefon deseni');
});

test('M9 idempotency kayıtlarında telefon, bağlantı, doğum tarihi, belirteç yok', async () => {
  for (const h of ISARET_YOK(HASSAS()).filter((x) => !x.includes('@'))) {
    const n = (await k.m`SELECT count(*)::int AS n FROM sistem.idempotency_kaydi t WHERE to_jsonb(t)::text LIKE ${'%' + h + '%'}`)[0].n;
    assert.equal(n, 0, 'idempotency hassas değer tutuyor');
  }
});

test('M9 hata gövdeleri yalnız {kod, parametreler}; parametrelerde hassas değer, telefon deseni, kısıt adı, 23P01 ayrıntısı yok', () => {
  const SIZINTI = /23P01|23505|violates|DETAIL|Key \(|exclusion|constraint|\bders\.|\bkimlik\.|\bkisi\.|\bpaket\.|\bsistem\.|SELECT |INSERT |UPDATE /i;
  const hatalar = KAYIT.filter((x) => x.durum >= 400);
  assert.ok(hatalar.length >= 20, 'hata örneği az');
  for (const x of hatalar) {
    let o;
    try { o = JSON.parse(x.metin); } catch { assert.fail(`${x.yontem} ${x.yol.replace(/[0-9a-f-]{36}/g, ':id')} ${x.durum}: JSON değil`); }
    assert.deepEqual(Object.keys(o).sort(), ['kod', 'parametreler'], `${x.yol.replace(/[0-9a-f-]{36}/g, ':id')} ${x.durum}: biçim`);
    const metin = JSON.stringify(o);
    for (const h of ISARET_YOK(HASSAS())) assert.ok(!metin.includes(h), `${x.yol.replace(/[0-9a-f-]{36}/g, ':id')} ${x.durum}: hata gövdesi hassas değer yansıtıyor`);
    assert.ok(!TELEFON_DESENI.test(metin), `${x.yol.replace(/[0-9a-f-]{36}/g, ':id')}: hata gövdesinde telefon deseni`);
    assert.ok(!SIZINTI.test(metin), `${x.yol.replace(/[0-9a-f-]{36}/g, ':id')} ${x.durum}: kısıt/SQL izi`);
  }
});

// Karar 09 tablosu (`veliKaydiniFiltrele`): /veliler listesinde telefon ve e-posta Süper, Yönetici, Destek'e açık; çocuğun doğum tarihi yalnız Süper ve Yönetici'ye.
// Başka hiçbir listede telefon, e-posta ya da doğum tarihi yok.
test('M9 liste yanıtlarında telefon ve doğum tarihi yok; tek istisna karar 09 tablosundaki /veliler (rol bazlı)', () => {
  const LISTE_YOLLARI = new Set(['/ogrenciler', '/veliler', '/ogretmenler', '/ders-oturumlari', '/randevular', '/is-listesi', '/ogretmen/dersler', '/ders-bul', '/randevularim']);
  const LISTE = { test: (y) => LISTE_YOLLARI.has(y) };
  const VELI_ILETISIM = ['super_yonetici', 'yonetici', 'destek'];
  const VELI_DOGUM = ['super_yonetici', 'yonetici'];
  const ihlal = [];
  for (const x of KAYIT.filter((y) => y.yontem === 'GET' && LISTE.test(y.yol) && y.durum === 200)) {
    const veli = x.yol === '/veliler';
    const telefonlar = [M.ogretmenTelefon, M.ogrenciTelefon, M.veliTelefon];
    for (const h of telefonlar) if (x.metin.includes(h) && !(veli && h === M.veliTelefon && VELI_ILETISIM.includes(x.rol))) ihlal.push(`${x.rol} ${x.yol} telefon`);
    if (x.metin.includes(M.dogum) && !(veli && VELI_DOGUM.includes(x.rol))) ihlal.push(`${x.rol} ${x.yol} dogum`);
    for (const h of [M.ogretmenEposta, M.ogrenciEposta]) if (x.metin.includes(h)) ihlal.push(`${x.rol} ${x.yol} eposta`);
    if (x.metin.includes(M.veliEposta) && !(veli && VELI_ILETISIM.includes(x.rol))) ihlal.push(`${x.rol} ${x.yol} veli eposta`);
    if (TELEFON_DESENI.test(x.metin) && !(veli && VELI_ILETISIM.includes(x.rol))) ihlal.push(`${x.rol} ${x.yol} desen`);
  }
  assert.deepEqual(ihlal, [], 'liste yanıtı kişi verisi taşıyor');
});

test('M9 Finans /veliler yanıtında veli telefonu ve e-postası açık değil (maskeli), doğum tarihi yok', () => {
  for (const x of KAYIT.filter((y) => y.rol === 'finans' && y.yol === '/veliler' && y.durum === 200)) {
    assert.ok(!x.metin.includes(M.veliTelefon) && !x.metin.includes(M.veliEposta) && !x.metin.includes(M.dogum));
  }
});

test('M9-KARAR ekran spesifikasyonu (03 bölüm 20.2: hiçbir rol veli listesinde doğum tarihi görmez; numara NumaraGoster ile açılır) ile API (karar 09 tablosu) uyuşmuyor', { todo: 'kullanıcı kararı: karar 09 "kullanıcıya sorulmalı", 03/20.2' }, () => {
  const dogumGorenler = KAYIT.filter((x) => x.yol === '/veliler' && x.durum === 200 && x.metin.includes(M.dogum)).map((x) => x.rol);
  const telefonAcik = KAYIT.filter((x) => x.yol === '/veliler' && x.durum === 200 && x.metin.includes(M.veliTelefon)).map((x) => x.rol);
  assert.deepEqual([...new Set(dogumGorenler)], [], 'veli listesinde doğum tarihi');
  assert.deepEqual([...new Set(telefonAcik)], [], 'veli listesinde açık numara');
});

test('M9 hassas değerlerin yanıtlarda göründüğü yerler (inceleme çıktısı: yalnız uç ve rol, değer yok)', (t) => {
  const bulgu = new Map();
  const adlar = { ogretmenTelefon: 'ogretmen tel', ogrenciTelefon: 'ogrenci tel', veliTelefon: 'veli tel', ogretmenEposta: 'ogretmen eposta', ogrenciEposta: 'ogrenci eposta', veliEposta: 'veli eposta', dogum: 'dogum' };
  for (const [anahtar, ad] of Object.entries(adlar)) {
    for (const x of KAYIT.filter((y) => y.durum < 400 && M[anahtar] && y.metin.includes(M[anahtar]))) {
      const kayit = `${ad}: ${x.rol} ${x.yontem} ${x.yol.replace(/[0-9a-f-]{36}/g, ':id')}`;
      bulgu.set(kayit, true);
    }
  }
  t.diagnostic([...bulgu.keys()].sort().join('\n'));
  assert.ok(true);
});
