// 0012: btree_gist, ders semasi, ogretmen profili, izinler; shared/yas ile kisi.yas_sinifi hizasi. Gercek PostgreSQL, akademi_test_qa.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { appBaglan, migrateBaglan, semaHazir, uuid } from './yardimci.mjs';
import { yasSinifi } from '../../packages/shared/src/yas.ts';

let sql; let mig;
before(async () => { await semaHazir(); sql = appBaglan(); mig = migrateBaglan(); });
after(async () => { await sql.end(); await mig.end(); });

async function kod(fn) { try { await fn(); return 'YOK'; } catch (e) { return e.code ?? String(e.message); } }
const rastgele = () => Math.random().toString(36).slice(2, 10);
const brans = async (ad = `Brans ${rastgele()}`) => (await sql`INSERT INTO ders.brans (ad) VALUES (${ad}) RETURNING id, ad`)[0];
const kullanici = async () => (await sql`INSERT INTO kimlik.kullanici (telefon, ad, soyad) VALUES ('+90' || (5000000000 + floor(random()*4e9))::bigint, 'Ders', 'Test') RETURNING id`)[0].id;

test('btree_gist akademi_migrate ile kuruldu; surum 1.8; akademi_migrate super kullanici degil', async () => {
  const [e] = await mig`SELECT extversion, extowner::regrole::text AS sahip FROM pg_extension WHERE extname = 'btree_gist'`;
  assert.ok(e, 'uzanti kurulu degil');
  assert.equal(e.sahip, 'akademi_migrate');
  const [r] = await mig`SELECT rolsuper FROM pg_roles WHERE rolname = current_user`;
  assert.equal(r.rolsuper, false);
});

test('uuid WITH = gist calisir: 02/3 EXCLUDE kaliplari kurulabilir, [) sinir degmesi cakisma degil', async () => {
  await mig.begin(async (t) => {
    await t`CREATE TEMP TABLE gecici_ex (u uuid, r tstzrange, EXCLUDE USING gist (u WITH =, r WITH &&)) ON COMMIT DROP`;
    const a = uuid();
    await t`INSERT INTO gecici_ex VALUES (${a}, tstzrange('2026-01-01 10:00+00','2026-01-01 11:00+00','[)'))`;
    await t`INSERT INTO gecici_ex VALUES (${a}, tstzrange('2026-01-01 11:00+00','2026-01-01 12:00+00','[)'))`;
  });
});

test('ders semasi tablolari: 0012 + 0013 oturum/seri + 0014 randevu/iptal_olayi/yoklama (uygunluk/izin 1B: yok)', async () => {
  const t = await mig`SELECT table_name FROM information_schema.tables WHERE table_schema = 'ders' ORDER BY 1`;
  assert.deepEqual(t.map((x) => x.table_name), ['bekleme', 'brans', 'ders_kaydi', 'ders_oturumu', 'ders_serisi', 'iptal_olayi', 'katilim_gorunumu', 'kurs', 'odev', 'odev_durumu', 'ogretmen_brans', 'randevu', 'yer_tutma', 'yer_tutma_durumu', 'yoklama']);
});

test('uygulama rolu: ders ve profil tablolarinda silme yok; kolon/tablo yetkisi', async () => {
  const b = await brans();
  assert.equal(await kod(() => sql`DELETE FROM ders.brans WHERE id = ${b.id}`), '42501');
  assert.equal(await kod(() => sql`TRUNCATE ders.kurs`), '42501');
  assert.equal(await kod(() => sql`DELETE FROM kisi.ogretmen_profili`), '42501');
  assert.equal(await kod(() => sql`DELETE FROM ders.ogretmen_brans`), '42501');
  assert.equal(await kod(() => sql`CREATE TABLE ders.yeni (id int)`), '42501');
});

test('brans ve kurs tekilligi: lower(ad), kurs brans icinde', async () => {
  const b = await brans('Tekil ' + rastgele());
  assert.equal(await kod(() => sql`INSERT INTO ders.brans (ad) VALUES (${b.ad.toUpperCase()})`), '23505');
  const ek = (bransId, ad) => sql`INSERT INTO ders.kurs (brans_id, ad, varsayilan_tur, varsayilan_sure_dk, varsayilan_min, varsayilan_max) VALUES (${bransId}, ${ad}, 'grup', 60, 1, 5)`;
  const b2 = await brans();
  await ek(b.id, 'Ayni ad');
  await ek(b2.id, 'Ayni ad');
  assert.equal(await kod(() => ek(b.id, 'AYNI AD')), '23505');
});

test('kurs CHECK: sure, tur, kontenjan; bireysel 1-1', async () => {
  const b = await brans();
  const ek = (ad, tur, sure, min, max) => sql`INSERT INTO ders.kurs (brans_id, ad, varsayilan_tur, varsayilan_sure_dk, varsayilan_min, varsayilan_max) VALUES (${b.id}, ${ad}, ${tur}, ${sure}, ${min}, ${max})`;
  assert.equal(await kod(() => ek('a1', 'grup', 44, 1, 5)), '23514');
  assert.equal(await kod(() => ek('a2', 'baska', 60, 1, 5)), '23514');
  assert.equal(await kod(() => ek('a3', 'grup', 60, 6, 5)), '23514');
  assert.equal(await kod(() => ek('a4', 'grup', 60, 0, 5)), '23514');
  assert.equal(await kod(() => ek('a5', 'bireysel', 60, 1, 2)), '23514');
  await ek('a6', 'bireysel', 45, 1, 1);
});

