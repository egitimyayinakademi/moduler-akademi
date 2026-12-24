/**
 * Sunucu hata sözleşmesi: sunucu yalnız `kod` + `parametreler` döner; metin istemcidedir
 * (karar A-10). Bilinmeyen kod genel metne düşer, ham sunucu metni hiç gösterilmez.
 */
export type HataParametreleri = Record<string, string | number>;

const SABLONLAR = {
  IPTAL_SURESI_GECTI: "İptal süresi geçti. Randevuyu başlamadan en az {saat} saat önce iptal edebilirsiniz.",
  RANDEVU_BULUNAMADI: "Bu randevu bulunamadı. Liste yenilendi, tekrar deneyin.",
  RANDEVU_ZATEN_IPTAL: "Bu randevu zaten iptal edilmiş.",
  YETKISIZ: "Bu işlem için yetkiniz yok.",
  // Numaralandırma yok: e-posta mı şifre mi yanlış, hesap var mı, belli edilmez.
  GIRIS_BASARISIZ: "E-posta veya şifre eşleşmedi. Bilgilerinizi kontrol edip tekrar deneyin.",
  // Neden belli edilmez: süresi mi dolmuş, kullanılmış mı, hiç var mıydı.
  DAVET_GECERSIZ: "Bu davet bağlantısı kullanılamıyor. Yeni bir bağlantı için yöneticinizle görüşün.",
  KOD_GECERSIZ: "Kod doğrulanamadı. Yanlış yazılmış ya da süresi dolmuş olabilir; kontrol edin veya geri dönüp yeni kod isteyin.",
  COK_FAZLA_DENEME: "Çok fazla deneme yapıldı. Güvenliğiniz için giriş geçici olarak durduruldu; {sure} sonra tekrar deneyin.",
  COK_ISTEK: "Çok sık istek gönderildi. Biraz bekleyip tekrar deneyin.",
  OTURUM_YOK: "Girişinizin süresi doldu. Devam etmek için yeniden giriş yapın.",
  KIMLIK_GEREKLI: "Girişinizin süresi doldu. Devam etmek için yeniden giriş yapın.",
  YENIDEN_DOGRULAMA_GEREKLI: "Bu işlem için şifrenizle kimliğinizi yeniden doğrulamanız gerekir.",
  IKINCI_ONAY_GEREKLI: "Bu işlemi talep eden kişi onaylayamaz. Başka bir yetkilinin onayı gerekir.",
  DOGRULAMA_HATASI: "Girdiğiniz bilgiler geçerli görünmüyor. Kontrol edip tekrar deneyin.",
  ISTEMCI_BASLIGI_GEREKLI: "İstek güvenlik denetiminden geçemedi. Sayfayı yenileyip tekrar deneyin.",
  KOKEN_REDDEDILDI: "İstek güvenlik denetiminden geçemedi. Sayfayı yenileyip tekrar deneyin.",
  BULUNAMADI: "Aradığınız kayıt bulunamadı. Liste değişmiş olabilir; yenileyip tekrar deneyin.",
  KONTENJAN_DOLU: "Bu dersin kontenjanı doldu. Başka bir ders seçebilirsiniz.",
  CAKISMA: "Bu kayıt başka bir işlemle çakışıyor. Yenileyip tekrar deneyin.",
  HAK_YOK: "Bu ders için geçerli hakkınız yok. Paketlerim sayfasından yeni paket isteyebilirsiniz.",
  OGRENCI_CAKISMA: "Bu saatte başka dersiniz var.",
  OGRETMEN_CAKISMA: "Bu öğretmenin bu saatte başka dersi var. Başka bir saat ya da öğretmen seçin.",
  OGRETMEN_YETKIN_DEGIL: "Bu öğretmen bu dersin branşında henüz yetkin görünmüyor. Başka bir öğretmen seçin ya da akademiyle görüşün.",
  KATILIM_EKSIK: "{eksikSayisi} öğrencinin katılımı girilmedi.",
  KATILIM_VAR: "Bu derste katılım girilmiş. Dersi tamamlayın ya da akademiyle görüşün.",
  PLAN_ONIZLEME_ESKI: "Etkilenen öğrenciler değişti. Yeni listeyi görüp tekrar onaylayın.",
  SUNUCU_MESGUL: "Şu an yoğunluk var. Birazdan tekrar deneyin.",
  IDEMPOTENCY_ANAHTARI_GEREKLI: "İşlem tamamlanamadı. Sayfayı yenileyip tekrar deneyin.",
  IDEMPOTENCY_CAKISMASI: "Aynı işlem farklı bilgilerle tekrarlandı. Sayfayı yenileyip tekrar deneyin.",
  IDEMPOTENCY_ISLENIYOR: "Bu işlem hâlâ sürüyor. Birkaç saniye bekleyin, tekrar göndermeyin.",
  ISTEMCI_SURUMU_ESKI: "Uygulamanın yeni sürümü var. Devam etmek için güncelleyin.",
  SUNUCU_HATASI: "Sunucuda bir sorun oluştu. Lütfen biraz sonra tekrar deneyin.",
  BAGLANTI_YOK: "Sunucuya ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin.",
  BILINMEYEN: "Beklenmeyen bir sorun oluştu. Lütfen tekrar deneyin.",
} as const;

