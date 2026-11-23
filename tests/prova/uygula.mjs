// Kullanım: node tests/prova/uygula.mjs <dosya.sql>   (akademi_prova, süper kullanıcı; adres ve parola yazılmaz)
import { readFileSync } from 'node:fs'; import postgres from 'postgres';
const ham = readFileSync('.env.local','utf8').replace(/^\uFEFF/,'');
const al=(k)=>{const m=new RegExp(`^\s*${k}\s*=\s*(.*?)\s*$`,'m').exec(ham);return m[1].replace(/^"(.*)"$/,'$1')};
const u=new URL(al('DATABASE_MIGRATE_URL')); u.username='postgres'; u.password=al('POSTGRES_SUPERUSER_PASSWORD'); u.pathname='/akademi_prova';
const sql=postgres(u.toString(),{max:1,onnotice:()=>{}});
try { await sql.unsafe(readFileSync(process.argv[2],'utf8')); console.log('tamam'); } catch(e){ console.log('HATA:', e.message); process.exitCode=1 } finally { await sql.end(); }
