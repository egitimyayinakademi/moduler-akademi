import { telefonNormalize } from "@akademi/shared";
import type { EtiketTonu } from "../../ui";

/** Rol kodları: packages/shared/src/yetki.ts (PERSONEL_ROLLERI). Bir test ikisinin aynı kaldığını doğrular. Özel rol tanımı yok (karar 12). */
export const ROLLER = [
  { kod: "super_yonetici", ad: "Süper yönetici", aciklama: "Personel dahil tüm yetkiler" },
  { kod: "yonetici", ad: "Yönetici", aciklama: "Personel dışındaki tüm işler" },
  { kod: "finans", ad: "Finans", aciklama: "Ödemeler, iadeler, finans raporu" },
  { kod: "planlama", ad: "Planlama", aciklama: "Takvim, randevular, ders raporu" },
  { kod: "destek", ad: "Destek", aciklama: "Öğrenci, veli ve destek talepleri" },
] as const;

export const rolAdi = (kod: string): string => ROLLER.find((r) => r.kod === kod)?.ad ?? "Diğer rol";

/** Her zaman katalog sırasında: iki listenin karşılaştırması ve okunuşu sıraya bağlı kalmaz. */
export function rolleriSirala(roller: readonly string[]): string[] {
  const sira = (k: string) => {
    const i = ROLLER.findIndex((r) => r.kod === k);
    return i === -1 ? ROLLER.length : i;
  };
  return [...roller].sort((a, b) => sira(a) - sira(b));
}

export const rollerMetni = (roller: readonly string[]) => (roller.length ? rolleriSirala(roller).map(rolAdi).join(", ") : "Rol yok");
export const ayniRoller = (a: readonly string[], b: readonly string[]) => rolleriSirala(a).join() === rolleriSirala(b).join();

const DURUMLAR: Record<string, { metin: string; ton: EtiketTonu }> = {
  aktif: { metin: "Aktif", ton: "ok" },
  davet_bekliyor: { metin: "Davet bekliyor", ton: "uyari" },
  pasif: { metin: "Pasif", ton: "notr" },
  kilitli: { metin: "Kilitli", ton: "sorun" },
};

export const durumBilgisi = (kod: string) => DURUMLAR[kod] ?? { metin: "Bilinmiyor", ton: "notr" as EtiketTonu };

/** Mobil liste grupları, önce işlem bekleyenler. */
export const DURUM_GRUPLARI = [
  { baslik: "Davet bekleyenler", durumlar: ["davet_bekliyor"] },
  { baslik: "Aktif", durumlar: ["aktif", "kilitli"] },
  { baslik: "Pasif", durumlar: ["pasif"] },
] as const;

export const KENDI_SATIRI_METNI = "Kendi rolünüzü değiştiremez, kendi hesabınızı pasifleştiremezsiniz. Bunu başka bir Süper yönetici yapabilir.";
export const DAVET_UYARISI = "Bu bağlantı bir daha gösterilmez. Kişisel kanaldan iletin.";

/** Belirteç adresin parçasında: sunucu günlüğüne ve Referer'a düşmez. Bu değer depolanmaz, yazılmaz. */
export const davetBaglantisi = (belirtec: string) => `${window.location.origin}/davet#${belirtec}`;
export const sifreBaglantisi = (belirtec: string) => `${window.location.origin}/sifre-yenile#${belirtec}`;

/** Öğretmen, öğrenci ve veli için aynı onay özeti. */
export const sifreBaglantisiOzeti = (adSoyad: string) => ({
  baslik: "Şifre yenileme bağlantısı", onayMetni: "Bağlantı oluştur",
  satirlar: [`${adSoyad} bu bağlantıyla yeni şifre belirler. Bağlantı 24 saat geçerlidir, bir kez kullanılır.`, "Bağlantıyı alan hesaba girebilir: isteyenin gerçekten bu kişi olduğundan emin olun. Hesap sahibine bildirim gider."],
});

export interface EkleFormu {
  adSoyad: string;
  eposta: string;
  telefon: string;
  roller: string[];
}

export const BOS_FORM: EkleFormu = { adSoyad: "", eposta: "", telefon: "", roller: [] };

export interface FormHatalari {
  adSoyad?: string;
  eposta?: string;
  telefon?: string;
  roller?: string;
}

/** Tek kural: sunucuyla aynı kabul. Türkiye'de yalnız cep (SMS gider), yabancı numara + ya da 00 ile. */
export const telefonGecerli = (ham: string): boolean => telefonNormalize(ham) !== null;

const KURAL_METNI: Record<string, string> = {
  KENDI_ROLU: KENDI_SATIRI_METNI,
  KENDINI_PASIFLESTIRME: KENDI_SATIRI_METNI,
  SON_SUPER_YONETICI: "Bu kişi son aktif Süper yönetici. Önce başka birine Süper yönetici rolü verin.",
  DAVET_DURUMU_UYGUN_DEGIL: "Bu hesap davet beklemiyor, yeni davet oluşturulamaz.",
  DURUM_UYGUN_DEGIL: "Hesabın durumu bu işleme uygun değil. Telefonu kayıtlı değilse aktifleştirilemez.",
};

export const kuralMetni = (kural: unknown): string | undefined => (typeof kural === "string" ? KURAL_METNI[kural] : undefined);

/** Sunucunun reddedeceği değerler gönderilmeden yakalanır; son söz sunucunundur. Telefon zorunlu (karar 14). */
export function formuDenetle(f: EkleFormu): FormHatalari {
  const h: FormHatalari = {};
  if (f.adSoyad.trim().length < 3 || !/\s/.test(f.adSoyad.trim())) h.adSoyad = "Ad ve soyadı birlikte girin.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.eposta.trim())) h.eposta = "Geçerli bir e-posta girin.";
  if (!telefonGecerli(f.telefon)) h.telefon = "Cep telefonunu 05XX XXX XX XX biçiminde girin. Giriş kodu buraya gönderilir.";
  if (f.roller.length === 0) h.roller = "En az bir rol seçin.";
  return h;
}
