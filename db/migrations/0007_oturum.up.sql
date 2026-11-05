-- 0007_oturum (up)
-- VERI ETKISI:
--  (1) Yeni tablolar kimlik.oturum, kimlik.dogrulama_kodu, kimlik.giris_siniri ve gorunum kimlik.kullanici_yetki (bos baslar).
--      Parola ozeti alani 0001'de zaten var (kimlik.kullanici.parola_hash): kolon eklenmez, mevcut deger degismez.
--  (2) Izin katalogu paylasilan anahtarlarla (packages/shared/src/yetki.ts, ekip/kararlar/06) hizalanir. Eski kodlar yeni
--      koda TASINIR, mevcut rol_izin satirlari korunur: iade.onay -> iade.onayla, hak.duzeltme_onay -> hak.duzelt.onayla,
--      ogrenci.oku -> ogrenci.goruntule, ogrenci.yaz -> ogrenci.duzenle, paket.oku -> paket.goruntule,
--      paket.yaz -> paket.duzenle, kullanici.yonet -> personel.tam.
--      veli.baglanti ve denetim.oku katalogda kalir, hicbir role BAGLANMAZ (PLAN 3 matrisinde satirlari yok; varsayilan ret).
--  (3) kimlik.rol_izin PLAN Bolum 3 matrisiyle tohumlanir. Daha once elle eklenmis fazladan satir varsa SILINMEZ.
--  (4) paket.ogrenci_paketi.birim_deger_kurus ifadesi degisir (SET EXPRESSION tabloyu yeniden yazar, kisa sureli tablo
--      kilidi alir). Tum satirlarda ders_sayisi_anlik > 0 oldugu icin hesaplanan degerler AYNI kalir.
-- KVKK: oturum.ip/cihaz kisisel veridir. giris_siniri yalniz SHA-256 ozet tutar (e-posta/IP duz yazilmaz). Suresi gecmis
--  oturum, kod ve sinir satirlari yonetim isi ile temizlenmelidir (akademi_app DELETE yetkisi YOK); saklama suresi [DOGRULA].
-- Duz belirtec, duz kod ve giris bileti hicbir tabloda tutulmaz.
-- Bagimlilik: 0001..0006.

-- Oturum ---------------------------------------------------------------------------------------
CREATE TABLE kimlik.oturum (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kullanici_id          uuid NOT NULL REFERENCES kimlik.kullanici (id),
  belirtec_ozet         text NOT NULL UNIQUE CHECK (belirtec_ozet ~ '^[0-9a-f]{64}$'),   -- SHA-256 (hex)
  istemci               text NOT NULL CHECK (istemci IN ('web','mobil')),
  cihaz                 text,
  ip                    text,
  olusma_at             timestamptz NOT NULL DEFAULT now(),
  son_kullanim_at       timestamptz NOT NULL DEFAULT now(),
  bitis_at              timestamptz NOT NULL,
  iptal_at              timestamptz,
  yeniden_dogrulama_at  timestamptz
);
CREATE INDEX oturum_kullanici_idx ON kimlik.oturum (kullanici_id) WHERE iptal_at IS NULL;
CREATE INDEX oturum_bitis_idx ON kimlik.oturum (bitis_at);

-- Dogrulama kodu -------------------------------------------------------------------------------
-- kod_ozet = HMAC-SHA256(anahtar: duz giris bileti, ileti: kod). Bilet DB'de yalniz SHA-256 ozetiyle durdugu icin
-- veritabani sizsa bile 6 haneli kod ozetten kaba kuvvetle cikarilamaz.
CREATE TABLE kimlik.dogrulama_kodu (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kullanici_id   uuid NOT NULL REFERENCES kimlik.kullanici (id),
  amac           text NOT NULL CHECK (amac IN ('giris')),
  bilet_ozet     text NOT NULL UNIQUE CHECK (bilet_ozet ~ '^[0-9a-f]{64}$'),
  kod_ozet       text NOT NULL CHECK (kod_ozet ~ '^[0-9a-f]{64}$'),
  deneme_sayisi  integer NOT NULL DEFAULT 0 CHECK (deneme_sayisi >= 0),
  olusma_at      timestamptz NOT NULL DEFAULT now(),
  bitis_at       timestamptz NOT NULL,
  kullanildi_at  timestamptz
);
CREATE INDEX dogrulama_kodu_kullanici_idx ON kimlik.dogrulama_kodu (kullanici_id, amac) WHERE kullanildi_at IS NULL;
CREATE INDEX dogrulama_kodu_bitis_idx ON kimlik.dogrulama_kodu (bitis_at);

