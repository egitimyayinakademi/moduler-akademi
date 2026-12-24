import { UygulamaHatasi, type HataKodu } from "@akademi/shared";

/** Bu sürümde `postgres` paketinin hata sınıfı: `instanceof` yerine ad, çünkü testler ve paket kopyaları ayrı sınıf görebilir. */
export interface PgHatasi extends Error {
  code: string;
  constraint_name?: string;
  table_name?: string;
  schema_name?: string;
}

export function pgHatasiMi(e: unknown): e is PgHatasi {
  return e instanceof Error && e.name === "PostgresError" && typeof (e as { code?: unknown }).code === "string";
}

/** Geçici: kilit zaman aşımı (55P03), kilitlenme (40P01), dizgisellik (40001). */
const YENIDEN_DENENIR = new Set(["40P01", "40001"]);
const MESGUL = new Set(["55P03", ...YENIDEN_DENENIR]);
export const MESGUL_RETRY_AFTER_SN = 1;

export const yenidenDenenirMi = (e: unknown): boolean => pgHatasiMi(e) && YENIDEN_DENENIR.has(e.code);
export const mesgulHatasiMi = (e: unknown): boolean => pgHatasiMi(e) && MESGUL.has(e.code);

/** Kısıt adı -> sözleşme kodu. Ortak sözleşmedir (02/15). Yanıta kısıt adı gitmez. */
const KISITLAR: Readonly<Record<string, { kod: HataKodu; parametreler?: Record<string, unknown> }>> = {
  kullanici_telefon_uq: { kod: "CAKISMA", parametreler: { alan: "telefon" } },
  kullanici_eposta_uq: { kod: "CAKISMA", parametreler: { alan: "eposta" } },
  brans_ad_uq: { kod: "CAKISMA", parametreler: { alan: "ad" } },
  kurs_brans_ad_uq: { kod: "CAKISMA", parametreler: { alan: "ad" } },
  ogretmen_profili_kullanici_uq: { kod: "CAKISMA", parametreler: { alan: "kullaniciId" } },
  // 0016 (B-49): telefonsuz davet bekleyen/aktif hesap, K-2 istisnasi dışında.
  kullanici_aktif_telefon: { kod: "DOGRULAMA_HATASI", parametreler: { alanlar: ["telefon"] } },
  kullanici_davet_telefon: { kod: "DOGRULAMA_HATASI", parametreler: { alanlar: ["telefon"] } },
  veli_ogrenci_aktif_uq: { kod: "DOGRULAMA_HATASI", parametreler: { alanlar: ["veliler"], kural: "VELI_TEKRAR" } },
  // Sonraki paketlerin kısıtları (0013, 0014): adlar 02_veri_modeli ile aynı.
  oturum_ogretmen_cakisma: { kod: "OGRETMEN_CAKISMA" },
  // 0013 tetikleyicisi (G-04): öğretmen kursun branşında aktif yetkinliğe sahip değil.
  oturum_yetkinlik: { kod: "OGRETMEN_YETKIN_DEGIL" },
  // Servis üretir: oturum_seri_sira_uq çakışması iç hatadır, kullanıcıya CAKISMA {} denmez. Diğer oturum_*/seri_* CHECK'ler varsayılan 23514 -> DOGRULAMA_HATASI.
  oturum_seri_sira_uq: { kod: "SUNUCU_HATASI" },
  randevu_ogrenci_cakisma: { kod: "OGRENCI_CAKISMA" },
  randevu_kontenjan: { kod: "KONTENJAN_DOLU" },
  // 0014 tetikleyicileri (rapor 11_data_0014): ders yayında değil/kapanış geçti; max indirimi; yoklamasız tamamlama.
  randevu_oturum_kapali: { kod: "DOGRULAMA_HATASI", parametreler: { kural: "RANDEVU_KAPALI" } },
  oturum_max_alti: { kod: "DOGRULAMA_HATASI", parametreler: { kural: "MAX_RANDEVUDAN_AZ" } },
  oturum_yoklama_eksik: { kod: "KATILIM_EKSIK" },
  // 0021 DEFINER islevleri ve tetikleyicileri (paket.odeme_onayla/odeme_reddet): yetki gercegi DB'de de dogrulanir.
  odeme_yetki: { kod: "YETKISIZ" },
  odeme_bulunamadi: { kod: "BULUNAMADI" },
  odeme_dort_goz: { kod: "IKINCI_ONAY_GEREKLI" },
  odeme_durum_gecis: { kod: "DOGRULAMA_HATASI", parametreler: { kural: "ODEME_DURUMU_UYGUN_DEGIL" } },
  satis_durum_gecis: { kod: "DOGRULAMA_HATASI", parametreler: { kural: "SATIS_DURUMU_UYGUN_DEGIL" } },
  paket_tanimi_ad_uq: { kod: "CAKISMA", parametreler: { alan: "ad" } },
  satis_indirim_gerekce: { kod: "DOGRULAMA_HATASI", parametreler: { alanlar: ["indirimGerekce"] } },
  // 0024 DEFINER islevleri (iade/hak duzeltme): yetki, durum, iki kisi onayi, hesap, uygunluk.
  // 0025 içe aktarım (paket.ice_aktar_paket / ice_aktarim_iptal ve tekil indeksler).
  ice_aktarim_yetki: { kod: "YETKISIZ" },
  ice_aktarim_bulunamadi: { kod: "BULUNAMADI" },
  ice_aktarim_paket_tanimi: { kod: "DOGRULAMA_HATASI", parametreler: { kural: "PAKET_KODU_BILINMIYOR" } },
  ice_aktarim_hak_gecersiz: { kod: "DOGRULAMA_HATASI", parametreler: { kural: "KALAN_HAK_GECERSIZ" } },
  ice_aktarim_kullanilmis: { kod: "CAKISMA", parametreler: { kural: "AKTARIM_KULLANILMIS" } },
  ice_aktarim_iptal_edildi: { kod: "CAKISMA", parametreler: { kural: "AKTARIM_ZATEN_IPTAL" } },
  ice_aktarim_uygulandi_uq: { kod: "CAKISMA", parametreler: { kural: "DOSYA_ZATEN_AKTARILDI" } },
  ice_aktarim_iptal_uq: { kod: "CAKISMA", parametreler: { kural: "AKTARIM_ZATEN_IPTAL" } },
  iade_yetki: { kod: "YETKISIZ" },
  iade_bulunamadi: { kod: "BULUNAMADI" },
  iade_durum: { kod: "DOGRULAMA_HATASI", parametreler: { kural: "IADE_DURUMU_UYGUN_DEGIL" } },
  iade_ikinci_onay: { kod: "IKINCI_ONAY_GEREKLI" },
  iade_talebi_ikinci_kisi: { kod: "IKINCI_ONAY_GEREKLI" },
  hak_duzeltme_ikinci_kisi: { kod: "IKINCI_ONAY_GEREKLI" },
  iade_hesap_degisti: { kod: "CAKISMA", parametreler: { kural: "IADE_HESABI_DEGISTI" } },
  iade_uygun_degil: { kod: "DOGRULAMA_HATASI", parametreler: { kural: "IADE_UYGUN_DEGIL" } },
  iade_neden: { kod: "DOGRULAMA_HATASI", parametreler: { alanlar: ["gerekce"] } },
  iade_ders_asimi: { kod: "DOGRULAMA_HATASI", parametreler: { alanlar: ["istenenDers"], kural: "IADE_DERS_ASIMI" } },
  iade_talebi_acik_uq: { kod: "CAKISMA", parametreler: { kural: "IADE_ACIK_TALEP" } },
  para_iade_toplam: { kod: "DOGRULAMA_HATASI", parametreler: { kural: "IADE_DERS_ASIMI" } },
  satis_net_pozitif: { kod: "DOGRULAMA_HATASI", parametreler: { alanlar: ["indirimKurus"] } },
  // 0030 kartla ödeme (iyzico): elle onay/ret kart sürerken kapalı; başlatma yalnız bekleyen havale/kart ödemesinde; saatlik deneme sınırı.
  odeme_kart_suruyor: { kod: "DOGRULAMA_HATASI", parametreler: { kural: "KART_ODEME_SURUYOR" } },
  kart_odeme_uygun_degil: { kod: "DOGRULAMA_HATASI", parametreler: { kural: "KART_ODEME_UYGUN_DEGIL" } },
  kart_odeme_sinir: { kod: "COK_ISTEK" },
  // 0033 yasal metinler ve ders kaydı.
  yasal_metin_pkey: { kod: "CAKISMA" },
  metin_onayi_bulunamadi: { kod: "BULUNAMADI" },
  metin_onayi_surum: { kod: "CAKISMA", parametreler: { kural: "METIN_DEGISTI" } },
  ders_kaydi_bulunamadi: { kod: "BULUNAMADI" },
  ders_kaydi_uygun_degil: { kod: "DOGRULAMA_HATASI", parametreler: { kural: "DERS_KAYDI_UYGUN_DEGIL" } },
  ders_kaydi_izin_eksik: { kod: "DOGRULAMA_HATASI", parametreler: { kural: "DERS_KAYDI_IZIN_EKSIK" } },
  // 0034 ödev, 0035 bekleme listesi, 0036 duyuru.
  odev_bulunamadi: { kod: "BULUNAMADI" },
  odev_uygun_degil: { kod: "DOGRULAMA_HATASI", parametreler: { kural: "ODEV_UYGUN_DEGIL" } },
  odev_son_tarih: { kod: "DOGRULAMA_HATASI", parametreler: { alanlar: ["sonTarih"], kural: "ODEV_SON_TARIH" } },
  bekleme_bulunamadi: { kod: "BULUNAMADI" },
  bekleme_kapali: { kod: "DOGRULAMA_HATASI", parametreler: { kural: "RANDEVU_KAPALI" } },
  bekleme_randevu_var: { kod: "CAKISMA", parametreler: { kural: "ZATEN_RANDEVU" } },
  bekleme_yer_var: { kod: "CAKISMA", parametreler: { kural: "BEKLEME_YER_VAR" } },
  bekleme_sinir: { kod: "CAKISMA", parametreler: { kural: "BEKLEME_SINIRI" } },
  // 0039 aranacaklar ve paket isteği.
  abonelik_oturum: { kod: "OTURUM_YOK" },
  arama_yetki: { kod: "YETKISIZ" },
  paket_istegi_bulunamadi: { kod: "BULUNAMADI" },
  paket_istegi_odeme_var: { kod: "CAKISMA", parametreler: { kural: "PAKET_ISTEGI_ODEME_VAR" } },
  duyuru_yetki: { kod: "YETKISIZ" },
  duyuru_alici_yok: { kod: "DOGRULAMA_HATASI", parametreler: { kural: "DUYURU_ALICI_YOK" } },
};