/**
 * `parametreler.kural` ile gelen randevu kuralları (kararlar/13). Kural bilinirse kodun genel metni yerine bu kullanılır.
 * Başka kişinin verisi (ad, saat) yok; `mevcut` yalnız sayı.
 */
const KURAL_SABLONLARI: Record<string, string> = {
  PAKET_ISTEGI_ODEME_VAR: "Bekleyen bir ödeme var. Önce onu tamamlayın; onaylanınca ders hakkı açılır.",
  ZATEN_RANDEVU: "Bu derste zaten randevunuz var. Randevularım sayfasından görebilirsiniz.",
  ODEV_UYGUN_DEGIL: "Bu derse ödev verilemez. Ders iptal edilmiş ya da henüz yayınlanmamış.",
  ODEV_SON_TARIH: "Son tarih ders gününden önce ya da bir yıldan uzak olamaz.",
  BEKLEME_YER_VAR: "Bu derste yer açıldı. Beklemeden randevu alabilirsiniz.",
  BEKLEME_SINIRI: "Aynı anda daha fazla ders için bekleyemezsiniz. Önce beklediğiniz derslerden birinden vazgeçin.",
  DUYURU_ALICI_YOK: "Seçtiğiniz grupta duyuruyu alacak kimse yok.",
  RANDEVU_KAPALI: "Bu ders artık randevuya açık değil. Başka bir ders seçebilirsiniz.",
  OGRENCI_PASIF: "Öğrenci hesabı şu an pasif olduğu için randevu işlemi yapılamıyor. Akademiyle görüşün.",
  RANDEVU_DURUMU_UYGUN_DEGIL: "Bu randevu mevcut durumunda bu işleme uygun değil. Liste yenilendi, kontrol edip tekrar deneyin.",
  RANDEVU_VAR: "Bu derste randevusu olan öğrenciler var. Önce randevuları iptal edin ya da dersi iptal edin.",
  KENDI_KAYDI: "Kendi kaydınız ya da velisi olduğunuz öğrenci için istisna veremezsiniz. Başka bir yetkili yapabilir.",
  MAX_RANDEVUDAN_AZ: "Kontenjan, mevcut randevu sayısı ({mevcut}) altına indirilemez. Daha yüksek bir sayı girin.",
  RANDEVULU_DEGISIKLIK: "Randevusu olan dersin saati ya da öğretmeni henüz değiştirilemez. Dersi iptal edip yenisini açabilirsiniz.",
  OTURUM_BASLAMIS: "Bu ders başladığı için saati ve öğretmeni değiştirilemez.",
  DERS_BASLADI_YONETIM_GEREKLI: "Ders başladığı için bu işlemi yalnız yönetim yapabilir. Akademi yönetimiyle iletişime geç.",
  DERS_BASLAMADI: "Bu ders henüz başlamadı. Yoklama ders başladıktan sonra girilebilir.",
  YOKLAMA_SURESI_GECTI: "Yoklama girme süresi geçti. Düzeltme için akademi yönetimine başvurun.",
  RANDEVU_LISTEDE_YOK: "Bu randevu dersin listesinde yok. Sayfayı yenileyip tekrar deneyin.",
  PLAN_DEGISMEDI: "Planda bir değişiklik yok. Değişiklik yapıp tekrar deneyin.",
  // Ders planlama formu (OTURUM_KURALLARI, packages/shared/src/ders-oturumu.ts). `kural` kod metninden önce gelir.
  // Not: `kural: BAGLANTI_YOK` (ders bağlantısı yok) ile `kod: BAGLANTI_YOK` (ağ yok) farklı şeylerdir; bu tablo yalnız `kural` içindir.
  BAGLANTI_YOK: "Yayınlamak için ders bağlantısı gerekir. Öğretmenin sabit odası tanımlı değil: Bağlantı alanında “Derse özel bağlantı” seçip Zoom ya da Meet adresini girin, ya da dersi taslak olarak kaydedin.",
  GECMIS_ZAMAN: "Ders zamanı geçmişte. Şimdiden sonraki bir tarih ve saat seçin.",
  KONTENJAN_TUTARSIZ: "Kontenjan tutarsız. Bireysel derste en az ve en çok 1 olmalı; en çok, en azdan küçük olamaz.",
  OGRETMEN_PASIF: "Bu öğretmen şu an pasif. Başka bir öğretmen seçin.",
  KURS_PASIF: "Bu kurs pasif, yeni ders açılamaz. Başka bir kurs seçin ya da kursu yeniden açın.",
  OTURUM_DURUMU_UYGUN_DEGIL: "Bu ders mevcut durumunda bu işleme uygun değil. Liste yenilendi, kontrol edip tekrar deneyin.",
  GEREKCE_GEREKLI: "Dersin başlamasına 24 saatten az kaldığı için saat ya da öğretmen değişikliğinde gerekçe yazmanız gerekir.",
  // P6: öğrenci ve veli kaydı (ekip/faz1/03_ekranlar 11, 21). Başka kişinin verisi yok.
  VELI_GEREKLI: "18 yaş altı öğrenci için veli bilgisi zorunlu.",
  VELI_BAGLANAMAZ: "18 yaş ve üstü öğrenciye veli bağlanamaz.",
  EPOSTA_GEREKLI: "Bu yaş için e-posta zorunlu.",
  TELEFON_GEREKLI: "Bu yaş için kendi telefon numarası zorunlu.",
  GIRISSIZ_HESAP: "Bu öğrencinin kendi girişi olmaz; e-posta ve telefon girilemez.",
  IKINCI_VELI_GEREKCE: "İkinci veli için gerekçe yazın.",
  EN_FAZLA_IKI_VELI: "Bir öğrencinin en fazla iki velisi olabilir.",
  YINELENEN_KAYIT: "Aynı ad ve doğum tarihiyle bir kayıt var.",
  VELI_TEKRAR: "Bu veli bu öğrenciye zaten bağlı.",
  HESAP_VAR: "Bu öğrencinin zaten giriş hesabı var. Sayfayı yenileyin.",
  VELI_EPOSTA_GEREKLI: "Veli e-postasıyla giriş yapar. Önce e-postasını yazın.",
  HESAP_YOK: "Bu öğrencinin kendi hesabı yok.",
  DAVET_GEREKMIYOR: "Bu hesap davet beklemiyor, yeni davet gerekmez.",
  DEGISIKLIK_YOK: "Değişiklik yok. Farklı bir değer yazın.",
  YAS_SINIFI_UYGUNSUZ: "Bu doğum tarihi hesabın yaş kurallarına uymuyor.",
  ZATEN_BIRINCIL: "Bu veli zaten birincil veli.",
  // Ders bağlantısı (kararlar/16).
  BAGLANTI_ACILMADI: "Ders bağlantısı dersten {dakika} dakika önce açılır. O zaman tekrar deneyin.",
  BAGLANTI_KAPALI: "Bu dersin bağlantısı artık açık değil. Ders bitmiş ya da iptal edilmiş olabilir.",
  BAGLANTI_EKLENMEMIS: "Bu derse henüz bağlantı eklenmemiş. Akademiyle görüşün.",
  // Yasal metinler ve ders kaydı (kararlar/17).
  METIN_DEGISTI: "Metin bu arada güncellendi. Yeni metni okuyup tekrar deneyin.",
  DERS_KAYDI_UYGUN_DEGIL: "Bu derse kayıt eklenemez. Kayıt, ders başladıktan sonra ve dersin bitiminden itibaren 30 gün içinde eklenir.",
  DERS_KAYDI_IZIN_EKSIK: "Bütün katılımcıların izni olmadığı için kayıt eklenemez.",
  DERS_KAYDI_YOK: "Bu dersin kaydı artık izlenemiyor. Süresi dolmuş ya da bir katılımcı iznini geri almış olabilir.",
  BAGLANTI_ALINDI: "Ders bağlantısını aldığınız için bu değişikliğe buradan itiraz edemezsiniz. Akademiyle görüşün.",
};

