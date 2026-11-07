// 0013: ders_serisi, ders_oturumu, ogretmen cakisma EXCLUDE ([) sinir, iptal haric, taslak dahil), CHECK'ler, yetkinlik tetikleyicisi,
// yetkiler, down/up (islem icinde, geri alinir). Gercek PostgreSQL, akademi_test_qa.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { appBaglan, migrateBaglan, semaHazir } from './yardimci.mjs';

let sql; let mig;
before(async () => { await semaHazir(); sql = appBaglan(); mig = migrateBaglan(); });
after(async () => { await sql.end(); await mig.end(); });

async function hata(fn) { try { await fn(); return { kod: 'YOK' }; } catch (e) { return { kod: e.code ?? String(e.message), kisit: e.constraint_name }; } }
const rastgele = () => Math.random().toString(36).slice(2, 10);

/** Yeni brans + kurs + ogretmen (yetkin). */
async function kur({ yetkin = true } = {}) {
  const [b] = await sql`INSERT INTO ders.brans (ad) VALUES (${'Brans ' + rastgele()}) RETURNING id`;
  const [k] = await sql`INSERT INTO ders.kurs (brans_id, ad, varsayilan_tur, varsayilan_sure_dk, varsayilan_min, varsayilan_max)
    VALUES (${b.id}, ${'Kurs ' + rastgele()}, 'grup', 60, 1, 5) RETURNING id`;
  const [u] = await sql`INSERT INTO kimlik.kullanici (ad, soyad) VALUES ('Ogr', 'Test') RETURNING id`;
  const [p] = await sql`INSERT INTO kisi.ogretmen_profili (kullanici_id) VALUES (${u.id}) RETURNING id`;
  if (yetkin) await sql`INSERT INTO ders.ogretmen_brans (ogretmen_id, brans_id) VALUES (${p.id}, ${b.id})`;
  return { bransId: b.id, kursId: k.id, ogretmenId: p.id, kullaniciId: u.id };
}

const T0 = Date.parse('2031-03-04T10:00:00Z');
const dk = (n) => new Date(T0 + n * 60000).toISOString();

/** baslangicDk: T0'dan dakika; ek: ustune yazilacak alanlar. */
function oturum(t, baslangicDk, ek = {}) {
  const o = { sure: 60, tur: 'grup', min: 1, max: 5, durum: 'taslak', ...ek };
  const bas = dk(baslangicDk); const bit = dk(baslangicDk + o.sure);
  const kapanis = ek.kapanis ?? dk(baslangicDk - 60);
  return sql`INSERT INTO ders.ders_oturumu
    (kurs_id, ogretmen_id, baslangic_at, sure_dk, bitis_at, tur, min_kontenjan, max_kontenjan, rezervasyon_kapanis_at, durum,
     yayinlanma_at, tamamlanma_at, iptal_kaynak, iptal_gerekce, link_modu, ozel_link, seri_id, seri_sira)
    VALUES (${t.kursId}, ${ek.ogretmenId ?? t.ogretmenId}, ${bas}, ${o.sure}, ${bit}, ${o.tur}, ${o.min}, ${o.max}, ${kapanis}, ${o.durum},
     ${ek.yayinlanma ?? null}, ${ek.tamamlanma ?? null}, ${ek.iptalKaynak ?? null}, ${ek.iptalGerekce ?? null},
     ${ek.linkModu ?? 'ogretmen_sabit'}, ${ek.ozelLink ?? null}, ${ek.seriId ?? null}, ${ek.seriSira ?? null})
    RETURNING id, zaman_araligi::text AS aralik`;
}

test('0013: tablolar var, zaman_araligi [) uretilir ve istemci yazamaz', async () => {
  const t = await kur();
  const [r] = await oturum(t, 0);
  assert.match(r.aralik, /^\[.*,.*\)$/);
  assert.equal((await hata(() => sql`UPDATE ders.ders_oturumu SET zaman_araligi = tstzrange(now(), now() + interval '1 hour') WHERE id = ${r.id}`)).kod, '428C9'); // uretilmis kolon
});

