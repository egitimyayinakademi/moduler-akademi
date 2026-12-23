// 0019 RLS: ders.randevu, ders.yoklama, ders.iptal_olayi. Gercek PostgreSQL, akademi_test_qa, uygulama rolu.
// Kabul: aktorsuz hicbir satir; ogrenci yalniz kendisi; veli yalniz 18 alti baglisi; ogretmen yalniz kendi dersi; personel (randevu.goruntule) hepsi,
// yazma yalniz yazma izinli personel/ogrenci kendisi/ogretmen; doluluk sayisi herkese; sahip ve DEFINER tetikleyiciler RLS'yi atlar.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { appBaglan, migrateBaglan, semaHazir, randevuKur, iptalKur, uuid } from './yardimci.mjs';

let mig; let app; let bos;
before(async () => { await semaHazir(); mig = migrateBaglan(); app = appBaglan({ max: 4 }); bos = appBaglan({ connection: {} }); });
after(async () => { await app.end(); await bos.end(); await mig.end(); });

const sfx = () => Math.random().toString(36).slice(2, 10);
const tel = () => `+90${5000000000 + Math.floor(Math.random() * 3.9e9)}`;
async function kullanici(rol) {
  const [k] = await mig`INSERT INTO kimlik.kullanici (eposta, telefon, ad, soyad, durum) VALUES (${`rls.${sfx()}@ornek.test`}, ${tel()}, 'RLS', ${rol ?? 'Kisi'}, 'aktif') RETURNING id`;
  if (rol) await mig`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES (${k.id}, ${rol})`;
  return k.id;
}
async function ogrenci(yas = 12) {
  const kid = await kullanici('ogrenci');
  const dogum = `${new Date().getFullYear() - yas}-01-01`;
  const [p] = await mig`INSERT INTO kisi.ogrenci_profili (kullanici_id, ad, soyad, dogum_tarihi) VALUES (${kid}, 'RLS', ${'O' + sfx()}, ${dogum}::date) RETURNING id`;
  return { kid, id: p.id };
}
async function veliBagla(ogr) {
  const kid = await kullanici('veli');
  const [v] = await mig`INSERT INTO kisi.veli (kullanici_id) VALUES (${kid}) RETURNING id`;
  await mig`INSERT INTO kisi.veli_ogrenci (veli_id, ogrenci_id, birincil) VALUES (${v.id}, ${ogr.id}, true)`;
  return kid;
}
/** Aktor islem icinde set_config ile verilir (aktorIslemi ile ayni). */
const olarak = (aktor, fn) => app.begin(async (t) => { await t`SELECT set_config('app.aktor_id', ${aktor}, true)`; return fn(t); });
const idler = (rows) => rows.map((r) => r.id).sort();

/** Iki ogrenci, ayni grup dersi (iki randevu), bir yoklama, bir iptal olayi, ve ikinci bir ogretmenin baska dersi. */
async function sahne() {
  const A = await ogrenci(12); const B = await ogrenci(12);
  const ra = await randevuKur(mig, A.id, { tur: 'grup' });
  const [rb] = await mig`INSERT INTO ders.randevu (oturum_id, ogrenci_id, durum, iptal_sonu_at) VALUES (${ra.oturumId}, ${B.id}, 'onaylandi', ${new Date(Date.now()).toISOString()}) RETURNING id`;
  const yA = (await mig`INSERT INTO ders.yoklama (randevu_id, surum, durum, giren_id) VALUES (${ra.randevuId}, 0, 'katildi', ${A.kid}) RETURNING id`)[0].id;
  const iB = await iptalKur(mig, { randevuId: rb.id, oturumId: ra.oturumId });
  const [ogretmenProfil] = await mig`SELECT kullanici_id FROM kisi.ogretmen_profili WHERE id = ${ra.ogretmenId}`;
  const baskaOgretmen = await kullanici('ogretmen');
  await mig`INSERT INTO kisi.ogretmen_profili (kullanici_id) VALUES (${baskaOgretmen})`;
  return { A, B, ra, rbId: rb.id, yA, iB, ogretmenKid: ogretmenProfil.kullanici_id, baskaOgretmen };
}