-- Giris denemesi sinirlama (sabit pencereli sayac). Atomik: INSERT .. ON CONFLICT DO UPDATE.
CREATE TABLE kimlik.giris_siniri (
  kapsam         text NOT NULL CHECK (kapsam IN ('giris_hesap','giris_ip','kod_ip','yeniden_hesap')),
  anahtar_ozet   text NOT NULL CHECK (anahtar_ozet ~ '^[0-9a-f]{64}$'),
  sayac          integer NOT NULL CHECK (sayac >= 0),
  pencere_bitis  timestamptz NOT NULL,
  PRIMARY KEY (kapsam, anahtar_ozet)
);
CREATE INDEX giris_siniri_pencere_idx ON kimlik.giris_siniri (pencere_bitis);

-- Gecerli (suresi dolmamis) rollerden hesaplanan yetki ozeti; her istekte taze okunur.
CREATE VIEW kimlik.kullanici_yetki AS
SELECT
  k.id AS kullanici_id,
  ARRAY(SELECT kr.rol_kod FROM kimlik.kullanici_rol kr
         WHERE kr.kullanici_id = k.id AND (kr.bitis_at IS NULL OR kr.bitis_at > now())
         ORDER BY kr.rol_kod) AS roller,
  ARRAY(SELECT r.kod FROM kimlik.kullanici_rol kr JOIN kimlik.rol r ON r.kod = kr.rol_kod
         WHERE kr.kullanici_id = k.id AND (kr.bitis_at IS NULL OR kr.bitis_at > now()) AND r.personel
         ORDER BY r.kod) AS personel_roller,
  ARRAY(SELECT DISTINCT r.hesap_turu FROM kimlik.kullanici_rol kr JOIN kimlik.rol r ON r.kod = kr.rol_kod
         WHERE kr.kullanici_id = k.id AND (kr.bitis_at IS NULL OR kr.bitis_at > now())
         ORDER BY r.hesap_turu) AS turler,
  ARRAY(SELECT DISTINCT ri.izin_kod FROM kimlik.kullanici_rol kr JOIN kimlik.rol_izin ri ON ri.rol_kod = kr.rol_kod
         WHERE kr.kullanici_id = k.id AND (kr.bitis_at IS NULL OR kr.bitis_at > now())
         ORDER BY ri.izin_kod) AS izinler
FROM kimlik.kullanici k;

-- Izin katalogu --------------------------------------------------------------------------------
-- Alan x seviye anahtarlari (yetki.ts seviyedenIzinler)
INSERT INTO kimlik.izin (kod, aciklama)
SELECT a.alan || '.' || s.seviye, a.ad || ': ' || s.ad
FROM (VALUES
  ('ogrenci', 'Öğrenciler'), ('takvim', 'Takvim ve planlama'), ('randevu', 'Randevular'),
  ('paket', 'Paketler ve ücretler'), ('finans', 'Finans ve dekont onayı'), ('iade', 'İade onayı'),
  ('hak_duzeltme', 'Hak düzeltme'), ('bildirim', 'Bildirimler'), ('destek', 'Destek talepleri'),
  ('ayar', 'Ayarlar'), ('personel', 'Personel ve yetkiler')
) a (alan, ad)
CROSS JOIN (VALUES ('goruntule', 'görüntüle'), ('duzenle', 'düzenle'), ('tam', 'tam')) s (seviye, ad);

-- Iki kisi onayi (ekip/kararlar/06) ve hesap turu izinleri (yetki.ts TUR_IZIN). iade.talep ve hak.duzelt 0001'de var.
INSERT INTO kimlik.izin (kod, aciklama) VALUES
  ('iade.onayla',             'İade talebini onaylama (talep eden olamaz)'),
  ('hak.duzelt.onayla',       'Hak düzeltmesini onaylama (talep eden olamaz)'),
  ('oturum.kendi.goruntule',  'Öğretmen: kendi ders oturumlarını görme'),
  ('yoklama.kendi.gir',       'Öğretmen: kendi dersinin yoklamasını girme'),
  ('randevu.kendi.goruntule', 'Öğrenci: kendi randevularını görme'),
  ('randevu.kendi.olustur',   'Öğrenci: kendine randevu alma'),
  ('randevu.kendi.iptal',     'Öğrenci: kendi randevusunu iptal etme'),
  ('hak.kendi.goruntule',     'Öğrenci: kendi hak bakiyesini görme'),
  ('odeme.kendi.goruntule',   'Öğrenci: kendi ödemelerini görme'),
  ('cocuk.goruntule',         'Veli: kendi çocuğunu görme'),
  ('cocuk.randevu.goruntule', 'Veli: çocuğunun randevularını görme'),
  ('odeme.cocuk.goruntule',   'Veli: çocuğunun ödemelerini görme'),
  ('odeme.cocuk.yap',         'Veli: çocuğu için ödeme yapma');

