// QA yardimcilari: .env.local okuma, test veritabanini sifirlama/kurma, baglanti fabrikasi.
// UYARI: Parolalar ve URL'ler asla yazdirilmaz. Yalniz akademi_test_qa veritabani kullanilir.
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const TEST_DB = 'akademi_test_qa';

function envOku() {
  const ham = readFileSync(path.join(KOK, '.env.local'), 'utf8').replace(/^\uFEFF/, '');
  const o = {};
  for (const satir of ham.split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(satir);
    if (m && !satir.trim().startsWith('#')) o[m[1]] = m[2].replace(/^"(.*)"$/, '$1');
  }
  return o;
}
const ENV = envOku();

function dbAdiniKontrolEt(url) {
  const ad = decodeURIComponent(new URL(url).pathname.replace(/^\//, ''));
  if (ad !== TEST_DB) throw new Error(`Guvenlik: beklenen veritabani ${TEST_DB}, bulunan ${ad}`);
  return url;
}

export function appUrl() {
  if (!ENV.DATABASE_TEST_QA_URL) throw new Error('DATABASE_TEST_QA_URL .env.local icinde yok');
  return dbAdiniKontrolEt(ENV.DATABASE_TEST_QA_URL);
}
export function migrateUrl() {
  if (!ENV.DATABASE_MIGRATE_URL) throw new Error('DATABASE_MIGRATE_URL .env.local icinde yok');
  const u = new URL(ENV.DATABASE_MIGRATE_URL);
  u.pathname = '/' + TEST_DB;
  return dbAdiniKontrolEt(u.toString());
}

/** akademi_app rolu ile baglanti (uygulamanin gordugu yetkiler). */
/** RLS (0019): aktorsuz baglanti ders.randevu/yoklama/iptal_olayi satiri gormez; fikstur baglantisi sabit planlama aktoruyle acilir (semaHazir olusturur). */
export const TEST_AKTOR = '00000000-0000-4000-8000-0000000000a1';
export function appBaglan(opts = {}) {
  return postgres(appUrl(), { max: 1, onnotice: () => {}, connection: { 'app.aktor_id': TEST_AKTOR }, ...opts });
}
/** akademi_migrate rolu ile baglanti (yalniz kurulum/sifirlama). */
export function migrateBaglan(opts = {}) {
  return postgres(migrateUrl(), { max: 1, onnotice: () => {}, ...opts });
}

function migrateCalistir(...args) {
  const url = migrateUrl();
  const r = spawnSync(process.execPath, [path.join(KOK, 'scripts', 'migrate.mjs'), ...args], {
    cwd: KOK, env: { ...process.env, DATABASE_URL: url }, encoding: 'utf8',
  });
  if (r.status !== 0) {
    // cikti parola icermez ama yine de URL'yi maskele
    const temiz = (s) => String(s).split(url).join('<url>');
    throw new Error(`migrate ${args.join(' ')} basarisiz: ${temiz(r.stderr)}${temiz(r.stdout)}`);
  }
  return r.stdout;
}

/** Semayi sifirdan kurar: down (hepsi) -> up -> grants. Yalniz akademi_test_qa. */
export async function semayiSifirla() {
  // 0014 down, zincirli hak satiri (kullanildi, iade, kullanildi) varsa eski tekil indeksi kuramaz ve HATAYLA DURUR (veri korunur). Test veritabaninda
  // bu beklenen bir durumdur: yalniz akademi_test_qa icin DROP SCHEMA ... CASCADE ile sert sifirlanir (DROP, yalniz-ekleme tetikleyicisini atlar).
  try { migrateCalistir('down', '--to', '0000', '--yes'); } catch {
    const m = migrateBaglan();
    try { await m.unsafe('DROP SCHEMA IF EXISTS bildirim, ders, paket, sistem, kisi, kimlik CASCADE; DROP EXTENSION IF EXISTS btree_gist; DROP TABLE IF EXISTS public.sema_gecmisi;'); } finally { await m.end(); }
  }
  migrateCalistir('up');
  const sql = migrateBaglan();
  try {
    const grants = readFileSync(path.join(KOK, 'db', 'grants', 'akademi_app.sql'), 'utf8');
    await sql.unsafe(grants);
  } finally {
    await sql.end();
  }
}

/** Her test benzersiz kimlik kullansin diye: yeni ogrenci + paket (+ bakiye) kurar. akademi_app ile. */
export async function paketKur(sql, { bakiye = 0, dersSayisi = 10 } = {}) {
  const sfx = Math.random().toString(36).slice(2, 10);
  const [ogr] = await sql`INSERT INTO kisi.ogrenci_profili (ad, soyad, dogum_tarihi)
    VALUES (${'Test' + sfx}, 'QA', DATE '2012-06-15') RETURNING id`;
  const [tanim] = await sql`INSERT INTO paket.paket_tanimi (kod, ad, tur, ders_sayisi, gecerlilik_gun, fiyat_kurus)
    VALUES (${'P-' + sfx}, 'QA paketi', 'bireysel', ${dersSayisi}, 90, 100000) RETURNING id`;
  const [pkt] = await sql`INSERT INTO paket.ogrenci_paketi
    (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, net_tutar_kurus, baslangic_at, bitis_at)
    VALUES (${ogr.id}, ${tanim.id}, ${dersSayisi}, 100000, now(), now() + interval '90 days') RETURNING id`;
  if (bakiye > 0) {
    // 0015 (N3/N7): acilis uygulama rolunden yazilamaz; fikstur bakiyesi tablo sahibi (migrate) rolle acilir.
    const m = migrateBaglan({ max: 1 });
    try { await m`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, neden) VALUES (${pkt.id}, 'acilis', ${bakiye}, 'qa acilis bakiyesi')`; } finally { await m.end(); }
  }
  return { ogrenciId: ogr.id, paketId: pkt.id, sfx };
}

const _randevuBaglam = new Map(); let _randevuSira = 0;
/**
 * Gercek randevu kurar (hak defteri artik randevu_id/iptal_id icin FK ister; hayali uuid yok). Surec basina bir kurs+ogretmen, her cagri yeni saat dilimi
 * (90 dk arayla, simdi+2 gun'den baslar). tur 'bireysel' (max 1) veya 'grup' (max 5). Doner: { randevuId, oturumId, baslangicAt }.
 */
export async function randevuKur(sql, ogrenciId, { tur = 'bireysel', durum = 'onaylandi' } = {}) {
  const sfx = Math.random().toString(36).slice(2, 10);
  let b = _randevuBaglam.get(tur);
  if (!b) {
    const [br] = await sql`INSERT INTO ders.brans (ad) VALUES (${'QA Brans ' + sfx}) RETURNING id`;
    const [k] = await sql`INSERT INTO ders.kurs (brans_id, ad, varsayilan_tur, varsayilan_sure_dk, varsayilan_min, varsayilan_max)
      VALUES (${br.id}, ${'QA Kurs ' + sfx}, ${tur}, 60, 1, ${tur === 'grup' ? 5 : 1}) RETURNING id`;
    const [u] = await sql`INSERT INTO kimlik.kullanici (telefon, ad, soyad) VALUES ('+90' || (5000000000 + floor(random()*4e9))::bigint, 'QA', 'Ogretmen') RETURNING id`;
    const [p] = await sql`INSERT INTO kisi.ogretmen_profili (kullanici_id) VALUES (${u.id}) RETURNING id`;
    await sql`INSERT INTO ders.ogretmen_brans (ogretmen_id, brans_id) VALUES (${p.id}, ${br.id})`;
    b = { bransId: br.id, kursId: k.id, ogretmenId: p.id };
    _randevuBaglam.set(tur, b);
  }
  const bas = new Date(Math.ceil((Date.now() + 2 * 864e5) / 6e4) * 6e4 + _randevuSira++ * 90 * 6e4);
  const bit = new Date(bas.getTime() + 60 * 6e4);
  const kapanis = new Date(bas.getTime() - 60 * 6e4);
  const [o] = await sql`INSERT INTO ders.ders_oturumu (kurs_id, ogretmen_id, baslangic_at, sure_dk, bitis_at, tur, min_kontenjan, max_kontenjan, rezervasyon_kapanis_at, durum, yayinlanma_at)
    VALUES (${b.kursId}, ${b.ogretmenId}, ${bas.toISOString()}, 60, ${bit.toISOString()}, ${tur}, 1, ${tur === 'grup' ? 5 : 1}, ${kapanis.toISOString()}, 'yayinda', now()) RETURNING id`;
  const [r] = await sql`INSERT INTO ders.randevu (oturum_id, ogrenci_id, durum, iptal_sonu_at)
    VALUES (${o.id}, ${ogrenciId}, ${durum}, ${new Date(bas.getTime() - 24 * 36e5).toISOString()}) RETURNING id`;
  return { randevuId: r.id, oturumId: o.id, baslangicAt: bas, bransId: b.bransId, kursId: b.kursId, ogretmenId: b.ogretmenId };
}

/** Yalniz ekleme iptal olayi (hak_defteri.iptal_id FK'si icin gercek kimlik). */
export async function iptalKur(sql, { randevuId, oturumId }, kaynak = 'ogrenci') {
  const [i] = await sql`INSERT INTO ders.iptal_olayi (randevu_id, oturum_id, kaynak, gerekce) VALUES (${randevuId}, ${oturumId}, ${kaynak}, 'qa iptal gerekcesi') RETURNING id`;
  return i.id;
}

export const uuid = () => globalThis.crypto.randomUUID();
export async function bakiye(sql, paketId) {
  const [r] = await sql`SELECT bakiye::int AS b FROM paket.hak_bakiye WHERE ogrenci_paketi_id = ${paketId}`;
  return r.b;
}

/**
 * Sema hazir degilse (14 migrasyon + grants) kurar; hazirsa dokunmaz. node --test dosyalari paralel
 * calistigi icin kontrol/kurulum bir advisory lock altinda yapilir. QA_SIFIRLA=1 ile zorla sifirlanir.
 * Testler benzersiz kimlik kullandigi icin her dosyada sifirlama gerekmez.
 */
export async function semaHazir() {
  const m = migrateBaglan();
  await m`SELECT pg_advisory_lock(7201199)`;
  try {
    let hazir = false;
    if (!process.env.QA_SIFIRLA) {
      try {
        const [{ n }] = await m`SELECT count(*)::int AS n FROM public.sema_gecmisi`;
        const [{ g }] = await m`SELECT has_table_privilege('akademi_app', 'paket.hak_defteri', 'INSERT')
                                 AND NOT has_table_privilege('akademi_app', 'kimlik.rol_izin', 'INSERT')
                                 AND has_table_privilege('akademi_app', 'sistem.idempotency_kaydi', 'INSERT')
                                 AND NOT has_table_privilege('akademi_app', 'kimlik.kullanici', 'DELETE')
                                 AND has_table_privilege('akademi_app', 'ders.brans', 'INSERT')
                                 AND NOT has_table_privilege('akademi_app', 'kisi.ogretmen_profili', 'DELETE')
                                 AND has_table_privilege('akademi_app', 'ders.ders_oturumu', 'INSERT')
                                 AND NOT has_table_privilege('akademi_app', 'ders.ders_oturumu', 'DELETE')
                                 AND has_table_privilege('akademi_app', 'ders.randevu', 'INSERT')
                                 AND NOT has_table_privilege('akademi_app', 'ders.randevu', 'DELETE')
                                 AND NOT has_table_privilege('akademi_app', 'paket.ogrenci_paketi', 'DELETE') AS g`;
        hazir = n === 14 && g === true;
      } catch { hazir = false; }
    }
    if (!hazir) await semayiSifirla();
    await m`INSERT INTO kimlik.kullanici (id, eposta, telefon, ad, soyad, durum) VALUES (${TEST_AKTOR}, 'rls.test.aktor@ornek.test', '+905999990001', 'RLS', 'Aktor', 'aktif') ON CONFLICT DO NOTHING`;
    await m`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) SELECT ${TEST_AKTOR}::uuid, 'planlama' WHERE NOT EXISTS (SELECT 1 FROM kimlik.kullanici_rol WHERE kullanici_id = ${TEST_AKTOR}::uuid AND rol_kod = 'planlama')`;
  } finally {
    await m`SELECT pg_advisory_unlock(7201199)`;
    await m.end();
  }
}

/** Es zamanli calistirma: n gorev ayni anda baslar; {ok, hata:[{code,msg}]} doner. */
export async function paralel(n, gorev) {
  const sonuc = await Promise.allSettled(Array.from({ length: n }, (_, i) => gorev(i)));
  const ok = sonuc.filter((s) => s.status === 'fulfilled').length;
  const hatalar = sonuc.filter((s) => s.status === 'rejected').map((s) => ({ code: s.reason?.code, msg: String(s.reason?.message ?? s.reason) }));
  const kodlar = {};
  for (const h of hatalar) kodlar[h.code] = (kodlar[h.code] ?? 0) + 1;
  return { ok, hatalar, kodlar };
}
