import { adSoyadSemasi, bugunTR, dogumTarihiSemasi, kayitKurali, telefonNormalize, yasSinifi, type KayitKurali, type OgrenciIsKalemi, type OgrenciSuzgeci, type YasSinifi } from "@akademi/shared";
import type { IslemOzeti } from "../../app/hassasIslem";
import type { EtiketTonu } from "../../ui";
import { sifreBaglantisiOzeti } from "../personel/katalog";
import { hakTonu, type HakTonu } from "../../shared/hak";
import { kisaTarihYaz } from "../../shared/tarih";
import type { KayitGovdesi, OgrenciListeSatiri, OgrenciSatiri, VeliGirdisi } from "./api";

export const SINIF_METNI: Record<YasSinifi, string> = { yas_13_alti: "13 yaş altı", yas_13_17: "13-17 yaş", yas_18_ustu: "18 yaş ve üstü" };

const DURUMLAR: Record<string, { metin: string; ton: EtiketTonu }> = {
  aktif: { metin: "Aktif", ton: "ok" },
  girissiz: { metin: "Girişsiz profil", ton: "notr" },
  pasif: { metin: "Pasif", ton: "uyari" },
  arsiv: { metin: "Arşiv", ton: "notr" },
};
export const durumOzeti = (kod: string) => DURUMLAR[kod] ?? { metin: "Bilinmiyor", ton: "notr" as EtiketTonu };

/** Listede yalnız istisna yazılır: "Aktif" ve "Girişsiz" olağandır, etiketi yok. */
export const listeDurumu = (kod: string) => (kod === "pasif" || kod === "arsiv" ? durumOzeti(kod).metin : null);
/** Pasif ve arşiv en altta; aradaki sıra sunucunun (ada göre). */
export const listeSirasi = (l: readonly OgrenciListeSatiri[]) => [...l].sort((a, b) => Number(!!listeDurumu(a.hesapDurumu)) - Number(!!listeDurumu(b.hesapDurumu)));

/** Liste süzgeci (kararlar/22): sunucu süzer, liste sınırında öğrenci gözden kaçmaz. */
export const SUZGECLER: readonly { deger: OgrenciSuzgeci | ""; metin: string }[] = [
  { deger: "", metin: "Hepsi" }, { deger: "azalan", metin: "Hakkı azalan" }, { deger: "hakki_yok", metin: "Hakkı yok" }, { deger: "odeme", metin: "Ödeme bekleyen" },
];
export const listeBosMetni = (arama: string, suzgec: OgrenciSuzgeci | null): string | null =>
  arama.trim() ? `‘${arama.trim()}’ ile eşleşen öğrenci yok.` : suzgec === "azalan" ? "Hakkı azalan öğrenci yok." : suzgec === "hakki_yok" ? "Hakkı biten öğrenci yok." : suzgec === "odeme" ? "Ödeme bekleyen öğrenci yok." : null;

export function hakOzeti(o: Pick<OgrenciListeSatiri, "kalanHak" | "hakBitisAt" | "bitenHak">, simdi: Date): { metin: string; alt: string | null; ton: HakTonu } {
  const ton = hakTonu(o.kalanHak, o.hakBitisAt, simdi);
  if (o.kalanHak <= 0) return { metin: "Hak yok", alt: null, ton };
  return { metin: `${o.kalanHak} ders`, alt: o.hakBitisAt ? o.bitenHak >= o.kalanHak ? `${kisaTarihYaz(o.hakBitisAt)} günü doluyor` : `${o.bitenHak} tanesi ${kisaTarihYaz(o.hakBitisAt)} günü doluyor` : null, ton };
}

export const ILISKILER = [
  { deger: "anne", metin: "Anne" },
  { deger: "baba", metin: "Baba" },
  { deger: "vasi", metin: "Vasi" },
  { deger: "veli", metin: "Diğer veli" },
] as const;
export const iliskiMetni = (k: string) => ILISKILER.find((i) => i.deger === k)?.metin ?? "Veli";