test('ogretmen cakismasi: ayni ogretmen, kesisen aralik 23P01 oturum_ogretmen_cakisma', async () => {
  const t = await kur();
  await oturum(t, 0);
  for (const bas of [0, 30, -30, 59]) {
    const h = await hata(() => oturum(t, bas));
    assert.deepEqual([h.kod, h.kisit], ['23P01', 'oturum_ogretmen_cakisma'], `baslangic ${bas}`);
  }
});

test('sinir [): bitisik ders (10-11 sonra 11-12 ve 9-10) cakismaz', async () => {
  const t = await kur();
  await oturum(t, 0);
  await oturum(t, 60); // 11:00-12:00
  await oturum(t, -60); // 09:00-10:00
  assert.equal((await hata(() => oturum(t, 59))).kod, '23P01');
});

test('farkli ogretmen ayni saatte cakismaz; bir ogretmenin farkli kursu ayni saatte cakisir', async () => {
  const a = await kur(); const b = await kur();
  await oturum(a, 0); await oturum(b, 0);
  const [k2] = await sql`INSERT INTO ders.kurs (brans_id, ad, varsayilan_tur, varsayilan_sure_dk, varsayilan_min, varsayilan_max)
    VALUES (${a.bransId}, ${'Ikinci ' + rastgele()}, 'bireysel', 45, 1, 1) RETURNING id`;
  const h = await hata(() => oturum({ ...a, kursId: k2.id }, 15, { sure: 45, tur: 'bireysel', max: 1 }));
  assert.deepEqual([h.kod, h.kisit], ['23P01', 'oturum_ogretmen_cakisma']);
});

test('taslak ogretmeni tutar (G-05); iptal tutmaz ve iptal kayit cakisma kontrolu disinda', async () => {
  const t = await kur();
  const [taslak] = await oturum(t, 0); // taslak
  assert.equal((await hata(() => oturum(t, 0, { durum: 'yayinda', yayinlanma: dk(-1000) }))).kod, '23P01');
  // iptal et: slot bosalir
  await sql`UPDATE ders.ders_oturumu SET durum = 'iptal', iptal_kaynak = 'yonetim', iptal_gerekce = 'test' WHERE id = ${taslak.id}`;
  await oturum(t, 0, { durum: 'yayinda', yayinlanma: dk(-1000) });
  // iptal edilmis satir ikinci kez iptal satiriyla ayni araliga yazilabilir (iptal hari)
  await oturum(t, 0, { durum: 'iptal', iptalKaynak: 'yonetim', iptalGerekce: 'ikinci iptal' });
  // iptal edileni geri acmak (iptal -> taslak) dolu slotta 23P01 verir
  assert.equal((await hata(() => sql`UPDATE ders.ders_oturumu SET durum = 'taslak' WHERE id = ${taslak.id}`)).kod, '23P01');
});

test('saat kaydirma cakisan baska derse binerse 23P01 (UPDATE yolu)', async () => {
  const t = await kur();
  await oturum(t, 0);
  const [b] = await oturum(t, 120);
  const h = await hata(() => sql`UPDATE ders.ders_oturumu SET baslangic_at = ${dk(30)}, bitis_at = ${dk(90)}, rezervasyon_kapanis_at = ${dk(0)} WHERE id = ${b.id}`);
  assert.deepEqual([h.kod, h.kisit], ['23P01', 'oturum_ogretmen_cakisma']);
  await sql`UPDATE ders.ders_oturumu SET baslangic_at = ${dk(60)}, bitis_at = ${dk(120)}, rezervasyon_kapanis_at = ${dk(0)} WHERE id = ${b.id}`; // bitisik: serbest
});

