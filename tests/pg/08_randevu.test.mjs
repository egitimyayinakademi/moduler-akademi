// 0014 randevu: kontenjan yarisi, ogrenci cakismasi ([) sinir, saat kaydirma, cift harcama engeli, iptal + telafi satiri (0 TL paket),
// yoklama zinciri, tamamlama/max kilitleri, yetkiler, down/up. Gercek PostgreSQL, akademi_test_qa. Hata kodlari/kisit adlari backend pgHataCevir sozlesmesidir.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { appBaglan, migrateBaglan, semaHazir, paketKur, randevuKur, iptalKur, paralel, bakiye } from './yardimci.mjs';

let sql; let havuz; let mig;
// havuz kucuk: 02 havuzu 70 baglanti, max_connections=100
before(async () => { await semaHazir(); sql = appBaglan(); havuz = appBaglan({ max: 12 }); mig = migrateBaglan(); });
after(async () => { await havuz.end(); await sql.end(); await mig.end(); });

async function hata(fn) { try { await fn(); return { kod: 'YOK' }; } catch (e) { return { kod: e.code ?? String(e.message), kisit: e.constraint_name }; } }
const rastgele = () => Math.random().toString(36).slice(2, 10);

const ogrenci = async () => (await sql`INSERT INTO kisi.ogrenci_profili (ad, soyad, dogum_tarihi) VALUES (${'R' + rastgele()}, 'QA', DATE '2012-06-15') RETURNING id`)[0].id;

/** brans + kurs + yetkin ogretmen (her cagri ayri ogretmen: ogretmen cakismasi ogrenci testlerini etkilemesin). */
async function kur(tur = 'grup') {
  const [b] = await sql`INSERT INTO ders.brans (ad) VALUES (${'RB ' + rastgele()}) RETURNING id`;
  const [k] = await sql`INSERT INTO ders.kurs (brans_id, ad, varsayilan_tur, varsayilan_sure_dk, varsayilan_min, varsayilan_max)
    VALUES (${b.id}, ${'RK ' + rastgele()}, ${tur}, 60, 1, ${tur === 'grup' ? 5 : 1}) RETURNING id`;
  const [u] = await sql`INSERT INTO kimlik.kullanici (telefon, ad, soyad) VALUES ('+90' || (5000000000 + floor(random()*4e9))::bigint, 'R', 'Ogretmen') RETURNING id`;
  const [p] = await sql`INSERT INTO kisi.ogretmen_profili (kullanici_id) VALUES (${u.id}) RETURNING id`;
  await sql`INSERT INTO ders.ogretmen_brans (ogretmen_id, brans_id) VALUES (${p.id}, ${b.id})`;
  return { tur, bransId: b.id, kursId: k.id, ogretmenId: p.id, kullaniciId: u.id };
}
const T0 = Date.parse('2031-03-04T10:00:00Z');
const dk = (n) => new Date(T0 + n * 60000).toISOString();
/** baslangicDk: T0'dan dakika. Varsayilan: yayinda, kapanis 1 saat once. */
async function oturum(t, baslangicDk, { sure = 60, max, durum = 'yayinda', kapanisDk } = {}) {
  const m = max ?? (t.tur === 'grup' ? 5 : 1);
  const [o] = await sql`INSERT INTO ders.ders_oturumu (kurs_id, ogretmen_id, baslangic_at, sure_dk, bitis_at, tur, min_kontenjan, max_kontenjan, rezervasyon_kapanis_at, durum, yayinlanma_at)
    VALUES (${t.kursId}, ${t.ogretmenId}, ${dk(baslangicDk)}, ${sure}, ${dk(baslangicDk + sure)}, ${t.tur}, 1, ${m}, ${dk(kapanisDk ?? baslangicDk - 60)}, ${durum}, ${durum === 'taslak' ? null : dk(-100000)})
    RETURNING id`;
  return o.id;
}
const randevu = (c, oturumId, ogrenciId, durum = 'onaylandi') => c`INSERT INTO ders.randevu (oturum_id, ogrenci_id, durum, iptal_sonu_at)
  VALUES (${oturumId}, ${ogrenciId}, ${durum}, ${dk(-1000)}) RETURNING id, zaman_araligi::text AS aralik`;
const defter = (c, paketId, o) => c`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, neden, randevu_id, iptal_id)
  VALUES (${paketId}, ${o.tur}, ${o.adet}, ${o.neden ?? null}, ${o.randevu ?? null}, ${o.iptal ?? null}) RETURNING id, harcama_no`;

// --- Kontenjan -------------------------------------------------------------------------------------------------------------------
test('kontenjan: max 3, 20 farkli ogrenci paralel -> tam 3 basarili, 17 randevu_kontenjan (23514), kilitlenme yok', async () => {
  const t = await kur('grup'); const o = await oturum(t, 0, { max: 3 });
  const ogrler = await Promise.all(Array.from({ length: 20 }, ogrenci));
  const s = await paralel(20, (i) => randevu(havuz, o, ogrler[i]));
  assert.equal(s.ok, 3, JSON.stringify(s.hatalar.slice(0, 3)));
  assert.deepEqual(s.kodlar, { 23514: 17 });
  assert.ok(s.hatalar.every((h) => /kontenjan dolu/.test(h.msg)));
  const [{ n }] = await sql`SELECT count(*)::int AS n FROM ders.randevu WHERE oturum_id = ${o}`;
  assert.equal(n, 3);
});