/** "2011-05-10" -> "10.05.2011" (saat dilimi dönüşümü yok: doğum günü kaymaz). */
export const dogumYaz = (t: string): string => t.split("-").reverse().join(".");

export const IS_KALEMI_METNI = (k: OgrenciIsKalemi): string => {
  switch (k.tur) {
    case "hesap_acilabilir": return "13 yaşına girdi. Kendi hesabı açılabilir.";
    case "on_sekize_giriyor": return k.kalanGun === 0 ? "Bugün 18 yaşına giriyor. Kendi numarası gerekli." : `${k.kalanGun} gün sonra 18 yaşına giriyor. Kendi numarası gerekli.`;
    case "kod_gonderilemiyor": return "Giriş kodu gönderilemiyor. Birincil veli ya da kendi numarası gerekli.";
  }
};

// ---- Kayıt formu --------------------------------------------------------------------------------------------------------------------

export interface VeliFormu {
  mod: "ara" | "yeni";
  arama: string;
  /** Arama sonucu: yalnız maskeli ad döner, numara hiç dönmez (karar 19, QA İ-6). */
  bulunan: { veliId: string; maskeliAd: string } | null;
  /** Arandı ve bulunamadı: "yeni veli" alanları açılır. */
  bulunamadi: boolean;
  teyit: boolean;
  adSoyad: string;
  telefon: string;
  eposta: string;
  iliski: string;
}

export interface EkleFormu {
  adSoyad: string;
  dogumTarihi: string;
  eposta: string;
  telefon: string;
  veli: VeliFormu;
  kvkk: boolean;
}

export type FormHatalari = Partial<Record<"adSoyad" | "dogumTarihi" | "eposta" | "telefon" | "veli" | "veliAd" | "veliTelefon" | "veliEposta" | "kvkk" | "gerekce", string>>;

export const BOS_VELI: VeliFormu = { mod: "ara", arama: "", bulunan: null, bulunamadi: false, teyit: false, adSoyad: "", telefon: "", eposta: "", iliski: "anne" };
export const BOS_FORM: EkleFormu = { adSoyad: "", dogumTarihi: "", eposta: "", telefon: "", veli: BOS_VELI, kvkk: false };

const EPOSTA_BICIMI = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const AD_METNI = "Ad ve soyadı birlikte girin.";
export const EPOSTA_METNI = "Geçerli bir e-posta girin.";
export const TELEFON_METNI = "Cep telefonunu 05XX XXX XX XX biçiminde girin.";
export const DOGUM_METNI = "Geçerli bir doğum tarihi girin. Gelecek bir tarih olamaz.";
export const VELI_YOK_METNI = "18 yaş altı öğrenci için veli bilgisi zorunlu.";

export const adGecerli = (ad: string) => adSoyadSemasi.safeParse(ad).success;
export const epostaGecerli = (e: string) => EPOSTA_BICIMI.test(e.trim());
export const telefonGecerli = (t: string) => telefonNormalize(t) !== null;
export const dogumGecerli = (t: string) => dogumTarihiSemasi.safeParse(t).success;

/** Yaş sınıfı formda yalnız önizlemedir; asıl kural sunucuda (L-18). Geçersiz tarihte null. */
export function onizleme(dogumTarihi: string): KayitKurali | null {
  return dogumGecerli(dogumTarihi) ? kayitKurali(dogumTarihi) : null;
}

export function kisiDenetle(f: EkleFormu): FormHatalari {
  const h: FormHatalari = {};
  if (!adGecerli(f.adSoyad)) h.adSoyad = AD_METNI;
  if (!dogumGecerli(f.dogumTarihi)) {
    h.dogumTarihi = DOGUM_METNI;
    return h;
  }
  const k = kayitKurali(f.dogumTarihi);
  if (k.epostaZorunlu && !epostaGecerli(f.eposta)) h.eposta = EPOSTA_METNI;
  if (k.telefonZorunlu ? !telefonGecerli(f.telefon) : f.telefon.trim() !== "" && !telefonGecerli(f.telefon)) h.telefon = TELEFON_METNI;
  return h;
}