/**
 * Tek çeviri noktası: PostgreSQL hatası -> `UygulamaHatasi`. Eşlenemeyen PG hatası ve PG dışı hata aynen döner (500, süzülmüş günlük).
 * Kısıt adı, DETAIL ve ileti hiçbir koşulda yanıta geçmez.
 */
export function pgHataCevir(e: unknown): unknown {
  if (!pgHatasiMi(e)) return e;
  if (MESGUL.has(e.code)) {
    const h = new UygulamaHatasi("SUNUCU_MESGUL", { retryAfter: MESGUL_RETRY_AFTER_SN });
    h.cause = e;
    return h;
  }
  const kisit = e.constraint_name ? KISITLAR[e.constraint_name] : undefined;
  if (kisit && ["23505", "23P01", "23514"].includes(e.code)) return new UygulamaHatasi(kisit.kod, kisit.parametreler ?? {});
  switch (e.code) {
    case "23505":
    case "23P01":
      return new UygulamaHatasi("CAKISMA", {});
    case "23514":
      // paket.hak_bakiye_negatif_olmasin tetikleyicisi kısıt adı taşımaz.
      return new UygulamaHatasi(/bakiye/i.test(e.message) ? "HAK_YOK" : "DOGRULAMA_HATASI", {});
    case "23503":
      return new UygulamaHatasi("BULUNAMADI", {});
    default:
      return e;
  }
}

/**
 * Günlüğe yazılacak hata alanı. PG hatası için yalnız kod, kısıt, tablo: DETAIL öğrenci kimliği ve değer, ileti (22P02, RAISE) girdi ve kimlik taşır.
 * PG dışı hata eskisi gibi `err` serileştiricisine gider.
 */
export function gunlukHatasi(e: unknown): Record<string, unknown> {
  if (!pgHatasiMi(e)) return e === undefined ? {} : { err: e };
  return {
    pg: {
      kod: e.code,
      ...(e.constraint_name ? { kisit: e.constraint_name } : {}),
      ...(e.table_name ? { tablo: e.schema_name ? `${e.schema_name}.${e.table_name}` : e.table_name } : {}),
    },
  };
}