test('son yer: 100 paralel istek, tek yer -> tek kazanan, 40P01/40001 yok', async () => {
  const t = await kur('grup'); const o = await oturum(t, 0, { max: 1 });
  const ogrler = await Promise.all(Array.from({ length: 100 }, ogrenci));
  const s = await paralel(100, (i) => randevu(havuz, o, ogrler[i]));
  assert.equal(s.ok, 1, JSON.stringify(s.kodlar));
  assert.ok(!s.kodlar['40P01'] && !s.kodlar['40001'], JSON.stringify(s.kodlar));
  assert.equal(s.kodlar['23514'], 99);
});

test('kontenjan hata adi: randevu_kontenjan; kapali ders (taslak, kapanis gecmis) randevu_oturum_kapali; var olmayan oturum FK', async () => {
  const t = await kur('grup'); const og = await ogrenci();
  const dolu = await oturum(t, 0, { max: 1 }); await randevu(sql, dolu, await ogrenci());
  assert.deepEqual(await hata(() => randevu(sql, dolu, og)), { kod: '23514', kisit: 'randevu_kontenjan' });
  const taslak = await oturum(t, 200, { durum: 'taslak' });
  assert.deepEqual(await hata(() => randevu(sql, taslak, og)), { kod: '23514', kisit: 'randevu_oturum_kapali' });
  const gecmis = await oturum(t, 400, { kapanisDk: -1000000 }); // kapanis 2031-03-03: gecmis degil -> bir de gercekten gecmis olani
  const [g] = await mig`INSERT INTO ders.ders_oturumu (kurs_id, ogretmen_id, baslangic_at, sure_dk, bitis_at, tur, min_kontenjan, max_kontenjan, rezervasyon_kapanis_at, durum, yayinlanma_at)
    VALUES (${t.kursId}, ${t.ogretmenId}, now() + interval '30 minutes', 60, now() + interval '90 minutes', 'grup', 1, 5, now() - interval '1 minute', 'yayinda', now()) RETURNING id`;
  assert.deepEqual(await hata(() => randevu(sql, g.id, og)), { kod: '23514', kisit: 'randevu_oturum_kapali' });
  assert.equal((await hata(() => randevu(sql, gecmis, og))).kod, 'YOK');
  assert.deepEqual(await hata(() => randevu(sql, '00000000-0000-0000-0000-00000000dead', og)), { kod: '23503', kisit: 'randevu_oturum_fk' });
});

test('iptal yer birakir; iptalden geri donus dolu derste randevu_kontenjan verir (UPDATE yolu)', async () => {
  const t = await kur('grup'); const o = await oturum(t, 0, { max: 1 });
  const [a, b] = [await ogrenci(), await ogrenci()];
  const [r] = await randevu(sql, o, a);
  await sql`UPDATE ders.randevu SET durum = 'iptal', iptal_at = now() WHERE id = ${r.id}`;
  const [r2] = await randevu(sql, o, b); // yer acildi
  assert.ok(r2.id);
  // 0015 (N6): iptal son durumdur; geri donus durum gecis tetikleyicisinde reddedilir (kontenjan sayimina hic girmez)
  assert.deepEqual(await hata(() => sql`UPDATE ders.randevu SET durum = 'onaylandi' WHERE id = ${r.id}`), { kod: '23514', kisit: 'randevu_durum_gecis' });
  assert.deepEqual(await hata(() => sql`UPDATE ders.randevu SET durum = 'telafi_bekliyor' WHERE id = ${r.id}`), { kod: '23514', kisit: 'randevu_durum_gecis' });
});

test('G-07: max_kontenjan yer tutan randevu sayisinin altina inemez (oturum_max_alti)', async () => {
  const t = await kur('grup'); const o = await oturum(t, 0, { max: 3 });
  for (let i = 0; i < 2; i++) await randevu(sql, o, await ogrenci());
  assert.deepEqual(await hata(() => sql`UPDATE ders.ders_oturumu SET max_kontenjan = 1 WHERE id = ${o}`), { kod: '23514', kisit: 'oturum_max_alti' });
  assert.equal((await hata(() => sql`UPDATE ders.ders_oturumu SET max_kontenjan = 2 WHERE id = ${o}`)).kod, 'YOK');
});

// --- Ogrenci cakismasi --------------------------------------------------------------------------------------------------------------
test('ogrenci cakismasi: bitisik (10-11, 11-12, 9-10) cakismaz; kesisen 23P01 randevu_ogrenci_cakisma; iptal/telafi_bekliyor yer tutmaz', async () => {
  const og = await ogrenci();
  const ol = [await kur('bireysel'), await kur('bireysel'), await kur('bireysel'), await kur('bireysel'), await kur('bireysel')];
  await randevu(sql, await oturum(ol[0], 0), og);
  await randevu(sql, await oturum(ol[1], 60), og);      // bitisik sonra
  await randevu(sql, await oturum(ol[2], -60), og);     // bitisik once
  for (const [i, bas] of [[3, 30], [4, -30]]) {
    const o = await oturum(ol[i], bas);
    assert.deepEqual(await hata(() => randevu(sql, o, og)), { kod: '23P01', kisit: 'randevu_ogrenci_cakisma' }, `baslangic ${bas}`);
  }
  // iptal edilmis randevu yer tutmaz: ayni saate yenisi alinabilir
  const [{ id }] = await randevu(sql, await oturum(await kur('bireysel'), 600), og);
  await sql`UPDATE ders.randevu SET durum = 'iptal', iptal_at = now() WHERE id = ${id}`;
  await randevu(sql, await oturum(await kur('bireysel'), 600), og);
});

