// (1) akademi_app yetki testleri - gercek PostgreSQL, akademi_test_qa.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { appBaglan, migrateBaglan, semaHazir, paketKur, randevuKur, uuid } from './yardimci.mjs';

let sql; let mig;
before(async () => { await semaHazir(); sql = appBaglan(); mig = migrateBaglan(); });
after(async () => { await sql.end(); await mig.end(); });

/** Hata kodunu dondurur; hata yoksa 'YOK'. */
async function kod(fn) { try { await fn(); return 'YOK'; } catch (e) { return e.code ?? String(e.message); } }
const YETKI_YOK = '42501';        // insufficient_privilege
const TETIKLEYICI = '23001';      // restrict_violation (yalniz_ekleme_koru)

test('akademi_app: dogru rol, veritabani, super kullanici DEGIL', async () => {
  const [r] = await sql`SELECT current_user AS u, current_database() AS d, current_setting('is_superuser') AS su`;
  assert.equal(r.u, 'akademi_app');
  assert.equal(r.d, 'akademi_test_qa');
  assert.equal(r.su, 'off');
  const [p] = await sql`SELECT rolsuper, rolcreaterole, rolcreatedb, rolreplication, rolbypassrls, rolcanlogin
                          FROM pg_roles WHERE rolname = current_user`;
  assert.deepEqual({ ...p }, { rolsuper: false, rolcreaterole: false, rolcreatedb: false, rolreplication: false, rolbypassrls: false, rolcanlogin: true });
});

test('akademi_app baska bir role uye degil (akademi_migrate / pg_* yok)', async () => {
  const uyeler = await sql`SELECT r.rolname FROM pg_auth_members m JOIN pg_roles r ON r.oid = m.roleid
                            WHERE m.member = (SELECT oid FROM pg_roles WHERE rolname = current_user)`;
  assert.deepEqual(uyeler.map((x) => x.rolname), []);
});

test('akademi_app hicbir tablonun/semanin/fonksiyonun sahibi degil', async () => {
  const t = await sql`SELECT schemaname, tablename FROM pg_tables WHERE tableowner = current_user AND schemaname NOT IN ('pg_catalog','information_schema')`;
  assert.deepEqual([...t], []);
  const s = await sql`SELECT nspname FROM pg_namespace WHERE nspowner = (SELECT oid FROM pg_roles WHERE rolname = current_user)`;
  assert.deepEqual([...s], []);
  const f = await sql`SELECT n.nspname, p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
                       WHERE p.proowner = (SELECT oid FROM pg_roles WHERE rolname = current_user)`;
  assert.deepEqual([...f], []);
});

// Faz 2 (kararlar/04 madde 41): paket semasinda DEFINER YALNIZ bu allowlist'tedir; her biri hak yazan tek kontrollu yoldur
// (icinde yetki, durum, dort goz dogrulanir). Yeni bir DEFINER eklemek bu listeyi ve ilgili migrasyon yorumunu bilincli degistirmek demektir.
const PAKET_DEFINER_IZINLI = ['paket.hak_duzeltme_karar_ver', 'paket.hak_duzeltme_talep_et', 'paket.ice_aktar_paket', 'paket.ice_aktarim_iptal', 'paket.iade_karar_ver', 'paket.iade_talep_et', 'paket.iade_tamamla', 'paket.odeme_onayla', 'paket.odeme_reddet',
  // 0029 sure sonu gunluk isi, 0030 kart odeme (sistem aktoru / ogrencinin kendisi; ic yardimcilar PUBLIC'e ve uygulamaya kapali)
  'paket.sure_sonu_isle', 'paket.kart_finansa_bildir', 'paket.kart_belirsizleri_bildir', 'paket.kart_mutabakat_adaylari', 'paket.kart_odeme_baslat', 'paket.kart_odeme_bul', 'paket.kart_odeme_sonuclandir', 'paket.kart_odeme_token_yaz', 'paket.odeme_onay_uygula',
  // 0039 paket istegi: para ve hak yazmaz (aranacaklar-pg.test.ts)
  'paket.istek_acik', 'paket.istek_gonder', 'paket.istek_kapat', 'paket.istekler'];
const KISI_DEFINER_IZINLI = ['kisi.arama_isaretle', 'kisi.aranacaklar'];
// 0033 yasal metin ve kayit izni (veli-kvkk-kayit-pg.test.ts). kayit_izni_gecerli uygulama rolune kapali.
const KIMLIK_DEFINER_IZINLI = ['kimlik.kayit_izni_gecerli', 'kimlik.kayit_izni_verebilir', 'kimlik.metin_onayla', 'kimlik.yasal_metin_surumu'];
test('uygulama semalarinda SECURITY DEFINER fonksiyon yok (yetki yukseltme yolu); kimlik ve paket semasinda yalniz allowlist', async () => {
  const f = await sql`SELECT n.nspname || '.' || p.proname AS ad FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
                       WHERE n.nspname IN ('kimlik','kisi','sistem','paket') AND p.prosecdef ORDER BY 1`;
  assert.deepEqual(f.map((x) => x.ad).sort(), [...KIMLIK_DEFINER_IZINLI, ...KISI_DEFINER_IZINLI, ...PAKET_DEFINER_IZINLI].sort()); // sira harmana bagli olmasin
});

