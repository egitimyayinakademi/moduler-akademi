/**
 * Sunucu hata sözleşmesi: sunucu yalnız `kod` + `parametreler` döner; metin istemcidedir
 * (karar A-10). Bilinmeyen kod genel metne düşer, ham sunucu metni hiç gösterilmez.
 */
export type HataParametreleri = Record<string, string | number>;

const SABLONLAR = {
  IPTAL_SURESI_GECTI: "İptal süresi geçti. Randevuyu başlamadan en az {saat} saat önce iptal edebilirsiniz.",
  RANDEVU_BULUNAMADI: "Bu randevu bulunamadı. Liste yenilendi, tekrar deneyin.",
  RANDEVU_ZATEN_IPTAL: "Bu randevu zaten iptal edilmiş.",
  IADE_TALEBI_VAR: "Bu randevu için para iadesi talebi zaten açık (talep no: {talepNo}).",
  YETKI_YOK: "Bu işlem için yetkiniz yok.",
  YENIDEN_DOGRULAMA_GEREKLI: "Bu işlem için kimliğinizi yeniden doğrulamanız gerekir.",
  BAGLANTI_YOK: "Sunucuya ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin.",
  BILINMEYEN: "Beklenmeyen bir sorun oluştu. Lütfen tekrar deneyin.",
} as const;

export type HataKodu = keyof typeof SABLONLAR;

export class ApiHata extends Error {
  readonly kod: string;
  readonly parametreler: HataParametreleri;
  constructor(kod: string, parametreler: HataParametreleri = {}) {
    super(kod);
    this.name = "ApiHata";
    this.kod = kod;
    this.parametreler = parametreler;
  }
}

function bilinenKod(kod: string): kod is HataKodu {
  return Object.prototype.hasOwnProperty.call(SABLONLAR, kod);
}

export function hataMetni(kod: string, parametreler: HataParametreleri = {}): string {
  const sablon = bilinenKod(kod) ? SABLONLAR[kod] : SABLONLAR.BILINMEYEN;
  return sablon.replace(/\{(\w+)\}/g, (_, ad: string) => String(parametreler[ad] ?? ""));
}

/** Yakalanan her hatayı kullanıcı metnine çevirir. */
export function hataMetniDan(hata: unknown): string {
  if (hata instanceof ApiHata) return hataMetni(hata.kod, hata.parametreler);
  return hataMetni("BILINMEYEN");
}