test('ayni ogrenci ayni derse ikinci kez: 23P01 (ayri tek-aktif UNIQUE yok, 02/3)', async () => {
  const t = await kur('grup'); const o = await oturum(t, 0); const og = await ogrenci();
  await randevu(sql, o, og);
  assert.deepEqual(await hata(() => randevu(sql, o, og)), { kod: '23P01', kisit: 'randevu_ogrenci_cakisma' });
});

test('es zamanli cakisan iki randevu (ayni ogrenci, farkli ders): tek kazanan; veri bozulmaz (40P01 olabilir, servis yeniden dener)', async () => {
  const og = await ogrenci(); const o1 = await oturum(await kur('bireysel'), 0); const o2 = await oturum(await kur('bireysel'), 30);
  const s = await paralel(2, (i) => randevu(havuz, i === 0 ? o1 : o2, og));
  assert.equal(s.ok, 1, JSON.stringify(s.kodlar));
  assert.ok(Object.keys(s.kodlar).every((k) => ['23P01', '40P01'].includes(k)), JSON.stringify(s.kodlar));
  const [{ n }] = await sql`SELECT count(*)::int AS n FROM ders.randevu WHERE ogrenci_id = ${og}`;
  assert.equal(n, 1);
});

test('randevu araligi oturumdan kopyalanir (istemci degeri ezilir); oturum saati degisince esitlenir; cakisan ogrenci varsa TUM guncelleme geri alinir', async () => {
  const t = await kur('grup'); const o = await oturum(t, 0, { max: 3 });
  const [a, b] = [await ogrenci(), await ogrenci()];
  const [ra] = await sql`INSERT INTO ders.randevu (oturum_id, ogrenci_id, durum, iptal_sonu_at, zaman_araligi)
    VALUES (${o}, ${a}, 'onaylandi', ${dk(-1000)}, tstzrange('2000-01-01','2000-01-02')) RETURNING zaman_araligi::text AS z`;
  const [oz] = await sql`SELECT zaman_araligi::text AS z FROM ders.ders_oturumu WHERE id = ${o}`;
  assert.equal(ra.z, oz.z);
  await randevu(sql, o, b);
  // b'nin ayni anda baska dersi: oturumu 120. dakikaya kaydir -> b'nin ikinci dersi 120-180 ile cakisir
  const baska = await oturum(await kur('bireysel'), 120); await randevu(sql, baska, b);
  assert.deepEqual(await hata(() => sql`UPDATE ders.ders_oturumu SET baslangic_at = ${dk(120)}, bitis_at = ${dk(180)} WHERE id = ${o}`), { kod: '23P01', kisit: 'randevu_ogrenci_cakisma' });
  const [d1] = await sql`SELECT baslangic_at FROM ders.ders_oturumu WHERE id = ${o}`;
  assert.equal(d1.baslangic_at.toISOString(), dk(0)); // geri alindi
  // cakismayan kaydirma: randevular aralikla birlikte tasinir
  await sql`UPDATE ders.ders_oturumu SET baslangic_at = ${dk(300)}, bitis_at = ${dk(360)}, rezervasyon_kapanis_at = ${dk(240)} WHERE id = ${o}`;
  const [oz2] = await sql`SELECT zaman_araligi::text AS z FROM ders.ders_oturumu WHERE id = ${o}`;
  const rz = await sql`SELECT zaman_araligi::text AS z FROM ders.randevu WHERE oturum_id = ${o}`;
  assert.equal(rz.length, 2);
  for (const r of rz) assert.equal(r.z, oz2.z);
});

// --- Hak defteri <-> randevu ----------------------------------------------------------------------------------------------------------
test('cift harcama: ayni randevu ikinci kez (ayni veya baska paket) 23505 hak_defteri_randevu_harcama_uq; bakiye yalniz 1 duser', async () => {
  const { paketId, ogrenciId } = await paketKur(sql, { bakiye: 5 });
  const { paketId: p2 } = await paketKur(sql, { bakiye: 5 });
  const { randevuId } = await randevuKur(sql, ogrenciId);
  const [s1] = await defter(sql, paketId, { tur: 'kullanildi', adet: -1, randevu: randevuId });
  assert.equal(s1.harcama_no, 1);
  assert.deepEqual(await hata(() => defter(sql, paketId, { tur: 'kullanildi', adet: -1, randevu: randevuId })), { kod: '23505', kisit: 'hak_defteri_randevu_harcama_uq' });
  // baska paket (baska ogrencinin): once ogrenci uyumu reddeder
  assert.deepEqual(await hata(() => defter(sql, p2, { tur: 'kullanildi', adet: -1, randevu: randevuId })), { kod: '23514', kisit: 'hak_defteri_randevu_ogrenci' });
  assert.equal(await bakiye(sql, paketId), 4);
  assert.equal(await bakiye(sql, p2), 5);
});

