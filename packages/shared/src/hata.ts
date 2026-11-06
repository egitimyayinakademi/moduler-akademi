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
  "SURE_DISI_IPTAL",
  "KONTENJAN_DOLU",
  "CAKISMA",
  "BAKIYE_YETERSIZ",
  "IDEMPOTENCY_ANAHTARI_GEREKLI",
  "IDEMPOTENCY_CAKISMASI",
  "IDEMPOTENCY_ISLENIYOR",
  "ISTEMCI_SURUMU_ESKI",
  "COK_ISTEK",
  "SUNUCU_HATASI",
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
  SURE_DISI_IPTAL: 409,
  KONTENJAN_DOLU: 409,
  CAKISMA: 409,
  BAKIYE_YETERSIZ: 409,
  IDEMPOTENCY_ANAHTARI_GEREKLI: 400,
  IDEMPOTENCY_CAKISMASI: 422,
  IDEMPOTENCY_ISLENIYOR: 409,
  ISTEMCI_SURUMU_ESKI: 426,
  COK_ISTEK: 429,
  SUNUCU_HATASI: 500,
};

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
