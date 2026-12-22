import { adSoyadSemasi, dersBaglantisiSemasi, telefonNormalize } from "@akademi/shared";
import type { IslemOzeti } from "../../app/hassasIslem";
import { durumBilgisi, sifreBaglantisiOzeti } from "../personel/katalog";
import type { Ogretmen, YeniOgretmen } from "./api";

/** Gösterilen durum: öğretmenlik pasifse Pasif, değilse hesabın durumu. */
export const gorunurDurum = (o: Ogretmen): string => (o.durum === "pasif" ? "pasif" : o.hesapDurumu);
export const durumOzeti = (o: Ogretmen) => durumBilgisi(gorunurDurum(o));
export const bransMetni = (o: Pick<Ogretmen, "branslar">) => o.branslar.map((b) => b.ad).join(", ") || "Branş yok";

export const OGRETMEN_GRUPLARI = [
  { baslik: "Davet bekleyenler", durumlar: ["davet_bekliyor"] },
  { baslik: "Aktif", durumlar: ["aktif", "kilitli"] },
  { baslik: "Pasif", durumlar: ["pasif"] },
] as const;

export function aramaSuz(liste: readonly Ogretmen[], arama: string): Ogretmen[] {
  const p = arama.trim().toLocaleLowerCase("tr");
  if (!p) return [...liste];
  return liste.filter((o) => o.adSoyad.toLocaleLowerCase("tr").includes(p) || o.branslar.some((b) => b.ad.toLocaleLowerCase("tr").includes(p)));
}

export interface EkleFormu {
  /** Yalnız `personel.duzenle` taşıyan var olan personeli seçebilir (kararlar/11, 5.3). */
  kaynak: "yeni" | "mevcut";
  kullaniciId: string;
  adSoyad: string;
  eposta: string;
  telefon: string;
  branslar: string[];
  sabitLink: string;
}

export type FormHatalari = Partial<Record<"kullaniciId" | "adSoyad" | "eposta" | "telefon" | "branslar" | "sabitLink", string>>;

export const BOS_FORM: EkleFormu = { kaynak: "yeni", kullaniciId: "", adSoyad: "", eposta: "", telefon: "", branslar: [], sabitLink: "" };

const EPOSTA_BICIMI = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const AD_METNI = "Ad ve soyadı birlikte girin.";
export const EPOSTA_METNI = "Geçerli bir e-posta girin.";
export const TELEFON_METNI = "Cep telefonunu 05XX XXX XX XX biçiminde girin. Giriş kodu buraya gönderilir.";
export const BAGLANTI_METNI = "Yalnız Zoom veya Google Meet bağlantısı girin (https ile başlar).";

export const adGecerli = (ad: string) => adSoyadSemasi.safeParse(ad).success;
export const epostaGecerli = (e: string) => EPOSTA_BICIMI.test(e.trim());
export const telefonGecerli = (t: string) => telefonNormalize(t) !== null;
export const baglantiGecerli = (b: string) => dersBaglantisiSemasi.safeParse(b).success;

/** Mobilde iki adım: kişi, sonra branş ve oda. Web tek formda ikisini de çağırır. */
export function kisiDenetle(f: EkleFormu): FormHatalari {
  const h: FormHatalari = {};
  if (f.kaynak === "mevcut") {
    if (!f.kullaniciId) h.kullaniciId = "Bir kişi seçin.";
    return h;
  }
  if (!adGecerli(f.adSoyad)) h.adSoyad = AD_METNI;
  if (!epostaGecerli(f.eposta)) h.eposta = EPOSTA_METNI;
  if (!telefonGecerli(f.telefon)) h.telefon = TELEFON_METNI;
  return h;
}

export function bransDenetle(f: Pick<EkleFormu, "branslar" | "sabitLink">): FormHatalari {
  const h: FormHatalari = {};
  if (f.branslar.length === 0) h.branslar = "En az bir branş seçin.";
  if (f.sabitLink.trim() && !baglantiGecerli(f.sabitLink.trim())) h.sabitLink = BAGLANTI_METNI;
  return h;
}

export function ekleGovdesi(f: EkleFormu, gerekce: string): YeniOgretmen {
  const ortak = { branslar: f.branslar, sabitLink: f.sabitLink.trim() || null, gerekce };
  return f.kaynak === "mevcut" ? { kullaniciId: f.kullaniciId, ...ortak } : { adSoyad: f.adSoyad.trim(), eposta: f.eposta.trim(), telefon: f.telefon.trim(), ...ortak };
}

export type OgretmenIslemi =
  | { tur: "ekle"; form: EkleFormu; ad: string }
  | { tur: "bilgi"; ogretmen: Ogretmen; adSoyad: string; sabitLink: string | null; odaDegisti: boolean }
  | { tur: "iletisim"; ogretmen: Ogretmen; eposta: string; telefon: string }
  | { tur: "davet"; ogretmen: Ogretmen }
  | { tur: "sifre"; ogretmen: Ogretmen }
  | { tur: "pasif"; ogretmen: Ogretmen };

export function islemOzeti(i: OgretmenIslemi): IslemOzeti {
  switch (i.tur) {
    case "ekle":
      return i.form.kaynak === "mevcut"
        ? { baslik: "Öğretmen rolü ver", onayMetni: "Öğretmen rolü ver", satirlar: [`${i.ad} öğretmen olarak eklenecek. Hesabı ve şifresi değişmez.`] }
        : { baslik: "Öğretmeni ekle", onayMetni: "Öğretmeni ekle", satirlar: [`${i.ad} eklenecek.`, "Şifresini davet bağlantısıyla kendisi belirler. Bağlantı bir sonraki ekranda bir kez gösterilir."] };
    case "bilgi":
      return { baslik: "Bilgileri güncelle", onayMetni: "Bilgileri güncelle", satirlar: [`${i.adSoyad} için ad ve ders odası güncellenecek.`, "Denetim kaydına yazılır, bağlantının kendisi yazılmaz."] };
    case "iletisim":
      return { baslik: "İletişimi düzelt", onayMetni: "İletişimi güncelle", satirlar: ["Bu hesabın açık oturumları kapanır, bekleyen kodlar geçersiz olur. Denetim kaydına yazılır."] };
    case "davet":
      return { baslik: "Daveti yenile", onayMetni: "Yeni bağlantı oluştur", satirlar: [`${i.ogretmen.adSoyad} için yeni davet bağlantısı oluşturulacak; önceki bağlantı geçersiz olur.`, "Bağlantı bir sonraki ekranda bir kez gösterilir."] };
    case "sifre":
      return sifreBaglantisiOzeti(i.ogretmen.adSoyad);
    case "pasif":
      return { baslik: "Öğretmeni pasifleştir", onayMetni: "Pasifleştir", satirlar: [`${i.ogretmen.adSoyad} yeni derse atanamaz, açık oturumları kapanır.`, "Personel rolü de varsa yalnız öğretmenliği biter. Geçmiş kayıtları silinmez."] };
  }
}