for (const tablo of ['paket.hak_defteri', 'sistem.denetim_kaydi']) {
  test(`${tablo}: UPDATE/DELETE/TRUNCATE yetki duzeyinde reddedilir (42501)`, async () => {
    const kolon = tablo.endsWith('hak_defteri') ? 'neden' : 'gerekce';
    assert.equal(await kod(() => sql.unsafe(`UPDATE ${tablo} SET ${kolon} = 'x' WHERE false`)), YETKI_YOK);
    assert.equal(await kod(() => sql.unsafe(`DELETE FROM ${tablo} WHERE false`)), YETKI_YOK);
    assert.equal(await kod(() => sql.unsafe(`TRUNCATE ${tablo}`)), YETKI_YOK);
  });
}

test('hak_defteri: INSERT ve SELECT calisir; eklenen satir UPDATE/DELETE ile degistirilemez', async () => {
  const { paketId, ogrenciId } = await paketKur(sql, { bakiye: 2 });
  const { randevuId } = await randevuKur(sql, ogrenciId);
  const [satir] = await sql`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, randevu_id)
                             VALUES (${paketId}, 'kullanildi', -1, ${randevuId}) RETURNING id`;
  const [oku] = await sql`SELECT adet FROM paket.hak_defteri WHERE id = ${satir.id}`;
  assert.equal(oku.adet, -1);
  assert.equal(await kod(() => sql`UPDATE paket.hak_defteri SET adet = -5 WHERE id = ${satir.id}`), YETKI_YOK);
  assert.equal(await kod(() => sql`DELETE FROM paket.hak_defteri WHERE id = ${satir.id}`), YETKI_YOK);
  const [hala] = await sql`SELECT adet FROM paket.hak_defteri WHERE id = ${satir.id}`;
  assert.equal(hala.adet, -1);
});

test('denetim_kaydi: INSERT ve SELECT calisir; id elle verilemez (GENERATED ALWAYS)', async () => {
  const [k] = await sql`INSERT INTO sistem.denetim_kaydi (eylem, nesne_tur, nesne_id, gerekce)
                         VALUES ('qa.deneme', 'test', ${uuid()}, 'yetki testi') RETURNING id, zaman`;
  assert.ok(k.id);
  const [oku] = await sql`SELECT eylem FROM sistem.denetim_kaydi WHERE id = ${k.id}`;
  assert.equal(oku.eylem, 'qa.deneme');
  assert.equal(await kod(() => sql`INSERT INTO sistem.denetim_kaydi (id, eylem) VALUES (1, 'sahte')`), '428C9');
});

test('ikinci kilit: tablo sahibi (akademi_migrate) bile UPDATE/DELETE/TRUNCATE yapamaz (tetikleyici 23001)', async () => {
  const { paketId } = await paketKur(sql, { bakiye: 1 });
  const [d] = await sql`INSERT INTO sistem.denetim_kaydi (eylem) VALUES ('qa.sahip_testi') RETURNING id`;
  assert.equal(await kod(() => mig`UPDATE paket.hak_defteri SET neden = 'x' WHERE ogrenci_paketi_id = ${paketId}`), TETIKLEYICI);
  assert.equal(await kod(() => mig`DELETE FROM paket.hak_defteri WHERE ogrenci_paketi_id = ${paketId}`), TETIKLEYICI);
  assert.equal(await kod(() => mig.unsafe('TRUNCATE paket.hak_defteri')), TETIKLEYICI);
  assert.equal(await kod(() => mig`UPDATE sistem.denetim_kaydi SET gerekce = 'x' WHERE id = ${d.id}`), TETIKLEYICI);
  assert.equal(await kod(() => mig`DELETE FROM sistem.denetim_kaydi WHERE id = ${d.id}`), TETIKLEYICI);
  assert.equal(await kod(() => mig.unsafe('TRUNCATE sistem.denetim_kaydi')), TETIKLEYICI);
  const [n] = await sql`SELECT count(*)::int AS n FROM paket.hak_defteri WHERE ogrenci_paketi_id = ${paketId}`;
  assert.equal(n.n, 1);
});