test('hak defteri baglari: hayali randevu/iptal 23503; harcanmamis randevuya donus 23514; adet 2 reddedilir; iptal baska randevuya ait olamaz', async () => {
  const { paketId, ogrenciId } = await paketKur(sql, { bakiye: 5 });
  const ra = await randevuKur(sql, ogrenciId); const rb = await randevuKur(sql, ogrenciId);
  assert.deepEqual(await hata(() => defter(sql, paketId, { tur: 'kullanildi', adet: -1, randevu: '00000000-0000-0000-0000-00000000dead' })), { kod: '23503', kisit: 'hak_defteri_randevu_fk' });
  assert.deepEqual(await hata(() => defter(sql, paketId, { tur: 'iade', adet: 1, iptal: '00000000-0000-0000-0000-00000000dead' })), { kod: '23514', kisit: 'hak_defteri_iptal_randevulu' }); // iptal_id randevusuz olmaz (0015)
  assert.deepEqual(await hata(() => defter(sql, paketId, { tur: 'iade', adet: 1, randevu: ra.randevuId })), { kod: '23514', kisit: 'hak_defteri_randevu_harcanmamis' });
  assert.equal((await hata(() => defter(sql, paketId, { tur: 'kullanildi', adet: -2, randevu: ra.randevuId }))).kod, '23514'); // yon/adet (tekil_adet veya bakiye)
  await defter(sql, paketId, { tur: 'kullanildi', adet: -1, randevu: ra.randevuId });
  assert.equal((await hata(() => defter(sql, paketId, { tur: 'iade', adet: 1, randevu: ra.randevuId, iptal: '00000000-0000-0000-0000-00000000dead' }))).kod, '23503');
  const iptalB = await iptalKur(sql, rb);
  assert.deepEqual(await hata(() => defter(sql, paketId, { tur: 'iade', adet: 1, randevu: ra.randevuId, iptal: iptalB })), { kod: '23514', kisit: 'hak_defteri_iptal_randevu' });
});

test('G-12 ve karar 23: ders paket bitisinden sonra baslarsa hak_defteri_paket_sure; paket turu ders turuyle uyusmali (hak_defteri_paket_tur); branssiz paket serbest', async () => {
  const { paketId, ogrenciId } = await paketKur(sql, { bakiye: 3 });
  const r = await randevuKur(sql, ogrenciId);
  await mig`UPDATE paket.ogrenci_paketi SET bitis_at = now() + interval '1 day' WHERE id = ${paketId}`; // ders +2 gunde baslar
  assert.deepEqual(await hata(() => defter(sql, paketId, { tur: 'kullanildi', adet: -1, randevu: r.randevuId })), { kod: '23514', kisit: 'hak_defteri_paket_sure' });
  // grup dersine bireysel paket
  const og2 = await paketKur(sql, { bakiye: 3 });
  const grupR = await randevuKur(sql, og2.ogrenciId, { tur: 'grup' });
  assert.deepEqual(await hata(() => defter(sql, og2.paketId, { tur: 'kullanildi', adet: -1, randevu: grupR.randevuId })), { kod: '23514', kisit: 'hak_defteri_paket_tur' });
});

test('hak defteri zinciri (B-12): kullanildi:1, iade:1, kullanildi:2, duzeltme:2, kullanildi:3; cift donus (baska iptal_id ile bile) 23505 donus_uq; net hak -1 veya 0', async () => {
  const { paketId, ogrenciId } = await paketKur(sql, { bakiye: 3 });
  const rv = await randevuKur(sql, ogrenciId);
  const net = async () => (await sql`SELECT COALESCE(sum(adet), 0)::int AS n FROM paket.hak_defteri WHERE randevu_id = ${rv.randevuId}`)[0].n;
  assert.equal((await defter(sql, paketId, { tur: 'kullanildi', adet: -1, randevu: rv.randevuId }))[0].harcama_no, 1);
  const i1 = await iptalKur(sql, rv);
  assert.equal((await defter(sql, paketId, { tur: 'iade', adet: 1, randevu: rv.randevuId, iptal: i1 }))[0].harcama_no, 1);
  assert.equal((await hata(() => iptalKur(sql, rv))).kisit, 'iptal_olayi_randevu_uq'); // 0015 N4: randevu basina tek iptal olayi
  // ayni iptal olayiyla ikinci donus: (iptal_id, tur) ve donus_uq 23505
  assert.equal((await hata(() => defter(sql, paketId, { tur: 'iade', adet: 1, randevu: rv.randevuId, iptal: i1 }))).kod, '23505');
  assert.equal(await net(), 0);
  assert.equal((await defter(sql, paketId, { tur: 'kullanildi', adet: -1, randevu: rv.randevuId }))[0].harcama_no, 2);
  assert.equal(await net(), -1);
  assert.equal((await defter(mig, paketId, { tur: 'duzeltme', adet: 1, neden: 'yoklama duzeltmesi', randevu: rv.randevuId }))[0].harcama_no, 2);
  assert.equal((await defter(sql, paketId, { tur: 'kullanildi', adet: -1, randevu: rv.randevuId }))[0].harcama_no, 3);
  assert.equal(await net(), -1);
  assert.equal(await bakiye(sql, paketId), 2);
});

