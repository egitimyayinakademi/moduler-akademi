import { DEKONT_BAYT_SINIRI, DEKONT_KURALLARI, UygulamaHatasi, type DekontTuru } from "@akademi/shared";

const PDF_IMZA = Buffer.from("%PDF-", "latin1");
const JPEG_IMZA = Buffer.from([0xff, 0xd8, 0xff]);
const PNG_IMZA = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/**
 * PDF içinde etkin içerik işaretleri: JavaScript, açma eylemi olarak başlatma, gömülü dosya, zengin ortam, XFA formu.
 * Bu bir sezgisel taramadır (şifreli/akışlı sıkıştırılmış nesneler görmez); asıl koruma indirmede `attachment` + `nosniff` + sandbox CSP'dir.
 * Banka dekontları düz metin PDF'tir; bu işaretler meşru dekontta beklenmez, reddetmek maliyetsizdir. `/OpenAction` bilerek yasak değil (zararsız sayfa gitme).
 */
const AKTIF_PDF_ISARETLERI = [/\/JavaScript/i, /\/JS\b/, /\/Launch\b/i, /\/EmbeddedFile/i, /\/RichMedia/i, /\/XFA\b/i];

export interface DekontIcerigi {
  tur: DekontTuru;
  icerik: Buffer;
}

const reddet = (kural: string): never => {
  throw new UygulamaHatasi("DOGRULAMA_HATASI", { kural });
};

/** Gövde → doğrulanmış içerik. Tür yalnız içerik imzasından çıkar; Content-Type ve istemci adı güvenilmez, kullanılmaz. */
export function dekontIcerigiDogrula(govde: unknown): DekontIcerigi {
  if (!Buffer.isBuffer(govde) || govde.length === 0) return reddet(DEKONT_KURALLARI.bos);
  if (govde.length > DEKONT_BAYT_SINIRI) return reddet(DEKONT_KURALLARI.cokBuyuk);
  if (govde.subarray(0, PDF_IMZA.length).equals(PDF_IMZA)) {
    const metin = govde.toString("latin1");
    if (AKTIF_PDF_ISARETLERI.some((r) => r.test(metin))) return reddet(DEKONT_KURALLARI.aktifIcerik);
    return { tur: "pdf", icerik: govde };
  }
  if (govde.subarray(0, JPEG_IMZA.length).equals(JPEG_IMZA)) return { tur: "jpg", icerik: govde };
  if (govde.subarray(0, PNG_IMZA.length).equals(PNG_IMZA)) return { tur: "png", icerik: govde };
  return reddet(DEKONT_KURALLARI.turDesteklenmiyor);
}
