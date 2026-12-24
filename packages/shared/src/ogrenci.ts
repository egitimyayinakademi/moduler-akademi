import type { HakKirilimi } from "./hak";
import { z } from "zod";
import { adSoyadSemasi, epostaSemasi, telefonSemasi } from "./personel";
import { gerekceSemasi } from "./ayar";
import { kimlikSemasi } from "./ders";
import { bugunTR, yasHesapla, yasSinifi, type YasSinifi } from "./yas";

/** /ogrenciler ve /veliler sözleşmesi (G-24..G-26, ekip/faz1/04_p6_ogrenci_veli_kaydi.md). */

export const OGRENCI_KURALLARI = {
  /** 400: 18 yaş altı öğrenci veli olmadan kaydedilemez [KARAR]. */
  veliGerekli: "VELI_GEREKLI",
  /** 400: 18 yaş ve üstü öğrenciye veli bağlanamaz. */
  veliBaglanamaz: "VELI_BAGLANAMAZ",
  /** 400: 13-17 ve 18+ için e-posta zorunlu (karar 19). */
  epostaGerekli: "EPOSTA_GEREKLI",
  /** 400: 18+ için telefon zorunlu. */
  telefonGerekli: "TELEFON_GEREKLI",
  /** 400: 13 altı girişsizdir, e-posta ve telefon verilemez. */
  girissizHesap: "GIRISSIZ_HESAP",
  /** 400: ikinci veli gerekçe ister. */
  ikinciVeliGerekce: "IKINCI_VELI_GEREKCE",
  /** 409: en fazla iki aktif veli. */
  enFazlaIkiVeli: "EN_FAZLA_IKI_VELI",
  /** 409 CAKISMA: aynı ad + soyad + doğum tarihi; `yinelenenOnay: true` ile sürdürülür. */
  yinelenenKayit: "YINELENEN_KAYIT",
  /** 400: aynı veli iki kez verildi, ya da var olan veli bu öğrenciye zaten bağlı. */
  veliTekrar: "VELI_TEKRAR",
} as const;

export const OGRENCI_BAGLANTI_ILISKILERI = ["anne", "baba", "vasi", "veli"] as const;
export type VeliIliskisi = (typeof OGRENCI_BAGLANTI_ILISKILERI)[number];

const tarihBicimi = /^\d{4}-\d{2}-\d{2}$/;

/** Gerçek takvim günü, 1900 sonrası, gelecek değil (Türkiye günü). */
export const dogumTarihiSemasi = z.string().regex(tarihBicimi).refine((t) => {
  if (t < "1900-01-01" || t > bugunTR()) return false;
  try { yasHesapla(t); return true; } catch { return false; }
});

const kvkkTarihiSemasi = z.string().regex(tarihBicimi).refine((t) => {
  if (t < "2000-01-01" || t > bugunTR()) return false;
  try { yasHesapla(t); return true; } catch { return false; }
});

const iliskiSemasi = z.enum(OGRENCI_BAGLANTI_ILISKILERI);

/** Var olan veli: arama sonucu teyit edilmiş olmalı (QA İ-6); yeni veli: telefon zorunlu, e-posta isteğe bağlı. */
const veliVarSemasi = z.strictObject({
  veliId: kimlikSemasi,
  teyit: z.literal(true),
  iliski: iliskiSemasi.default("veli"),
  gerekce: gerekceSemasi.optional(),
});
const veliYeniSemasi = z.strictObject({
  adSoyad: adSoyadSemasi,
  telefon: telefonSemasi,
  eposta: epostaSemasi.optional(),
  iliski: iliskiSemasi,
  gerekce: gerekceSemasi.optional(),
});
export const veliGirdisiSemasi = z.union([veliVarSemasi, veliYeniSemasi]);
export type VeliGirdisi = z.infer<typeof veliGirdisiSemasi>;
export const veliGirdisiVarMi = (v: VeliGirdisi): v is z.infer<typeof veliVarSemasi> => "veliId" in v;

export const ogrenciKayitIstegiSemasi = z.strictObject({
  adSoyad: adSoyadSemasi,
  dogumTarihi: dogumTarihiSemasi,
  eposta: epostaSemasi.optional(),
  telefon: telefonSemasi.optional(),
  veliler: z.array(veliGirdisiSemasi).max(2).default([]),
  kvkkOnay: z.literal(true),
  kvkkTarihi: kvkkTarihiSemasi,
  yinelenenOnay: z.boolean().default(false),
});
export type OgrenciKayitIstegi = z.infer<typeof ogrenciKayitIstegiSemasi>;

