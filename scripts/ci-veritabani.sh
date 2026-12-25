#!/usr/bin/env bash
# CI ve boş bir yerel PostgreSQL 18 için test rolleri, veritabanları ve .env.local. Geliştirme makinesindeki kurulu düzene DOKUNMAZ: .env.local varsa durur.
# Bağlantı: süper kullanıcı, PGHOST/PGPORT/PGUSER/PGPASSWORD ortamından. Parola burada üretilir, ekrana yazılmaz.
# Küme ICU en-US ile kurulmuş olmalı (sıralama testleri): initdb --locale-provider=icu --icu-locale=en-US
set -euo pipefail
cd "$(dirname "$0")/.."
[ ! -e .env.local ] || { echo ".env.local zaten var, durdu." >&2; exit 1; }
P=$(node -e 'process.stdout.write(require("node:crypto").randomBytes(18).toString("hex"))')
psql -v ON_ERROR_STOP=1 -v p="$P" -qd postgres <<'SQL'
CREATE ROLE akademi_migrate LOGIN PASSWORD :'p' NOSUPERUSER NOCREATEDB NOCREATEROLE;
CREATE ROLE akademi_app LOGIN PASSWORD :'p' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
SQL
for db in akademi_test akademi_test_qa; do
  psql -v ON_ERROR_STOP=1 -v db="$db" -qd postgres <<'SQL'
CREATE DATABASE :"db" OWNER akademi_migrate;
REVOKE ALL ON DATABASE :"db" FROM PUBLIC;
GRANT CONNECT ON DATABASE :"db" TO akademi_app;
SQL
  psql -v ON_ERROR_STOP=1 -qd "$db" -c "REVOKE ALL ON SCHEMA public FROM PUBLIC; GRANT ALL ON SCHEMA public TO akademi_migrate; GRANT USAGE ON SCHEMA public TO akademi_app"
done
A="${PGHOST:-localhost}:${PGPORT:-5432}"
umask 077
cat > .env.local <<ENV
DATABASE_URL=postgresql://akademi_app:$P@$A/akademi_test
DATABASE_MIGRATE_URL=postgresql://akademi_migrate:$P@$A/akademi_test
DATABASE_TEST_URL=postgresql://akademi_app:$P@$A/akademi_test
DATABASE_TEST_QA_URL=postgresql://akademi_app:$P@$A/akademi_test_qa
ENV
node scripts/test-db-sifirla.mjs akademi_test
node tests/pg/sifirla.mjs
