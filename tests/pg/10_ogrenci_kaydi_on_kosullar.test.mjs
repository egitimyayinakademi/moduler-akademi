// (10) P6-1 / 0016: B-46 telefon anahtari, B-49 telefonsuz aktif hesap (K-2 istisnasi), kod_kanali. Gercek PG, akademi_app rolu.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { appBaglan, semaHazir, uuid } from './yardimci.mjs';

let sql;
before(async () => { await semaHazir(); sql = appBaglan(); });
after(async () => { await sql.end(); });
const kod = async (fn) => { try { await fn(); return 'YOK'; } catch (e) { return e.code; } };
const rakam = (n) => String(Math.floor(Math.random() * 10 ** n)).padStart(n, '0');
const eposta = () => `p6.${uuid()}@qa.test`;
const kullanici = (c, { telefon = null, durum = 'pasif', ep = null } = {}) =>
  c`INSERT INTO kimlik.kullanici (eposta, telefon, ad, soyad, durum) VALUES (${ep}, ${telefon}, 'P6', 'QA', ${durum}) RETURNING id`;
const dogum = (yas) => sql`SELECT ((timezone('Europe/Istanbul', now())::date - make_interval(years => ${yas}))::date - 1) AS d`.then(([r]) => r.d);

test('B-46: +55XXXXXXXX ile +90XXXXXXXX farkli kisi; TR bicimleri ayni kisi (23505)', async () => {
  const s = rakam(8);
  await kullanici(sql, { telefon: `+55${s}` });
  await kullanici(sql, { telefon: `+90${`55${s}`}` });
  assert.equal(await kod(() => kullanici(sql, { telefon: `055${s}` })), '23505');
  assert.equal(await kod(() => kullanici(sql, { telefon: `0090${`55${s}`}` })), '23505');
});

test('B-49: telefonsuz yeni aktif hesap reddedilir (23514); telefonlu, pasif ve davet bekleyen gecer', async () => {
  assert.equal(await kod(() => kullanici(sql, { durum: 'aktif', ep: eposta() })), '23514');
  assert.equal(await kod(() => kullanici(sql, { durum: 'aktif', telefon: '  ' })), '23514');
  assert.equal(await kod(() => kullanici(sql, { durum: 'aktif', telefon: `+90555${rakam(7)}` })), 'YOK');
  assert.equal(await kod(() => kullanici(sql, { durum: 'pasif' })), 'YOK');
});

test('K-2: telefonsuz aktif 13-17 ogrenci tek islemde veli baglanirsa gecer; veli baglanmazsa tum islem geri alinir', async () => {
  const d15 = await dogum(15);
  await sql.begin(async (t) => {
    const [u] = await kullanici(t, { durum: 'aktif', ep: eposta() });
    const [o] = await t`INSERT INTO kisi.ogrenci_profili (kullanici_id, ad, soyad, dogum_tarihi) VALUES (${u.id}, 'O', 'G', ${d15}) RETURNING id`;
    const [vk] = await kullanici(t, { durum: 'davet_bekliyor', telefon: `+90555${rakam(7)}` });
    const [v] = await t`INSERT INTO kisi.veli (kullanici_id) VALUES (${vk.id}) RETURNING id`;
    await t`INSERT INTO kisi.veli_ogrenci (veli_id, ogrenci_id) VALUES (${v.id}, ${o.id})`;
  });
  const ep = eposta();
  const c = await kod(() => sql.begin(async (t) => {
    const [u] = await kullanici(t, { durum: 'aktif', ep });
    await t`INSERT INTO kisi.ogrenci_profili (kullanici_id, ad, soyad, dogum_tarihi) VALUES (${u.id}, 'O', 'G', ${d15})`;
  }));
  assert.equal(c, '23514');
  const [{ n }] = await sql`SELECT count(*)::int AS n FROM kimlik.kullanici WHERE eposta = ${ep}`;
  assert.equal(n, 0);
});

test('K-2: 18+ ogrenci telefonsuz aktif olamaz, veli baglansa da', async () => {
  const d19 = await dogum(19);
  const c = await kod(() => sql.begin(async (t) => {
    const [u] = await kullanici(t, { durum: 'aktif', ep: eposta() });
    const [o] = await t`INSERT INTO kisi.ogrenci_profili (kullanici_id, ad, soyad, dogum_tarihi) VALUES (${u.id}, 'O', 'G', ${d19}) RETURNING id`;
    const [vk] = await kullanici(t, { durum: 'davet_bekliyor', telefon: `+90555${rakam(7)}` });
    const [v] = await t`INSERT INTO kisi.veli (kullanici_id) VALUES (${vk.id}) RETURNING id`;
    await t`INSERT INTO kisi.veli_ogrenci (veli_id, ogrenci_id) VALUES (${v.id}, ${o.id})`;
  }));
  assert.equal(c, '23514');
});

test('yaris: ayni telefonla 20 paralel hesap -> tam 1 kayit (23505), 500 yok', async () => {
  const tel = `+90555${rakam(7)}`;
  const sonuc = await Promise.all(Array.from({ length: 20 }, () => kod(() => kullanici(sql, { telefon: tel, durum: 'aktif' }))));
  assert.equal(sonuc.filter((x) => x === 'YOK').length, 1);
  assert.equal(sonuc.filter((x) => x === '23505').length, 19);
});

test('kod_kanali: uygulama rolu yazar, varsayilan kendi, gecersiz deger 23514', async () => {
  const [u] = await kullanici(sql, { durum: 'aktif', telefon: `+90555${rakam(7)}` });
  const ozet = (x) => x.repeat(64);
  const [a] = await sql`INSERT INTO kimlik.oturum (kullanici_id, belirtec_ozet, istemci, bitis_at) VALUES (${u.id}, ${ozet('a')}, 'web', now() + interval '1 day') RETURNING kod_kanali`;
  assert.equal(a.kod_kanali, 'kendi');
  const [b] = await sql`INSERT INTO kimlik.oturum (kullanici_id, belirtec_ozet, istemci, bitis_at, kod_kanali) VALUES (${u.id}, ${ozet('b')}, 'web', now() + interval '1 day', 'veli') RETURNING kod_kanali`;
  assert.equal(b.kod_kanali, 'veli');
  assert.equal(await kod(() => sql`INSERT INTO kimlik.oturum (kullanici_id, belirtec_ozet, istemci, bitis_at, kod_kanali) VALUES (${u.id}, ${ozet('c')}, 'web', now(), 'x')`), '23514');
});
