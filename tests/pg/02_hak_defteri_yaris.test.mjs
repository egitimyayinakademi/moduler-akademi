// (2) Hak defteri es zamanlilik (yaris) testleri - gercek PostgreSQL, her gorev AYRI baglanti ihtiyaci.
// max_connections=100 oldugu icin havuz 70 baglantiyla sinirli; 100 istek ayni anda yola cikar,
// 70'i gercekten ayni anda, kalani siraya girer (kilit cekisi yine de tam).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { appBaglan, semaHazir, paketKur, paralel, bakiye, uuid } from './yardimci.mjs';

let sql; let havuz;
before(async () => { await semaHazir(); sql = appBaglan(); havuz = appBaglan({ max: 70 }); });
after(async () => { await havuz.end(); await sql.end(); });

const kullan = (c, paketId, randevuId, adet = -1) =>
  c`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, randevu_id) VALUES (${paketId}, 'kullanildi', ${adet}, ${randevuId})`;

test('ayni randevu icin 100 paralel `kullanildi` -> tam 1 basarili, 99 benzersizlik (23505), bakiye 9', async () => {
  const { paketId } = await paketKur(sql, { bakiye: 10 });
  const randevu = uuid();
  const s = await paralel(100, () => kullan(havuz, paketId, randevu));
  assert.equal(s.ok, 1, JSON.stringify(s.kodlar));
  assert.deepEqual(s.kodlar, { 23505: 99 });
  const [n] = await sql`SELECT count(*)::int AS n FROM paket.hak_defteri WHERE randevu_id = ${randevu} AND tur = 'kullanildi'`;
  assert.equal(n.n, 1);
  assert.equal(await bakiye(sql, paketId), 9);
});

test('bakiye 3, 20 paralel kullanim (farkli randevu) -> tam 3 basarili, 17 check_violation, bakiye 0', async () => {
  const { paketId } = await paketKur(sql, { bakiye: 3 });
  const s = await paralel(20, () => kullan(havuz, paketId, uuid()));
  assert.equal(s.ok, 3, JSON.stringify(s.kodlar));
  assert.deepEqual(s.kodlar, { 23514: 17 });
  assert.equal(await bakiye(sql, paketId), 0);
  const [t] = await sql`SELECT COALESCE(-sum(adet) FILTER (WHERE tur = 'kullanildi'), 0)::int AS kul FROM paket.hak_defteri WHERE ogrenci_paketi_id = ${paketId}`;
  assert.equal(t.kul, 3);
});

test('bakiye 3, 100 paralel kullanim -> yine tam 3 (bakiye hicbir an negatife dusmez)', async () => {
  const { paketId } = await paketKur(sql, { bakiye: 3 });
  const s = await paralel(100, () => kullan(havuz, paketId, uuid()));
  assert.equal(s.ok, 3, JSON.stringify(s.kodlar));
  assert.deepEqual(s.kodlar, { 23514: 97 });
  assert.equal(await bakiye(sql, paketId), 0);
  const [m] = await sql`SELECT min(bak)::int AS en_az FROM (
      SELECT sum(adet) OVER (ORDER BY olusma_at, id) AS bak FROM paket.hak_defteri WHERE ogrenci_paketi_id = ${paketId}) x`;
  assert.ok(m.en_az >= 0, `kosan toplam negatife dustu: ${m.en_az}`);
});

test('son hakka karisik rekabet: 10 kullanildi + 10 duzeltme(-1) + 10 sure_sonu(-1), bakiye 1 -> yalniz 1 basarili', async () => {
  const { paketId } = await paketKur(sql, { bakiye: 1 });
  const s = await paralel(30, (i) => {
    if (i % 3 === 0) return kullan(havuz, paketId, uuid());
    if (i % 3 === 1) return havuz`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, neden) VALUES (${paketId}, 'duzeltme', -1, 'qa')`;
    return havuz`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet) VALUES (${paketId}, 'sure_sonu', -1)`;
  });
  assert.equal(s.ok, 1, JSON.stringify(s.kodlar));
  assert.equal(await bakiye(sql, paketId), 0);
});