test('CHECK: sure 45/60/90, bitis = baslangic + sure, tur, kontenjan, kapanis', async () => {
  const t = await kur();
  const k = async (fn) => (await hata(fn)).kisit;
  assert.equal(await k(() => oturum(t, 0, { sure: 50 })), 'oturum_sure');
  for (const s of [45, 60, 90]) await oturum(t, 1000 + s * 10, { sure: s });
  // bitis uyumsuz
  assert.equal(await k(() => sql`INSERT INTO ders.ders_oturumu (kurs_id, ogretmen_id, baslangic_at, sure_dk, bitis_at, tur, min_kontenjan, max_kontenjan, rezervasyon_kapanis_at)
    VALUES (${t.kursId}, ${t.ogretmenId}, ${dk(5000)}, 60, ${dk(5090)}, 'grup', 1, 5, ${dk(4900)})`), 'oturum_bitis');
  assert.ok(['oturum_tur', 'oturum_kontenjan'].includes(await k(() => oturum(t, 6000, { tur: 'baska' }))));
  assert.equal(await k(() => oturum(t, 6100, { min: 0 })), 'oturum_kontenjan');
  assert.equal(await k(() => oturum(t, 6200, { min: 6, max: 5 })), 'oturum_kontenjan');
  assert.equal(await k(() => oturum(t, 6300, { tur: 'bireysel', min: 1, max: 2 })), 'oturum_kontenjan');
  await oturum(t, 6400, { tur: 'bireysel', min: 1, max: 1 });
  assert.equal(await k(() => oturum(t, 6500, { kapanis: dk(6500 + 1) })), 'oturum_kapanis');
  await oturum(t, 6600, { kapanis: dk(6600) }); // kapanis = baslangic serbest
});

test('CHECK: durum kumesi ve durum alanlari (yayinlanma, tamamlanma, iptal gerekce)', async () => {
  const t = await kur();
  const k = async (fn) => (await hata(fn)).kisit;
  assert.equal(await k(() => oturum(t, 0, { durum: 'bilinmez' })), 'oturum_durum');
  assert.equal(await k(() => oturum(t, 100, { durum: 'yayinda' })), 'oturum_durum_alanlari');
  assert.equal(await k(() => oturum(t, 200, { durum: 'tamamlandi', yayinlanma: dk(0) })), 'oturum_durum_alanlari');
  assert.equal(await k(() => oturum(t, 300, { durum: 'iptal' })), 'oturum_durum_alanlari');
  assert.equal(await k(() => oturum(t, 400, { durum: 'iptal', iptalKaynak: 'yonetim', iptalGerekce: '   ' })), 'oturum_durum_alanlari');
  await oturum(t, 500, { durum: 'yayinda', yayinlanma: dk(0) });
  await oturum(t, 600, { durum: 'tamamlandi', yayinlanma: dk(0), tamamlanma: dk(700) });
});

test('CHECK: baglanti modu ve ozel_link (https, <=500, derse_ozel ise zorunlu)', async () => {
  const t = await kur();
  const k = async (fn) => (await hata(fn)).kisit;
  assert.equal(await k(() => oturum(t, 0, { linkModu: 'baska' })), 'oturum_link_modu');
  assert.equal(await k(() => oturum(t, 100, { linkModu: 'derse_ozel' })), 'oturum_link');
  assert.equal(await k(() => oturum(t, 200, { linkModu: 'derse_ozel', ozelLink: 'http://zoom.us/j/1' })), 'oturum_ozel_link_bicim');
  assert.equal(await k(() => oturum(t, 300, { linkModu: 'derse_ozel', ozelLink: 'https://x.co/' + 'a'.repeat(500) })), 'oturum_ozel_link_bicim');
  await oturum(t, 400, { linkModu: 'derse_ozel', ozelLink: 'https://meet.example/abc' });
});

