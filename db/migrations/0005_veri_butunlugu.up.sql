-- 0005_veri_butunlugu (up)
-- VERI ETKISI: Mevcut TABLO VERISI DEGISMEZ/SILINMEZ; yalniz kisit, indeks ve tetikleyici eklenir. Hesaplanan etkiler:
--  (1) paket.ogrenci_paketi'ne `hak_surum bigint NOT NULL DEFAULT 0` kolonu eklenir (PG11+ hizli, tablo yeniden yazilmaz);
--  (2) bu migrasyondaki kisitlar MEVCUT satirlari dogrular; ihlal eden satir varsa migrasyon (kendi transaction'i)
--      TUMUYLE GERI ALINIR, veri bozulmaz, ihlal giderilmeden uygulanamaz:
--      - hak_defteri: ayni odeme_id icin birden fazla 'verildi' satiri (B-1) VEYA odeme_id ile idem_anahtari'ndan
--        ikisi de bos 'verildi' satiri;
--      - kisi.ogrenci_profili: gelecek tarihli dogum_tarihi (B-8);
--      - kimlik.kullanici: normalize edilmis hali ayni olan telefonlar (B-5).
--      Hak defteri yalniz-ekleme oldugu icin ihlalli satir silinemez; canlida once tespit sorgusuyla incelenmelidir.
--      Gelistirme/test veritabanlarinda genelde bos.
--  NOT VALID + VALIDATE: CHECK'ler once NOT VALID (yeni satirlari hemen korur) sonra VALIDATE CONSTRAINT ile
--  mevcut satirlara uygulanir. Migrasyon tek transaction oldugu icin kilit penceresini KISALTMAZ; amaci ihlali
--  acik hata olarak yakalamak ve gerekirse (cok buyuk tabloda, canli sistemde) iki adimi ayri migrasyonlara
--  bolmeyi mumkun kilmaktir.
-- Kapsam: B-1 (odeme basina tek hak), B-2 (RR/SERIALIZABLE'da bakiye guvenligi), B-4 (TR gunu),
--  B-5 (telefon tekilligi), B-7 (paket durumu), B-8 (gelecek dogum tarihi). Bagimlilik: 0001..0004.
-- Odeme/finans akisina etkisi: odeme basina hak verme ARTIK DB'de tekildir; uygulama 'verildi' satirinda
--  odeme_id VEYA idem_anahtari vermek zorundadir ('acilis' turu serbesttir).
-- Not: B-2 cozumu her hak satirinda ogrenci_paketi satirini UPDATE eder; akademi_app'in bu tabloda (en az hak_surum
--  kolonunda) UPDATE yetkisi korunmalidir (kolon bazli kisitlama B-11 yapilirsa hak_surum eklenmeli).

-- B-1 ------------------------------------------------------------------------------------------
-- Ayni odeme iki kez hak veremez (idem anahtari unutulsa bile).
CREATE UNIQUE INDEX hak_defteri_odeme_verildi_uq ON paket.hak_defteri (odeme_id)
  WHERE tur = 'verildi' AND odeme_id IS NOT NULL;
-- 'verildi' kaynaksiz olamaz: odeme_id veya idem_anahtari zorunlu ('acilis' acilis bakiyesi icin ayri tur).
ALTER TABLE paket.hak_defteri ADD CONSTRAINT hak_defteri_verildi_kaynak
  CHECK (tur <> 'verildi' OR odeme_id IS NOT NULL OR idem_anahtari IS NOT NULL) NOT VALID;
ALTER TABLE paket.hak_defteri VALIDATE CONSTRAINT hak_defteri_verildi_kaynak;

-- B-2 + B-7 ------------------------------------------------------------------------------------
-- hak_surum: her hak satirinda tetikleyici paket satirini UPDATE eder. READ COMMITTED'da bu satir kilidi
-- eszamanli yazimlari siraya sokar ve toplam taze goruntuyle hesaplanir. REPEATABLE READ/SERIALIZABLE'da
-- islem goruntusunden sonra baska islem hak yazip commit ettiyse UPDATE 40001 (serialization_failure)
-- verir: bakiye ESKI goruntuyle hesaplanip negatife dusmez, cagiran yeniden dener.
ALTER TABLE paket.ogrenci_paketi ADD COLUMN hak_surum bigint NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION paket.hak_bakiye_negatif_olmasin() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  mevcut bigint;
  p_durum text;
  p_bas timestamptz;
  p_bit timestamptz;
BEGIN
  UPDATE paket.ogrenci_paketi SET hak_surum = hak_surum + 1
   WHERE id = NEW.ogrenci_paketi_id
  RETURNING durum, baslangic_at, bitis_at INTO p_durum, p_bas, p_bit;
  IF NOT FOUND THEN
    RETURN NEW;  -- paket yok: yabanci anahtar kisiti 23503 ile reddeder
  END IF;

  -- B-7: hak harcayan hareketler yalniz aktif ve gecerlilik penceresindeki pakette
  IF NEW.tur IN ('kullanildi', 'aktarim_cikis')
     AND (p_durum <> 'aktif' OR now() < p_bas OR now() > p_bit) THEN
    RAISE EXCEPTION 'Paket hak harcamaya uygun degil (paket=%, durum=%, gecerlilik=% .. %)',
      NEW.ogrenci_paketi_id, p_durum, p_bas, p_bit USING ERRCODE = 'check_violation';
  END IF;

  SELECT COALESCE(sum(adet), 0) INTO mevcut FROM paket.hak_defteri WHERE ogrenci_paketi_id = NEW.ogrenci_paketi_id;
  IF mevcut + NEW.adet < 0 THEN
    RAISE EXCEPTION 'Hak bakiyesi negatif olamaz (paket=%, mevcut=%, hareket=%)',
      NEW.ogrenci_paketi_id, mevcut, NEW.adet USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

-- B-4 ------------------------------------------------------------------------------------------
-- Varsayilan referans gun Europe/Istanbul takvim gunu (sunucu UTC olsa da 00:00-03:00 TR araligi dogru).
CREATE OR REPLACE FUNCTION kisi.yas_sinifi(dogum date, referans date DEFAULT (timezone('Europe/Istanbul', now()))::date)
RETURNS text LANGUAGE sql STABLE AS $$
  SELECT CASE
    WHEN date_part('year', age(referans, dogum)) < 13 THEN 'yas_13_alti'
    WHEN date_part('year', age(referans, dogum)) < 18 THEN 'yas_13_17'
    ELSE 'yas_18_ustu'
  END
$$;

-- B-8 ------------------------------------------------------------------------------------------
-- Gelecek dogum tarihi yok (TR gunune gore). Zaman ilerledikce kosul yalniz gevser; dump/restore guvenli.
ALTER TABLE kisi.ogrenci_profili ADD CONSTRAINT ogrenci_profili_dogum_gelecek_degil
  CHECK (dogum_tarihi <= (timezone('Europe/Istanbul', now()))::date) NOT VALID;
ALTER TABLE kisi.ogrenci_profili VALIDATE CONSTRAINT ogrenci_profili_dogum_gelecek_degil;

-- B-5 ------------------------------------------------------------------------------------------
-- Telefon normalize: yalniz rakamlar; TR ulusal bicimler (05XX.., 5XX.., 0090..) 90 on ekli E.164 rakamlarina
-- cevrilir. Bos/rakamsiz telefon NULL sayilir (tekillik disi). Tekil olan HESAP telefonudur: veli birden cok
-- cocuga tek hesapla baglanir (kisi.veli_ogrenci); cocuk hesabi veli telefonunu paylasamaz.
CREATE FUNCTION kimlik.telefon_normalize(t text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN d = '' THEN NULL
    WHEN d ~ '^00' THEN substr(d, 3)
    WHEN d ~ '^0[1-9]' AND length(d) = 11 THEN '90' || substr(d, 2)
    WHEN length(d) = 10 AND d ~ '^[1-9]' THEN '90' || d
    ELSE d
  END
  FROM (SELECT regexp_replace(COALESCE(t, ''), '\D', '', 'g') AS d) x
$$;
CREATE UNIQUE INDEX kullanici_telefon_uq ON kimlik.kullanici (kimlik.telefon_normalize(telefon))
  WHERE kimlik.telefon_normalize(telefon) IS NOT NULL;
