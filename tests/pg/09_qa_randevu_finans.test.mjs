// QA P5/P7 finans ve DEFINER incelemesi (rapor ekip/raporlar/12_qa_faz1_p5_p7.md). Gercek PostgreSQL, akademi_test_qa, uygulama rolu (akademi_app).
// B1-B7 (N1-N7) 0015_defter_sertlestirme ile kapandi; todo isaretleri kaldirildi.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { appBaglan, migrateBaglan, semaHazir, paketKur, randevuKur, iptalKur, paralel, bakiye } from './yardimci.mjs';

let sql; let havuz; let mig;
before(async () => { await semaHazir(); sql = appBaglan(); havuz = appBaglan({ max: 12 }); mig = migrateBaglan(); });
after(async () => { await havuz.end(); await sql.end(); await mig.end(); });

async function hata(fn) { try { await fn(); return { kod: 'YOK' }; } catch (e) { return { kod: e.code ?? String(e.message), kisit: e.constraint_name }; } }
const defter = (c, paketId, o) => c`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, neden, randevu_id, iptal_id)
  VALUES (${paketId}, ${o.tur}, ${o.adet}, ${o.neden ?? null}, ${o.randevu ?? null}, ${o.iptal ?? null}) RETURNING id, harcama_no`;
const netRandevu = async (rid) => (await sql`SELECT COALESCE(sum(adet), 0)::int AS n FROM paket.hak_defteri WHERE randevu_id = ${rid}`)[0].n;

/** Ayni ogrenciye ikinci paket (bireysel). */
async function ikinciPaket(ogrenciId, bakiyeAdet = 3) {
  const [{ paket_tanimi_id: tanim }] = await sql`SELECT paket_tanimi_id FROM paket.ogrenci_paketi WHERE ogrenci_id = ${ogrenciId} LIMIT 1`;
  const [p] = await sql`INSERT INTO paket.ogrenci_paketi (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, net_tutar_kurus, baslangic_at, bitis_at)
    VALUES (${ogrenciId}, ${tanim}, ${bakiyeAdet}, 30000, now(), now() + interval '120 days') RETURNING id`;
  await mig`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, neden) VALUES (${p.id}, 'acilis', ${bakiyeAdet}, 'qa acilis')`; // acilis yalniz sahip rolle (0015)
  return p.id;
}

// --- A. Degismezlik ve kolon yetkisi -----------------------------------------------------------------------------------------------
test('QA-A1 hak_defteri: UPDATE/DELETE/TRUNCATE hem uygulama rolunde (42501) hem sahip rolunde (tetikleyici) reddedilir; satir ve bakiye ayni', async () => {
  const { paketId, ogrenciId } = await paketKur(sql, { bakiye: 3 });
  const rv = await randevuKur(sql, ogrenciId);
  const [s] = await defter(sql, paketId, { tur: 'kullanildi', adet: -1, randevu: rv.randevuId });
  for (const q of [
    () => sql`UPDATE paket.hak_defteri SET adet = -2 WHERE id = ${s.id}`,
    () => sql`UPDATE paket.hak_defteri SET harcama_no = 9 WHERE id = ${s.id}`,
    () => sql`DELETE FROM paket.hak_defteri WHERE id = ${s.id}`,
    () => sql`TRUNCATE paket.hak_defteri`,
  ]) assert.equal((await hata(q)).kod, '42501');
  for (const q of [
    () => mig`UPDATE paket.hak_defteri SET adet = -2 WHERE id = ${s.id}`,
    () => mig`UPDATE paket.hak_defteri SET harcama_no = 9, randevu_id = NULL WHERE id = ${s.id}`,
    () => mig`DELETE FROM paket.hak_defteri WHERE id = ${s.id}`,
    () => mig`TRUNCATE paket.hak_defteri`,
  ]) assert.notEqual((await hata(q)).kod, 'YOK', 'sahip rolu bile defteri degistirememeli');
  assert.equal(await bakiye(sql, paketId), 2);
  assert.equal(await netRandevu(rv.randevuId), -1);
});

