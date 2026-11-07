# Windows'ta yerel PostgreSQL kurulumu (belge)

Hazırlayan: data-architect + devops-engineer. Tarih: 2026-11-05.
**Bu belge yalnızca anlatır; hiçbir şey kurulmadı veya indirilmedi.** Kurulum kullanıcı onayıyla, kullanıcı tarafından yapılır. Sürüm numaraları ve komutlar kurulum sırasında resmî kaynaktan doğrulanmalıdır [DOĞRULA].

## 0. Neden ve hangi sürüm
- PLAN Bölüm 12: PostgreSQL yerelde kurulacak, Docker yok. Faz 0'da maliyet yok (kullanıcı onayı 04/9).
- Tek ana sürüm kuralı: yerel, CI ve canlı aynı ana sürümü kullanır. Test için PGlite PostgreSQL **18** tabanlıdır; bu yüzden **18** önerilir (17 de kabul edilebilir, ama o zaman karar verilip her yere yazılmalı). uuid v7 için PG18'de `uuidv7()` vardır; migrasyonlar şimdilik `gen_random_uuid()` kullanıyor.

## 1. Kurulum (iki yoldan biri)
**A. Resmî yükleyici (önerilen):** postgresql.org > Download > Windows (EDB yükleyicisi). Yalnızca resmî siteden indirin; indirme sayfasındaki sağlama toplamı ile doğrulayın (`Get-FileHash .\yukleyici.exe -Algorithm SHA256`).

**B. winget:** `winget search PostgreSQL.PostgreSQL` ile paket adını ve sürümü görün, sonra örn. `winget install PostgreSQL.PostgreSQL.18`. Kaynağın `winget` (Microsoft) olduğundan emin olun.

