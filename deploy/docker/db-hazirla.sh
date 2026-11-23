#!/bin/sh
# PostgreSQL kapsayıcısının İLK açılışında bir kez çalışır (/docker-entrypoint-initdb.d).
# Roller ve veritabanı: migrasyon rolü sahip (süper değil), uygulama rolü yalnız DML (grants migrasyondan sonra verilir).
# Parolalar kapsayıcı ortamından gelir ve ekrana yazılmaz.
set -eu

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres \
  -v mig="$MIGRASYON_PAROLASI" -v app="$UYGULAMA_PAROLASI" <<'SQL'
CREATE ROLE akademi_migrate LOGIN PASSWORD :'mig' NOSUPERUSER NOCREATEDB NOCREATEROLE;
CREATE ROLE akademi_app LOGIN PASSWORD :'app' NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
CREATE DATABASE akademi OWNER akademi_migrate;
REVOKE ALL ON DATABASE akademi FROM PUBLIC;
GRANT CONNECT ON DATABASE akademi TO akademi_app;
SQL
