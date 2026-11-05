#!/usr/bin/env node
// Sirali up/down migrasyon calistiricisi (duz SQL, db/migrations).
//
// Kullanim (gercek PostgreSQL gerekir; DATABASE_URL ortam degiskeninden okunur):
//   node scripts/migrate.mjs status
//   node scripts/migrate.mjs up [--to 0003]
//   node scripts/migrate.mjs down [--steps 1 | --to 0002] --yes
//
// down YIKICIDIR (tablolar ve veriler silinir). --yes ister; DATABASE_URL yerel degilse ek olarak
// --izin-uzak ister. Canlida down calistirmayin; once yedek.
//
// Calistirma mantigi (calistir) bir "baglanti adaptoru" alir; boylece db/test/migrations.test.mjs ayni mantigi
// PGlite uzerinde sinar. Gercek PostgreSQL'e baglanan kisim (postgresAdaptoru) bu makinede test EDILEMEDI
// (PostgreSQL kurulu degil); ilk gercek calistirmada dogrulanmalidir.

import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const VARSAYILAN_DIZIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'db', 'migrations');
const KILIT_ANAHTARI = 7_201_105; // pg_advisory_xact_lock icin sabit sayi (es zamanli migrate'i engeller)

/** db/migrations altindaki NNNN_ad.up.sql / .down.sql ciftlerini okur, dogrular, surume gore siralar. */
export async function migrasyonlariOku(dizin = VARSAYILAN_DIZIN) {
  const dosyalar = await readdir(dizin);
  const harita = new Map();
  for (const dosya of dosyalar) {
    if (!dosya.endsWith('.sql')) continue;
    const m = /^(\d{4})_([a-z0-9_]+)\.(up|down)\.sql$/.exec(dosya);
    if (!m) throw new Error(`Gecersiz migrasyon dosya adi: ${dosya} (beklenen NNNN_ad.up.sql / NNNN_ad.down.sql)`);
    const [, surum, ad, yon] = m;
    const kayit = harita.get(surum) ?? { surum, ad, up: null, down: null };
    if (kayit.ad !== ad) throw new Error(`Ayni surum (${surum}) icin farkli adlar: ${kayit.ad} / ${ad}`);
    kayit[yon] = path.join(dizin, dosya);
    harita.set(surum, kayit);
  }
  const liste = [...harita.values()].sort((a, b) => a.surum.localeCompare(b.surum));
  liste.forEach((k, i) => {
    if (!k.up || !k.down) throw new Error(`${k.surum}_${k.ad}: up ve down birlikte olmali`);
    if (Number(k.surum) !== i + 1) throw new Error(`Surum numaralari 0001'den bosluksuz artmali (bulunan: ${k.surum}, beklenen: ${String(i + 1).padStart(4, '0')})`);
  });
  const sirali = [];
  for (const k of liste) {
    const upSql = await readFile(k.up, 'utf8');
    const downSql = await readFile(k.down, 'utf8');
    sirali.push({ surum: k.surum, ad: k.ad, upSql, downSql, sha256: sha(upSql) });
  }
  return sirali;
}

const sha = (s) => createHash('sha256').update(s).digest('hex');

async function gecmisTablosunuHazirla(a) {
  await a.exec(`CREATE TABLE IF NOT EXISTS public.sema_gecmisi (
    surum        text PRIMARY KEY,
    ad           text NOT NULL,
    sha256       text NOT NULL,
    uygulandi_at timestamptz NOT NULL DEFAULT now()
  )`);
}

/** Uygulanmis surumleri doner; up dosyasi sonradan degistiyse (sha256 farki) hata verir. */
export async function durum(a, migrasyonlar) {
  await gecmisTablosunuHazirla(a);
  const uygulanan = await a.rows('SELECT surum, ad, sha256 FROM public.sema_gecmisi ORDER BY surum');
  const bilinen = new Map(migrasyonlar.map((m) => [m.surum, m]));
  uygulanan.forEach((u, i) => {
    const m = bilinen.get(u.surum);
    if (!m) throw new Error(`Veritabaninda ${u.surum}_${u.ad} var ama dosyasi yok`);
    if (m.sha256 !== u.sha256) throw new Error(`${u.surum}_${u.ad} uygulandiktan sonra degistirilmis (sha256 uyusmuyor); yeni migrasyon yazin`);
    if (m.surum !== migrasyonlar[i].surum) throw new Error(`Uygulanan surumlerde bosluk var (${u.surum})`);
  });
  const uygulananSurumler = new Set(uygulanan.map((u) => u.surum));
  return { uygulanan: uygulanan.map((u) => u.surum), bekleyen: migrasyonlar.filter((m) => !uygulananSurumler.has(m.surum)) };
}