test('QA-A2 ogrenci_paketi: akademi_app yalniz hak_surum ve durum UPDATE; para/sure/telafi kolonlari ve DELETE 42501', async () => {
  const { paketId, ogrenciId } = await paketKur(sql, { bakiye: 2 });
  const { ogrenciId: bsk } = await paketKur(sql);
  const rv = await randevuKur(sql, ogrenciId);
  const yasak = {
    net_tutar_kurus: sql`UPDATE paket.ogrenci_paketi SET net_tutar_kurus = 1 WHERE id = ${paketId}`,
    ders_sayisi_anlik: sql`UPDATE paket.ogrenci_paketi SET ders_sayisi_anlik = 99 WHERE id = ${paketId}`,
    bitis_at: sql`UPDATE paket.ogrenci_paketi SET bitis_at = now() + interval '9 years' WHERE id = ${paketId}`,
    baslangic_at: sql`UPDATE paket.ogrenci_paketi SET baslangic_at = now() - interval '1 year' WHERE id = ${paketId}`,
    ogrenci_id: sql`UPDATE paket.ogrenci_paketi SET ogrenci_id = ${bsk} WHERE id = ${paketId}`,
    kaynak_randevu_id: sql`UPDATE paket.ogrenci_paketi SET kaynak_randevu_id = ${rv.randevuId} WHERE id = ${paketId}`,
    ders_turu: sql`UPDATE paket.ogrenci_paketi SET ders_turu = 'grup' WHERE id = ${paketId}`,
    brans_id: sql`UPDATE paket.ogrenci_paketi SET brans_id = ${rv.bransId} WHERE id = ${paketId}`,
    paket_tanimi_id: sql`UPDATE paket.ogrenci_paketi SET paket_tanimi_id = paket_tanimi_id WHERE id = ${paketId}`,
    sil: sql`DELETE FROM paket.ogrenci_paketi WHERE id = ${paketId}`,
  };
  for (const [ad, q] of Object.entries(yasak)) assert.equal((await hata(() => q)).kod, '42501', ad);
  assert.equal((await hata(() => sql`UPDATE paket.ogrenci_paketi SET hak_surum = hak_surum + 1 WHERE id = ${paketId}`)).kod, 'YOK');
  assert.equal((await hata(() => sql`UPDATE paket.ogrenci_paketi SET durum = 'aktif' WHERE id = ${paketId}`)).kod, 'YOK');
});

// --- A. Cift harcama / cift iade (gercek PG, paralel) --------------------------------------------------------------------------------
test('QA-A3 cift harcama: ayni randevuya iki ayri paketten 30 paralel kullanildi -> tek basarili, defter net -1, 40P01 yok, iki paketin toplam bakiyesi yalniz 1 duser', async () => {
  const { paketId, ogrenciId } = await paketKur(sql, { bakiye: 5 });
  const p2 = await ikinciPaket(ogrenciId, 5);
  const rv = await randevuKur(sql, ogrenciId);
  const s = await paralel(30, (i) => defter(havuz, i % 2 ? paketId : p2, { tur: 'kullanildi', adet: -1, randevu: rv.randevuId }));
  assert.equal(s.ok, 1, JSON.stringify(s.kodlar));
  assert.ok(!s.kodlar['40P01'] && !s.kodlar['40001'], JSON.stringify(s.kodlar));
  assert.equal(await netRandevu(rv.randevuId), -1);
  assert.equal((await bakiye(sql, paketId)) + (await bakiye(sql, p2)), 9);
});

test('QA-A4 cift iade: harcanmis randevuya 30 paralel iade (tek iptal olayi: 0015 N4 randevu basina tek) -> tek basarili, net 0, bakiye tam +1, 40P01 yok', async () => {
  const { paketId, ogrenciId } = await paketKur(sql, { bakiye: 5 });
  const rv = await randevuKur(sql, ogrenciId);
  await defter(sql, paketId, { tur: 'kullanildi', adet: -1, randevu: rv.randevuId });
  const olay = await iptalKur(sql, rv);
  const s = await paralel(30, () => defter(havuz, paketId, { tur: 'iade', adet: 1, randevu: rv.randevuId, iptal: olay }));
  assert.equal(s.ok, 1, JSON.stringify(s.kodlar));
  assert.ok(!s.kodlar['40P01'] && !s.kodlar['40001'], JSON.stringify(s.kodlar));
  assert.equal(await netRandevu(rv.randevuId), 0);
  assert.equal(await bakiye(sql, paketId), 5);
});

