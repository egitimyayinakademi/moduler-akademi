-- Uygulama rolünün yetkileri. Migrasyonlardan sonra, akademi_migrate ile bağlıyken
-- her veritabanında (akademi_dev, akademi_test) çalıştırılır. Yeni tablo/şema eklendikçe güncellenir.
-- Hak defteri ve denetim kaydında yalnız INSERT/SELECT (tetikleyiciler ikinci kilittir).
GRANT USAGE ON SCHEMA kimlik, kisi, sistem, paket TO akademi_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA kimlik, kisi, paket TO akademi_app;
REVOKE UPDATE, DELETE, TRUNCATE ON paket.hak_defteri, sistem.denetim_kaydi FROM akademi_app;
GRANT SELECT, INSERT ON paket.hak_defteri, sistem.denetim_kaydi TO akademi_app;
GRANT SELECT ON ALL TABLES IN SCHEMA sistem TO akademi_app;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA sistem TO akademi_app;
-- Yetki katalogu uygulamadan degistirilemez (B-6): tohum/ayar yalniz migrasyonla. kullanici_rol yazimi uygulamanin isidir.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON kimlik.rol, kimlik.izin, kimlik.rol_izin FROM akademi_app;
GRANT SELECT ON kimlik.rol, kimlik.izin, kimlik.rol_izin TO akademi_app;
-- Idempotency kayitlari (0006): anahtari kapmak icin INSERT; tamamlaninca yaniti yazmak icin yalniz ilgili kolonlarda UPDATE.
-- DELETE yok (temizlik yonetim isi); anahtar/parmak_izi degistirilemez.
GRANT SELECT, INSERT ON sistem.idempotency_kaydi TO akademi_app;
GRANT UPDATE (durum, govde, icerik_turu, tamamlandi, bitis_at) ON sistem.idempotency_kaydi TO akademi_app;
-- Giris ve oturum (0007): en az yetki. Satirlar silinmez (temizlik yonetim isi); ozet/kullanici/bitis kolonlari degistirilemez.
-- Yukaridaki kimlik semasi genel GRANT'i bunlara da yetki verdigi icin once geri alinir (tablo duzeyi REVOKE kolon yetkisini de kaldirir).
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON kimlik.oturum, kimlik.dogrulama_kodu, kimlik.giris_siniri, kimlik.kullanici_yetki FROM akademi_app;
GRANT SELECT, INSERT ON kimlik.oturum, kimlik.dogrulama_kodu, kimlik.giris_siniri TO akademi_app;
GRANT UPDATE (son_kullanim_at, iptal_at, yeniden_dogrulama_at) ON kimlik.oturum TO akademi_app;
GRANT UPDATE (deneme_sayisi, bitis_at, kullanildi_at) ON kimlik.dogrulama_kodu TO akademi_app;
GRANT UPDATE (sayac, pencere_bitis) ON kimlik.giris_siniri TO akademi_app;
GRANT SELECT ON kimlik.kullanici_yetki TO akademi_app;
-- Yumusak silme (0008, QA B-14): kullanici silinmez (silindi_at), rol kaldirma bitis_at ile olur. Oturum iptal tetikleyicileri
-- kimlik.oturum.iptal_at kolon yetkisiyle calisir.
REVOKE DELETE ON kimlik.kullanici, kimlik.kullanici_rol FROM akademi_app;
-- Ayarlar (0009): tohum migrasyonda; uygulama satir ekleyemez/silemez, kapsam/anahtar/birim degistiremez. FOR UPDATE kolon yetkisiyle calisir.
GRANT SELECT ON sistem.ayar TO akademi_app;
GRANT UPDATE (deger, surum, guncelleyen_id, guncelleme_at) ON sistem.ayar TO akademi_app;
-- Ice aktarim kaydi (0009): yalniz ekleme ve okuma.
GRANT SELECT, INSERT ON sistem.ice_aktarim_kaydi TO akademi_app;
-- Idempotency temizligi (0010): yalniz yonetim/migrate rolu; uygulama calistiramaz (DELETE yetkisi de yok).
REVOKE ALL ON FUNCTION sistem.idempotency_temizle(integer) FROM akademi_app;
-- Personel daveti (0011): yalniz ozet tutar. Eklenir ve okunur; yalniz bitis_at (gecersizlestirme) ve kullanildi_at (tek kullanim) degisir. Silme yok.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON kimlik.personel_davet FROM akademi_app;
GRANT SELECT, INSERT ON kimlik.personel_davet TO akademi_app;
GRANT UPDATE (bitis_at, kullanildi_at) ON kimlik.personel_davet TO akademi_app;
-- Ders temeli (0012): semada ALL TABLES yok, her tablo acik. Satir silinmez (aktif/bitis_at). Ogretmen profili kisi genel GRANT'inden DELETE aliyordu, geri alinir.
GRANT USAGE ON SCHEMA ders TO akademi_app;
GRANT SELECT, INSERT, UPDATE ON ders.brans, ders.kurs, ders.ogretmen_brans TO akademi_app;
REVOKE DELETE, TRUNCATE ON kisi.ogretmen_profili FROM akademi_app;
-- Ders oturumu (0013): seri yalniz eklenir ve okunur. Oturum satiri silinmez (iptal edilir); guncellenebilir kolonlar 02/12 listesi.
-- zaman_araligi uretilmis kolon, randevu_surum sonraki paketin tetikleyicisi (DEFINER) yazar: ikisi de uygulamaya kapali.
GRANT SELECT, INSERT ON ders.ders_serisi TO akademi_app;
GRANT SELECT, INSERT ON ders.ders_oturumu TO akademi_app;
GRANT UPDATE (kurs_id, ogretmen_id, baslangic_at, sure_dk, bitis_at, min_kontenjan, max_kontenjan, rezervasyon_kapanis_at, durum, yayinlanma_at,
  plan_degisti_at, tamamlanma_at, iptal_kaynak, iptal_gerekce, link_modu, ozel_link, surum, seriden_ayrildi_at, guncelleme_at) ON ders.ders_oturumu TO akademi_app;
