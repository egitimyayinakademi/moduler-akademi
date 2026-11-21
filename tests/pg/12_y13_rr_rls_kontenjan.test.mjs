// Y13 (ekip/tartisma/faz1_qa-security-engineer.md): REPEATABLE READ altinda kontenjan ve bakiye; RLS altinda kontenjan.
// Kontenjan tetikleyicisi SECURITY DEFINER ve oturum kilidi altinda sayar: ogrenci baglantisi baskalarinin randevusunu GOREMESE de (RLS) ve anlik goruntu eski olsa da (RR)
// sayim dogru olmali. RR'de 40001 beklenen sonuctur; uygulama bunu yeniden dener (aktorIslemi, 3 deneme): burada ayni davranis taklit edilir.
// Gercek PostgreSQL, akademi_test_qa, uygulama rolu, her ogrenci kendi aktoruyle (app.aktor_id = kendi kullanicisi).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import postgres from 'postgres';
import { appBaglan, appUrl, migrateBaglan, semaHazir, paketKur, randevuKur, paralel } from './yardimci.mjs';

let sql; let mig; const acilan = [];
before(async () => { await semaHazir(); sql = appBaglan(); mig = migrateBaglan(); });
after(async () => { for (const c of acilan) await c.end({ timeout: 5 }); await sql.end(); await mig.end(); });

const rastgele = () => Math.random().toString(36).slice(2, 10);

/** Hesapli ogrenci + kendi aktoruyle acilmis baglanti. */
async function ogrenciBaglantisi() {
  const [k] = await mig`INSERT INTO kimlik.kullanici (telefon, ad, soyad) VALUES ('+90' || (5000000000 + floor(random()*4e9))::bigint, 'Y13', 'Ogrenci') RETURNING id`;
  await mig`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES (${k.id}, 'ogrenci')`;
  const [o] = await mig`INSERT INTO kisi.ogrenci_profili (kullanici_id, ad, soyad, dogum_tarihi, hesap_durumu) VALUES (${k.id}, ${'Y' + rastgele()}, 'QA', DATE '2005-01-01', 'aktif') RETURNING id`;
  const c = postgres(appUrl(), { max: 1, onnotice: () => {}, connection: { 'app.aktor_id': k.id } });
  acilan.push(c);
  return { id: o.id, c };
}

/** 4 bos yerli grup oturumu (max 5, 1 dolu). */
async function dolayliOturum() {
  const sahibi = await paketKur(sql, { bakiye: 1 });
  const { oturumId } = await randevuKur(sql, sahibi.ogrenciId, { tur: 'grup' });
  return oturumId;
}
const ekle = (c, oturumId, ogrenciId) => c`INSERT INTO ders.randevu (oturum_id, ogrenci_id, durum, iptal_sonu_at)
  VALUES (${oturumId}, ${ogrenciId}, 'onaylandi', now() + interval '1 day') RETURNING id`;
/** aktorIslemi gibi: 40001/40P01 ise ayni islemi bastan dene (en fazla 5). */
async function yenidenDenemeli(c, fn, izolasyon) {
  let son;
  for (let i = 0; i < 5; i++) {
    try { return await (izolasyon ? c.begin(izolasyon, fn) : c.begin(fn)); }
    catch (e) { son = e; if (e.code !== '40001' && e.code !== '40P01') throw e; }
  }
  throw son;
}

const sayi = async (o) => (await mig`SELECT count(*)::int AS n FROM ders.randevu WHERE oturum_id = ${o} AND durum IN ('onay_bekliyor','onaylandi','tamamlandi','katilmadi')`)[0].n;

test('Y13 RLS: 12 ogrenci (her biri yalniz kendi satirini gorur) 4 bos yere paralel -> tam 4 basarili, 8 randevu_kontenjan (23514), toplam 5', async () => {
  const o = await dolayliOturum();
  const ogrler = await Promise.all(Array.from({ length: 12 }, ogrenciBaglantisi));
  const s = await paralel(12, (i) => ekle(ogrler[i].c, o, ogrler[i].id));
  assert.equal(s.ok, 4, JSON.stringify(s.hatalar.slice(0, 3)));
  assert.deepEqual(s.kodlar, { 23514: 8 });
  assert.equal(await sayi(o), 5);
  // RLS gercekten daraltiyor: ogrenci baglantisi oturumdaki diger randevulari goremez, ama kontenjan yine dogru uygulandi.
  const goren = await ogrler[0].c`SELECT count(*)::int AS n FROM ders.randevu WHERE oturum_id = ${o}`;
  assert.ok(goren[0].n <= 1, `ogrenci ${goren[0].n} randevu gordu (RLS daraltmali)`);
});

test('Y13 REPEATABLE READ: 12 ogrenci paralel -> hatalar yalniz 23514 veya 40001; kontenjan asilmaz (<= 5)', async () => {
  const o = await dolayliOturum();
  const ogrler = await Promise.all(Array.from({ length: 12 }, ogrenciBaglantisi));
  const s = await paralel(12, (i) => ogrler[i].c.begin('isolation level repeatable read', (tx) => ekle(tx, o, ogrler[i].id)));
  const yabanci = Object.keys(s.kodlar).filter((k) => k !== '23514' && k !== '40001');
  assert.deepEqual(yabanci, [], JSON.stringify(s.kodlar));
  assert.ok(s.ok >= 1 && s.ok <= 4, `basarili ${s.ok}`);
  assert.ok((await sayi(o)) <= 5);
});

test('Y13 REPEATABLE READ + yeniden deneme (aktorIslemi davranisi): 12 ogrenci -> tam 4 basarili, digerleri 23514, 40P01 kalmaz, toplam 5', async () => {
  const o = await dolayliOturum();
  const ogrler = await Promise.all(Array.from({ length: 12 }, ogrenciBaglantisi));
  const s = await paralel(12, (i) => yenidenDenemeli(ogrler[i].c, (tx) => ekle(tx, o, ogrler[i].id), 'isolation level repeatable read'));
  assert.equal(s.ok, 4, JSON.stringify(s.kodlar));
  assert.deepEqual(s.kodlar, { 23514: 8 });
  assert.equal(await sayi(o), 5);
});

test('Y13 REPEATABLE READ bakiye: tek haklik paketten 2 farkli derse paralel -> en fazla 1 basarili, bakiye hicbir an eksiye dusmez (40001 yeniden denenir)', async () => {
  const p = await paketKur(sql, { bakiye: 1 });
  const r1 = await randevuKur(sql, p.ogrenciId, { tur: 'bireysel' });
  const r2 = await randevuKur(sql, p.ogrenciId, { tur: 'bireysel' });
  const harca = (c, rv) => c`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, randevu_id) VALUES (${p.paketId}, 'kullanildi', -1, ${rv.randevuId}) RETURNING id`;
  const s = await paralel(2, (i) => yenidenDenemeli(sql, (tx) => harca(tx, i === 0 ? r1 : r2), 'isolation level repeatable read'));
  assert.equal(s.ok, 1, JSON.stringify(s.hatalar));
  assert.ok(Object.keys(s.kodlar).every((k) => k === '23514' || k === '23505' || k === 'undefined'), JSON.stringify(s.kodlar));
  const [b] = await mig`SELECT bakiye::int AS b FROM paket.hak_bakiye WHERE ogrenci_paketi_id = ${p.paketId}`;
  assert.equal(b.b, 0);
});
