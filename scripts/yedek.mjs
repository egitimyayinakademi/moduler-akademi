#!/usr/bin/env node
/**
 * Yerel geliştirme yedeği ve geri yükleme denemesi (karar 17). Sunucu tarafı (WAL arşivi, ikinci sağlayıcı,
 * aylık otomatik deneme, RPO 15 dk / RTO 2 saat) VPS gelince pilot öncesi yapılır: bu betik onun yerini tutmaz.
 *
 *   node scripts/yedek.mjs al [veritabani]      Varsayılan akademi_dev. Çıktı: yedek/<veritabani>_<zaman>.dump
 *   node scripts/yedek.mjs dogrula <dosya>      Geçici veritabanına yükler, tablo satır sayılarını karşılaştırır, geçiciyi siler.
 *
 * Yalnız yerel sunucuya bağlanır, mevcut veritabanının üzerine asla yüklemez. Parola komut satırına ve çıktıya yazılmaz.
 * yedek/ git dışıdır. İçinde kişisel veri olabilir: paylaşmayın.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GECICI_DB = 'akademi_yedek_dogrulama';
const YEREL = new Set(['localhost', '127.0.0.1', '::1']);

/** process.exit değil: `finally` çalışsın, hata yolunda geçici veritabanı kalmasın. */
class YedekHatasi extends Error {}
function dur(mesaj) {
  throw new YedekHatasi(mesaj);
}

function ortamOku() {
  const dosya = path.join(KOK, '.env.local');
  if (!existsSync(dosya)) dur('.env.local bulunamadı.');
  const ortam = {};
  for (const satir of readFileSync(dosya, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const i = satir.indexOf('=');
    if (i > 0 && !satir.startsWith('#')) ortam[satir.slice(0, i).trim()] = satir.slice(i + 1).trim();
  }
  return ortam;
}

function binYolu(ad) {
  const dizin = process.env.PG_BIN ?? (process.platform === 'win32' ? 'C:\\Program Files\\PostgreSQL\\18\\bin' : '');
  return dizin ? path.join(dizin, process.platform === 'win32' ? `${ad}.exe` : ad) : ad;
}

/** Bağlantı parolası yalnız alt sürecin ortamından geçer. Hata metni yazdırılır, komut satırı yazdırılmaz. */
function calistir(ad, argumanlar, baglanti) {
  const r = spawnSync(binYolu(ad), argumanlar, {
    encoding: 'utf8',
    env: { ...process.env, PGPASSWORD: baglanti.parola, PGCLIENTENCODING: 'UTF8' },
    maxBuffer: 64 * 1024 * 1024,
  });
  if (r.error) dur(`${ad} çalıştırılamadı: ${r.error.code ?? 'bilinmeyen hata'}. PG_BIN ortam değişkenini kontrol edin.`);
  if (r.status !== 0) dur(`${ad} başarısız (çıkış ${r.status}): ${(r.stderr ?? '').trim().slice(0, 800)}`);
  return r.stdout ?? '';
}

function baglantilar() {
  if ((process.env.NODE_ENV ?? '').trim().toLowerCase() === 'production') dur('Bu betik yalnız yerel geliştirme içindir.');
  const ortam = ortamOku();
  if (!ortam.DATABASE_MIGRATE_URL) dur('.env.local içinde DATABASE_MIGRATE_URL yok.');
  const u = new URL(ortam.DATABASE_MIGRATE_URL);
  if (!YEREL.has(u.hostname.replace(/^\[|\]$/g, ''))) dur('Yalnız yerel sunucuya izin verilir.');
  const ortak = { host: u.hostname.replace(/^\[|\]$/g, ''), port: u.port || '5432' };
  return {
    goc: { ...ortak, kullanici: decodeURIComponent(u.username), parola: decodeURIComponent(u.password) },
    ust: ortam.POSTGRES_SUPERUSER_PASSWORD ? { ...ortak, kullanici: 'postgres', parola: ortam.POSTGRES_SUPERUSER_PASSWORD } : null,
  };
}

const hedef = (b, db) => ['-h', b.host, '-p', b.port, '-U', b.kullanici, '-d', db];
const sql = (b, db, sorgu) => calistir('psql', [...hedef(b, db), '-X', '-v', 'ON_ERROR_STOP=1', '-At', '-c', sorgu], b);

/** Şema başına gerçek satır sayısı: istatistik tahmini değil, count(*). */
const SAYIM = `
  SELECT table_schema || '.' || table_name || '=' ||
    (xpath('/row/n/text()', query_to_xml(format('SELECT count(*) AS n FROM %I.%I', table_schema, table_name), false, true, '')))[1]::text
  FROM information_schema.tables
  WHERE table_type = 'BASE TABLE' AND table_schema NOT IN ('pg_catalog', 'information_schema')
  ORDER BY 1`;

const zaman = () => new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);