test('aktorsuz baglanti uc tabloda hicbir satir gormez ve yazamaz', async () => {
  const s = await sahne();
  for (const t of ['ders.randevu', 'ders.yoklama', 'ders.iptal_olayi']) {
    assert.equal((await bos.unsafe(`SELECT count(*)::int AS n FROM ${t}`))[0].n, 0, t);
  }
  assert.equal((await bos`UPDATE ders.randevu SET guncelleme_at = now() WHERE id = ${s.ra.randevuId} RETURNING id`).length, 0);
  // gecersiz aktor metni de ayni: hata degil, bos
  assert.equal((await olarak('bozuk-uuid', (t) => t`SELECT id FROM ders.randevu`)).length, 0);
  assert.equal((await olarak(uuid(), (t) => t`SELECT id FROM ders.randevu`)).length, 0);
  assert.ok((await mig`SELECT count(*)::int AS n FROM ders.randevu WHERE id = ${s.ra.randevuId}`)[0].n === 1, 'sahip RLS atlar');
});

test('ogrenci yalniz kendi randevu, yoklama ve iptal olayini gorur; digerinin satirini guncelleyemez', async () => {
  const s = await sahne();
  assert.deepEqual(idler(await olarak(s.A.kid, (t) => t`SELECT id FROM ders.randevu WHERE oturum_id = ${s.ra.oturumId}`)), [s.ra.randevuId]);
  assert.deepEqual(idler(await olarak(s.B.kid, (t) => t`SELECT id FROM ders.randevu WHERE oturum_id = ${s.ra.oturumId}`)), [s.rbId]);
  assert.deepEqual(idler(await olarak(s.A.kid, (t) => t`SELECT id FROM ders.yoklama`)).filter((x) => x === s.yA), [s.yA]);
  assert.equal((await olarak(s.B.kid, (t) => t`SELECT id FROM ders.yoklama WHERE id = ${s.yA}`)).length, 0);
  assert.equal((await olarak(s.A.kid, (t) => t`SELECT id FROM ders.iptal_olayi WHERE id = ${s.iB}`)).length, 0);
  assert.equal((await olarak(s.B.kid, (t) => t`SELECT id FROM ders.iptal_olayi WHERE id = ${s.iB}`)).length, 1);
  assert.equal((await olarak(s.A.kid, (t) => t`UPDATE ders.randevu SET guncelleme_at = now() WHERE id = ${s.rbId} RETURNING id`)).length, 0);
  assert.equal((await olarak(s.A.kid, (t) => t`UPDATE ders.randevu SET guncelleme_at = now() WHERE id = ${s.ra.randevuId} RETURNING id`)).length, 1);
});

test('doluluk sayisi herkese gorunur (DEFINER): ogrenci iki satirlik derste sayi 2 gorur, satir 1', async () => {
  const s = await sahne();
  const [{ n }] = await olarak(s.B.kid, (t) => t`SELECT ders.yer_tutan_sayisi(${s.ra.oturumId}) AS n`);
  assert.equal(n, 2);
  assert.equal((await olarak(s.B.kid, (t) => t`SELECT id FROM ders.randevu WHERE oturum_id = ${s.ra.oturumId}`)).length, 1);
});