-- Randevu ve yoklama zinciri (0014): randevu eklenir/okunur, yalniz durum ve iptal alanlari guncellenir (zaman_araligi tetikleyicide, DEFINER). Silme yok.
-- iptal_olayi ve yoklama yalniz ekleme (tetikleyiciler ikinci kilit). Katilim gorunumu salt okunur.
GRANT SELECT, INSERT ON ders.randevu, ders.iptal_olayi, ders.yoklama TO akademi_app;
GRANT UPDATE (durum, iptal_sonu_at, iptal_at, guncelleme_at) ON ders.randevu TO akademi_app;
GRANT SELECT ON ders.katilim_gorunumu TO akademi_app;
-- Ogrenci paketi (B-11, L-5): satin alinan paketin tutar/sure/ogrenci alanlari uygulamadan degistirilemez, silinemez. Yalniz hak_surum (bakiye tetikleyicisi) ve durum.
-- (kisi/paket genel GRANT'i yukarida UPDATE/DELETE verdigi icin once geri alinir; tablo duzeyi REVOKE kolon yetkisini de kaldirir.)
REVOKE UPDATE, DELETE ON paket.ogrenci_paketi FROM akademi_app;
GRANT UPDATE (hak_surum, durum) ON paket.ogrenci_paketi TO akademi_app;
-- Paket satisi ve odeme (0021, Faz 2 dilim 1): paket tanimi silinmez; kod/para birimi/kimlik degistirilemez. satis ve odeme YALNIZ eklenir ve okunur:
-- durum/hak degisimi paket.odeme_onayla ve paket.odeme_reddet DEFINER islevlerindedir (kararlar/04 madde 41). Finans ayari yalniz deger kolonlari guncellenir.
REVOKE DELETE, TRUNCATE ON paket.paket_tanimi FROM akademi_app;
REVOKE UPDATE ON paket.paket_tanimi FROM akademi_app;
GRANT UPDATE (ad, tur, brans_id, ders_sayisi, gecerlilik_gun, fiyat_kurus, kapsam, aktif, pasif_neden, surum, guncelleme_at) ON paket.paket_tanimi TO akademi_app;
REVOKE ALL ON paket.satis, paket.odeme, paket.finans_ayar FROM akademi_app;
GRANT SELECT, INSERT ON paket.satis, paket.odeme TO akademi_app;
GRANT SELECT ON paket.finans_ayar TO akademi_app;
GRANT UPDATE (deger, surum, guncelleyen_id, guncelleme_at) ON paket.finans_ayar TO akademi_app;
-- Dekont (0022, Faz 2 dilim 2): yalniz ekleme ve okuma; dosyanin kendisi tabloda degil. Odeme'de yalniz durum/ara_not/guncelleme_at guncellenir
-- (durum kisiti odeme_a_app_durum_kilidi tetikleyicisinde: yalniz acik durumlar arasi; basarili/reddedildi/iade yalniz DEFINER islevlerle).
REVOKE ALL ON paket.dekont FROM akademi_app;
GRANT SELECT, INSERT ON paket.dekont TO akademi_app;
GRANT UPDATE (durum, ara_not, guncelleme_at) ON paket.odeme TO akademi_app;
-- Yer tutma (0023, Faz 2 dilim 3): ekle/oku; yalniz durum ve kapanma_at guncellenir (acik -> iptal tetikleyicide). Gorunum salt okunur (security_invoker).
REVOKE ALL ON ders.yer_tutma, ders.yer_tutma_durumu FROM akademi_app;
GRANT SELECT, INSERT ON ders.yer_tutma TO akademi_app;
GRANT UPDATE (durum, kapanma_at) ON ders.yer_tutma TO akademi_app;
GRANT SELECT ON ders.yer_tutma_durumu TO akademi_app;
-- Iade ve hak duzeltme talepleri (0024, Faz 2 dilim 4): uygulama rolu yalniz OKUR; talep acma/karar/tamamlama DEFINER islevlerle (kararlar/04 madde 7, 41).
REVOKE ALL ON paket.iade_talebi, paket.hak_duzeltme_talebi FROM akademi_app;
GRANT SELECT ON paket.iade_talebi, paket.hak_duzeltme_talebi TO akademi_app;
-- Ice aktarim (0025, Faz 2 dilim 6): nesne tablosu yalniz ekleme ve okuma (paket kimligini DEFINER islev yazar); hak/paket yazimi paket.ice_aktar_paket ve ice_aktarim_iptal ile.
GRANT SELECT, INSERT ON sistem.ice_aktarim_nesne TO akademi_app;
GRANT EXECUTE ON FUNCTION paket.ice_aktar_paket(uuid, uuid, uuid, integer, timestamptz), paket.ice_aktarim_iptal(uuid) TO akademi_app;
-- Bildirim (0026, Faz 3 dilim 1): yalniz okuma; ekleme yok (uretim DEFINER bildirim.gonder); yalniz okundu_at guncellenir (RLS: kullanici yalniz kendi satirini okur/gunceller). Silme yok.
GRANT USAGE ON SCHEMA bildirim TO akademi_app;
REVOKE ALL ON bildirim.bildirim FROM akademi_app;
GRANT SELECT ON bildirim.bildirim TO akademi_app;
GRANT UPDATE (okundu_at) ON bildirim.bildirim TO akademi_app;
-- Zamanli isler (0027, Faz 3 dilim 2): worker yalniz bu iki argumansiz, idempotent DEFINER islevi cagirir (alici ve metin veritabani durumundan gelir).
GRANT EXECUTE ON FUNCTION bildirim.ders_hatirlatmalari_uret(), bildirim.hak_bitis_uyarilari_uret() TO akademi_app;
-- Sure sonu (0029): worker gunluk argumansiz, idempotent DEFINER isi cagirir; 'sure_sonu' turu uygulama rolunden dogrudan yazilamaz (tur kilidi).
GRANT EXECUTE ON FUNCTION paket.sure_sonu_isle() TO akademi_app;
-- Kartla odeme (0030): deneme tablosu yalniz okunur (RLS); yazim yalniz DEFINER islevlerle. odeme_onay_uygula ve kart_finansa_bildir kimseye acik degil.
REVOKE ALL ON paket.kart_odeme_denemesi FROM akademi_app;
GRANT SELECT ON paket.kart_odeme_denemesi TO akademi_app;
GRANT EXECUTE ON FUNCTION paket.kart_odeme_baslat(uuid), paket.kart_odeme_token_yaz(uuid, text), paket.kart_odeme_bul(text), paket.kart_mutabakat_adaylari(), paket.kart_belirsizleri_bildir(),
  paket.kart_odeme_sonuclandir(text, boolean, bigint, text, text) TO akademi_app;
-- Acilis eksikleri (0031): baglanti_alindi_at yalniz DEFINER islevden yazilir (kolon yetkisi yok). Banka bilgisi tek satir: ekleme/silme yok.
-- Sifre baglantisi personel_davet gibi: eklenir, okunur; yalniz bitis_at ve kullanildi_at degisir.
GRANT EXECUTE ON FUNCTION ders.baglanti_alindi(uuid) TO akademi_app;
REVOKE ALL ON paket.banka_bilgisi FROM akademi_app;
GRANT SELECT ON paket.banka_bilgisi TO akademi_app;
GRANT UPDATE (hesap_sahibi, banka_adi, iban, surum, guncelleyen_id, guncelleme_at) ON paket.banka_bilgisi TO akademi_app;
REVOKE ALL ON kimlik.parola_baglantisi FROM akademi_app;
GRANT SELECT, INSERT ON kimlik.parola_baglantisi TO akademi_app;
GRANT UPDATE (bitis_at, kullanildi_at) ON kimlik.parola_baglantisi TO akademi_app;
-- Veli islemleri (0032): iki RLS yardimcisi.
GRANT EXECUTE ON FUNCTION ders.rls_veli_randevu(uuid), ders.rls_veli_odeme(uuid) TO akademi_app;
-- Yasal metinler ve ders kaydi (0033): metin yalniz eklenir ve okunur; onay yalniz okunur (yazim DEFINER metin_onayla). ders_kaydi tablosuna hic yetki yok (baglanti yalniz DEFINER islevden).
-- kayit_izni_gecerli ve kayit_izni_eksik ic islevdir, uygulama rolune acilmaz.
REVOKE ALL ON kimlik.yasal_metin, kimlik.metin_onayi, ders.ders_kaydi FROM akademi_app;
GRANT SELECT, INSERT ON kimlik.yasal_metin TO akademi_app;
GRANT SELECT ON kimlik.metin_onayi TO akademi_app;
GRANT EXECUTE ON FUNCTION kimlik.yasal_metin_surumu(text), kimlik.kayit_izni_verebilir(uuid), kimlik.metin_onayla(text, integer, uuid, text), ders.kayit_durumu(uuid),
  ders.ders_kaydi_yaz(uuid, text), ders.ders_kaydi_kaldir(uuid), ders.ders_kaydi_ac(uuid), ders.ders_kaydi_bitisi(uuid), ders.kayit_alinabilir(uuid), ders.ders_kayitlarini_temizle() TO akademi_app;
-- Odev (0034) ve bekleme listesi (0035): tablolara hic yetki yok, her sey sahipligi denetleyen DEFINER islevlerden gecer. bekleme_bildir argumansiz worker isi.
REVOKE ALL ON ders.odev, ders.odev_durumu, ders.bekleme FROM akademi_app;
GRANT EXECUTE ON FUNCTION ders.odev_yaz(uuid, text, date), ders.odev_kaldir(uuid), ders.odev_oku(uuid), ders.odev_yapanlar(uuid), ders.ogrenci_odevleri(uuid), ders.odev_isaretle(uuid, uuid, boolean),
  ders.bekleme_gir(uuid, uuid), ders.bekleme_cik(uuid, uuid), ders.beklenen_dersler(uuid), ders.bekleyenler(uuid), bildirim.bekleme_bildir() TO akademi_app;
-- Duyuru (0036): gecmis yalniz okunur (RLS); gonderim yalniz DEFINER islevden. duyuru_alicilari ic islevdir, kimlik listesi uygulama rolune acilmaz.
REVOKE ALL ON bildirim.duyuru FROM akademi_app;
GRANT SELECT ON bildirim.duyuru TO akademi_app;
GRANT EXECUTE ON FUNCTION bildirim.duyuru_alici_sayisi(text, uuid), bildirim.duyuru_gonder(text, text, text, uuid) TO akademi_app;
-- Aranacaklar ve paket istegi (0039): tablolara hic yetki yok, her sey aktoru denetleyen DEFINER islevlerden gecer.
REVOKE ALL ON kisi.arama_takibi, paket.paket_istegi FROM akademi_app;
GRANT EXECUTE ON FUNCTION kisi.aranacaklar(), kisi.arama_isaretle(uuid, text), paket.istek_acik(uuid), paket.istek_gonder(uuid), paket.istekler(), paket.istek_kapat(uuid) TO akademi_app;
-- Ogretmen saat ucreti (0037): yalniz ekleme ve okuma (RLS: rapor.finans.goruntule / finans.duzenle).
REVOKE ALL ON kisi.ogretmen_ucreti FROM akademi_app;
GRANT SELECT, INSERT ON kisi.ogretmen_ucreti TO akademi_app;
-- Dis bildirim (0040): tablolara hic yetki yok. Kullanici islevleri yalniz aktorun kendi satirina, worker islevleri (teslim_*, abonelik_oldu) yalniz aktorsuz baglantida calisir. gecerli_abonelikler ic islevdir.
REVOKE ALL ON bildirim.abonelik, bildirim.tercih, bildirim.teslimat FROM akademi_app;
GRANT EXECUTE ON FUNCTION bildirim.abone_ol(uuid, text, text, text), bildirim.abonelik_birak(text), bildirim.eposta_acik(), bildirim.eposta_yaz(boolean),
  bildirim.teslim_al(text, integer), bildirim.teslim_bitir(uuid, text, boolean), bildirim.abonelik_oldu(uuid), bildirim.teslim_temizle() TO akademi_app;
