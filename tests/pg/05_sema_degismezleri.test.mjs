// (5) Sema degismezleri: CHECK/yon kurallari, yas sinifi (DB) ve bilinen bosluklar. Her test benzersiz kimlik kullanir.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { appBaglan, migrateBaglan, semaHazir, paketKur, uuid, randevuKur, iptalKur, bakiye } from './yardimci.mjs';

let sql; let mig;
// 0015 (N3/N7): acilis/duzeltme/fark/aktarim_giris uygulama rolunden yazilamaz; bu turler tablo sahibi (mig) ile yazilir.
before(async () => { await semaHazir(); sql = appBaglan(); mig = migrateBaglan(); });
after(async () => { await sql.end(); await mig.end(); });
const kod = async (fn) => { try { await fn(); return 'YOK'; } catch (e) { return e.code; } };

const satir = (c, paketId, o) => c`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, neden, randevu_id, iptal_id)
  VALUES (${paketId}, ${o.tur}, ${o.adet}, ${o.neden ?? null}, ${o.randevu ?? null}, ${o.iptal ?? null})`;

test('hak defteri yon kurallari: kullanildi(+), verildi(-), adet 0, bilinmeyen tur reddedilir (23514)', async () => {
  const { paketId, ogrenciId } = await paketKur(sql, { bakiye: 5 });
  const { randevuId } = await randevuKur(sql, ogrenciId);
  assert.equal(await kod(() => satir(sql, paketId, { tur: 'kullanildi', adet: 1, randevu: randevuId })), '23514');
  assert.equal(await kod(() => satir(sql, paketId, { tur: 'verildi', adet: -1 })), '23514');
  assert.equal(await kod(() => satir(sql, paketId, { tur: 'duzeltme', adet: 0, neden: 'x' })), '23514');
  assert.equal(await kod(() => satir(sql, paketId, { tur: 'bedava', adet: 1 })), '23514');
});

test('hak defteri: kullanildi randevusuz, telafi/duzeltme/fark/acilis nedensiz veya bos nedenli reddedilir', async () => {
  const { paketId } = await paketKur(sql, { bakiye: 5 });
  assert.equal(await kod(() => satir(sql, paketId, { tur: 'kullanildi', adet: -1 })), '23514');
  for (const tur of ['telafi', 'fark', 'duzeltme', 'acilis']) {
    const adet = 1;
    assert.equal(await kod(() => satir(mig, paketId, { tur, adet })), '23514', `${tur} nedensiz`);
    assert.equal(await kod(() => satir(mig, paketId, { tur, adet, neden: '   ' })), '23514', `${tur} bos neden`);
    // telafi nedenli olsa da randevu+iptal ister (0015 N2/N3); diger turler sahip rolle nedenli serbest
    assert.equal(await kod(() => satir(mig, paketId, { tur, adet, neden: 'gerekce' })), tur === 'telafi' ? '23514' : 'YOK', `${tur} nedenli`);
  }
});

test('hak defteri: bakiyeyi asan negatif duzeltme/fark reddedilir; adet int32 tasmasi reddedilir', async () => {
  const { paketId } = await paketKur(sql, { bakiye: 2 });
  assert.equal(await kod(() => satir(sql, paketId, { tur: 'duzeltme', adet: -3, neden: 'x' })), '23514');
  assert.equal(await kod(() => satir(sql, paketId, { tur: 'fark', adet: -3, neden: 'x' })), '23514');
  assert.equal(await kod(() => satir(sql, paketId, { tur: 'verildi', adet: 2147483648 })), '22003');
});

test('olmayan paket icin satir FK ile reddedilir (23503)', async () => {
  assert.equal(await kod(() => satir(mig, uuid(), { tur: 'acilis', adet: 1, neden: 'fk' })), '23503');
});

