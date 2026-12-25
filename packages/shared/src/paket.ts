import { z } from "zod";
import { gerekceSemasi } from "./ayar";
import { DERS_TURLERI, kimlikSemasi } from "./ders";

/**
 * Paket, satış, ödeme sözleşmesi (Faz 2 dilim 1: ekip/faz2/01_gereksinim_tasarim.md G1-G5; kararlar/04 madde 34-41).
 * Para API'de tamsayı KURUŞ (number, güvenli tamsayı): üst sınır `KURUS_EN_COK`. Sunucuda bigint tutulur, float yok.
 */

/** 1.000.000 TL. Güvenli tamsayı sınırının çok altında; yanlış sıfır girişini de keser. */
export const KURUS_EN_COK = 100_000_000;
/** Kayıtlı ödemenin yöntemi. `kart` yalnız iyzico sonucuyla yazılır (0030); satışta seçilemez. */
export const ODEME_YONTEMLERI = ["havale", "elden", "kart"] as const;
export type OdemeYontemi = (typeof ODEME_YONTEMLERI)[number];
/** Satış sihirbazında seçilebilen yöntemler. Kartla ödeme, bekleyen havale ödemesinden öğrencinin kendi ekranında başlar. */
export const SATIS_ODEME_YONTEMLERI = ["havale", "elden"] as const;

export const ODEME_DURUMLARI = [
  "bekleniyor", "kontrol", "eksik_bilgi", "tutar_uyusmazligi", "yanlis_hesap",
  "basarili", "reddedildi", "iade_bekliyor", "kismi_iade", "tam_iade",
] as const;
export type OdemeDurumu = (typeof ODEME_DURUMLARI)[number];
/** Henüz karara bağlanmamış (onaylanabilir/reddedilebilir) ödeme durumları. */
export const ODEME_ACIK_DURUMLARI: readonly OdemeDurumu[] = ["bekleniyor", "kontrol", "eksik_bilgi", "tutar_uyusmazligi", "yanlis_hesap"];
export const SATIS_DURUMLARI = ["odeme_bekliyor", "odendi", "iptal"] as const;
export type SatisDurumu = (typeof SATIS_DURUMLARI)[number];

/** Kullanıcı karşısında kural kodları: `{kod: DOGRULAMA_HATASI, parametreler: {kural}}`. */
export const PAKET_KURALLARI = {
  bransPasif: "BRANS_PASIF",
  paketPasif: "PAKET_PASIF",
  ogrenciUygunDegil: "OGRENCI_UYGUN_DEGIL",
  indirimTavaniAsildi: "INDIRIM_TAVANI_ASILDI",
  indirimYetkisiYok: "INDIRIM_YETKISI_YOK",
  odemeDurumuUygunDegil: "ODEME_DURUMU_UYGUN_DEGIL",
  satisDurumuUygunDegil: "SATIS_DURUMU_UYGUN_DEGIL",
} as const;

const KONTROL = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}]/u;
const metin = (enAz: number, enCok: number) =>
  z.string().trim().min(enAz).max(enCok).refine((a) => !KONTROL.test(a)).transform((a) => a.replace(/\s+/g, " "));
const kurus = z.number().int().min(1).max(KURUS_EN_COK);
const surumSemasi = z.number().int().positive();

const paketAlanlari = {
  ad: metin(3, 80),
  tur: z.enum(DERS_TURLERI),
  bransId: kimlikSemasi,
  dersSayisi: z.number().int().min(1).max(200),
  gecerlilikGun: z.number().int().min(1).max(730),
  fiyatKurus: kurus,
};
export const paketTanimiEkleIstegiSemasi = z.strictObject(paketAlanlari);
/** Branş ve tür değişmez: hak eşleşmesi (karar 23) geçmiş satışlarda bu ikiliye dayanır; farklıysa yeni paket tanımı açılır. */
export const paketTanimiGuncelleIstegiSemasi = z.strictObject({
  ad: paketAlanlari.ad, dersSayisi: paketAlanlari.dersSayisi, gecerlilikGun: paketAlanlari.gecerlilikGun, fiyatKurus: paketAlanlari.fiyatKurus,
  surum: surumSemasi,
});
export const paketPasiflestirIstegiSemasi = z.strictObject({ gerekce: gerekceSemasi });

const bosIseYok = (v: unknown) => (v === "" ? undefined : v);
export const paketSuzgecSemasi = z.strictObject({
  aktif: z.preprocess(bosIseYok, z.enum(["true", "false"]).optional()).transform((v) => (v === undefined ? undefined : v === "true")),
});

export const satisEkleIstegiSemasi = z.strictObject({
  ogrenciId: kimlikSemasi,
  paketTanimiId: kimlikSemasi,
  yontem: z.enum(SATIS_ODEME_YONTEMLERI),
  indirimKurus: z.number().int().min(0).max(KURUS_EN_COK).default(0),
  indirimGerekce: gerekceSemasi.optional(),
  /** Elden ödemede makbuz notu zorunlu; havalede banka referansı isteğe bağlı. */
  referans: metin(3, 80).optional(),
  /** Ödeyen kişi vb. (pilotta veli adına yönetim kaydeder). Kişisel veri: kısa tutulur. */
  notMetni: metin(1, 200).optional(),
}).superRefine((g, c) => {
  if (g.indirimKurus > 0 && !g.indirimGerekce) c.addIssue({ code: "custom", path: ["indirimGerekce"], message: "gerekce_gerekli" });
  if (g.yontem === "elden" && !g.referans) c.addIssue({ code: "custom", path: ["referans"], message: "makbuz_notu_gerekli" });
});