test('veli yalniz 18 alti baglisini okur; randevuyu yalniz 13 yas altinda ve randevu yetkisiyle yazar (0032); ogrenci 18 olunca yetki kendiliginden biter', async () => {
  const s = await sahne();
  const veliA = await veliBagla(s.A);
  assert.deepEqual(idler(await olarak(veliA, (t) => t`SELECT id FROM ders.randevu`)), [s.ra.randevuId]);
  assert.equal((await olarak(veliA, (t) => t`SELECT id FROM ders.yoklama WHERE id = ${s.yA}`)).length, 1);
  const yaz = async () => (await olarak(veliA, (t) => t`UPDATE ders.randevu SET guncelleme_at = now() WHERE id = ${s.ra.randevuId} RETURNING id`)).length;
  assert.equal(await yaz(), 1, '13 yas alti');
  assert.equal((await olarak(veliA, (t) => t`UPDATE ders.randevu SET guncelleme_at = now() WHERE id = ${s.rbId} RETURNING id`)).length, 0, 'baskasinin cocugu');
  await mig`UPDATE kisi.veli_ogrenci SET randevu_yetkisi = false WHERE ogrenci_id = ${s.A.id}`;
  assert.equal(await yaz(), 0, 'randevu yetkisi kapali');
  await mig`UPDATE kisi.veli_ogrenci SET randevu_yetkisi = true WHERE ogrenci_id = ${s.A.id}`;
  await mig`UPDATE kisi.ogrenci_profili SET dogum_tarihi = ${`${new Date().getFullYear() - 14}-01-01`}::date WHERE id = ${s.A.id}`;
  assert.equal(await yaz(), 0, '13-17 yas');
  await mig`UPDATE kisi.ogrenci_profili SET dogum_tarihi = ${`${new Date().getFullYear() - 20}-01-01`}::date WHERE id = ${s.A.id}`;
  assert.equal((await olarak(veliA, (t) => t`SELECT id FROM ders.randevu`)).length, 0, '18 ustu: veli yetkisi yok');
  // baglanti kapaninca da yok
  const B = s.B; const veliB = await veliBagla(B);
  await mig`UPDATE kisi.veli_ogrenci SET bitis_at = now() WHERE ogrenci_id = ${B.id}`;
  assert.equal((await olarak(veliB, (t) => t`SELECT id FROM ders.randevu`)).length, 0);
});

test('ogretmen yalniz kendi dersinin randevu ve yoklamasini gorur; baska ogretmen hicbirini', async () => {
  const s = await sahne();
  assert.deepEqual(idler(await olarak(s.ogretmenKid, (t) => t`SELECT id FROM ders.randevu WHERE oturum_id = ${s.ra.oturumId}`)), idler([{ id: s.ra.randevuId }, { id: s.rbId }]));
  assert.equal((await olarak(s.ogretmenKid, (t) => t`SELECT id FROM ders.yoklama WHERE id = ${s.yA}`)).length, 1);
  assert.equal((await olarak(s.ogretmenKid, (t) => t`UPDATE ders.randevu SET guncelleme_at = now() WHERE id = ${s.rbId} RETURNING id`)).length, 1);
  assert.equal((await olarak(s.baskaOgretmen, (t) => t`SELECT id FROM ders.randevu WHERE oturum_id = ${s.ra.oturumId}`)).length, 0);
  assert.equal((await olarak(s.baskaOgretmen, (t) => t`SELECT id FROM ders.yoklama WHERE id = ${s.yA}`)).length, 0);
  assert.equal((await olarak(s.baskaOgretmen, (t) => t`UPDATE ders.randevu SET guncelleme_at = now() WHERE id = ${s.rbId} RETURNING id`)).length, 0);
});

test('personel: randevu.goruntule olan hepsini okur (Finans dahil); yazma yalniz yazma izinli rollerde', async () => {
  const s = await sahne();
  const planlama = await kullanici('planlama'); const finans = await kullanici('finans'); const destek = await kullanici('destek'); const super_ = await kullanici('super_yonetici');
  for (const [ad, k] of [['planlama', planlama], ['finans', finans], ['destek', destek], ['super', super_]]) {
    assert.equal((await olarak(k, (t) => t`SELECT id FROM ders.randevu WHERE oturum_id = ${s.ra.oturumId}`)).length, 2, ad);
    assert.equal((await olarak(k, (t) => t`SELECT id FROM ders.yoklama WHERE id = ${s.yA}`)).length, 1, ad);
  }
  assert.equal((await olarak(finans, (t) => t`UPDATE ders.randevu SET guncelleme_at = now() WHERE id = ${s.rbId} RETURNING id`)).length, 0, 'finans yazamaz');
  for (const [ad, k] of [['planlama', planlama], ['destek', destek], ['super', super_]]) {
    assert.equal((await olarak(k, (t) => t`UPDATE ders.randevu SET guncelleme_at = now() WHERE id = ${s.rbId} RETURNING id`)).length, 1, ad);
  }
  // yoklama yazma: ogrenci ve veli yazamaz (RLS WITH CHECK reddeder), planlama yazar
  const ogrenciYaz = await olarak(s.A.kid, (t) => t`INSERT INTO ders.yoklama (randevu_id, surum, durum, giren_id) VALUES (${s.ra.randevuId}, 0, 'katildi', ${s.A.kid}) RETURNING id`).then(() => 'yazdi', (e) => e.code);
  assert.equal(ogrenciYaz, '42501', 'ogrenci yoklama yazamaz');
  const planlamaYaz = await olarak(planlama, (t) => t`INSERT INTO ders.yoklama (randevu_id, surum, durum, duzeltme, gerekce, giren_id) VALUES (${s.ra.randevuId}, 0, 'gec_katildi', true, 'qa duzeltme', ${planlama}) RETURNING id`).then(() => 'yazdi', (e) => e.code);
  assert.equal(planlamaYaz, 'yazdi');
});