test('QA-A5 iade ile telafi yarisi: ayni randevuya paralel iade + telafi -> toplam donus tek (donus_uq), net 0, ucretsiz cift hak yok', async () => {
  const { paketId, ogrenciId } = await paketKur(sql, { bakiye: 4 });
  const rv = await randevuKur(sql, ogrenciId);
  await defter(sql, paketId, { tur: 'kullanildi', adet: -1, randevu: rv.randevuId });
  const i1 = await iptalKur(sql, rv, 'akademi'); const i2 = i1; // randevu basina tek iptal olayi (0015 N4); (iptal_id, tur) farkli turlerde ikisi de denenir, donus_uq tekini birakir
  const [{ id: tanim }] = await sql`SELECT id FROM paket.paket_tanimi WHERE kod = 'TELAFI_BIREYSEL'`;
  const [tp] = await sql`INSERT INTO paket.ogrenci_paketi (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, net_tutar_kurus, baslangic_at, bitis_at, ders_turu, brans_id, kaynak_randevu_id)
    VALUES (${ogrenciId}, ${tanim}, 1, 0, now(), now() + interval '60 days', 'bireysel', ${rv.bransId}, ${rv.randevuId}) RETURNING id`;
  const s = await paralel(2, (i) => i === 0
    ? defter(havuz, paketId, { tur: 'iade', adet: 1, randevu: rv.randevuId, iptal: i1 })
    : defter(havuz, tp.id, { tur: 'telafi', adet: 1, neden: 'akademi iptali', randevu: rv.randevuId, iptal: i2 }));
  assert.equal(s.ok, 1, JSON.stringify(s.kodlar));
  assert.equal(await netRandevu(rv.randevuId), 0);
  assert.equal((await bakiye(sql, paketId)) + (await bakiye(sql, tp.id)), 4);
});

test('QA-A6 baskasinin paketi: iade, telafi ve kullanildi satirlari baska ogrencinin randevusuna yazilamaz (hak_defteri_randevu_ogrenci)', async () => {
  const a = await paketKur(sql, { bakiye: 3 }); const b = await paketKur(sql, { bakiye: 3 });
  const rvB = await randevuKur(sql, b.ogrenciId);
  await defter(sql, b.paketId, { tur: 'kullanildi', adet: -1, randevu: rvB.randevuId });
  const iptalB = await iptalKur(sql, rvB);
  for (const o of [
    { tur: 'kullanildi', adet: -1, randevu: rvB.randevuId },
    { tur: 'iade', adet: 1, randevu: rvB.randevuId, iptal: iptalB },
    { tur: 'telafi', adet: 1, neden: 'x', randevu: rvB.randevuId, iptal: iptalB },
  ]) assert.deepEqual(await hata(() => defter(sql, a.paketId, o)), { kod: '23514', kisit: 'hak_defteri_randevu_ogrenci' }, o.tur);
  assert.equal(await bakiye(sql, a.paketId), 3);
});

// --- A. Savunma derinligi bosluklari (0015 ile kapandi) --------------------------------------------------------------------------------
test('QA-B1 iade yalniz harcamanin yapildigi pakete donmeli (ayni ogrencinin baska paketine iade DB reddetmeli)', async () => {
  const { paketId, ogrenciId } = await paketKur(sql, { bakiye: 3 });
  const p2 = await ikinciPaket(ogrenciId, 1);
  const rv = await randevuKur(sql, ogrenciId);
  await defter(sql, paketId, { tur: 'kullanildi', adet: -1, randevu: rv.randevuId });
  const olay = await iptalKur(sql, rv);
  assert.notEqual((await hata(() => defter(sql, p2, { tur: 'iade', adet: 1, randevu: rv.randevuId, iptal: olay }))).kod, 'YOK');
});

test('QA-B2 randevulu iade/telafi satiri iptal_id ister (iptal olayi olmadan hak geri verilemez)', async () => {
  const { paketId, ogrenciId } = await paketKur(sql, { bakiye: 3 });
  const rv = await randevuKur(sql, ogrenciId);
  await defter(sql, paketId, { tur: 'kullanildi', adet: -1, randevu: rv.randevuId });
  assert.notEqual((await hata(() => defter(sql, paketId, { tur: 'iade', adet: 1, neden: 'iade', randevu: rv.randevuId }))).kod, 'YOK');
});

