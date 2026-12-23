-- 0038_randevu_bildirimleri (up)
-- KAPSAM: tek bir randevu icin uc eksik haber.
--   (a) Iptal: ogretmene haber gider (ogrenci ekrani iptalde "ogretmen bilgilendirilir" diyor ama bildirim uretilmiyordu); iptali akademi yaptiysa ogrenciye ve
--       18 yas alti ogrencinin velilerine de gider. Dersin tamaminin iptali 0027/0028'de, degismez.
--   (b) Akademi ogrenci adina randevu alinca (bir hak duser) ogrenciye ve velilerine haber gider.
--   (c) Odevi verilmis derse sonradan randevu alinirsa "Yeni ödev" bildirimi gider (0034 yalniz odev verilirken kayitli olanlara gonderir).
-- KIMIN YAPTIGI: iptal_olayi.kaynak yonetimin tekil iptalinde de 'ogrenci' yazilir (katilim gorunumu buna dayanir, degismez); bu yuzden olusturan_id'ye bakilir.
-- GUVENLIK: uretim yalniz DEFINER bildirim.gonder uzerinden; alicilar bildirim.ogrenci_alicilari (0028). Ogretmen metninde ogrenci adi YOK.
-- FINANS/HAK ETKISI: YOK. Randevu, hak defteri ve odeme satirlarina dokunmaz.
-- VERI ETKISI: mevcut veri degismez; yalniz bundan sonraki kayitlar bildirim uretir. Geri alma (down): tetikleyiciler ve islevler silinir, uretilmis bildirimler kalir.
-- Bagimlilik: 0014 (ders.randevu, ders.iptal_olayi), 0026, 0028, 0034. Yeni tablo ve uygulama yetkisi yok.

CREATE FUNCTION bildirim.randevu_ders_metni(p_kurs text, p_baslangic timestamptz) RETURNS text LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT left(p_kurs, 200) || ' dersi (' || to_char(p_baslangic AT TIME ZONE 'Europe/Istanbul', 'DD.MM.YYYY HH24:MI') || ')'
$$;
REVOKE ALL ON FUNCTION bildirim.randevu_ders_metni(text, timestamptz) FROM PUBLIC;

CREATE FUNCTION bildirim.randevu_iptali() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE d record; k record; ders text; kalan integer;
BEGIN
  SELECT r.ogrenci_id, r.oturum_id, o.baslangic_at, o.durum, ku.ad AS kurs_ad, p.kullanici_id AS ogretmen INTO d
    FROM ders.randevu r JOIN ders.ders_oturumu o ON o.id = r.oturum_id JOIN ders.kurs ku ON ku.id = o.kurs_id JOIN kisi.ogretmen_profili p ON p.id = o.ogretmen_id
   WHERE r.id = NEW.randevu_id;
  -- Baslamis ders icin haber gecikmistir; iptal edilen dersin kendi bildirimi var.
  IF NOT FOUND OR d.durum <> 'yayinda' OR d.baslangic_at <= clock_timestamp() THEN RETURN NULL; END IF;
  ders := bildirim.randevu_ders_metni(d.kurs_ad, d.baslangic_at);
  SELECT count(*) INTO kalan FROM ders.randevu r WHERE r.oturum_id = d.oturum_id AND r.id <> NEW.randevu_id AND r.durum IN ('onay_bekliyor', 'onaylandi');
  PERFORM bildirim.gonder(d.ogretmen, 'randevu.iptal', 'Bir randevu iptal edildi',
    ders || CASE WHEN kalan = 0 THEN ' için bir randevu iptal edildi, derste kayıtlı öğrenci kalmadı.' ELSE ' için bir randevu iptal edildi, ' || kalan::text || ' öğrenci kaldı.' END,
    '/program', 'randevu_iptal:' || NEW.id::text);
  IF NEW.olusturan_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM bildirim.ogrenci_alicilari(d.ogrenci_id) a WHERE a.kullanici_id = NEW.olusturan_id) THEN
    FOR k IN SELECT a.kullanici_id, a.veli, a.cocuk_ad FROM bildirim.ogrenci_alicilari(d.ogrenci_id) a LOOP
      PERFORM bildirim.gonder(k.kullanici_id, 'randevu.iptal', CASE WHEN k.veli THEN 'Randevu iptal edildi' ELSE 'Randevunuz iptal edildi' END,
        CASE WHEN k.veli THEN left(k.cocuk_ad, 100) || ': ' ELSE '' END || ders || ' randevusunu akademi iptal etti. Bir yanlışlık varsa akademiyi arayın.',
        CASE WHEN k.veli THEN '/cocuk-program' ELSE '/randevularim' END, 'randevu_iptal:' || NEW.id::text);
    END LOOP;
  END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION bildirim.randevu_iptali() FROM PUBLIC;

