import { z } from "zod";

/** POST /ice-aktarim/ogrenci/on-izleme sözleşmesi (ekip/kararlar/08_ayar_denetim_csv.md). */
export const ICE_AKTARIM_BAYT_SINIRI = 1024 * 1024;
export const ICE_AKTARIM_SATIR_SINIRI = 5000;
export const ICE_AKTARIM_HUCRE_SINIRI = 200;
/** Başlık dahil herhangi bir kayıttaki sütun üst sınırı; aşılırsa dosya hatası (SUTUN_SINIRI). */
export const ICE_AKTARIM_SUTUN_SINIRI = 50;
/** Kullanıcı başına ön izleme hız sınırı; aşılırsa 429 COK_ISTEK {retryAfter}. */
export const ICE_AKTARIM_HIZ_SINIRI = { limit: 60, pencereSn: 15 * 60 } as const;

/** Satır düzeyi hata kodları; metin istemcide üretilir. Yanıtta hücre değeri yoktur (KVKK). */
export const ICE_AKTARIM_SATIR_HATALARI = [
  "AD_ZORUNLU",
  "SOYAD_ZORUNLU",
  "DOGUM_TARIHI_ZORUNLU",
  "DOGUM_TARIHI_GECERSIZ",
  "DOGUM_TARIHI_GELECEK",
  "VELI_ILETISIM_ZORUNLU",
  "VELI_TELEFON_GECERSIZ",
  "VELI_EPOSTA_GECERSIZ",
  "YINELENEN_SATIR",
  "FORMUL_ENJEKSIYONU",
  "SUTUN_SAYISI",
  "HUCRE_GECERSIZ",
  // Dilim 6: isteğe bağlı paket sütunları (paket_kodu, kalan_hak, bitis_tarihi) ve uygulama aşaması.
  "PAKET_ALANLARI_EKSIK",
  "PAKET_KODU_BILINMIYOR",
  "KALAN_HAK_GECERSIZ",
  "BITIS_TARIHI_GECERSIZ",
  "VELI_TELEFON_ZORUNLU",
] as const;
export type IceAktarimSatirHatasi = (typeof ICE_AKTARIM_SATIR_HATALARI)[number];

/** Dosya düzeyi hata: 400 DOGRULAMA_HATASI, `parametreler.kural`. Kayıt oluşmaz. */
export const ICE_AKTARIM_DOSYA_HATALARI = [
  "GOVDE_COK_BUYUK",
  "GOVDE_METIN_OLMALI",
  "BOS_DOSYA",
  "KODLAMA_GECERSIZ",
  "KAPANMAMIS_TIRNAK",
  "BASLIK_EKSIK",
  "BASLIK_YINELENEN",
  "SATIR_SINIRI",
  "SUTUN_SINIRI",
] as const;
export type IceAktarimDosyaHatasi = (typeof ICE_AKTARIM_DOSYA_HATALARI)[number];

export const onIzlemeSatiriSemasi = z.object({
  satir: z.number(),
  durum: z.enum(["gecerli", "hatali"]),
  hatalar: z.array(z.enum(ICE_AKTARIM_SATIR_HATALARI)),
});

export const onIzlemeYanitiSemasi = z.object({
  kayitId: z.string(),
  toplam: z.number(),
  gecerli: z.number(),
  hatali: z.number(),
  satirlar: z.array(onIzlemeSatiriSemasi),
});
export type OnIzlemeYaniti = z.infer<typeof onIzlemeYanitiSemasi>;

/** Uygulama aşaması (POST /ice-aktarim/ogrenci/uygula): öğrenci + isteğe bağlı paket ve kalan hak. Satır verisi yanıtta yok. */
export const iceAktarimUygulaYanitiSemasi = z.object({
  kayitId: z.string(),
  olusturulan: z.number(),
  mevcutAtlanan: z.number(),
  paketAcilan: z.number(),
  hakToplam: z.number(),
});
export type IceAktarimUygulaYaniti = z.infer<typeof iceAktarimUygulaYanitiSemasi>;

export const iceAktarimIptalYanitiSemasi = z.object({ kayitId: z.string(), iptalEdilen: z.number() });
export type IceAktarimIptalYaniti = z.infer<typeof iceAktarimIptalYanitiSemasi>;

/** GET /ice-aktarim/gecmis satırı: yalnız sayılar ve zaman; dosya içeriği yok. */
export const iceAktarimGecmisSatiriSemasi = z.object({
  id: z.string(),
  asama: z.enum(["uygulandi", "iptal"]),
  toplam: z.number(),
  olusmaAt: z.string(),
  iptalEdildi: z.boolean(),
});
export type IceAktarimGecmisSatiri = z.infer<typeof iceAktarimGecmisSatiriSemasi>;
