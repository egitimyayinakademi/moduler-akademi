import { ApiHata, hataMetniDan } from "./hata";

/** Ders, kurs, öğretmen uçlarının `parametreler.kural` metinleri (kararlar/11). */
const KURALLAR: Record<string, string> = {
  BRANS_PASIF: "Bu branş pasif. Pasif branşa kurs eklenemez, öğretmen atanamaz.",
  BRANS_AKTIF_KURS_VAR: "Bu branşta {kursSayisi} aktif kurs var. Önce kursları pasifleştirin.",
  BRANS_GECERSIZ: "Seçtiğiniz branşlardan biri artık kullanılamıyor. Listeyi yenileyip tekrar seçin.",
  PERSONEL_HEDEFI: "Bu kişinin personel rolü de var. Bu değişikliği yalnız Süper yönetici yapabilir.",
  KENDI_HESABI: "Kendi kaydınızı buradan değiştiremezsiniz. Bunu başka bir yetkili yapabilir.",
  KENDI_ROLU: "Kendi rolünüzü değiştiremezsiniz. Bunu başka bir Süper yönetici yapabilir.",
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
    if (typeof alan === "string" && ALAN_ADI[alan]) return `Bu ${ALAN_ADI[alan]} başka bir hesapta kayıtlı. Bilgileri kontrol edip yeniden deneyin.`;
    if (alan === "kullaniciId") return "Bu kişinin öğretmen kaydı zaten var.";
  }
  return hataMetniDan(e);
}