/** Bekleyen migrasyonlari sirayla uygular. her biri kendi transaction'inda. hedef: son uygulanacak surum. */
export async function yukari(a, migrasyonlar, { hedef } = {}) {
  const { bekleyen } = await durum(a, migrasyonlar);
  const uygulananlar = [];
  for (const m of bekleyen) {
    if (hedef && m.surum > hedef) break;
    await a.tx(async (t) => {
      await t.exec(`SELECT pg_advisory_xact_lock(${KILIT_ANAHTARI})`);
      await t.exec(m.upSql);
      await t.run('INSERT INTO public.sema_gecmisi (surum, ad, sha256) VALUES ($1, $2, $3)', [m.surum, m.ad, m.sha256]);
    });
    uygulananlar.push(m.surum);
  }
  return uygulananlar;
}

/** Son uygulanan migrasyonlardan baslayarak geri alir. adim: kac migrasyon; hedef: bu surumde KALSIN. */
export async function asagi(a, migrasyonlar, { adim = 1, hedef } = {}) {
  const { uygulanan } = await durum(a, migrasyonlar);
  const tersten = [...uygulanan].reverse();
  const geriAlinanlar = [];
  for (const surum of tersten) {
    if (hedef ? surum <= hedef : geriAlinanlar.length >= adim) break;
    const m = migrasyonlar.find((x) => x.surum === surum);
    await a.tx(async (t) => {
      await t.exec(`SELECT pg_advisory_xact_lock(${KILIT_ANAHTARI})`);
      await t.exec(m.downSql);
      await t.run('DELETE FROM public.sema_gecmisi WHERE surum = $1', [m.surum]);
    });
    geriAlinanlar.push(surum);
  }
  return geriAlinanlar;
}

/** postgres.js (npm: postgres) uzerinden gercek PostgreSQL adaptoru. */
export async function postgresAdaptoru(url) {
  let postgres;
  try {
    ({ default: postgres } = await import('postgres'));
  } catch {
    throw new Error("'postgres' paketi yuklu degil. Calistirin: pnpm add -w -D postgres");
  }
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  const sarmala = (q) => ({
    exec: async (metin) => { if (metin) await q.unsafe(metin); },
    rows: async (metin, p = []) => [...(await q.unsafe(metin, p))],
    run: async (metin, p = []) => { await q.unsafe(metin, p); },
  });
  return {
    ...sarmala(sql),
    tx: (fn) => sql.begin((t) => fn(sarmala(t))),
    kapat: () => sql.end(),
  };
}

function yerelMi(url) {
  try {
    const h = new URL(url).hostname;
    return ['localhost', '127.0.0.1', '::1', '[::1]'].includes(h);
  } catch {
    return false;
  }
}

async function main(argv) {
  const [komut, ...geri] = argv;
  const bayrak = (ad) => { const i = geri.indexOf(ad); return i === -1 ? undefined : (geri[i + 1] ?? true); };
  if (!['up', 'down', 'status'].includes(komut)) {
    console.error('Kullanim: node scripts/migrate.mjs <status|up|down> [--to NNNN] [--steps N] [--yes] [--izin-uzak]');
    process.exit(2);
  }
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('DATABASE_URL tanimli degil (bkz. .env.example). Ornek: postgresql://akademi_migrate:<PAROLA>@localhost:5432/akademi_dev');
    process.exit(2);
  }
  if (komut === 'down') {
    if (!geri.includes('--yes')) { console.error('down yikicidir; devam etmek icin --yes ekleyin.'); process.exit(2); }
    if (!yerelMi(url) && !geri.includes('--izin-uzak')) { console.error('DATABASE_URL yerel degil; uzak veritabaninda down icin --izin-uzak da gerekir.'); process.exit(2); }
  }
  const migrasyonlar = await migrasyonlariOku();
  const a = await postgresAdaptoru(url);
  try {
    if (komut === 'status') {
      const d = await durum(a, migrasyonlar);
      console.log('Uygulanan:', d.uygulanan.join(', ') || '(yok)');
      console.log('Bekleyen :', d.bekleyen.map((m) => `${m.surum}_${m.ad}`).join(', ') || '(yok)');
    } else if (komut === 'up') {
      const hedef = bayrak('--to');
      const k = await yukari(a, migrasyonlar, { hedef: typeof hedef === 'string' ? hedef : undefined });
      console.log(k.length ? `Uygulandi: ${k.join(', ')}` : 'Yapilacak bir sey yok.');
    } else {
      const hedef = bayrak('--to');
      const adim = Number(bayrak('--steps') ?? 1);
      const k = await asagi(a, migrasyonlar, { adim, hedef: typeof hedef === 'string' ? hedef : undefined });
      console.log(k.length ? `Geri alindi: ${k.join(', ')}` : 'Geri alinacak bir sey yok.');
    }
  } finally {
    await a.kapat();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((e) => { console.error('HATA:', e.message); process.exit(1); });
}