test('iptal olayi: ogrenci yalniz KENDI randevusu icin ekler, baskasininki 42501', async () => {
  const s = await sahne();
  const kendi = await olarak(s.A.kid, (t) => t`INSERT INTO ders.iptal_olayi (randevu_id, oturum_id, kaynak) VALUES (${s.ra.randevuId}, ${s.ra.oturumId}, 'ogrenci') RETURNING id`).then(() => 'yazdi', (e) => e.code);
  assert.equal(kendi, 'yazdi');
  const baskasi = await olarak(s.A.kid, (t) => t`INSERT INTO ders.iptal_olayi (randevu_id, oturum_id, kaynak) VALUES (${s.rbId}, ${s.ra.oturumId}, 'ogrenci') RETURNING id`).then(() => 'yazdi', (e) => e.code);
  assert.equal(baskasi, '42501');
});

test('DEFINER tetikleyiciler RLS altinda calisir: ogrenci kendi randevusunu iptal edince oturum sayimi dogru, fiziksel silme yok', async () => {
  const s = await sahne();
  const r = await olarak(s.B.kid, (t) => t`UPDATE ders.randevu SET durum = 'iptal', iptal_at = now() WHERE id = ${s.rbId} RETURNING durum`);
  assert.equal(r[0].durum, 'iptal');
  assert.equal((await mig`SELECT ders.yer_tutan_sayisi(${s.ra.oturumId}) AS n`)[0].n, 1);
  await assert.rejects(app`DELETE FROM ders.randevu WHERE id = ${s.rbId}`, /permission denied|42501/);
});

test('politika ve yardimci islev envanteri: uc tabloda RLS acik, FORCE yok; yardimcilar PUBLIC\'e kapali, app rolune acik', async () => {
  const t = await mig`SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'ders' AND c.relname IN ('randevu','yoklama','iptal_olayi') ORDER BY 1`;
  assert.deepEqual(t.map((x) => [x.relname, x.relrowsecurity, x.relforcerowsecurity]), [['iptal_olayi', true, false], ['randevu', true, false], ['yoklama', true, false]]);
  const p = await mig`SELECT tablename, policyname, cmd FROM pg_policies WHERE schemaname = 'ders' ORDER BY 1, 2`;
  assert.deepEqual(p.map((x) => `${x.tablename}.${x.policyname}:${x.cmd}`), [
    'iptal_olayi.iptal_olayi_ekle:INSERT', 'iptal_olayi.iptal_olayi_oku:SELECT',
    'randevu.randevu_ekle:INSERT', 'randevu.randevu_guncelle:UPDATE', 'randevu.randevu_oku:SELECT',
    'yer_tutma.yer_tutma_ekle:INSERT', 'yer_tutma.yer_tutma_guncelle:UPDATE', 'yer_tutma.yer_tutma_oku:SELECT',
    'yoklama.yoklama_ekle:INSERT', 'yoklama.yoklama_oku:SELECT']);
  const f = await mig`SELECT p.proname, has_function_privilege('public', p.oid, 'EXECUTE') AS pub, has_function_privilege('akademi_app', p.oid, 'EXECUTE') AS app
                      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'ders' AND (p.proname LIKE 'rls\\_%' OR p.proname = 'yer_tutan_sayisi')`;
  assert.ok(f.length >= 10);
  for (const x of f) { assert.equal(x.pub, false, x.proname); assert.equal(x.app, true, x.proname); }
});