test('bakiye gorunumu satirlardan turetilir: verildi 5, kullanildi 2, iade 1, duzeltme -1 -> 3', async () => {
  const { paketId, ogrenciId } = await paketKur(sql, { bakiye: 5 });
  const [r1, r2] = [await randevuKur(sql, ogrenciId), await randevuKur(sql, ogrenciId)];
  await satir(sql, paketId, { tur: 'kullanildi', adet: -1, randevu: r1.randevuId });
  await satir(sql, paketId, { tur: 'kullanildi', adet: -1, randevu: r2.randevuId });
  await satir(sql, paketId, { tur: 'iade', adet: 1, randevu: r1.randevuId, iptal: await iptalKur(sql, r1) });
  await satir(mig, paketId, { tur: 'duzeltme', adet: -1, neden: 'qa' });
  const [b] = await sql`SELECT bakiye::int, toplam_eklenen::int AS ek, toplam_dusen::int AS du FROM paket.hak_bakiye WHERE ogrenci_paketi_id = ${paketId}`;
  assert.deepEqual({ ...b }, { bakiye: 3, ek: 6, du: 3 });
});

test('ogrenci_paketi: negatif tutar, ters tarih, USD para birimi, sifir ders reddedilir; birim_deger = tam bolme', async () => {
  const { ogrenciId } = await paketKur(sql);
  const [t] = await sql`SELECT id FROM paket.paket_tanimi LIMIT 1`;
  const ekle = (net, bas, bit, pb = 'TRY', ders = 3) => sql`INSERT INTO paket.ogrenci_paketi
    (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, net_tutar_kurus, para_birimi, baslangic_at, bitis_at)
    VALUES (${ogrenciId}, ${t.id}, ${ders}, ${net}, ${pb}, ${bas}::timestamptz, ${bit}::timestamptz) RETURNING birim_deger_kurus`;
  assert.equal(await kod(() => ekle(-1, '2026-01-01', '2026-02-01')), '23514');
  assert.equal(await kod(() => ekle(1000, '2026-02-01', '2026-01-01')), '23514');
  assert.equal(await kod(() => ekle(1000, '2026-01-01', '2026-02-01', 'USD')), '23514');
  // ders=0: uretilmis kolon (net/ders) CHECK'ten once calisir -> 22012 (sifira bolme); yine de reddedilir
  assert.ok(['23514', '22012'].includes(await kod(() => ekle(1000, '2026-01-01', '2026-02-01', 'TRY', 0))));
  const [ok] = await ekle(1000, '2026-01-01', '2026-02-01');
  assert.equal(String(ok.birim_deger_kurus), '333');
});

test('ayni iptal_id ayni turde iki kez islenmez (ikinci iade: 23505; baska ogrencinin paketine ise 23514)', async () => {
  const [a, b] = [await paketKur(sql, { bakiye: 2 }), await paketKur(sql, { bakiye: 1 })];
  const rv = await randevuKur(sql, a.ogrenciId);
  await satir(sql, a.paketId, { tur: 'kullanildi', adet: -1, randevu: rv.randevuId });
  const iptal = await iptalKur(sql, rv);
  await satir(sql, a.paketId, { tur: 'iade', adet: 1, randevu: rv.randevuId, iptal });
  assert.equal(await kod(() => satir(sql, a.paketId, { tur: 'iade', adet: 1, randevu: rv.randevuId, iptal })), '23505');
  assert.equal(await kod(() => satir(sql, b.paketId, { tur: 'iade', adet: 1, randevu: rv.randevuId, iptal })), '23514');
});

test('kisi.yas_sinifi sinir gunleri (referans tarihli): 13. ve 18. dogum gunu, yil sonu, 29 Subat', async () => {
  const c = async (d, r) => (await sql`SELECT kisi.yas_sinifi(${d}::date, ${r}::date) AS s`)[0].s;
  assert.equal(await c('2012-06-15', '2025-06-14'), 'yas_13_alti');
  assert.equal(await c('2012-06-15', '2025-06-15'), 'yas_13_17');
  assert.equal(await c('2008-06-15', '2026-06-14'), 'yas_13_17');
  assert.equal(await c('2008-06-15', '2026-06-15'), 'yas_18_ustu');
  assert.equal(await c('2007-12-31', '2025-12-30'), 'yas_13_17');
  assert.equal(await c('2007-12-31', '2025-12-31'), 'yas_18_ustu');
  // 29 Subat dogumlu: packages/shared yasHesapla artik olmayan yilda 1 Mart'ta yas alir (PLAN/TS kurali)
  assert.equal(await c('2008-02-29', '2026-02-28'), 'yas_13_17');
  assert.equal(await c('2008-02-29', '2026-03-01'), 'yas_18_ustu');
  assert.equal(await c('2012-02-29', '2025-02-28'), 'yas_13_alti');
  assert.equal(await c('2012-02-29', '2025-03-01'), 'yas_13_17');
});

