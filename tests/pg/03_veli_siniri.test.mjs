// (3) Veli siniri: ogrenciye en fazla 2 AKTIF veli - es zamanli ve ardisik.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { appBaglan, semaHazir, paralel, uuid } from './yardimci.mjs';

let sql; let havuz;
before(async () => { await semaHazir(); sql = appBaglan(); havuz = appBaglan({ max: 30 }); });
after(async () => { await havuz.end(); await sql.end(); });

async function ogrenciOlustur() {
  const [o] = await sql`INSERT INTO kisi.ogrenci_profili (ad, soyad, dogum_tarihi, hesap_durumu)
                         VALUES ('Cocuk', ${'QA' + uuid().slice(0, 8)}, DATE '2014-03-10', 'girissiz') RETURNING id`;
  return o.id;
}
async function veliOlustur() {
  const [k] = await sql`INSERT INTO kimlik.kullanici (telefon, eposta, ad, soyad) VALUES ('+90' || (5000000000 + floor(random()*4e9))::bigint, ${`veli.${uuid()}@qa.test`}, 'Veli', 'QA') RETURNING id`;
  const [v] = await sql`INSERT INTO kisi.veli (kullanici_id) VALUES (${k.id}) RETURNING id`;
  return v.id;
}
const aktif = async (ogrId) => (await sql`SELECT count(*)::int AS n FROM kisi.veli_ogrenci WHERE ogrenci_id = ${ogrId} AND bitis_at IS NULL`)[0].n;
const bagla = (c, veliId, ogrId, birincil = false) =>
  c`INSERT INTO kisi.veli_ogrenci (veli_id, ogrenci_id, birincil, gerekce) VALUES (${veliId}, ${ogrId}, ${birincil}, ${birincil ? null : 'ayri yasayan aile'})`;

test('ardisik: 1. birincil, 2. gerekceli ikinci veli girer; 3. veli reddedilir (23514)', async () => {
  const o = await ogrenciOlustur();
  const [v1, v2, v3] = [await veliOlustur(), await veliOlustur(), await veliOlustur()];
  await bagla(sql, v1, o, true);
  await bagla(sql, v2, o, false);
  await assert.rejects(() => bagla(sql, v3, o, false), { code: '23514' });
  assert.equal(await aktif(o), 2);
});

test('ikinci (birincil olmayan) veli gerekcesiz reddedilir; ikinci birincil reddedilir; ayni veli iki kez reddedilir', async () => {
  const o = await ogrenciOlustur();
  const [v1, v2] = [await veliOlustur(), await veliOlustur()];
  await bagla(sql, v1, o, true);
  await assert.rejects(() => sql`INSERT INTO kisi.veli_ogrenci (veli_id, ogrenci_id, birincil) VALUES (${v2}, ${o}, false)`, { code: '23514' });
  await assert.rejects(() => sql`INSERT INTO kisi.veli_ogrenci (veli_id, ogrenci_id, birincil) VALUES (${v2}, ${o}, true)`, { code: '23505' });
  await assert.rejects(() => bagla(sql, v1, o, false), { code: '23505' });
  assert.equal(await aktif(o), 1);
});

test('kapatilan baglanti sayilmaz: bir veli cikinca yeni veli eklenebilir', async () => {
  const o = await ogrenciOlustur();
  const [v1, v2, v3] = [await veliOlustur(), await veliOlustur(), await veliOlustur()];
  await bagla(sql, v1, o, true);
  await bagla(sql, v2, o, false);
  await sql`UPDATE kisi.veli_ogrenci SET bitis_at = now() WHERE veli_id = ${v2} AND ogrenci_id = ${o}`;
  await bagla(sql, v3, o, false);
  assert.equal(await aktif(o), 2);
});

test('ayni ogrenciye 5 PARALEL veli baglantisi (hepsi ikinci veli) -> tam 2 aktif', async () => {
  const o = await ogrenciOlustur();
  const veliler = await Promise.all(Array.from({ length: 5 }, veliOlustur));
  const s = await paralel(5, (i) => bagla(havuz, veliler[i], o, false));
  assert.equal(s.ok, 2, JSON.stringify(s.kodlar));
  assert.deepEqual(s.kodlar, { 23514: 3 });
  assert.equal(await aktif(o), 2);
});