/** Finans incelemesi: ödeme karara bağlanmadan önce ara sonuç (PLAN 4/8). Ret ve onay ayrıdır. */
export const ODEME_INCELEME_DURUMLARI = ["eksik_bilgi", "tutar_uyusmazligi", "yanlis_hesap"] as const;
export const odemeIncelemeIstegiSemasi = z.strictObject({ durum: z.enum(ODEME_INCELEME_DURUMLARI), gerekce: gerekceSemasi });

export const odemeOnaylaIstegiSemasi = z.strictObject({});
export const odemeReddetIstegiSemasi = z.strictObject({ gerekce: gerekceSemasi });

export const FINANS_AYAR_ANAHTARLARI = ["odeme.dort_goz", "satis.indirim_tavan_yuzde"] as const;
export type FinansAyarAnahtari = (typeof FINANS_AYAR_ANAHTARLARI)[number];
export const FINANS_AYAR_VARSAYILAN: Record<FinansAyarAnahtari, number> = { "odeme.dort_goz": 1, "satis.indirim_tavan_yuzde": 20 };
export const finansAyarGuncelleIstegiSemasi = z.strictObject({
  deger: z.number().int().min(0).max(100),
  surum: surumSemasi,
  gerekce: gerekceSemasi,
});
export const finansAyarAnahtariSemasi = z.enum(FINANS_AYAR_ANAHTARLARI);

/** İndirim tavanı: tamsayı kuruş, aşağı yuvarlanır (tavan asla aşılmaz). */
export function indirimTavaniKurus(listeKurus: number, yuzde: number): number {
  return Math.floor((listeKurus * yuzde) / 100);
}

export interface PaketTanimiGorunumu {
  id: string; kod: string; ad: string; tur: (typeof DERS_TURLERI)[number]; bransId: string; dersSayisi: number; gecerlilikGun: number;
  fiyatKurus: number; aktif: boolean; surum: number;
}
export interface SatisGorunumu {
  id: string; ogrenciId: string; paketTanimiId: string; dersSayisi: number; gecerlilikGun: number; dersTuru: (typeof DERS_TURLERI)[number]; bransId: string;
  listeKurus: number; indirimKurus: number; netKurus: number; durum: SatisDurumu; olusturanId: string; olusmaAt: string;
  odeme: OdemeGorunumu | null;
  /** Ödemeye bağlı açık yer tutma sayısı (onayda hak yettiği kadarı otomatik onaylanır). */
  yerTutmaSayisi: number;
}
export interface OdemeGorunumu {
  id: string; satisId: string; yontem: OdemeYontemi; tutarKurus: number; durum: OdemeDurumu; eslestirmeKodu: string;
  referans: string | null; notMetni: string | null; retNedeni: string | null; kararVerenId: string | null; kararAt: string | null;
  ogrenciPaketiId: string | null; araNot: string | null; dekont: DekontOzeti | null; olusmaAt: string;
}
export interface DekontOzeti { id: string; tur: DekontTuru; bayt: number; olusmaAt: string }
export interface FinansAyarGorunumu { anahtar: FinansAyarAnahtari; deger: number; surum: number; guncellemeAt: string }

/** Dekont dosyası: 5 MiB, yalnız PDF/JPEG/PNG (içerik imzasıyla doğrulanır, uzantı ve Content-Type yetmez). Ayrıntı: apps/api/src/servis/dekont-dosya.ts. */
export const DEKONT_BAYT_SINIRI = 5 * 1024 * 1024;
/** Bir ödemeye yüklenebilecek farklı dosya sayısı: dekont silinmez, sınırsız yükleme diski doldurur. */
export const DEKONT_ADET_SINIRI = 10;
export const DEKONT_TURLERI = ["pdf", "jpg", "png"] as const;
export type DekontTuru = (typeof DEKONT_TURLERI)[number];
export const DEKONT_ICERIK_TURLERI: Record<DekontTuru, string> = { pdf: "application/pdf", jpg: "image/jpeg", png: "image/png" };

/** Dekont yükleme/indirme kural kodları: `{kod: DOGRULAMA_HATASI, parametreler: {kural}}`. */
export const DEKONT_KURALLARI = {
  bos: "DEKONT_BOS",
  cokBuyuk: "DEKONT_COK_BUYUK",
  cokFazla: "DEKONT_COK_FAZLA",
  turDesteklenmiyor: "DEKONT_TUR_DESTEKLENMIYOR",
  aktifIcerik: "DEKONT_AKTIF_ICERIK",
  yontemUygunDegil: "DEKONT_YONTEM_UYGUN_DEGIL",
} as const;

/** Öğrencinin kendi ekranı: personel kimlikleri (oluşturan, karar veren) ve iç notlar yok. */
export interface OgrenciOdemeGorunumu {
  odemeId: string; satisId: string; dersSayisi: number; netKurus: number; yontem: OdemeYontemi; durum: OdemeDurumu;
  eslestirmeKodu: string; araNot: string | null; retNedeni: string | null; dekont: DekontOzeti | null; olusmaAt: string;
  /** Bu ödeme şimdi kartla ödenebilir mi (iyzico açık, durum bekleniyor, yöntem havale/kart). */
  kartlaOdenebilir: boolean;
}

/** Kartla ödeme başlatma yanıtı: tarayıcı bu iyzico ödeme sayfasına yönlenir. */
export interface KartOdemeBaslatYaniti { odemeSayfasiUrl: string }
/** Geri dönüşten sonra web'e taşınan sonuç (sorgu parametresi `kart`). */
export const KART_SONUCLARI = ["basarili", "basarisiz", "inceleniyor"] as const;
export type KartSonucu = (typeof KART_SONUCLARI)[number];
