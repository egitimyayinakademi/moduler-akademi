import { z } from "zod";

/** Sunucu yalnız kod + parametre döner; kullanıcı metni istemcide üretilir. */
export const HATA_KODLARI = [
  "KIMLIK_GEREKLI",
  "OTURUM_YOK",
  "GIRIS_BASARISIZ",
  "KOD_GECERSIZ",
  "DAVET_GECERSIZ",
  "COK_FAZLA_DENEME",
  "ISTEMCI_BASLIGI_GEREKLI",
  "KOKEN_REDDEDILDI",
  "YETKISIZ",
  "YENIDEN_DOGRULAMA_GEREKLI",
  "IKINCI_ONAY_GEREKLI",
  "DOGRULAMA_HATASI",
  "BULUNAMADI",
  "IPTAL_SURESI_GECTI",
  "HAK_YOK",
  "KONTENJAN_DOLU",
  "OGRENCI_CAKISMA",
  "OGRETMEN_CAKISMA",
  "OGRETMEN_YETKIN_DEGIL",
  "KATILIM_EKSIK",
  "PLAN_ONIZLEME_ESKI",
  "CAKISMA",
  "IDEMPOTENCY_ANAHTARI_GEREKLI",
  "IDEMPOTENCY_CAKISMASI",
  "IDEMPOTENCY_ISLENIYOR",
  "ISTEMCI_SURUMU_ESKI",
  "COK_ISTEK",
  "SUNUCU_HATASI",
  "SUNUCU_MESGUL",
] as const;

export type HataKodu = (typeof HATA_KODLARI)[number];

export const HTTP_DURUMU: Record<HataKodu, number> = {
  KIMLIK_GEREKLI: 401,
  OTURUM_YOK: 401,
  GIRIS_BASARISIZ: 401,
  KOD_GECERSIZ: 401,
  DAVET_GECERSIZ: 401,
  COK_FAZLA_DENEME: 429,
  ISTEMCI_BASLIGI_GEREKLI: 403,
  KOKEN_REDDEDILDI: 403,
  YETKISIZ: 403,
  YENIDEN_DOGRULAMA_GEREKLI: 403,
  IKINCI_ONAY_GEREKLI: 403,
  DOGRULAMA_HATASI: 400,
  BULUNAMADI: 404,
  IPTAL_SURESI_GECTI: 409,
  HAK_YOK: 409,
  KONTENJAN_DOLU: 409,
  OGRENCI_CAKISMA: 409,
  OGRETMEN_CAKISMA: 409,
  OGRETMEN_YETKIN_DEGIL: 409,
  KATILIM_EKSIK: 409,
  PLAN_ONIZLEME_ESKI: 409,
  CAKISMA: 409,
  IDEMPOTENCY_ANAHTARI_GEREKLI: 400,
  IDEMPOTENCY_CAKISMASI: 422,
  IDEMPOTENCY_ISLENIYOR: 409,
  ISTEMCI_SURUMU_ESKI: 426,
  COK_ISTEK: 429,
  SUNUCU_HATASI: 500,
  SUNUCU_MESGUL: 503,
};

const dersCakismasiParametreleri = z.strictObject({
  dersAd: z.string().optional(),
  baslangicAt: z.string().optional(),
  bitisAt: z.string().optional(),
});

/**
 * Faz 1 kodlarının parametre sözleşmesi (L-22). Web metni bunlardan üretilir. Çakışma yanıtı başka öğrencinin kimliğini taşımaz (02/3).
 * `{saat}` istemcide sabit değil, sunucudaki iptal ayarından gelir.
 */
export const HATA_PARAMETRE_SEMALARI = {
  IPTAL_SURESI_GECTI: z.strictObject({ saat: z.number().int().positive() }),
  HAK_YOK: z.strictObject({ ogrenciPaketiId: z.string().optional(), ogrenciId: z.string().optional(), bakiye: z.number().optional(), neden: z.string().optional() }),
  KONTENJAN_DOLU: z.strictObject({}),
  OGRENCI_CAKISMA: dersCakismasiParametreleri,
  OGRETMEN_CAKISMA: dersCakismasiParametreleri,
  /** Öğretmen dersin branşında aktif yetkinliğe sahip değil (G-04, `oturum_yetkinlik`). */
  OGRETMEN_YETKIN_DEGIL: z.strictObject({}),
  KATILIM_EKSIK: z.strictObject({ eksik: z.array(z.string()).optional() }),
  PLAN_ONIZLEME_ESKI: z.strictObject({}),
  SUNUCU_MESGUL: z.strictObject({ retryAfter: z.number().int().positive() }),
} as const;

export const hataGovdesiSemasi = z.object({
  kod: z.enum(HATA_KODLARI),
  parametreler: z.record(z.string(), z.unknown()),
});
export type HataGovdesi = z.infer<typeof hataGovdesiSemasi>;

export class UygulamaHatasi extends Error {
  readonly kod: HataKodu;
  readonly parametreler: Record<string, unknown>;
  constructor(kod: HataKodu, parametreler: Record<string, unknown> = {}) {
    super(kod);
    this.name = "UygulamaHatasi";
    this.kod = kod;
    this.parametreler = parametreler;
  }
  get httpDurumu(): number {
    return HTTP_DURUMU[this.kod];
  }
  govde(): HataGovdesi {
    return { kod: this.kod, parametreler: this.parametreler };
  }
}