/** Tek veli alanı (kayıt formunun içinde ya da ikinci veli paneli): bulunan + teyit, ya da arandı-bulunamadı + yeni veli alanları. */
export function veliFormuDenetle(v: VeliFormu): FormHatalari {
  const h: FormHatalari = {};
  if (v.bulunan) {
    if (!v.teyit) h.veli = "Bu kişinin doğru veli olduğunu onaylayın.";
    return h;
  }
  if (!v.bulunamadi) {
    h.veli = "Önce velinin telefonunu yazıp arayın.";
    return h;
  }
  if (!adGecerli(v.adSoyad)) h.veliAd = AD_METNI;
  if (!telefonGecerli(v.telefon)) h.veliTelefon = TELEFON_METNI;
  if (v.eposta.trim() && !epostaGecerli(v.eposta)) h.veliEposta = EPOSTA_METNI;
  return h;
}

export function veliDenetle(f: EkleFormu): FormHatalari {
  if (!dogumGecerli(f.dogumTarihi) || !kayitKurali(f.dogumTarihi).veliZorunlu) return {};
  const h = veliFormuDenetle(f.veli);
  // 18 altı için bilgi eksikse tasarım metni (03/11).
  return h.veli === "Önce velinin telefonunu yazıp arayın." ? { veli: VELI_YOK_METNI } : h;
}

export const KVKK_METNI = "KVKK aydınlatmasının yapıldığını onaylayın.";
export function kvkkDenetle(f: EkleFormu): FormHatalari {
  return f.kvkk ? {} : { kvkk: KVKK_METNI };
}

export const tumDenetle = (f: EkleFormu): FormHatalari => ({ ...kisiDenetle(f), ...veliDenetle(f), ...kvkkDenetle(f) });

export function veliGirdisi(v: VeliFormu, gerekce?: string): VeliGirdisi {
  const g = gerekce ? { gerekce } : {};
  if (v.bulunan) return { veliId: v.bulunan.veliId, teyit: true, iliski: v.iliski, ...g };
  return { adSoyad: v.adSoyad.trim(), telefon: v.telefon.trim(), ...(v.eposta.trim() ? { eposta: v.eposta.trim() } : {}), iliski: v.iliski, ...g };
}

export function kayitGovdesi(f: EkleFormu, yinelenenOnay: boolean): KayitGovdesi {
  const k = kayitKurali(f.dogumTarihi);
  return {
    adSoyad: f.adSoyad.trim(),
    dogumTarihi: f.dogumTarihi,
    ...(k.hesap ? { eposta: f.eposta.trim() } : {}),
    ...(k.hesap && f.telefon.trim() ? { telefon: f.telefon.trim() } : {}),
    veliler: k.veliZorunlu ? [veliGirdisi(f.veli)] : [],
    kvkkOnay: true,
    kvkkTarihi: bugunTR(),
    yinelenenOnay,
  };
}

// ---- Düzeltme ve hedef değiştiren işlemler (hassas akış: gerekçe + şifre onayı) ---------------------------------------------------------

type Kisi = Pick<OgrenciSatiri, "id" | "adSoyad">;
export type OgrenciIslemi =
  | { tur: "iletisim"; ogrenci: Kisi; eposta: string; telefon: string; kodHedefiDegisir: boolean }
  | { tur: "dogum"; ogrenci: Kisi; dogumTarihi: string; eskiSinif: YasSinifi }
  | { tur: "davet"; ogrenci: Kisi }
  | { tur: "hesap"; ogrenci: Kisi; eposta: string; telefon: string }
  | { tur: "veliDavet"; veli: { veliId: string; adSoyad: string }; eposta: string }
  | { tur: "sifre"; ogrenci: Kisi }
  | { tur: "veliSifre"; veli: { veliId: string; adSoyad: string } }
  | { tur: "birincil"; ogrenci: Kisi; veli: { veliId: string; adSoyad: string } }
  | { tur: "kapat"; ogrenci: Kisi; veli: { veliId: string; adSoyad: string } }
  | { tur: "veliTel"; veli: { veliId: string; adSoyad: string }; telefon: string };