// --- BILINEN BOSLUKLAR (beklenen davranis tanimli, mevcut sema saglamiyor) ---
test('yas_sinifi varsayilan referansi oturum saat diliminden bagimsiz ve Turkiye gunune gore olmali',
  async () => {
    const dogum = (await sql`SELECT ((now() AT TIME ZONE 'Pacific/Kiritimati')::date - interval '18 years')::date AS d`)[0].d;
    const sinif = async (tz) => sql.begin(async (t) => {
      await t.unsafe(`SET LOCAL timezone = '${tz}'`);
      return (await t`SELECT kisi.yas_sinifi(${dogum}::date) AS s`)[0].s;
    });
    assert.equal(await sinif('Pacific/Kiritimati'), await sinif('Etc/GMT+12'));
  });

test('gelecek dogum tarihi ogrenci profiline yazilamamali',
  async () => {
    assert.equal(await kod(() => sql`INSERT INTO kisi.ogrenci_profili (ad, soyad, dogum_tarihi) VALUES ('Gelecek', 'QA', current_date + 30)`), '23514');
  });

test('suresi dolmus / iptal / beklemede pakette `kullanildi` reddedilmeli (DB ikinci kilidi)',
  async () => {
    const { paketId, ogrenciId } = await paketKur(sql, { bakiye: 3 });
    const { randevuId } = await randevuKur(sql, ogrenciId);
    // kosullari DB'de olusturmak icin paket durumunu iptal yap (akademi_app UPDATE yetkisi var)
    await sql`UPDATE paket.ogrenci_paketi SET durum = 'iptal' WHERE id = ${paketId}`;
    assert.equal(await kod(() => sql`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, randevu_id) VALUES (${paketId}, 'kullanildi', -1, ${randevuId})`), '23514');
  });

test('ogrenci_paketi.net_tutar_kurus / ders_sayisi_anlik / bitis_at uygulamadan degistirilemez, silinemez (B-11, L-5: 0014 kolon yetkisi)',
  async () => {
    const { paketId } = await paketKur(sql, { bakiye: 1 });
    assert.equal(await kod(() => sql`UPDATE paket.ogrenci_paketi SET net_tutar_kurus = 1 WHERE id = ${paketId}`), '42501');
    assert.equal(await kod(() => sql`UPDATE paket.ogrenci_paketi SET bitis_at = now() + interval '10 years' WHERE id = ${paketId}`), '42501');
    assert.equal(await kod(() => sql`UPDATE paket.ogrenci_paketi SET ders_sayisi_anlik = 99 WHERE id = ${paketId}`), '42501');
    assert.equal(await kod(() => sql`DELETE FROM paket.ogrenci_paketi WHERE id = ${paketId}`), '42501');
    assert.equal(await kod(() => sql`UPDATE paket.ogrenci_paketi SET durum = 'iptal' WHERE id = ${paketId}`), 'YOK'); // izinli kolon
  });

test('yoklama duzeltmesi: harcanan hak geri verilip ayni randevu icin tekrar harcanabilir (katildi -> yapilamadi -> katildi) (B-12, 0014 harcama_no)',
  async () => {
    const { paketId, ogrenciId } = await paketKur(sql, { bakiye: 2 });
    const { randevuId: randevu } = await randevuKur(sql, ogrenciId);
    await satir(sql, paketId, { tur: 'kullanildi', adet: -1, randevu });
    await satir(mig, paketId, { tur: 'duzeltme', adet: 1, neden: 'ogretmen yapamadi', randevu });
    assert.equal(await kod(() => satir(sql, paketId, { tur: 'kullanildi', adet: -1, randevu })), 'YOK');
    assert.equal(await bakiye(sql, paketId), 1);
  });