CREATE TRIGGER iptal_olayi_z_randevu_bildirim AFTER INSERT ON ders.iptal_olayi
  FOR EACH ROW WHEN (NEW.kaynak IN ('ogrenci', 'yonetim', 'istisna', 'plan_itirazi'))
  EXECUTE FUNCTION bildirim.randevu_iptali();

CREATE FUNCTION bildirim.randevu_alindi() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE d record; k record; ders text; kendisi boolean;
BEGIN
  SELECT o.baslangic_at, ku.ad AS kurs_ad, od.oturum_id IS NOT NULL AS odev_var, od.son_tarih INTO d
    FROM ders.ders_oturumu o JOIN ders.kurs ku ON ku.id = o.kurs_id LEFT JOIN ders.odev od ON od.oturum_id = o.id AND od.silindi_at IS NULL
   WHERE o.id = NEW.oturum_id;
  IF NOT FOUND OR d.baslangic_at <= clock_timestamp() THEN RETURN NULL; END IF;
  ders := bildirim.randevu_ders_metni(d.kurs_ad, d.baslangic_at);
  kendisi := NEW.olusturan_id IS NULL OR EXISTS (SELECT 1 FROM bildirim.ogrenci_alicilari(NEW.ogrenci_id) a WHERE a.kullanici_id = NEW.olusturan_id);
  FOR k IN SELECT a.kullanici_id, a.veli, a.cocuk_ad FROM bildirim.ogrenci_alicilari(NEW.ogrenci_id) a LOOP
    IF NOT kendisi THEN
      PERFORM bildirim.gonder(k.kullanici_id, 'randevu.alindi', 'Randevu alındı',
        CASE WHEN k.veli THEN left(k.cocuk_ad, 100) || ': ' ELSE '' END || ders || ' için akademi randevu aldı.',
        CASE WHEN k.veli THEN '/cocuk-program' ELSE '/randevularim' END, 'randevu_alindi:' || NEW.id::text);
    END IF;
    IF d.odev_var THEN -- metin ve tekrar anahtari 0034 ile ayni: ayni odev icin ikinci bildirim cikmaz
      PERFORM bildirim.gonder(k.kullanici_id, 'odev.verildi', 'Yeni ödev',
        CASE WHEN k.veli THEN left(k.cocuk_ad, 100) || ': ' ELSE '' END || left(d.kurs_ad, 200) || ' dersinin ödevi var.'
          || CASE WHEN d.son_tarih IS NULL THEN '' ELSE ' Son tarih: ' || to_char(d.son_tarih, 'DD.MM.YYYY') || '.' END,
        CASE WHEN k.veli THEN '/cocuk-odevler' ELSE '/odevlerim' END,
        'oturum:' || NEW.oturum_id::text || CASE WHEN k.veli THEN ':' || NEW.ogrenci_id::text ELSE '' END);
    END IF;
  END LOOP;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION bildirim.randevu_alindi() FROM PUBLIC;

CREATE TRIGGER randevu_z_alindi_bildirim AFTER INSERT ON ders.randevu
  FOR EACH ROW WHEN (NEW.durum = 'onaylandi')
  EXECUTE FUNCTION bildirim.randevu_alindi();