export function islemOzeti(i: OgrenciIslemi): IslemOzeti {
  switch (i.tur) {
    case "iletisim":
      return {
        baslik: "İletişimi düzelt", onayMetni: "İletişimi güncelle",
        satirlar: [
          "Bu hesabın açık oturumları kapanır, bekleyen kodlar geçersiz olur. Denetim kaydına yazılır.",
          ...(i.kodHedefiDegisir ? ["Giriş kodu artık bu numaraya gider."] : []),
        ],
      };
    case "dogum": {
      const yeni = yasSinifi(i.dogumTarihi);
      return {
        baslik: "Doğum tarihini düzelt", onayMetni: "Doğum tarihini güncelle",
        satirlar: [
          `${i.ogrenci.adSoyad} için doğum tarihi düzeltilecek.`,
          ...(yeni !== i.eskiSinif ? [`Yaş sınıfı ${SINIF_METNI[i.eskiSinif]} → ${SINIF_METNI[yeni]} olur.${yeni === "yas_13_17" ? " Veli gerekir." : ""} Hesabın açık oturumları kapanır.`] : []),
          "Denetim kaydına yazılır, tarihin kendisi yazılmaz.",
        ],
      };
    }
    case "davet":
      return { baslik: "Daveti yenile", onayMetni: "Yeni bağlantı oluştur", satirlar: [`${i.ogrenci.adSoyad} için yeni davet bağlantısı oluşturulacak; önceki bağlantı geçersiz olur.`, "Bağlantı bir sonraki ekranda bir kez gösterilir."] };
    case "hesap":
      return { baslik: "Giriş hesabı aç", onayMetni: "Hesabı aç", satirlar: [`${i.ogrenci.adSoyad} ${i.eposta} adresiyle giriş yapacak. Paketleri ve randevuları olduğu gibi kalır.`, "Şifresini davet bağlantısıyla kendisi belirler. Bağlantı bir sonraki ekranda bir kez gösterilir."] };
    case "veliDavet":
      return { baslik: "Veliyi davet et", onayMetni: "Davet bağlantısı oluştur", satirlar: [`${i.veli.adSoyad} bu bağlantıyla şifresini belirler; çocuğunun programını, katılımını ve ödemelerini görür.`, "Bağlantı bir sonraki ekranda bir kez gösterilir, varsa önceki bağlantı geçersiz olur. Yalnız velinin kendisine iletin."] };
    case "sifre":
      return sifreBaglantisiOzeti(i.ogrenci.adSoyad);
    case "veliSifre":
      return sifreBaglantisiOzeti(i.veli.adSoyad);
    case "birincil":
      return { baslik: "Birincil veliyi değiştir", onayMetni: "Birincil veli yap", satirlar: [`${i.veli.adSoyad} birincil veli olur; giriş kodu (kendi numarası yoksa) ona gider.`, "Öğrencinin açık oturumları kapanır, bekleyen kodlar geçersiz olur. Yalnız yönetici yapar."] };
    case "kapat":
      return { baslik: "Veli bağını kapat", onayMetni: "Bağı kapat", satirlar: [`${i.veli.adSoyad} ile ${i.ogrenci.adSoyad} arasındaki bağ kapanır.`, "Birincil veliyse öğrencinin açık oturumları kapanır ve giriş kodu başka numaraya gidene kadar giriş yapamaz."] };
    case "veliTel":
      return { baslik: "Veli numarasını düzelt", onayMetni: "Numarayı güncelle", satirlar: [`${i.veli.adSoyad} için yeni numara kaydedilecek.`, "Bu velinin kod hedefi olduğu öğrencilerin açık oturumları kapanır. Denetim kaydına yazılır, numaranın kendisi yazılmaz."] };
  }
}