Yükleyici seçimleri:
- Bileşenler: PostgreSQL Server, Command Line Tools, (isteğe bağlı) pgAdmin 4. Stack Builder gerekmez.
- Veri klasörü: varsayılan. Port: 5432 (doluysa 5433; o zaman `.env.local` içindeki URL'leri de güncelleyin).
- Dil/locale: varsayılan veya `Turkish, Türkiye`; veritabanı sıralaması ve büyük/küçük harf davranışı aşağıdaki 3. adımda ayrıca ayarlanır.
- `postgres` süper kullanıcı parolası: güçlü seçin, parola yöneticisine kaydedin. Sohbete, rapora, depoya yazmayın.
- Windows güvenlik duvarında 5432 için **dış erişim kuralı AÇMAYIN**.

## 2. Servis ve ağ
- Servis "otomatik" başlasın. `postgresql.conf` içinde `listen_addresses = 'localhost'` (varsayılan) kalsın.
- `C:\Program Files\PostgreSQL\<sürüm>\bin` klasörünü kullanıcı PATH'ine ekleyin. Yeni terminalde `psql --version` ile doğrulayın.

## 3. Saat dilimi ve UTC
- Zamanlar `timestamptz` olarak UTC saklanır; gösterim uygulamada Europe/Istanbul. Sunucu varsayılanını UTC yapın (`postgresql.conf`: `timezone = 'UTC'`, `log_timezone = 'UTC'`), sonra `SELECT pg_reload_conf();`.
- Veritabanı düzeyi: `ALTER DATABASE akademi_dev SET timezone = 'UTC';` (aşağıdaki oluşturma adımından sonra; `akademi_test` için de).
- Türkçe `I/İ` sorunu: e-posta tekilliği `lower(eposta)` indeksiyle ve uygulamada NFC + küçük harf normalizasyonuyla korunur; citext kullanılmaz. Türkçe arama için ileride `tr-x-icu` collation ve `unaccent` değerlendirilir (data-architect).

## 4. Roller ve veritabanları (süper kullanıcıyla uygulama çalıştırmayın)
`psql -U postgres` ile bağlanıp (parola istenir, komuta yazmayın; yer tutucuları kendiniz doldurun):

```sql
-- Uygulama rolü: yalnız DML. Süper kullanıcı değil, DDL yetkisi yok.
CREATE ROLE akademi_app LOGIN PASSWORD '<UYGULAMA_PAROLASI>' NOSUPERUSER NOCREATEDB NOCREATEROLE;
-- Migrasyon rolü: şemayı o oluşturur ve sahibi olur.
CREATE ROLE akademi_migrate LOGIN PASSWORD '<MIGRASYON_PAROLASI>' NOSUPERUSER NOCREATEROLE;

CREATE DATABASE akademi_dev  OWNER akademi_migrate ENCODING 'UTF8' TEMPLATE template0;
CREATE DATABASE akademi_test OWNER akademi_migrate ENCODING 'UTF8' TEMPLATE template0;
ALTER DATABASE akademi_dev  SET timezone = 'UTC';
ALTER DATABASE akademi_test SET timezone = 'UTC';
REVOKE ALL ON DATABASE akademi_dev  FROM PUBLIC;
REVOKE ALL ON DATABASE akademi_test FROM PUBLIC;
GRANT CONNECT ON DATABASE akademi_dev  TO akademi_app;
GRANT CONNECT ON DATABASE akademi_test TO akademi_app;
```

Migrasyonlar uygulandıktan sonra (her iki veritabanında, `akademi_migrate` ile bağlıyken) uygulama rolüne yetki verilir. Hak defteri ve denetim kaydında **yalnız INSERT ve SELECT**:

```sql
GRANT USAGE ON SCHEMA kimlik, kisi, sistem, paket TO akademi_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA kimlik, kisi, paket TO akademi_app;
REVOKE UPDATE, DELETE, TRUNCATE ON paket.hak_defteri, sistem.denetim_kaydi FROM akademi_app;
GRANT SELECT, INSERT ON paket.hak_defteri, sistem.denetim_kaydi TO akademi_app;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA sistem TO akademi_app;
```
Not: tetikleyiciler bu yetkiden bağımsız ikinci kilittir. Yeni tablolar eklendikçe yetki satırları (ve sonra bir betik) güncellenmelidir; devops bunu betiğe çevirecek.

## 5. Ortam dosyası
Depo kökünde `.env.example` dosyasını `.env.local` olarak kopyalayın ve yer tutucuları doldurun:
```
DATABASE_URL=postgresql://akademi_app:<UYGULAMA_PAROLASI>@localhost:5432/akademi_dev
DATABASE_MIGRATE_URL=postgresql://akademi_migrate:<MIGRASYON_PAROLASI>@localhost:5432/akademi_dev
DATABASE_TEST_URL=postgresql://akademi_app:<UYGULAMA_PAROLASI>@localhost:5432/akademi_test
```
`.env.local` git'e girmez (`.gitignore`).

## 6. Doğrulama
1. `psql -U akademi_migrate -d akademi_dev -c "select version(), current_setting('timezone');"` (UTC görmelisiniz).
2. Migrasyon (PowerShell): `$env:DATABASE_URL = "<DATABASE_MIGRATE_URL değeri>"; pnpm db:migrate status` ardından `pnpm db:migrate up`.
3. `pnpm db:migrate status` hepsini "uygulanan" göstermeli. Bu, `scripts/migrate.mjs`'in gerçek PostgreSQL ile ilk kez çalışmasıdır (şimdiye dek yalnız PGlite ile sınandı); hata olursa data-architect/devops'a bildirin.
4. İsteğe bağlı: hak defterinde yetki sınaması: `akademi_app` ile bağlanıp `UPDATE paket.hak_defteri ...` komutu "permission denied" (yetki) veya tetikleyici hatası vermeli.
5. Yedek denemesi bir kez: `pg_dump -Fc -U akademi_migrate akademi_dev -f akademi_dev.dump` ve ayrı bir veritabanına `pg_restore`. (Dump dosyasını depoya koymayın.)

## 7. Riskler ve notlar
- Windows'ta yol ve satır sonu (CRLF/LF) farkı; CI Linux'ta koşar, `.editorconfig` LF kullanır.
- Canlı Linux'ta büyük/küçük harf duyarlı dosya adları; yerelde yakalanmayabilir.
- Parola kaybı: parola yöneticisi dışında saklamayın. Sızarsa ilgili rol parolasını `ALTER ROLE ... PASSWORD` ile değiştirin.
- Kaldırma/yeniden kurma veri klasörünü silebilir; önce `pg_dump` alın.
- WSL2 şimdilik gerekmez; Docker kullanılmaz.

## 8. Gerçek kurulum notları (2026-11-05)
- `winget install PostgreSQL.PostgreSQL.18` (EDB 18.6) yükleyicisi, Türkçe Windows'ta varsayılan yerel ayar adı `Turkish_Türkiye.1254` içindeki "ü" yüzünden `initdb` adımında çöktü; program dosyaları yerleşti ama küme açılmadı.
- Çözüm: `initdb --encoding=UTF8 --locale=C --locale-provider=icu --icu-locale=en-US --auth=scram-sha-256` elle çalıştırıldı (veri klasörü `C:\Program Files\PostgreSQL\18\data`). `en-US` ICU bilinçli: Türkçe `lower()` e-posta tekilliğini bozar; Türkçe sıralama gerekirse sütun bazında `tr-x-icu`.
- `postgresql.conf`: `timezone`/`log_timezone` UTC, yalnız localhost dinler.
- Sunucu şimdilik kullanıcı süreci olarak `pg_ctl start` ile çalışıyor (Windows hizmeti DEĞİL, yeniden başlatmada kalkmaz). Hizmet için yönetici PowerShell'de: `& "C:\Program Files\PostgreSQL\18\bin\pg_ctl.exe" register -N postgresql-x64-18 -D "C:\Program Files\PostgreSQL\18\data" -S auto` ve `Start-Service postgresql-x64-18`.
- Roller ve veritabanları 4. bölümdeki gibi; yetkiler `db/grants/akademi_app.sql`. Parolalar `.env.local` içinde (git'e girmez).
- Doğrulandı: `scripts/migrate.mjs up` gerçek PostgreSQL'de iki veritabanında çalıştı; `akademi_app` ile hak defterinde UPDATE/DELETE ve şema altında CREATE reddedildi.