export const veliBaglaIstegiSemasi = z.strictObject({ veli: veliGirdisiSemasi });
export const veliAraIstegiSemasi = z.strictObject({ telefon: telefonSemasi });

/** Öğrenci listesi süzgeci (kararlar/22). Pasif ve arşiv hesap süzgeçte çıkmaz; `odeme` yalnız ödeme görebilene. */
export const OGRENCI_SUZGECLERI = ["azalan", "hakki_yok", "odeme"] as const;
export type OgrenciSuzgeci = (typeof OGRENCI_SUZGECLERI)[number];
export const ogrenciListeSorgusuSemasi = z.strictObject({
  suzgec: z.enum(OGRENCI_SUZGECLERI).optional(),
  ara: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  sayfa: z.coerce.number().int().min(0).max(1000).default(0),
});
export const veliListeSorgusuSemasi = z.strictObject({
  ara: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  sayfa: z.coerce.number().int().min(0).max(1000).default(0),
});

/** Yaş sınıfına göre kayıt kuralı (01/7, 04 bölüm 2). İstemci yalnız önizler, sunucu uygular. */
export interface KayitKurali {
  sinif: YasSinifi;
  hesap: boolean;
  epostaZorunlu: boolean;
  telefonZorunlu: boolean;
  veliZorunlu: boolean;
  veliYasak: boolean;
}
export function kayitKurali(dogumTarihi: string, bugun: string = bugunTR()): KayitKurali {
  const sinif = yasSinifi(dogumTarihi, bugun);
  return {
    sinif,
    hesap: sinif !== "yas_13_alti",
    epostaZorunlu: sinif !== "yas_13_alti",
    telefonZorunlu: sinif === "yas_18_ustu",
    veliZorunlu: sinif !== "yas_18_ustu",
    veliYasak: sinif === "yas_18_ustu",
  };
}

/** Liste satırı: telefon, e-posta, doğum tarihi yok (04/30). */
export interface OgrenciSatiri {
  id: string;
  adSoyad: string;
  yasSinifi: YasSinifi;
  hesapDurumu: string;
  yaklasanDers: string | null;
}

/** `GET /ogrenciler` satırı: kalan hak ve en yakın bitiş (kararlar/20). Ödeme sayısı yalnız `finans.goruntule`; yoksa null. */
export interface OgrenciListeSatiri extends OgrenciSatiri {
  kalanHak: number;
  hakBitisAt: string | null;
  /** `hakBitisAt` günü süresi dolacak ders sayısı. */
  bitenHak: number;
  bekleyenOdeme: number | null;
}

export interface OgrenciVelisi {
  veliId: string;
  adSoyad: string;
  iliski: VeliIliskisi;
  birincil: boolean;
  /** Veli henüz şifre belirlemedi: "Davet et" yalnız bu durumda sunulur. */
  davetBekliyor: boolean;
  /** Giriş e-postası kayıtlı mı (değer burada dönmez, karar 19). Yoksa davette istenir. */
  epostaVar: boolean;
}

export interface OgrenciRandevusu {
  id: string;
  baslangic: string;
  durum: string;
  dersAd: string;
}

export interface OgrenciAyrintisi extends OgrenciSatiri {
  /** Yalnız `ogrenci.tam`. */
  dogumTarihi: string | null;
  /** Yalnız `ogrenci.duzenle` (Süper, Yönetici, Destek); görüntüleme denetime yazılır. */
  eposta: string | null;
  telefon: string | null;
  kvkkOnayTarihi: string | null;
  /** Hesap davet bekliyor: "Daveti yenile" yalnız bu durumda sunulur. */
  davetBekliyor: boolean;
  veliler: OgrenciVelisi[];
  randevular: OgrenciRandevusu[];
  /** Salt okunur: kullanılabilir hak toplamı. */
  kullanilabilirHak: number;
  /** Aynı toplamın branşa ve türe göre dökümü. */
  haklar: HakKirilimi[];
}

export interface VeliAramaSonucu {
  bulundu: boolean;
  veliId?: string;
  /** "A*** K." biçimi; numara ve hesap türü dönmez. */
  maskeliAd?: string;
}

/** "Ayşe Kaya" -> "A*** K.". */
export function adMaskele(adSoyad: string): string {
  const p = adSoyad.trim().split(/\s+/);
  const ilk = [...(p[0] ?? "")][0] ?? "";
  const son = p.length > 1 ? [...p[p.length - 1]!][0] ?? "" : "";
  return son ? `${ilk}*** ${son}.` : `${ilk}***`;
}

// ---- P6-3: hedef değiştiren işlemler, iletişim ve doğum tarihi düzeltme (G-27, L-12, K-P6-1) ----------------------------------------------