test('tek INSERT ifadesinde 5 satir (bakiye 3) -> ifade tamamen reddedilir, bakiye 3 kalir', async () => {
  const { paketId } = await paketKur(sql, { bakiye: 3 });
  const satirlar = Array.from({ length: 5 }, () => ({ ogrenci_paketi_id: paketId, tur: 'kullanildi', adet: -1, randevu_id: uuid() }));
  await assert.rejects(() => sql`INSERT INTO paket.hak_defteri ${sql(satirlar, 'ogrenci_paketi_id', 'tur', 'adet', 'randevu_id')}`, { code: '23514' });
  assert.equal(await bakiye(sql, paketId), 3);
});

test('coklu paket: farkli paketlerde paralel kullanim birbirini bloklamaz, kilitlenme (40P01) yok', async () => {
  const paketler = await Promise.all(Array.from({ length: 10 }, () => paketKur(sql, { bakiye: 2 })));
  const s = await paralel(60, (i) => kullan(havuz, paketler[i % 10].paketId, uuid()));
  assert.equal(s.ok, 20, JSON.stringify(s.kodlar)); // paket basina 2
  assert.ok(!s.kodlar['40P01'] && !s.kodlar['40001'], `kilitlenme/serilestirme hatasi: ${JSON.stringify(s.kodlar)}`);
  for (const p of paketler) assert.equal(await bakiye(sql, p.paketId), 0);
});

test('idem_anahtari: ayni anahtarla 50 paralel hak ekleme -> 1 satir (webhook tekrar korumasi)', async () => {
  const { paketId } = await paketKur(sql, { bakiye: 0 });
  const anahtar = 'odeme:' + uuid();
  const s = await paralel(50, () => havuz`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, odeme_id, idem_anahtari)
                                           VALUES (${paketId}, 'verildi', 10, ${uuid()}, ${anahtar})`);
  assert.equal(s.ok, 1, JSON.stringify(s.kodlar));
  assert.deepEqual(s.kodlar, { 23505: 49 });
  assert.equal(await bakiye(sql, paketId), 10);
});

test('ayni iptal ayni turde iki kez islenmez: 20 paralel `iade` ayni iptal_id -> 1', async () => {
  const { paketId } = await paketKur(sql, { bakiye: 1 });
  const iptal = uuid();
  const s = await paralel(20, () => havuz`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, iptal_id) VALUES (${paketId}, 'iade', 1, ${iptal})`);
  assert.equal(s.ok, 1, JSON.stringify(s.kodlar));
  assert.equal(await bakiye(sql, paketId), 2);
});

// --- BILINEN BOSLUKLAR: beklenen davranis tanimli, mevcut sema saglamiyor ---
test('AYNI ODEME icin idem anahtari OLMADAN 20 paralel `verildi` -> yalniz 1 olmali (PLAN 14, madde 1)',
  async () => {
    const { paketId } = await paketKur(sql, { bakiye: 0 });
    const odeme = uuid();
    const s = await paralel(20, () => havuz`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, odeme_id) VALUES (${paketId}, 'verildi', 10, ${odeme})`);
    assert.equal(s.ok, 1, `${s.ok} satir eklendi; bakiye=${await bakiye(sql, paketId)}`);
  });

test('REPEATABLE READ altinda da bakiye negatife dusmemeli (tetikleyici islem anlik goruntusunu okur)',
  async () => {
    const { paketId } = await paketKur(sql, { bakiye: 1 });
    const a = appBaglan(); const b = appBaglan();
    try {
      await a.unsafe('BEGIN ISOLATION LEVEL REPEATABLE READ');
      await a`SELECT 1`;                                  // A anlik goruntusunu alir (bakiye 1)
      await kullan(b, paketId, uuid());                   // B son hakki harcar ve commit eder
      let hata = null;
      try { await kullan(a, paketId, uuid()); await a.unsafe('COMMIT'); } catch (e) { hata = e; await a.unsafe('ROLLBACK').catch(() => {}); }
      assert.ok(hata, 'A ikinci kullanimi basardi');
      assert.ok(await bakiye(sql, paketId) >= 0, `bakiye=${await bakiye(sql, paketId)}`);
    } finally { await a.end(); await b.end(); }
  });