test('QA-B3 telafi satiri randevusuz yazilamaz (randevu_id + iptal_id zorunlu; kapi maddesi 12/telafi)', async () => {
  const { paketId } = await paketKur(sql, { bakiye: 1 });
  assert.notEqual((await hata(() => defter(sql, paketId, { tur: 'telafi', adet: 1, neden: 'elle' }))).kod, 'YOK');
});

test('QA-B4 randevu basina tek telafi paketi: ayni kaynak_randevu_id ikinci kez eklenemez (kapi: kaynak_randevu_id tekil)', async () => {
  const { ogrenciId } = await paketKur(sql, { bakiye: 1 });
  const rv = await randevuKur(sql, ogrenciId);
  const [{ id: tanim }] = await sql`SELECT id FROM paket.paket_tanimi WHERE kod = 'TELAFI_BIREYSEL'`;
  const ekle = () => sql`INSERT INTO paket.ogrenci_paketi (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, net_tutar_kurus, baslangic_at, bitis_at, ders_turu, brans_id, kaynak_randevu_id)
    VALUES (${ogrenciId}, ${tanim}, 1, 0, now(), now() + interval '60 days', 'bireysel', ${rv.bransId}, ${rv.randevuId})`;
  assert.equal((await hata(ekle)).kod, 'YOK');
  assert.notEqual((await hata(ekle)).kod, 'YOK');
});

test('QA-B5 telafi paketi yalniz kaynak randevunun ogrencisine ait olabilir', async () => {
  const a = await paketKur(sql, { bakiye: 1 }); const b = await paketKur(sql, { bakiye: 1 });
  const rvB = await randevuKur(sql, b.ogrenciId);
  const [{ id: tanim }] = await sql`SELECT id FROM paket.paket_tanimi WHERE kod = 'TELAFI_BIREYSEL'`;
  assert.notEqual((await hata(() => sql`INSERT INTO paket.ogrenci_paketi (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, net_tutar_kurus, baslangic_at, bitis_at, ders_turu, brans_id, kaynak_randevu_id)
    VALUES (${a.ogrenciId}, ${tanim}, 1, 0, now(), now() + interval '60 days', 'bireysel', ${rvB.bransId}, ${rvB.randevuId})`)).kod, 'YOK');
});

test('QA-B6 iptal edilmis randevu geri canlandirilamaz (iptal -> onaylandi UPDATE reddedilmeli; hak donmus, yer yeniden tutulamaz)', async () => {
  const { paketId, ogrenciId } = await paketKur(sql, { bakiye: 2 });
  const rv = await randevuKur(sql, ogrenciId);
  await defter(sql, paketId, { tur: 'kullanildi', adet: -1, randevu: rv.randevuId });
  const olay = await iptalKur(sql, rv);
  await sql`UPDATE ders.randevu SET durum = 'iptal', iptal_at = now() WHERE id = ${rv.randevuId}`;
  await defter(sql, paketId, { tur: 'iade', adet: 1, neden: 'ogrenci_iptali', randevu: rv.randevuId, iptal: olay });
  assert.notEqual((await hata(() => sql`UPDATE ders.randevu SET durum = 'onaylandi' WHERE id = ${rv.randevuId}`)).kod, 'YOK');
});

test('QA-B7 hak_defteri: acilis/duzeltme/fark/aktarim_giris/verildi ile uygulama rolu hak uretemez (Faz 1 kapisi: yalniz sahip/tohum)', async () => {
  const { paketId } = await paketKur(sql);
  for (const tur of ['acilis', 'duzeltme', 'fark', 'aktarim_giris']) {
    const k = await hata(() => sql`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, neden) VALUES (${paketId}, ${tur}, 5, 'qa')`);
    assert.notEqual(k.kod, 'YOK', tur);
  }
});