export const OGRENCI_DUZELTME_KURALLARI = {
  /** 400: hesabı olmayan (13 altı, girişsiz) öğrenciye davet/iletişim uygulanamaz. */
  hesapYok: "HESAP_YOK",
  /** 400: hesap zaten aktif; davet yalnız davet bekleyen hesaba yenilenir. */
  davetGerekmiyor: "DAVET_GEREKMIYOR",
  /** 400: değişiklik yok (aynı değer). */
  degisiklikYok: "DEGISIKLIK_YOK",
  /** 400: yeni doğum tarihi hesabın yaş kurallarıyla bağdaşmıyor (girişsiz olması gereken hesap ya da eksik telefon/veli). */
  yasSinifiUygunsuz: "YAS_SINIFI_UYGUNSUZ",
  /** 400: birincil veli zaten bu veli. */
  zatenBirincil: "ZATEN_BIRINCIL",
  /** 400: hedef hesap aynı zamanda personel; giriş kimliğine yalnız Süper yönetici dokunur. */
  personelHedefi: "PERSONEL_HEDEFI",
  /** 400: veli e-postayla giriş yapar; kayıtlı e-postası yoksa davetle birlikte verilir. */
  veliEpostaGerekli: "VELI_EPOSTA_GEREKLI",
  /** 409: öğrencinin zaten giriş hesabı var. */
  hesapVar: "HESAP_VAR",
} as const;

/** Tek bir bağı/veliyi hedefleyen yazmalar gerekçe ister (denetim). */
export const bagKapatIstegiSemasi = z.strictObject({ gerekce: gerekceSemasi });
export const birincilIstegiSemasi = z.strictObject({ gerekce: gerekceSemasi });
export const veliTelefonIstegiSemasi = z.strictObject({ telefon: telefonSemasi, gerekce: gerekceSemasi });
/** `POST /veliler/:id/davet`: e-posta yalnız davet bekleyen hesapta yazılır ya da düzeltilir. */
export const veliDavetIstegiSemasi = z.strictObject({ eposta: epostaSemasi.optional(), gerekce: gerekceSemasi });
/** `POST /ogrenciler/:id/hesap`: 13 yaşına giren ya da içe aktarımla gelen girişsiz öğrenciye hesap. KVKK içe aktarımda boştur, burada alınır. */
export const ogrenciHesapIstegiSemasi = z.strictObject({
  eposta: epostaSemasi,
  telefon: telefonSemasi.optional(),
  kvkkOnay: z.literal(true),
  kvkkTarihi: kvkkTarihiSemasi,
  gerekce: gerekceSemasi,
});
export const dogumTarihiDuzeltIstegiSemasi = z.strictObject({ dogumTarihi: dogumTarihiSemasi, gerekce: gerekceSemasi });
/** Telefon yalnız DEĞİŞTİRİLİR: dolu numara boşaltılamaz (0011, DB kuralı). */
export const iletisimIstegiSemasi = z.strictObject({
  eposta: epostaSemasi.optional(),
  telefon: telefonSemasi.optional(),
  gerekce: gerekceSemasi,
}).refine((g) => g.eposta !== undefined || g.telefon !== undefined, { message: "en az bir alan", path: [] });

/** `GET /ogrenciler/is-kalemleri` (P6 iş listesi): hesap açılabilir, 18'e giriyor, giriş kodu gönderilemiyor. */
export const OGRENCI_IS_KALEMI_TURLERI = ["hesap_acilabilir", "on_sekize_giriyor", "kod_gonderilemiyor"] as const;
export type OgrenciIsKalemiTuru = (typeof OGRENCI_IS_KALEMI_TURLERI)[number];
export const ON_SEKIZE_GIRIS_GUN = 30;
export interface OgrenciIsKalemi {
  tur: OgrenciIsKalemiTuru;
  ogrenciId: string;
  adSoyad: string;
  /** on_sekize_giriyor: kaç gün sonra 18 (0 = bugün). Diğerlerinde null. */
  kalanGun: number | null;
}

/** Veli arama hız sınırı (aktör başına kayan pencere): telefon numaralandırmaya karşı (QA İ-6). Aşılınca 429. */
export const VELI_ARAMA_SINIRI = { limit: 30, pencereSn: 15 * 60 } as const;
/** Veli numara açma hız sınırı (aktör başına kayan pencere): toplu numara çekmeyi yavaşlatır (bağımsız gözden geçirme, bulgu 2). Aşılınca 429. */
export const VELI_NUMARA_SINIRI = { limit: 60, pencereSn: 15 * 60 } as const;