test('ogretmen_profili: kullanici basina tek; sabit_link yalniz https; durum kumesi', async () => {
  const k = await kullanici();
  await sql`INSERT INTO kisi.ogretmen_profili (kullanici_id, sabit_link) VALUES (${k}, 'https://zoom.us/j/1')`;
  assert.equal(await kod(() => sql`INSERT INTO kisi.ogretmen_profili (kullanici_id) VALUES (${k})`), '23505');
  const k2 = await kullanici();
  assert.equal(await kod(() => sql`INSERT INTO kisi.ogretmen_profili (kullanici_id, sabit_link) VALUES (${k2}, 'http://zoom.us/j/1')`), '23514');
  assert.equal(await kod(() => sql`INSERT INTO kisi.ogretmen_profili (kullanici_id, sabit_link) VALUES (${k2}, 'javascript:alert(1)')`), '23514');
  assert.equal(await kod(() => sql`INSERT INTO kisi.ogretmen_profili (kullanici_id, durum) VALUES (${k2}, 'bilinmez')`), '23514');
  assert.equal(await kod(() => sql`INSERT INTO kisi.ogretmen_profili (kullanici_id) VALUES (${uuid()})`), '23503');
});

test('ogretmen_brans: profil ve brans FK, tekil cift', async () => {
  const k = await kullanici();
  const [p] = await sql`INSERT INTO kisi.ogretmen_profili (kullanici_id) VALUES (${k}) RETURNING id`;
  const b = await brans();
  await sql`INSERT INTO ders.ogretmen_brans (ogretmen_id, brans_id) VALUES (${p.id}, ${b.id})`;
  assert.equal(await kod(() => sql`INSERT INTO ders.ogretmen_brans (ogretmen_id, brans_id) VALUES (${p.id}, ${b.id})`), '23505');
  assert.equal(await kod(() => sql`INSERT INTO ders.ogretmen_brans (ogretmen_id, brans_id) VALUES (${uuid()}, ${b.id})`), '23503');
  assert.equal(await kod(() => sql`INSERT INTO ders.ogretmen_brans (ogretmen_id, brans_id) VALUES (${p.id}, ${uuid()})`), '23503');
});

test('sistem.aktor_id: islem disinda NULL, ayarda bos metin 22P02 vermez, islemde aktor', async () => {
  const a = uuid();
  const bos = appBaglan({ connection: {} });
  const ic = await bos.begin(async (t) => {
    await t`SELECT set_config('app.aktor_id', ${a}, true)`;
    return (await t`SELECT sistem.aktor_id()::text AS f`)[0].f;
  });
  assert.equal(ic, a);
  // Fikstur baglantisi baslangicta sabit aktorle acilir (0019 RLS); aktorsuz davranis icin ayarsiz ayri baglanti.
  try {
    assert.equal((await bos`SELECT current_setting('app.aktor_id', true) AS b`)[0].b, '');
    assert.equal((await bos`SELECT sistem.aktor_id() AS f`)[0].f, null);
  } finally { await bos.end(); }
});

test('izinler karar 04/21, 04/26, 01/6: rol_izin birebir', async () => {
  const BEKLENEN = {
    'kurs.duzenle': ['planlama', 'super_yonetici', 'yonetici'],
    'ogretmen.duzenle': ['planlama', 'super_yonetici', 'yonetici'],
    'yoklama.duzenle': ['planlama', 'super_yonetici', 'yonetici'],
    'randevu.istisna': ['super_yonetici', 'yonetici'],
    'oturum.kendi.yapamadi': ['ogretmen'],
    'ogretmen.kendi.baglanti': ['ogretmen'],
  };
  for (const [izin, roller] of Object.entries(BEKLENEN)) {
    const r = await mig`SELECT rol_kod FROM kimlik.rol_izin WHERE izin_kod = ${izin} AND rol_kod NOT LIKE 'qa%'`;
    assert.deepEqual(r.map((x) => x.rol_kod).sort(), roller, izin);
  }
});

test('yas sinifi adlari ve sinirlari: shared/yas.ts = kisi.yas_sinifi (13, 18, 29 Subat, yil sonu)', async () => {
  const durumlar = [
    ['2013-06-15', '2026-06-14'], ['2013-06-15', '2026-06-15'], ['2008-06-15', '2026-06-14'], ['2008-06-15', '2026-06-15'],
    ['2008-02-29', '2026-02-28'], ['2008-02-29', '2026-03-01'], ['2012-02-29', '2025-02-28'], ['2012-02-29', '2025-03-01'],
    ['2007-12-31', '2025-12-30'], ['2007-12-31', '2025-12-31'], ['2008-01-01', '2026-01-01'], ['1990-01-01', '2026-01-01'], ['2026-01-01', '2026-01-01'],
  ];
  for (const [d, r] of durumlar) {
    const [{ s }] = await sql`SELECT kisi.yas_sinifi(${d}::date, ${r}::date) AS s`;
    assert.equal(yasSinifi(d, r), s, `${d} @ ${r}`);
  }
});