// --- B. DEFINER tetikleyici islevleri -------------------------------------------------------------------------------------------------
test('QA-C1 ders semasindaki SECURITY DEFINER islevleri: yalniz TRIGGER, sabit search_path (pg_catalog, pg_temp; public yok), sahip superuser/BYPASSRLS degil, dogrudan cagrilamaz', async () => {
  const f = await mig`
    SELECT p.proname, p.prosecdef, p.proconfig, pg_get_function_arguments(p.oid) AS args, format_type(p.prorettype, NULL) AS ret, r.rolsuper, r.rolbypassrls, r.rolname
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace JOIN pg_roles r ON r.oid = p.proowner
    WHERE n.nspname IN ('ders', 'paket', 'sistem', 'kisi', 'kimlik') AND p.prosecdef ORDER BY 1`;
  assert.ok(f.length >= 6, 'ders semasinda en az 6 DEFINER tetikleyici bekleniyor');
  // 0031 baglanti_alindi: sahiplik ve pencereyi kendi icinde denetler (acilis-eksikleri-pg.test.ts).
  // 0019 RLS yardimcilari: bilincli, adlari sabit DEFINER islevler (trigger degil). Her biri sabit search_path, superuser olmayan sahip, PUBLIC'e kapali olmali.
  const RLS_YARDIMCILARI = new Set(['rls_izinli', 'rls_ogrenci_kendisi', 'rls_veli_baglisi', 'rls_oturum_ogretmeni', 'rls_randevu_oku', 'rls_randevu_yaz', 'rls_randevu_id_oku', 'rls_yoklama_yaz', 'rls_iptal_yaz', 'yer_tutan_sayisi',
    'baglanti_alindi',
    // 0032 veli yetkisi, 0033 ders kaydi ve kayit izni (veli-kvkk-kayit-pg.test.ts)
    'rls_veli_randevu', 'rls_veli_odeme', 'kayit_izni_eksik', 'kayit_durumu', 'ders_kaydi_yaz', 'ders_kaydi_kaldir', 'ders_kaydi_ac', 'ders_kaydi_bitisi', 'kayit_alinabilir', 'ders_kayitlarini_temizle',
    'yasal_metin_surumu', 'kayit_izni_verebilir', 'metin_onayla', 'kayit_izni_gecerli',
    // 0034 odev, 0035 bekleme listesi (tamamlama-pg.test.ts)
    'odev_yaz', 'odev_kaldir', 'odev_oku', 'odev_yapanlar', 'ogrenci_odevleri', 'odev_isaretle', 'bekleme_gir', 'bekleme_cik', 'beklenen_dersler', 'bekleyenler',
    // 0039 aranacaklar ve paket istegi (aranacaklar-pg.test.ts)
    'aranacaklar', 'arama_isaretle', 'istek_acik', 'istek_gonder', 'istekler', 'istek_kapat']);
  for (const x of f) {
    // 0021 (kararlar/04 madde 41): paket semasindaki iki DEFINER islev (odeme_onayla/odeme_reddet) trigger degildir; ozellikleri tests/pg/01_yetki allowlist'i
    // ve apps/api/test/paket-pg.test.ts (sabit search_path, PUBLIC'e kapali, sahip superuser/BYPASSRLS degil) tarafindan ayrica sinanir.
    if (['odeme_onayla', 'odeme_reddet', 'yer_tutma_sureleri_kapat', 'yer_tutma_odemesi', 'iade_talep_et', 'iade_karar_ver', 'iade_tamamla', 'hak_duzeltme_talep_et', 'hak_duzeltme_karar_ver', 'ice_aktar_paket', 'ice_aktarim_iptal',
      'sure_sonu_isle', 'kart_finansa_bildir', 'kart_belirsizleri_bildir', 'kart_mutabakat_adaylari', 'kart_odeme_baslat', 'kart_odeme_bul', 'kart_odeme_sonuclandir', 'kart_odeme_token_yaz', 'odeme_onay_uygula'].includes(x.proname)) {
      // 0023: ders semasindaki iki trigger olmayan DEFINER islev (supurucu, odeme kimligi); ozellikleri apps/api/test/yer-tutma-pg.test.ts sinar.
      assert.equal(['uuid', 'void', 'integer', 'text', 'record'].includes(x.ret), true, `${x.proname} donus tipi`);
    } else if (RLS_YARDIMCILARI.has(x.proname)) {
      const [p] = await mig`SELECT has_function_privilege('public', p.oid, 'EXECUTE') AS acik FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname IN ('ders', 'kimlik', 'kisi', 'paket') AND p.proname = ${x.proname}`;
      assert.equal(p.acik, false, `${x.proname} PUBLIC'e acik`);
    } else {
    assert.equal(x.ret, 'trigger', `${x.proname} trigger donmeli`);
    assert.equal(x.args, '', `${x.proname} argumansiz olmali`);
    }
    const cfg = (x.proconfig ?? []).find((c) => c.startsWith('search_path='));
    assert.ok(cfg, `${x.proname}: search_path sabit degil`);
    assert.ok(/search_path=pg_catalog, pg_temp$/.test(cfg) && !/public|"\$user"/.test(cfg), `${x.proname}: ${cfg}`);
    assert.equal(x.rolsuper, false, `${x.proname}: sahip superuser`);
    assert.equal(x.rolbypassrls, false, `${x.proname}: sahip BYPASSRLS (0015 RLS'i delebilir)`);
  }
  for (const ad of ['ders.randevu_aralik_kopyala', 'ders.randevu_kontenjan_denetle', 'ders.oturum_randevu_saat_esitle', 'ders.oturum_max_alti_denetle', 'ders.oturum_tamamlama_denetle', 'ders.yoklama_surum_ata']) {
    const k = await hata(() => sql.unsafe(`SELECT ${ad}()`));
    assert.notEqual(k.kod, 'YOK', ad);
  }
});