// --- 0005/0006 ek dogrulamalar ---
test("B-1: odemesiz ve anahtarsiz 'verildi' reddedilir (23514); 'acilis' nedenle serbest", async () => {
  const { paketId } = await paketKur(sql);
  assert.equal(await kod(() => satir(sql, paketId, { tur: 'verildi', adet: 5 })), '23514');
  assert.equal(await kod(() => satir(mig, paketId, { tur: 'acilis', adet: 5, neden: 'devir' })), 'YOK');
  assert.equal(await kod(() => satir(sql, paketId, { tur: 'acilis', adet: 5, neden: 'devir' })), '23514'); // uygulama rolu: hak_defteri_tur_kilitli
});

test('B-7: bitis_at gecmis pakette `kullanildi` reddedilir (23514); `iade` hala yazilabilir', async () => {
  const { paketId, ogrenciId } = await paketKur(sql, { bakiye: 3 });
  const r1 = await randevuKur(sql, ogrenciId);
  await satir(sql, paketId, { tur: 'kullanildi', adet: -1, randevu: r1.randevuId }); // paket gecerliyken harcanir
  await mig`UPDATE paket.ogrenci_paketi SET baslangic_at = now() - interval '10 days', bitis_at = now() - interval '1 day' WHERE id = ${paketId}`;
  const { randevuId } = await randevuKur(sql, ogrenciId);
  assert.equal(await kod(() => sql`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, randevu_id) VALUES (${paketId}, 'kullanildi', -1, ${randevuId})`), '23514');
  const iptal = await iptalKur(sql, r1);
  assert.equal(await kod(() => satir(sql, paketId, { tur: 'iade', adet: 1, randevu: r1.randevuId, iptal })), 'YOK');
});

test('B-8: sinir: bugun (TR) dogum kabul, yarin reddedilir', async () => {
  const ekle = (g) => sql`INSERT INTO kisi.ogrenci_profili (ad, soyad, dogum_tarihi)
    VALUES ('Sinir', 'QA', (timezone('Europe/Istanbul', now()))::date + ${g}::int)`;
  assert.equal(await kod(() => ekle(0)), 'YOK');
  assert.equal(await kod(() => ekle(1)), '23514');
});

test('B-5: telefon bicimleri normalize edilip tekil sayilir; bos telefonlar serbest', async () => {
  const son = String(Math.floor(Math.random() * 1e7)).padStart(7, '0');
  const ekle = (tel) => sql`INSERT INTO kimlik.kullanici (eposta, telefon, ad, soyad, durum) VALUES (${`tn.${uuid()}@qa.test`}, ${tel}, 'T', 'QA', CASE WHEN kimlik.telefon_normalize(${tel}::text) IS NULL THEN 'pasif' ELSE 'aktif' END)`;
  await ekle(`+90 555 ${son.slice(0, 3)} ${son.slice(3)}`);
  assert.equal(await kod(() => ekle(`0555${son}`)), '23505');
  assert.equal(await kod(() => ekle(`555-${son}`.replace(/-/g, ''))), '23505');
  assert.equal(await kod(() => ekle('')), 'YOK');
  assert.equal(await kod(() => ekle('  ')), 'YOK');
  assert.equal(await kod(() => ekle(null)), 'YOK');
});

test('0006: akademi_app idempotency_kaydi: INSERT + kolon UPDATE var; DELETE ve parmak_izi UPDATE yok; ayni anahtar 23505', async () => {
  const anahtar = 'u:' + uuid();
  await sql`INSERT INTO sistem.idempotency_kaydi (anahtar, parmak_izi) VALUES (${anahtar}, 'x')`;
  assert.equal(await kod(() => sql`INSERT INTO sistem.idempotency_kaydi (anahtar, parmak_izi) VALUES (${anahtar}, 'y')`), '23505');
  await sql`UPDATE sistem.idempotency_kaydi SET durum = 201, govde = '{}', icerik_turu = 'application/json', tamamlandi = true WHERE anahtar = ${anahtar}`;
  assert.equal(await kod(() => sql`UPDATE sistem.idempotency_kaydi SET parmak_izi = 'z' WHERE anahtar = ${anahtar}`), '42501');
  assert.equal(await kod(() => sql`DELETE FROM sistem.idempotency_kaydi WHERE anahtar = ${anahtar}`), '42501');
  assert.equal(await kod(() => sql`UPDATE sistem.idempotency_kaydi SET tamamlandi = false, durum = NULL WHERE anahtar = ${anahtar}`), 'YOK'); // CHECK: tamamlandi=false durum NULL serbest
});