test('seri: hafta 2-16, sure kumesi; oturum seri_id/seri_sira birlikte ve tekil', async () => {
  const t = await kur();
  const seri = (hafta, sure = 60) => sql`INSERT INTO ders.ders_serisi (kurs_id, ogretmen_id, hafta_sayisi, yerel_saat, sure_dk, olusturan_id)
    VALUES (${t.kursId}, ${t.ogretmenId}, ${hafta}, '18:30', ${sure}, ${t.kullaniciId}) RETURNING id`;
  assert.equal((await hata(() => seri(1))).kisit, 'seri_hafta_sayisi');
  assert.equal((await hata(() => seri(17))).kisit, 'seri_hafta_sayisi');
  assert.equal((await hata(() => seri(4, 50))).kisit, 'seri_sure');
  await seri(2); const [{ id: s }] = await seri(16);
  await oturum(t, 0, { seriId: s, seriSira: 1 });
  assert.equal((await hata(() => oturum(t, 100, { seriId: s, seriSira: 1 }))).kisit, 'oturum_seri_sira_uq');
  assert.equal((await hata(() => oturum(t, 200, { seriId: s }))).kisit, 'oturum_seri_birlikte');
  assert.equal((await hata(() => oturum(t, 300, { seriSira: 2 }))).kisit, 'oturum_seri_birlikte');
  await oturum(t, 400, { seriId: s, seriSira: 3 }); // bosluklu sira serbest
  assert.equal((await hata(() => oturum(t, 500, { seriId: uuidYok() , seriSira: 4 }))).kod, '23503');
});
const uuidYok = () => globalThis.crypto.randomUUID();

test('yetkinlik tetikleyicisi (G-04): yetkisiz ogretmen reddedilir, yetki kapaninca yeni ders acilmaz, iptal satiri denetlenmez', async () => {
  const y = await kur({ yetkin: false });
  const h = await hata(() => oturum(y, 0));
  assert.deepEqual([h.kod, h.kisit], ['23514', 'oturum_yetkinlik']);
  await sql`INSERT INTO ders.ogretmen_brans (ogretmen_id, brans_id) VALUES (${y.ogretmenId}, ${y.bransId})`;
  const [o] = await oturum(y, 0);
  await sql`UPDATE ders.ogretmen_brans SET bitis_at = now() WHERE ogretmen_id = ${y.ogretmenId} AND brans_id = ${y.bransId}`;
  assert.equal((await hata(() => oturum(y, 500))).kisit, 'oturum_yetkinlik');
  // mevcut ders baska alan guncellenince bozulmaz
  await sql`UPDATE ders.ders_oturumu SET plan_degisti_at = now() WHERE id = ${o.id}`;
  // ogretmen degisimi yetkisiz ogretmene reddedilir
  const z = await kur({ yetkin: false });
  assert.equal((await hata(() => sql`UPDATE ders.ders_oturumu SET ogretmen_id = ${z.ogretmenId} WHERE id = ${o.id}`)).kisit, 'oturum_yetkinlik');
  // iptal edilen satir denetlenmez
  await oturum(y, 900, { durum: 'iptal', iptalKaynak: 'yonetim', iptalGerekce: 'x' });
});

test('FK: kurs ve ogretmen zorunlu ve var olmali', async () => {
  const t = await kur();
  // yetkinlik tetikleyicisi (BEFORE) FK'dan once calisir: var olmayan kurs/ogretmen oturum_yetkinlik verir
  assert.equal((await hata(() => oturum({ ...t, kursId: uuidYok() }, 0))).kisit, 'oturum_yetkinlik');
  assert.equal((await hata(() => oturum(t, 100, { ogretmenId: uuidYok() }))).kisit, 'oturum_yetkinlik');
});