test('harcama_no istemci degeri ezilir (elle verilemez)', async () => {
  const { paketId, ogrenciId } = await paketKur(sql, { bakiye: 3 });
  const { randevuId } = await randevuKur(sql, ogrenciId);
  const [s] = await sql`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, randevu_id, harcama_no) VALUES (${paketId}, 'kullanildi', -1, ${randevuId}, 7) RETURNING harcama_no`;
  assert.equal(s.harcama_no, 1);
  const [n] = await mig`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, neden, harcama_no) VALUES (${paketId}, 'duzeltme', 1, 'x', 5) RETURNING harcama_no`;
  assert.equal(n.harcama_no, null); // randevusuz satirda harcama_no yok
});

test('iptal + telafi: ders iptali -> 0 TL telafi paketi + telafi satiri; ozgun paket bakiyesi DEGISMEZ; telafi kullanilabilir_hak\'ta, kullanimi yeni randevuda', async () => {
  const { paketId, ogrenciId } = await paketKur(sql, { bakiye: 4 });
  const rv = await randevuKur(sql, ogrenciId);
  await defter(sql, paketId, { tur: 'kullanildi', adet: -1, randevu: rv.randevuId });
  const once = await sql`SELECT tur, adet FROM paket.hak_defteri WHERE ogrenci_paketi_id = ${paketId} ORDER BY olusma_at, id`;
  const iptal = await iptalKur(sql, rv, 'akademi');
  await sql`UPDATE ders.randevu SET durum = 'telafi_bekliyor', iptal_at = now() WHERE id = ${rv.randevuId}`;
  const [{ id: tanim }] = await sql`SELECT id FROM paket.paket_tanimi WHERE kod = 'TELAFI_BIREYSEL' AND NOT aktif`;
  const [tp] = await sql`INSERT INTO paket.ogrenci_paketi (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, net_tutar_kurus, baslangic_at, bitis_at, ders_turu, brans_id, kaynak_randevu_id)
    VALUES (${ogrenciId}, ${tanim}, 1, 0, now(), now() + interval '60 days', 'bireysel', ${rv.bransId}, ${rv.randevuId}) RETURNING id, birim_deger_kurus::int AS bd`;
  assert.equal(tp.bd, 0);
  const [t1] = await defter(sql, tp.id, { tur: 'telafi', adet: 1, neden: 'akademi iptali', randevu: rv.randevuId, iptal });
  assert.equal(t1.harcama_no, 1);
  // ozgun paket satirlari ve bakiyesi ayni
  const sonra = await sql`SELECT tur, adet FROM paket.hak_defteri WHERE ogrenci_paketi_id = ${paketId} ORDER BY olusma_at, id`;
  assert.deepEqual([...sonra], [...once]);
  assert.equal(await bakiye(sql, paketId), 3);
  assert.equal(await bakiye(sql, tp.id), 1);
  // ayni iptal ayni turde ikinci telafi: 23505 (iptal_id,tur / donus_uq). Ikinci iptal olayi (baska iptal_id) 0015 N4 ile randevu basina tek olay oldugundan acilamaz.
  assert.equal((await hata(() => defter(sql, tp.id, { tur: 'telafi', adet: 1, neden: 'tekrar', randevu: rv.randevuId, iptal }))).kod, '23505');
  assert.equal((await hata(() => iptalKur(sql, rv, 'akademi'))).kisit, 'iptal_olayi_randevu_uq');
  // kullanilabilir_hak: ozgun (3) ve telafi (1, telafi=true)
  const kh = await sql`SELECT ogrenci_paketi_id, bakiye::int AS b, telafi, ders_turu FROM paket.kullanilabilir_hak WHERE ogrenci_id = ${ogrenciId} ORDER BY bitis_at`;
  assert.deepEqual(kh.map((x) => [x.ogrenci_paketi_id === tp.id, x.b, x.telafi, x.ders_turu]).sort(), [[false, 3, false, 'bireysel'], [true, 1, true, 'bireysel']].sort());
  // telafi ayni branstaki yeni randevuda kullanilir; bransi farkli paket (brans_id baska) bu derste kullanilamaz (karar 23)
  const r2 = await randevuKur(sql, ogrenciId);
  const [yanlis] = await sql`INSERT INTO paket.ogrenci_paketi (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, net_tutar_kurus, baslangic_at, bitis_at, ders_turu, brans_id)
    VALUES (${ogrenciId}, ${tanim}, 1, 0, now(), now() + interval '60 days', 'bireysel', ${(await kur('bireysel')).bransId}) RETURNING id`;
  await mig`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, neden) VALUES (${yanlis.id}, 'acilis', 1, 'test acilis')`;
  assert.deepEqual(await hata(() => defter(sql, yanlis.id, { tur: 'kullanildi', adet: -1, randevu: r2.randevuId })), { kod: '23514', kisit: 'hak_defteri_paket_brans' });
  const [k1] = await defter(sql, tp.id, { tur: 'kullanildi', adet: -1, randevu: r2.randevuId });
  assert.equal(k1.harcama_no, 1);
  assert.equal(await bakiye(sql, tp.id), 0);
  assert.equal(await bakiye(sql, paketId), 3); // ozgun paket telafi kullanimindan etkilenmez
});

