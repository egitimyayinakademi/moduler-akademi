// B-53: uretimde ilk Super acilisi (scripts/ilk-super.mjs). Yalniz akademi_test_qa, migrate rolu (betigin uretimdeki baglantisi gibi).
// Mevcut Super rolleri test icin gecici kapatilir ve her kosumda geri acilir; dosya tek basina ve ardisik kosar.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { migrateBaglan, migrateUrl } from '../pg/yardimci.mjs';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const BETIK = path.join(KOK, 'scripts', 'ilk-super.mjs');
const sha = (m) => createHash('sha256').update(m, 'utf8').digest('hex');
const eposta = `ilk-${Date.now()}@guvenlik.test`;
const telefon = `+905${String(Date.now()).slice(-9)}`;
const SITE = 'https://akademi.ornek.test';

const sql = migrateBaglan();
let kapatilanlar = [];
let olusan = null;

function calistir(ek = {}) {
  const url = migrateUrl();
  const v = { ad: 'Ilk Super', eposta, telefon, site: SITE, ...ek };
  const args = Object.entries(v).flatMap(([a, d]) => [`--${a}`, d]);
  const r = spawnSync(process.execPath, ['--no-warnings', BETIK, ...args], { cwd: KOK, env: { ...process.env, DATABASE_URL: url }, encoding: 'utf8' });
  return { kod: r.status, cikti: String(r.stdout), hata: String(r.stderr) };
}

before(async () => {
  // On kosul baska dosyalara birakilmaz: aktif Super yoksa (bos veritabani, parcali kosum) bir tane eklenir.
  await sql.begin(async (tx) => {
    const [var_] = await tx`SELECT 1 FROM kimlik.kullanici_rol WHERE rol_kod = 'super_yonetici' AND bitis_at IS NULL LIMIT 1`;
    if (var_) return;
    const [k] = await tx`INSERT INTO kimlik.kullanici (eposta, telefon, ad, soyad, durum) VALUES (${`onkosul-${eposta}`}, ${`+905${String(Date.now() + 1).slice(-9)}`}, 'On', 'Kosul', 'aktif') RETURNING id`;
    await tx`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES (${k.id}, 'super_yonetici')`;
  });
  kapatilanlar = (await sql`SELECT kullanici_id, rol_kod FROM kimlik.kullanici_rol WHERE rol_kod = 'super_yonetici' AND bitis_at IS NULL`).map((x) => [x.kullanici_id, x.rol_kod]);
});
after(async () => {
  if (olusan) {
    await sql`DELETE FROM kimlik.personel_davet WHERE kullanici_id = ${olusan}`;
    await sql`DELETE FROM kimlik.kullanici_rol WHERE kullanici_id = ${olusan}`;
    await sql`DELETE FROM kimlik.kullanici WHERE id = ${olusan}`;
  }
  for (const [id, rol] of kapatilanlar) await sql`UPDATE kimlik.kullanici_rol SET bitis_at = NULL WHERE kullanici_id = ${id} AND rol_kod = ${rol}`;
  await sql.end({ timeout: 5 });
});

test('B-53 aktif Super varken betik reddeder (cikis 2) ve hicbir satir yazmaz', async () => {
  assert.ok(kapatilanlar.length > 0, 'testin on kosulu: en az bir aktif Super');
  const r = calistir();
  assert.equal(r.kod, 2);
  assert.match(r.hata, /zaten var/);
  assert.equal((await sql`SELECT 1 FROM kimlik.kullanici WHERE lower(eposta) = ${eposta}`).length, 0);
});

test('B-53 gecersiz girdi cikis 1: eksik ad, kotu e-posta, yerel olmayan telefon, https olmayan site', () => {
  for (const ek of [{ ad: 'Tek' }, { eposta: 'yok' }, { telefon: '5551112233' }, { site: 'http://x.test' }, { site: 'https://x.test/yol' }]) {
    assert.equal(calistir(ek).kod, 1, Object.keys(ek)[0]);
  }
});

test('B-53 Super yokken: davet bekleyen hesap, parola yok, belirtec yalniz ciktida; DB ve denetimde yalniz ozet; ikinci calistirma reddedilir', async () => {
  await sql`UPDATE kimlik.kullanici_rol SET bitis_at = now() WHERE rol_kod = 'super_yonetici' AND bitis_at IS NULL`;
  const r = calistir();
  assert.equal(r.kod, 0, r.hata);
  const m = r.cikti.match(/https:\/\/akademi\.ornek\.test\/davet#([A-Za-z0-9_-]{43})/);
  assert.ok(m, 'baglanti ciktida');
  const belirtec = m[1];
  const [k] = await sql`SELECT id, durum, parola_hash, telefon FROM kimlik.kullanici WHERE lower(eposta) = ${eposta}`;
  olusan = k.id;
  assert.equal(k.durum, 'davet_bekliyor');
  assert.equal(k.parola_hash, null);
  const [y] = await sql`SELECT personel_roller FROM kimlik.kullanici_yetki WHERE kullanici_id = ${k.id}`;
  assert.deepEqual(y.personel_roller, ['super_yonetici']);
  const [d] = await sql`SELECT belirtec_ozet, bitis_at > now() + interval '6 days' AS yedi_gun FROM kimlik.personel_davet WHERE kullanici_id = ${k.id} AND kullanildi_at IS NULL`;
  assert.equal(d.belirtec_ozet, sha(belirtec));
  assert.ok(d.yedi_gun);
  const dn = await sql`SELECT eylem, sonra::text AS sonra, gerekce FROM sistem.denetim_kaydi WHERE nesne_id = ${k.id}`;
  assert.equal(dn.length, 1);
  assert.equal(dn[0].eylem, 'personel.ilk_super_acildi');
  assert.ok(!JSON.stringify(dn).includes(belirtec), 'denetimde belirtec yok');
  assert.ok(!r.hata.includes(belirtec), 'hata ciktisinda belirtec yok');
  // Davet henuz kabul edilmedi (hesap aktif degil): betik yeniden calisir, ayni hesaba YENI davet uretir, eskisi kapanir.
  const r2 = calistir();
  assert.equal(r2.kod, 0, r2.hata);
  const yeni = r2.cikti.match(/#([A-Za-z0-9_-]{43})/)[1];
  assert.notEqual(yeni, belirtec);
  assert.equal((await sql`SELECT 1 FROM kimlik.personel_davet WHERE kullanici_id = ${k.id} AND kullanildi_at IS NULL AND bitis_at > now()`).length, 1);
  // Hesap aktif olunca (davet kabul) artik reddedilir.
  await sql`UPDATE kimlik.kullanici SET durum = 'aktif' WHERE id = ${k.id}`;
  assert.equal(calistir().kod, 2);
});