test('yetkiler: DELETE/TRUNCATE yok; zaman_araligi, tur, seri_id, randevu_surum, id guncellenemez; seri guncellenemez', async () => {
  const t = await kur();
  const [o] = await oturum(t, 0);
  assert.equal((await hata(() => sql`DELETE FROM ders.ders_oturumu WHERE id = ${o.id}`)).kod, '42501');
  assert.equal((await hata(() => sql`TRUNCATE ders.ders_oturumu`)).kod, '42501');
  assert.equal((await hata(() => sql`DELETE FROM ders.ders_serisi`)).kod, '42501');
  assert.equal((await hata(() => sql`UPDATE ders.ders_serisi SET hafta_sayisi = 3`)).kod, '42501');
  for (const kolon of ['tur', 'seri_id', 'randevu_surum', 'id', 'olusma_at', 'olusturan_id', 'seri_sira']) {
    const h = await hata(() => sql.unsafe(`UPDATE ders.ders_oturumu SET ${kolon} = ${kolon} WHERE id = '${o.id}'`));
    assert.equal(h.kod, '42501', kolon);
  }
  await sql`UPDATE ders.ders_oturumu SET surum = surum + 1, guncelleme_at = now() WHERE id = ${o.id}`;
});

test('down/up: islem icinde 0013 geri alinir ve yeniden kurulur; sonda geri sarilir (sema degismez)', async () => {
  const dosya = (ad) => readFileSync(new URL(`../../db/migrations/${ad}`, import.meta.url), 'utf8');
  const down = dosya('0013_ders_oturumu.down.sql'); const up = dosya('0013_ders_oturumu.up.sql');
  const GERI = new Error('geri-sar');
  const say = async (t) => (await t`SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema = 'ders' AND table_name IN ('ders_oturumu','ders_serisi')`)[0].n;
  await assert.rejects(() => mig.begin(async (t) => {
    await t`SET LOCAL lock_timeout = '10s'`;
    assert.equal(await say(t), 2);
    await t.unsafe(down);
    assert.equal(await say(t), 0);
    assert.equal((await t`SELECT count(*)::int AS n FROM pg_proc WHERE proname = 'oturum_yetkinlik_denetle'`)[0].n, 0);
    assert.equal((await t`SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema = 'ders' AND table_name IN ('brans','kurs','ogretmen_brans')`)[0].n, 3, '0012 tablolari bozulmamali');
    await t.unsafe(up);
    assert.equal(await say(t), 2);
    // yeniden kurulan EXCLUDE calisir
    const [b] = await t`INSERT INTO ders.brans (ad) VALUES (${'DU ' + rastgele()}) RETURNING id`;
    const [k] = await t`INSERT INTO ders.kurs (brans_id, ad, varsayilan_tur, varsayilan_sure_dk, varsayilan_min, varsayilan_max) VALUES (${b.id}, 'kk', 'grup', 60, 1, 5) RETURNING id`;
    const [u] = await t`INSERT INTO kimlik.kullanici (ad, soyad) VALUES ('d', 'u') RETURNING id`;
    const [p] = await t`INSERT INTO kisi.ogretmen_profili (kullanici_id) VALUES (${u.id}) RETURNING id`;
    await t`INSERT INTO ders.ogretmen_brans (ogretmen_id, brans_id) VALUES (${p.id}, ${b.id})`;
    const ek = () => t`INSERT INTO ders.ders_oturumu (kurs_id, ogretmen_id, baslangic_at, sure_dk, bitis_at, tur, min_kontenjan, max_kontenjan, rezervasyon_kapanis_at)
      VALUES (${k.id}, ${p.id}, ${dk(0)}, 60, ${dk(60)}, 'grup', 1, 5, ${dk(-60)})`;
    await ek();
    await t`SAVEPOINT s`;
    await assert.rejects(ek, (e) => e.code === '23P01');
    await t`ROLLBACK TO s`;
    throw GERI;
  }), (e) => e === GERI);
  const [{ n }] = await mig`SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema = 'ders' AND table_name IN ('ders_oturumu','ders_serisi')`;
  assert.equal(n, 2);
});
