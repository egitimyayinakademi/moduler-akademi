import { ICE_AKTARIM_BAYT_SINIRI, type IceAktarimSatirHatasi, type OnIzlemeYaniti } from "@akademi/shared";

export const SATIR_METNI: Record<IceAktarimSatirHatasi, string> = {
  AD_ZORUNLU: "Ad boş",
  SOYAD_ZORUNLU: "Soyad boş",
  DOGUM_TARIHI_ZORUNLU: "Doğum tarihi boş",
  DOGUM_TARIHI_GECERSIZ: "Doğum tarihi okunamadı (GG.AA.YYYY ya da YYYY-AA-GG yazın)",
  DOGUM_TARIHI_GELECEK: "Doğum tarihi gelecekte",
  VELI_ILETISIM_ZORUNLU: "18 yaş altı için veli telefonu ya da e-postası gerekli",
  VELI_TELEFON_GECERSIZ: "Veli telefonu geçersiz",
  VELI_EPOSTA_GECERSIZ: "Veli e-postası geçersiz",
  YINELENEN_SATIR: "Aynı öğrenci dosyada birden fazla kez var",
  FORMUL_ENJEKSIYONU: "Bir hücre =, +, - ya da @ ile başlıyor",
  SUTUN_SAYISI: "Satırdaki sütun sayısı başlıkla uyuşmuyor",
  HUCRE_GECERSIZ: "Bir hücre çok uzun ya da geçersiz karakter içeriyor",
  PAKET_ALANLARI_EKSIK: "Paket kodu, kalan hak ve bitiş tarihi birlikte yazılmalı",
  PAKET_KODU_BILINMIYOR: "Paket kodu tanımlı değil ya da pasif",
  KALAN_HAK_GECERSIZ: "Kalan hak 1 ile paketin ders sayısı arasında bir sayı olmalı",
  BITIS_TARIHI_GECERSIZ: "Bitiş tarihi bugünden sonra olmalı",
  VELI_TELEFON_ZORUNLU: "18 yaş altı için veli telefonu gerekli (yalnız e-posta yetmez)",
};

export const GOSTERILEN_HATA = 20;

/** Dosya istemcide okunamayacak kadar büyükse sunucuya gitmeden söylenir. */
export function dosyaBoyutuHatasi(bayt: number): string | null {
  return bayt > ICE_AKTARIM_BAYT_SINIRI ? "Dosya 1 MB'tan büyük. Dosyayı bölüp ayrı ayrı aktarın." : null;
}

export function hatalilar(o: OnIzlemeYaniti) {
  return o.satirlar.filter((s) => s.durum === "hatali");
}

export function ozetMetni(o: OnIzlemeYaniti): string {
  return o.hatali === 0 ? `${o.toplam} satırın tamamı geçerli.` : `${o.toplam} satır: ${o.gecerli} geçerli, ${o.hatali} hatalı.`;
}

/** Aktarım düğmesi yalnız hatasız ve boş olmayan dosyada açılır; hata varsa hiçbir şey yazılmaz. */
export const aktarilabilir = (o: OnIzlemeYaniti | null): o is OnIzlemeYaniti => !!o && o.toplam > 0 && o.hatali === 0;

export function tarihYaz(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleString("tr-TR", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function sonucMetni(y: { olusturulan: number; mevcutAtlanan: number; paketAcilan: number; hakToplam: number }): string {
  const parcalar = [`${y.olusturulan} öğrenci eklendi`];
  if (y.paketAcilan > 0) parcalar.push(`${y.paketAcilan} pakette toplam ${y.hakToplam} kalan hak yazıldı`);
  if (y.mevcutAtlanan > 0) parcalar.push(`${y.mevcutAtlanan} öğrenci sistemde olduğu için atlandı`);
  return `${parcalar.join(", ")}.`;
}