/** Sunucunun retryAfter (saniye) değerini okunur süreye çevirir; kod kilidinde 24 saate kadar çıkabilir. */
function sureMetni(saniye: unknown): string {
  if (typeof saniye !== "number" || !Number.isFinite(saniye) || saniye <= 0) return "birkaç dakika";
  const dakika = Math.ceil(saniye / 60);
  if (dakika < 60) return `${dakika} dakika`;
  return `${Math.ceil(dakika / 60)} saat`;
}

export type HataKodu = keyof typeof SABLONLAR;

export class ApiHata extends Error {
  readonly kod: string;
  readonly parametreler: HataParametreleri;
  constructor(kod: string, parametreler: HataParametreleri = {}) {
    super(kod);
    this.name = "ApiHata";
    this.kod = kod;
    this.parametreler = parametreler;
  }
}

function bilinenKod(kod: string): kod is HataKodu {
  return Object.prototype.hasOwnProperty.call(SABLONLAR, kod);
}

export function hataMetni(kod: string, parametreler: HataParametreleri = {}): string {
  const kural = parametreler.kural;
  const kuralSablonu = typeof kural === "string" && Object.prototype.hasOwnProperty.call(KURAL_SABLONLARI, kural) ? KURAL_SABLONLARI[kural] : undefined;
  const sablon = kuralSablonu ?? (bilinenKod(kod) ? SABLONLAR[kod] : SABLONLAR.BILINMEYEN);
  const degerler: HataParametreleri = { eksikSayisi: "Birkaç", mevcut: "mevcut", dakika: 30, ...parametreler, sure: sureMetni(parametreler.retryAfter) };
  return sablon.replace(/\{(\w+)\}/g, (_, ad: string) => String(degerler[ad] ?? ""));
}

/** Yakalanan her hatayı kullanıcı metnine çevirir. */
export function hataMetniDan(hata: unknown): string {
  if (hata instanceof ApiHata) return hataMetni(hata.kod, hata.parametreler);
  return hataMetni("BILINMEYEN");
}