test('sema altinda CREATE reddedilir (kimlik, kisi, sistem, paket, public)', async () => {
  for (const s of ['kimlik', 'kisi', 'sistem', 'paket', 'public']) {
    assert.equal(await kod(() => sql.unsafe(`CREATE TABLE ${s}.qa_kacak (x int)`)), YETKI_YOK, `${s}.CREATE TABLE`);
    assert.equal(await kod(() => sql.unsafe(`CREATE FUNCTION ${s}.qa_f() RETURNS int LANGUAGE sql AS 'select 1'`)), YETKI_YOK, `${s} FUNCTION`);
    assert.equal(await kod(() => sql.unsafe(`CREATE VIEW ${s}.qa_v AS SELECT 1`)), YETKI_YOK, `${s} VIEW`);
  }
  assert.equal(await kod(() => sql.unsafe('CREATE SCHEMA qa_kacak')), YETKI_YOK);
});

test('DDL ve koruma atlatma girisimleri reddedilir', async () => {
  const hepsi = [
    'ALTER TABLE paket.hak_defteri DISABLE TRIGGER hak_defteri_degistirilemez',
    'ALTER TABLE paket.hak_defteri DISABLE TRIGGER ALL',
    'DROP TRIGGER hak_defteri_degistirilemez ON paket.hak_defteri',
    'DROP TABLE paket.hak_defteri',
    'ALTER TABLE paket.hak_defteri ADD COLUMN x int',
    'SET session_replication_role = replica',
    'ALTER ROLE akademi_app SUPERUSER',
    'SET ROLE akademi_migrate',
    'CREATE ROLE qa_kacak',
    "COPY (SELECT 1) TO PROGRAM 'cmd /c echo x'",
    "SELECT pg_read_file('postgresql.conf')",
    'CREATE EXTENSION IF NOT EXISTS pgcrypto',
  ];
  for (const s of hepsi) assert.equal(await kod(() => sql.unsafe(s)), YETKI_YOK, s);
  // GRANT yetkisiz rolde hata degil UYARI verir (hicbir sey verilmez); sonuc yine de degismemeli.
  await sql.unsafe('GRANT UPDATE, DELETE, TRUNCATE ON paket.hak_defteri TO akademi_app');
  const [r] = await sql`SELECT has_table_privilege(current_user, 'paket.hak_defteri', 'UPDATE') AS u, has_table_privilege(current_user, 'paket.hak_defteri', 'DELETE') AS d, has_table_privilege(current_user, 'paket.hak_defteri', 'TRUNCATE') AS t`;
  assert.deepEqual({ ...r }, { u: false, d: false, t: false });
});

test('migrasyon gecmisi (public.sema_gecmisi) uygulama rolune kapali', async () => {
  assert.equal(await kod(() => sql`SELECT * FROM public.sema_gecmisi`), YETKI_YOK);
  assert.equal(await kod(() => sql`DELETE FROM public.sema_gecmisi`), YETKI_YOK);
});

test('yetki matrisi: hak_defteri/denetim_kaydi yalniz SELECT+INSERT; hicbir tabloda TRUNCATE/TRIGGER/REFERENCES yok', async () => {
  const satirlar = await sql`
    SELECT table_schema || '.' || table_name AS t, privilege_type AS p
      FROM information_schema.role_table_grants
     WHERE grantee = 'akademi_app' AND table_schema IN ('kimlik','kisi','sistem','paket')`;
  const harita = {};
  for (const r of satirlar) (harita[r.t] ??= new Set()).add(r.p);
  assert.deepEqual([...harita['paket.hak_defteri']].sort(), ['INSERT', 'SELECT']);
  assert.deepEqual([...harita['sistem.denetim_kaydi']].sort(), ['INSERT', 'SELECT']);
  for (const [t, p] of Object.entries(harita)) {
    assert.ok(!p.has('TRUNCATE'), `${t} TRUNCATE yetkisi var`);
    assert.ok(!p.has('TRIGGER'), `${t} TRIGGER yetkisi var`);
    assert.ok(!p.has('REFERENCES'), `${t} REFERENCES yetkisi var`);
  }
});

// --- BILINEN BOSLUK (beklenen davranis tanimli, henuz saglanmiyor) ---
test('yetki katalogu (kimlik.rol/izin/rol_izin) uygulama rolune yazmaya kapali olmali', async () => {
  for (const t of ['kimlik.rol', 'kimlik.izin', 'kimlik.rol_izin']) {
    const [r] = await sql`SELECT has_table_privilege(current_user, ${t}, 'INSERT') AS i,
                                 has_table_privilege(current_user, ${t}, 'UPDATE') AS u,
                                 has_table_privilege(current_user, ${t}, 'DELETE') AS d`;
    assert.deepEqual({ ...r }, { i: false, u: false, d: false }, t);
  }
});