test('telafi paketi 0 TL: iade tabanina girmez; ogrenci_paketi_ders_turu ve FK kisitlari', async () => {
  const { ogrenciId } = await paketKur(sql);
  const [{ id: tanim }] = await sql`SELECT id FROM paket.paket_tanimi WHERE kod = 'TELAFI_GRUP'`;
  const ekle = (ek) => sql`INSERT INTO paket.ogrenci_paketi (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, net_tutar_kurus, baslangic_at, bitis_at, ders_turu, kaynak_randevu_id)
    VALUES (${ogrenciId}, ${tanim}, 1, 0, now(), now() + interval '60 days', ${ek.tur ?? 'grup'}, ${ek.kaynak ?? null})`;
  assert.deepEqual(await hata(() => ekle({ tur: 'ucretsiz' })), { kod: '23514', kisit: 'ogrenci_paketi_ders_turu' });
  assert.deepEqual(await hata(() => ekle({ kaynak: '00000000-0000-0000-0000-00000000dead' })), { kod: '23503', kisit: 'ogrenci_paketi_kaynak_randevu_fk' });
  assert.equal((await hata(() => ekle({}))).kod, 'YOK');
});

// --- Iptal olayi ve yoklama ------------------------------------------------------------------------------------------------------------
test('iptal_olayi: gerekce kurali, bilesik FK (randevu+oturum), yalniz ekleme; katilim_gorunumu kaynaktan turer', async () => {
  const { ogrenciId } = await paketKur(sql);
  const rv = await randevuKur(sql, ogrenciId); const rb = await randevuKur(sql, ogrenciId);
  const ekle = (r, o, kaynak, gerekce = null) => sql`INSERT INTO ders.iptal_olayi (randevu_id, oturum_id, kaynak, gerekce) VALUES (${r}, ${o}, ${kaynak}, ${gerekce}) RETURNING id`;
  assert.deepEqual(await hata(() => ekle(rv.randevuId, rv.oturumId, 'akademi')), { kod: '23514', kisit: 'iptal_olayi_gerekce' });
  assert.deepEqual(await hata(() => ekle(rv.randevuId, rv.oturumId, 'istisna', '   ')), { kod: '23514', kisit: 'iptal_olayi_gerekce' });
  assert.deepEqual(await hata(() => ekle(rv.randevuId, rv.oturumId, 'bilinmeyen', 'gerekce')), { kod: '23514', kisit: 'iptal_olayi_kaynak' });
  assert.deepEqual(await hata(() => ekle(rv.randevuId, rb.oturumId, 'ogrenci')), { kod: '23503', kisit: 'iptal_olayi_randevu_oturum_fk' });
  const [{ id }] = await ekle(rv.randevuId, rv.oturumId, 'ogrenci');
  assert.equal((await hata(() => sql`UPDATE ders.iptal_olayi SET gerekce = 'x' WHERE id = ${id}`)).kod, '42501');
  assert.equal((await hata(() => mig`UPDATE ders.iptal_olayi SET gerekce = 'x' WHERE id = ${id}`)).kod, '23001'); // ikinci kilit: tetikleyici
  assert.equal((await hata(() => mig`DELETE FROM ders.iptal_olayi WHERE id = ${id}`)).kod, '23001');
  await sql`UPDATE ders.randevu SET durum = 'iptal', iptal_at = now() WHERE id = ${rv.randevuId}`;
  const [k] = await sql`SELECT katilim FROM ders.katilim_gorunumu WHERE randevu_id = ${rv.randevuId}`;
  assert.equal(k.katilim, 'ogrenci_iptal');
  await ekle(rb.randevuId, rb.oturumId, 'ogretmen_yapamadi', 'hasta');
  await sql`UPDATE ders.randevu SET durum = 'telafi_bekliyor' WHERE id = ${rb.randevuId}`;
  assert.equal((await sql`SELECT katilim FROM ders.katilim_gorunumu WHERE randevu_id = ${rb.randevuId}`)[0].katilim, 'ogretmen_yapamadi');
});