test('QA-C2 hak_defteri_randevu_bagla SECURITY INVOKER (paket semasinda DEFINER yok) ve sabit search_path; trigger sirasi: randevu_bag bakiye_kontrolden once', async () => {
  const [f] = await mig`SELECT prosecdef, proconfig FROM pg_proc WHERE proname = 'hak_defteri_randevu_bagla'`;
  assert.equal(f.prosecdef, false);
  assert.ok((f.proconfig ?? []).some((c) => /search_path=pg_catalog, pg_temp/.test(c)));
  const t = await mig`SELECT tgname FROM pg_trigger WHERE tgrelid = 'paket.hak_defteri'::regclass AND NOT tgisinternal AND (tgtype & 4) = 4 AND (tgtype & 2) = 2 ORDER BY tgname`;
  const adlar = t.map((x) => x.tgname);
  assert.ok(adlar.indexOf('hak_defteri_a_randevu_bag') >= 0 && adlar.indexOf('hak_defteri_a_randevu_bag') < adlar.findIndex((a) => /bakiye/.test(a)), adlar.join(','));
});

test('QA-C3 yetki yukseltme denemesi: akademi_app, DEFINER tetikleyiciyle yazamadigi kolonu yazamaz (randevu.zaman_araligi/oturum_id/ogrenci_id UPDATE, oturum DELETE, search_path degistirip sahte islev)', async () => {
  const { ogrenciId } = await paketKur(sql);
  const rv = await randevuKur(sql, ogrenciId);
  assert.equal((await hata(() => sql`UPDATE ders.randevu SET zaman_araligi = 'empty'::tstzrange WHERE id = ${rv.randevuId}`)).kod, '42501');
  assert.equal((await hata(() => sql`UPDATE ders.randevu SET ogrenci_id = ogrenci_id WHERE id = ${rv.randevuId}`)).kod, '42501');
  assert.equal((await hata(() => sql`UPDATE ders.randevu SET oturum_id = oturum_id WHERE id = ${rv.randevuId}`)).kod, '42501');
  assert.equal((await hata(() => sql`DELETE FROM ders.randevu WHERE id = ${rv.randevuId}`)).kod, '42501');
  // pg_temp'te nesne olusturma yolu da kapali (DEFINER islevleri sabit search_path kullanir; ek olarak CREATE TEMP yetkisi yok)
  assert.equal((await hata(() => sql`CREATE TEMP TABLE randevu_sahte (id int)`)).kod, '42501');
  assert.equal((await hata(() => sql`CREATE FUNCTION public.sahte() RETURNS int LANGUAGE sql AS 'SELECT 1'`)).kod, '42501');
});
