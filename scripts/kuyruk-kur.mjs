// Kuyruk (pg-boss) şemasını kurar/yükseltir ve uygulama rolüne yalnız gereken yetkiyi verir. Migrasyon rolüyle (DDL) çalışır:
//   DATABASE_URL=<DATABASE_MIGRATE_URL> node scripts/kuyruk-kur.mjs
// Neden ayrı: worker uygulama rolüyle bağlanır ve şema/tablo oluşturmaz (en az yetki). Kuyruklar ve bölümler burada açılır; worker yalnız iş okur/yazar.
// Kuyruk adları apps/api/src/moduller/zamanli/isler.ts ile aynı olmalı (yeni kuyruk eklenince bu betik yeniden çalıştırılır).
import { PgBoss } from 'pg-boss';
import postgres from 'postgres';

const url = process.env.DATABASE_URL;
if (!url) { console.error('DATABASE_URL (migrasyon rolu) tanimli degil'); process.exit(1); }
const KUYRUKLAR = ['ders-hatirlatma', 'hak-bitis-uyari', 'min-katilimci-kontrol', 'sure-sonu', 'kart-mutabakat'];

const boss = new PgBoss({ connectionString: url, schema: 'pgboss', max: 2 });
boss.on('error', (e) => console.error('pg-boss hatasi:', e.message));
await boss.start();
for (const k of KUYRUKLAR) await boss.createQueue(k, { retryLimit: 1, expireInSeconds: 300 });
await boss.stop({ graceful: true });

const sql = postgres(url, { max: 1, onnotice: () => {} });
try {
  await sql.unsafe(`GRANT USAGE ON SCHEMA pgboss TO akademi_app`);
  await sql.unsafe(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA pgboss TO akademi_app`);
  await sql.unsafe(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA pgboss TO akademi_app`);
  await sql.unsafe(`GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA pgboss TO akademi_app`);
} finally { await sql.end({ timeout: 5 }); }
console.log(`pgboss hazir: ${KUYRUKLAR.join(', ')} (uygulama rolune DML + EXECUTE verildi)`);