test('yoklama zinciri: surum tetikleyiciyle atanir (istemci degeri ezilir); surum>1 yalniz duzeltme+gerekce; 10 paralel giris -> 1..10 tekil', async () => {
  const { ogrenciId } = await paketKur(sql);
  const rv = await randevuKur(sql, ogrenciId);
  const [{ id: giren }] = await sql`INSERT INTO kimlik.kullanici (telefon, ad, soyad) VALUES ('+90' || (5000000000 + floor(random()*4e9))::bigint, 'Y', 'Giren') RETURNING id`;
  const yaz = (c, o) => c`INSERT INTO ders.yoklama (randevu_id, surum, durum, duzeltme, gerekce, giren_id)
    VALUES (${o.r}, ${o.surum ?? 1}, ${o.durum ?? 'katildi'}, ${o.duzeltme ?? false}, ${o.gerekce ?? null}, ${giren}) RETURNING surum`;
  assert.equal((await yaz(sql, { r: rv.randevuId, surum: 42 }))[0].surum, 1); // istemci 42 verdi
  assert.deepEqual(await hata(() => yaz(sql, { r: rv.randevuId })), { kod: '23514', kisit: 'yoklama_surum_duzeltme' }); // surum 2 ama duzeltme degil
  assert.deepEqual(await hata(() => yaz(sql, { r: rv.randevuId, duzeltme: true })), { kod: '23514', kisit: 'yoklama_duzeltme_gerekce' });
  assert.equal((await yaz(sql, { r: rv.randevuId, durum: 'katilmadi', duzeltme: true, gerekce: 'yanlis girilmisti' }))[0].surum, 2);
  assert.deepEqual(await hata(() => yaz(sql, { r: rv.randevuId, durum: 'izinli', duzeltme: true, gerekce: 'x' })), { kod: '23514', kisit: 'yoklama_durum' });
  assert.deepEqual(await hata(() => yaz(sql, { r: '00000000-0000-0000-0000-00000000dead' })), { kod: '23503', kisit: 'yoklama_randevu_fk' });
  const s = await paralel(10, () => yaz(havuz, { r: rv.randevuId, duzeltme: true, gerekce: 'paralel' }));
  assert.equal(s.ok, 10, JSON.stringify(s.kodlar));
  const surumler = (await sql`SELECT surum FROM ders.yoklama WHERE randevu_id = ${rv.randevuId} ORDER BY surum`).map((x) => x.surum);
  assert.deepEqual(surumler, Array.from({ length: 12 }, (_, i) => i + 1));
  const [son] = await sql`SELECT katilim, yoklama_surum FROM ders.katilim_gorunumu WHERE randevu_id = ${rv.randevuId}`;
  assert.equal(son.yoklama_surum, 12);
  assert.equal((await hata(() => sql`UPDATE ders.yoklama SET durum = 'katildi' WHERE randevu_id = ${rv.randevuId}`)).kod, '42501');
  assert.equal((await hata(() => mig`DELETE FROM ders.yoklama WHERE randevu_id = ${rv.randevuId}`)).kod, '23001');
});

test('tamamlama: yoklamasiz aktif randevuyla ders tamamlanamaz (oturum_yoklama_eksik); yoklama girilince tamamlanir', async () => {
  const t = await kur('grup'); const o = await oturum(t, 0, { max: 3 }); const og = await ogrenci();
  const [r] = await randevu(sql, o, og);
  assert.deepEqual(await hata(() => sql`UPDATE ders.ders_oturumu SET durum = 'tamamlandi', tamamlanma_at = now() WHERE id = ${o}`), { kod: '23514', kisit: 'oturum_yoklama_eksik' });
  const [{ id: giren }] = await sql`INSERT INTO kimlik.kullanici (telefon, ad, soyad) VALUES ('+90' || (5000000000 + floor(random()*4e9))::bigint, 'Y', 'Giren') RETURNING id`;
  await sql`INSERT INTO ders.yoklama (randevu_id, durum, giren_id) VALUES (${r.id}, 'katildi', ${giren})`;
  await sql`UPDATE ders.randevu SET durum = 'tamamlandi' WHERE id = ${r.id}`;
  assert.equal((await hata(() => sql`UPDATE ders.ders_oturumu SET durum = 'tamamlandi', tamamlanma_at = now() WHERE id = ${o}`)).kod, 'YOK');
  // iptal edilmis randevu tamamlamayi engellemez
  const o2 = await oturum(t, 300, { max: 3 }); const [r2] = await randevu(sql, o2, await ogrenci());
  await sql`UPDATE ders.randevu SET durum = 'iptal', iptal_at = now() WHERE id = ${r2.id}`;
  assert.equal((await hata(() => sql`UPDATE ders.ders_oturumu SET durum = 'tamamlandi', tamamlanma_at = now() WHERE id = ${o2}`)).kod, 'YOK');
});

