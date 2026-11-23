import { readFileSync } from 'node:fs'; import postgres from 'postgres';
const ham = readFileSync('.env.local','utf8').replace(/^\uFEFF/,'');
const al=(k)=>{const m=new RegExp(`^\s*${k}\s*=\s*(.*?)\s*$`,'m').exec(ham);return m[1].replace(/^"(.*)"$/,'$1')};
const u=new URL(al('DATABASE_MIGRATE_URL')); u.username='postgres'; u.password=al('POSTGRES_SUPERUSER_PASSWORD'); u.pathname='/akademi_prova';
const sql=postgres(u.toString(),{max:1,onnotice:()=>{}});
const q=process.argv[2];
const r=await sql.unsafe(q); console.log(JSON.stringify(r,null,0).slice(0,3500)); await sql.end();