function al(veritabani = 'akademi_dev') {
  if (!/^[a-z0-9_]+$/.test(veritabani)) dur('Geçersiz veritabanı adı.');
  const { goc } = baglantilar();
  const dizin = path.join(KOK, 'yedek');
  mkdirSync(dizin, { recursive: true });
  const dosya = path.join(dizin, `${veritabani}_${zaman()}.dump`);
  calistir('pg_dump', [...hedef(goc, veritabani), '-Fc', '-f', dosya], goc);
  const liste = calistir('pg_restore', ['--list', dosya], goc);
  const oge = liste.split('\n').filter((s) => s && !s.startsWith(';')).length;
  console.log(`Yedek alındı: ${path.relative(KOK, dosya)} (${statSync(dosya).size} bayt, ${oge} öğe).`);
}

function dogrula(dosya) {
  if (!dosya || !existsSync(dosya)) dur('Yedek dosyası bulunamadı.');
  const { ust } = baglantilar();
  if (!ust) dur('Geçici veritabanı için .env.local içinde POSTGRES_SUPERUSER_PASSWORD gerekir.');
  const ad = path.basename(dosya);
  const kaynak = ad.slice(0, ad.lastIndexOf('_'));
  if (!/^[a-z0-9_]+$/.test(kaynak)) dur('Dosya adından kaynak veritabanı anlaşılamadı.');

  sql(ust, 'postgres', `DROP DATABASE IF EXISTS ${GECICI_DB}`);
  sql(ust, 'postgres', `CREATE DATABASE ${GECICI_DB} ENCODING 'UTF8' LOCALE_PROVIDER icu ICU_LOCALE 'en-US' LOCALE 'C' TEMPLATE template0`);
  try {
    calistir('pg_restore', [...hedef(ust, GECICI_DB), '--exit-on-error', '--no-owner', '--no-privileges', dosya], ust);
    const geri = sql(ust, GECICI_DB, SAYIM).trim();
    const canli = sql(ust, kaynak, SAYIM).trim();
    const tablo = geri ? geri.split('\n').length : 0;
    if (!tablo) dur('Geri yüklenen veritabanında tablo yok.');
    const toplam = geri.split('\n').reduce((t, s) => t + Number(s.split('=')[1]), 0);
    const goc_ = sql(ust, GECICI_DB, 'SELECT count(*) FROM public.sema_gecmisi').trim();
    if (geri !== canli) {
      const a = new Set(canli.split('\n'));
      const fark = geri.split('\n').filter((s) => !a.has(s)).map((s) => s.split('=')[0]);
      // Yedekten sonra veri değişmişse de düşer: yeni yedek alıp yeniden deneyin. Başarı sayılmaz.
      dur(`Yedek yüklendi ama canlıyla satır sayısı aynı değil: ${fark.join(', ') || '(tablo listesi farklı)'}. Yeni yedek alıp yeniden deneyin.`);
    }
    // Yalnız yapı ve satır sayısı denetlenir; içerik ve izinler karşılaştırılmaz.
    console.log(`Geri yükleme başarılı: ${tablo} tablo, ${toplam} satır, ${goc_} migrasyon kaydı (satır sayıları canlıyla aynı).`);
  } finally {
    sql(ust, 'postgres', `DROP DATABASE IF EXISTS ${GECICI_DB}`);
  }
}

const [komut, arguman] = process.argv.slice(2);
try {
  if (komut === 'al') al(arguman);
  else if (komut === 'dogrula') dogrula(arguman);
  else dur('Kullanım: node scripts/yedek.mjs al [veritabani] | dogrula <dosya>');
} catch (e) {
  if (!(e instanceof YedekHatasi)) throw e;
  console.error(`HATA: ${e.message}`);
  process.exitCode = 1;
}