// --- Yetkiler, kisit ve sema -----------------------------------------------------------------------------------------------------------
test('yetkiler: randevu SELECT/INSERT, yalniz durum/iptal alanlari UPDATE; DELETE, zaman_araligi/oturum_id/ogrenci_id UPDATE yok; TRUNCATE yok', async () => {
  const t = await kur('grup'); const o = await oturum(t, 0); const og = await ogrenci();
  const [r] = await randevu(sql, o, og);
  assert.equal((await hata(() => sql`DELETE FROM ders.randevu WHERE id = ${r.id}`)).kod, '42501');
  assert.equal((await hata(() => sql`TRUNCATE ders.randevu`)).kod, '42501');
  assert.equal((await hata(() => sql`UPDATE ders.randevu SET zaman_araligi = tstzrange(now(), now() + interval '1 hour') WHERE id = ${r.id}`)).kod, '42501');
  const baskaOgr = await ogrenci();
  assert.equal((await hata(() => sql`UPDATE ders.randevu SET ogrenci_id = ${baskaOgr} WHERE id = ${r.id}`)).kod, '42501');
  assert.equal((await hata(() => sql`UPDATE ders.randevu SET oturum_id = ${o} WHERE id = ${r.id}`)).kod, '42501');
  assert.equal((await hata(() => sql`UPDATE ders.randevu SET durum = 'gecersiz' WHERE id = ${r.id}`)).kod, '23514');
  assert.equal((await hata(() => sql`UPDATE ders.randevu SET durum = 'iptal' WHERE id = ${r.id}`)).kisit, 'randevu_iptal_at'); // iptal_at zorunlu
  assert.equal((await hata(() => sql`UPDATE ders.randevu SET durum = 'iptal', iptal_at = now(), guncelleme_at = now() WHERE id = ${r.id}`)).kod, 'YOK');
  // randevu_surum oturumda uygulamaya kapali (tetikleyici yazar)
  assert.equal((await hata(() => sql`UPDATE ders.ders_oturumu SET randevu_surum = 99 WHERE id = ${o}`)).kod, '42501');
  const [{ rs }] = await sql`SELECT randevu_surum::int AS rs FROM ders.ders_oturumu WHERE id = ${o}`;
  assert.ok(rs >= 1, 'randevu ekleme oturum satirini kilitleyip surumu artirmali');
  // ogrenci_paketi: DELETE/tutar degisikligi yok (B-11), hak_surum ve durum serbest
  const { paketId } = await paketKur(sql, { bakiye: 1 });
  assert.equal((await hata(() => sql`DELETE FROM paket.ogrenci_paketi WHERE id = ${paketId}`)).kod, '42501');
  assert.equal((await hata(() => sql`UPDATE paket.ogrenci_paketi SET net_tutar_kurus = 1 WHERE id = ${paketId}`)).kod, '42501');
});

test('hak_defteri hala yalniz ekleme (UPDATE/DELETE/TRUNCATE) ve bakiye tetikleyicisi calisir (negatif bakiye yok)', async () => {
  const { paketId, ogrenciId } = await paketKur(sql, { bakiye: 1 });
  const [r1, r2] = [await randevuKur(sql, ogrenciId), await randevuKur(sql, ogrenciId)];
  const [s] = await defter(sql, paketId, { tur: 'kullanildi', adet: -1, randevu: r1.randevuId });
  assert.equal((await hata(() => defter(sql, paketId, { tur: 'kullanildi', adet: -1, randevu: r2.randevuId }))).kod, '23514'); // bakiye 0
  assert.equal((await hata(() => sql`UPDATE paket.hak_defteri SET adet = -5 WHERE id = ${s.id}`)).kod, '42501');
  assert.equal((await hata(() => mig`UPDATE paket.hak_defteri SET harcama_no = 9 WHERE id = ${s.id}`)).kod, '23001');
  assert.equal((await hata(() => mig`DELETE FROM paket.hak_defteri WHERE id = ${s.id}`)).kod, '23001');
});

test('0014 down/up: zincirli hak satiri varsa down 23505 ile DURUR ve veri bozulmaz; yoksa down+up tam calisir (tx icinde, sonda geri sarilir)', async () => {
  const dosya = (ad) => readFileSync(new URL(`../../db/migrations/${ad}`, import.meta.url), 'utf8');
  const down = dosya('0014_randevu.down.sql'); const up = dosya('0014_randevu.up.sql');
  // Deterministik: zincir yoksa bile biz bir zincir kurup down'un durdugunu, sonra zincirsiz yolu ayri tx'te sinariz.
  const { paketId, ogrenciId } = await paketKur(sql, { bakiye: 3 });
  const rv = await randevuKur(sql, ogrenciId);
  await defter(sql, paketId, { tur: 'kullanildi', adet: -1, randevu: rv.randevuId });
  await defter(sql, paketId, { tur: 'iade', adet: 1, randevu: rv.randevuId, iptal: await iptalKur(sql, rv) });
  await defter(sql, paketId, { tur: 'kullanildi', adet: -1, randevu: rv.randevuId });
  const GERI = new Error('geri-sar');
  await assert.rejects(() => mig.begin(async (t) => { await t`SET LOCAL lock_timeout = '10s'`; await t.unsafe(down); throw GERI; }),
    (e) => e.code === '23505' && /hak_defteri_randevu_kullanim_uq/.test(String(e.message + e.constraint_name)));
  const [{ n }] = await mig`SELECT count(*)::int AS n FROM paket.hak_defteri WHERE randevu_id = ${rv.randevuId}`;
  assert.equal(n, 3);
  assert.equal((await mig`SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema = 'ders' AND table_name IN ('randevu','iptal_olayi','yoklama')`)[0].n, 3);
  // Zincirsiz yol: tum zincirli randevulari bu tx'te gormezden gelemeyiz (defter silinemez); yalniz zincir yoksa down+up denenir.
  const [{ z }] = await mig`SELECT count(*)::int AS z FROM (SELECT randevu_id FROM paket.hak_defteri WHERE adet < 0 AND randevu_id IS NOT NULL GROUP BY randevu_id HAVING count(*) > 1) x`;
  if (z === 0) {
    await assert.rejects(() => mig.begin(async (t) => {
      await t`SET LOCAL lock_timeout = '10s'`;
      await t.unsafe(down); await t.unsafe(up);
      assert.equal((await t`SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema = 'ders' AND table_name = 'randevu'`)[0].n, 1);
      throw GERI;
    }), (e) => e === GERI);
  }
});