test('5 paralel baglanti, biri birincil -> en fazla 2 aktif ve en fazla 1 birincil', async () => {
  const o = await ogrenciOlustur();
  const veliler = await Promise.all(Array.from({ length: 5 }, veliOlustur));
  const s = await paralel(5, (i) => bagla(havuz, veliler[i], o, i === 0));
  assert.ok(s.ok <= 2 && s.ok >= 1, JSON.stringify(s.kodlar));
  assert.ok((await aktif(o)) <= 2);
  const [b] = await sql`SELECT count(*)::int AS n FROM kisi.veli_ogrenci WHERE ogrenci_id = ${o} AND bitis_at IS NULL AND birincil`;
  assert.ok(b.n <= 1);
});

test('tekrar 25 tur: her turda 5 paralel baglanti -> hicbir turda 2 aktifi asmaz (kilit surekliligi)', async () => {
  let ihlal = 0;
  for (let tur = 0; tur < 25; tur++) {
    const o = await ogrenciOlustur();
    const veliler = await Promise.all(Array.from({ length: 5 }, veliOlustur));
    await paralel(5, (i) => bagla(havuz, veliler[i], o, false));
    if ((await aktif(o)) !== 2) ihlal++;
  }
  assert.equal(ihlal, 0);
});

test('paralel yeniden etkinlestirme (UPDATE bitis_at = NULL) 5 kapali baglanti -> tam 2 aktif', async () => {
  const o = await ogrenciOlustur();
  const veliler = await Promise.all(Array.from({ length: 5 }, veliOlustur));
  for (const v of veliler) {
    await sql`INSERT INTO kisi.veli_ogrenci (veli_id, ogrenci_id, birincil, gerekce, bitis_at) VALUES (${v}, ${o}, false, 'eski', now())`;
  }
  assert.equal(await aktif(o), 0);
  const s = await paralel(5, (i) => havuz`UPDATE kisi.veli_ogrenci SET bitis_at = NULL WHERE veli_id = ${veliler[i]} AND ogrenci_id = ${o}`);
  assert.equal(s.ok, 2, JSON.stringify(s.kodlar));
  assert.equal(await aktif(o), 2);
});

test('ayni veli + ayni ogrenci 10 paralel -> yalniz 1 (23505)', async () => {
  const o = await ogrenciOlustur();
  const v = await veliOlustur();
  const s = await paralel(10, () => bagla(havuz, v, o, false));
  assert.equal(s.ok, 1, JSON.stringify(s.kodlar));
  assert.equal(await aktif(o), 1);
});

test('farkli ogrenciler birbirinin sinirini tuketmez: 10 ogrenci x 3 paralel veli -> her biri 2', async () => {
  const ogrenciler = await Promise.all(Array.from({ length: 10 }, ogrenciOlustur));
  const veliler = await Promise.all(Array.from({ length: 30 }, veliOlustur));
  const s = await paralel(30, (i) => bagla(havuz, veliler[i], ogrenciler[i % 10], false));
  assert.equal(s.ok, 20, JSON.stringify(s.kodlar));
  assert.ok(!s.kodlar['40P01'], 'kilitlenme');
  for (const o of ogrenciler) assert.equal(await aktif(o), 2);
});

// --- BILINEN BOSLUK ---
test('veli kendi kullanici hesabinin ogrenci profiline veli olarak baglanamamali (kendi velisi olma)',
  { todo: 'kisi.veli.kullanici_id = kisi.ogrenci_profili.kullanici_id durumunu engelleyen kisit yok (rapor B-10)' },
  async () => {
    const [k] = await sql`INSERT INTO kimlik.kullanici (telefon, eposta, ad, soyad) VALUES ('+90' || (5000000000 + floor(random()*4e9))::bigint, ${`kendi.${uuid()}@qa.test`}, 'Kendi', 'QA') RETURNING id`;
    const [o] = await sql`INSERT INTO kisi.ogrenci_profili (kullanici_id, ad, soyad, dogum_tarihi) VALUES (${k.id}, 'Kendi', 'QA', DATE '2010-01-01') RETURNING id`;
    const [v] = await sql`INSERT INTO kisi.veli (kullanici_id) VALUES (${k.id}) RETURNING id`;
    await assert.rejects(() => sql`INSERT INTO kisi.veli_ogrenci (veli_id, ogrenci_id) VALUES (${v.id}, ${o.id})`);
  });
