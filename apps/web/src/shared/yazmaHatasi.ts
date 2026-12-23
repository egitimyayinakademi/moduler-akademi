import { ApiHata, hataMetniDan } from "./hata";

/** Ders, kurs, öğretmen uçlarının `parametreler.kural` metinleri (kararlar/11). */
const KURALLAR: Record<string, string> = {
  BRANS_PASIF: "Bu branş pasif. Pasif branşa kurs eklenemez, öğretmen atanamaz.",
  BRANS_AKTIF_KURS_VAR: "Bu branşta {kursSayisi} aktif kurs var. Önce kursları pasifleştirin.",
  BRANS_GECERSIZ: "Seçtiğiniz branşlardan biri artık kullanılamıyor. Listeyi yenileyip tekrar seçin.",
  PERSONEL_HEDEFI: "Bu kişinin personel rolü de var. Bu değişikliği yalnız Süper yönetici yapabilir.",
  KENDI_HESABI: "Kendi kaydınızı buradan değiştiremezsiniz. Bunu başka bir yetkili yapabilir.",
  KENDI_ROLU: "Kendi rolünüzü değiştiremezsiniz. Bunu başka bir Süper yönetici yapabilir.",
  // İçe aktarım (Faz 2 dilim 6)
  AKTARIM_HATALI_SATIR: "Dosyada {hatali} hatalı satır var. Düzeltip dosyayı yeniden seçin; hiçbir kayıt yazılmadı.",
  DOSYA_ZATEN_AKTARILDI: "Bu dosya daha önce aktarılmış. Aynı dosya ikinci kez aktarılamaz.",
  AKTARIM_KULLANILMIS: "Bu aktarımdaki öğrenci ya da paket aktarımdan sonra kullanılmış. Geri alınamaz; hak düzeltmesi gerekirse Finans'tan yapın.",
  AKTARIM_ZATEN_IPTAL: "Bu aktarım zaten geri alınmış.",
  BASLIK_EKSIK: "Dosyanın başlık satırında zorunlu sütun eksik (ad, soyad, dogum_tarihi; paket için üçü birden: paket_kodu, kalan_hak, bitis_tarihi).",
  KODLAMA_GECERSIZ: "Dosya UTF-8 olarak kaydedilmeli. Tablo programında “CSV UTF-8” seçip yeniden kaydedin.",
  SATIR_SINIRI: "Dosyada en çok 5000 satır olabilir. Dosyayı bölün.",
  BOS_DOSYA: "Dosya boş görünüyor.",
  // Şifre yenileme bağlantısı (kararlar/16)
  HESAP_UYGUN_DEGIL: "Bu kişinin açık bir hesabı yok. Davet bekliyorsa daveti yenileyin.",
  PERSONEL_HESABI: "Bu kişinin personel rolü de var. Personel hesabı için buradan şifre bağlantısı oluşturulamaz.",
  DAVET_DURUMU_UYGUN_DEGIL: "Bu hesap davet beklemiyor, yeni davet oluşturulamaz.",
};

export const SURUM_CAKISMASI = "Bu kayıt az önce değişti. Yenileyip tekrar deneyin.";

const ALAN_ADI: Record<string, string> = { eposta: "e-posta", telefon: "telefon" };

/** Yanıttaki sürüm çakışması mı: başkası değiştirdi, form bayat. */
export const surumCakismasiMi = (e: unknown): e is ApiHata => e instanceof ApiHata && e.kod === "CAKISMA" && e.parametreler.guncelSurum !== undefined;

/** Sunucu hatasından tek kullanıcı metni: önce kural, sonra çakışma alanı, sonra katalog. */
export function yazmaHataMetni(e: unknown): string {
  if (!(e instanceof ApiHata)) return hataMetniDan(e);
  const kural = e.parametreler.kural;
  if (typeof kural === "string" && KURALLAR[kural]) {
    return KURALLAR[kural].replace(/\{(\w+)\}/g, (_, ad: string) => String(e.parametreler[ad] ?? ""));
  }
  if (e.kod === "CAKISMA") {
    if (e.parametreler.guncelSurum !== undefined) return SURUM_CAKISMASI;
    const alan = e.parametreler.alan;
    if (alan === "ad") return "Bu ad zaten kullanılıyor. Başka bir ad yazın.";
    if (typeof alan === "string" && ALAN_ADI[alan] && typeof e.parametreler.satir === "number") return `${e.parametreler.satir}. satırdaki velinin ${ALAN_ADI[alan]} bilgisi başka bir hesapta kayıtlı. Hiçbir satır aktarılmadı; dosyayı düzeltip yeniden yükleyin.`;
    if (typeof alan === "string" && ALAN_ADI[alan]) return `Bu ${ALAN_ADI[alan]} başka bir hesapta kayıtlı. Bilgileri kontrol edip yeniden deneyin.`;
    if (alan === "kullaniciId") return "Bu kişinin öğretmen kaydı zaten var.";
  }
  return hataMetniDan(e);
}