-- Eski kodlar yeni anahtara tasinir (varsa mevcut rol baglantilari korunur).
UPDATE kimlik.rol_izin ri SET izin_kod = t.yeni
FROM (VALUES
  ('iade.onay', 'iade.onayla'), ('hak.duzeltme_onay', 'hak.duzelt.onayla'),
  ('ogrenci.oku', 'ogrenci.goruntule'), ('ogrenci.yaz', 'ogrenci.duzenle'),
  ('paket.oku', 'paket.goruntule'), ('paket.yaz', 'paket.duzenle'),
  ('kullanici.yonet', 'personel.tam')
) t (eski, yeni)
WHERE ri.izin_kod = t.eski;
DELETE FROM kimlik.izin
 WHERE kod IN ('iade.onay', 'hak.duzeltme_onay', 'ogrenci.oku', 'ogrenci.yaz', 'paket.oku', 'paket.yaz', 'kullanici.yonet');

-- Rol-izin tohumu: PLAN Bolum 3 matrisi (0 yok, 1 goruntule, 2 duzenle, 3 tam). Sutun sirasi PLAN tablosuyla aynidir.
-- Seviye birikimlidir; iade ve hak_duzeltme satirinda en az "duzenle" olan rol talep + onay iznini de alir (kararlar/06).
INSERT INTO kimlik.rol_izin (rol_kod, izin_kod)
SELECT s.rol_kod, i.izin_kod
FROM (
  SELECT m.alan, r.rol_kod, r.duzey
  FROM (VALUES
    --                 super yon. fin. pla. des.
    ('ogrenci',          3,   3,   1,   1,   2),
    ('takvim',           3,   3,   1,   3,   1),
    ('randevu',          3,   3,   1,   3,   2),
    ('paket',            3,   3,   1,   1,   1),
    ('finans',           3,   3,   3,   0,   1),
    ('iade',             3,   2,   2,   0,   0),
    ('hak_duzeltme',     3,   2,   0,   0,   0),
    ('bildirim',         3,   3,   1,   1,   3),
    ('destek',           3,   3,   2,   2,   3),
    ('ayar',             3,   2,   0,   0,   0),
    ('personel',         3,   0,   0,   0,   0)
  ) m (alan, sup, yon, fin, pla, des)
  CROSS JOIN LATERAL (VALUES
    ('super_yonetici', m.sup), ('yonetici', m.yon), ('finans', m.fin), ('planlama', m.pla), ('destek', m.des)
  ) r (rol_kod, duzey)
) s
JOIN LATERAL (
  SELECT s.alan || '.goruntule' AS izin_kod WHERE s.duzey >= 1
  UNION ALL SELECT s.alan || '.duzenle' WHERE s.duzey >= 2
  UNION ALL SELECT s.alan || '.tam' WHERE s.duzey >= 3
  UNION ALL SELECT x.kod FROM (VALUES
      ('iade', 'iade.talep'), ('iade', 'iade.onayla'),
      ('hak_duzeltme', 'hak.duzelt'), ('hak_duzeltme', 'hak.duzelt.onayla')
    ) x (alan, kod) WHERE x.alan = s.alan AND s.duzey >= 2
) i ON true
ON CONFLICT DO NOTHING;

INSERT INTO kimlik.rol_izin (rol_kod, izin_kod) VALUES
  ('ogretmen', 'oturum.kendi.goruntule'), ('ogretmen', 'yoklama.kendi.gir'),
  ('ogrenci', 'randevu.kendi.goruntule'), ('ogrenci', 'randevu.kendi.olustur'), ('ogrenci', 'randevu.kendi.iptal'),
  ('ogrenci', 'hak.kendi.goruntule'), ('ogrenci', 'odeme.kendi.goruntule'),
  ('veli', 'cocuk.goruntule'), ('veli', 'cocuk.randevu.goruntule'),
  ('veli', 'odeme.cocuk.goruntule'), ('veli', 'odeme.cocuk.yap')
ON CONFLICT DO NOTHING;

-- 0 dersli paket ------------------------------------------------------------------------------
-- ders_sayisi_anlik > 0 CHECK'i 0004'ten beri VAR; ancak uretilmis kolon CHECK'ten once hesaplandigi icin 0 derste
-- kisit yerine 22012 (division by zero) doguyordu. NULLIF ile ifade guvenli hale gelir, red artik CHECK'ten (23514) gelir.
ALTER TABLE paket.ogrenci_paketi
  ALTER COLUMN birim_deger_kurus SET EXPRESSION AS (net_tutar_kurus / NULLIF(ders_sayisi_anlik, 0));
