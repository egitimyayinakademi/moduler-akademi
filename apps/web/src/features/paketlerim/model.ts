import { DEKONT_BAYT_SINIRI, DEKONT_ICERIK_TURLERI, ODEME_ACIK_DURUMLARI, type OdemeDurumu } from "@akademi/shared";
import type { EtiketTonu } from "../../ui";
import type { OgrenciOdemeGorunumu, OgrenciPaketGorunumu } from "./api";

export { paraYaz } from "../paket/model";

export const ODEME_ROZETI: Record<OdemeDurumu, { ton: EtiketTonu; metin: string }> = {
  bekleniyor: { ton: "uyari", metin: "Ödeme bekleniyor" },
  kontrol: { ton: "notr", metin: "Kontrol ediliyor" },
  eksik_bilgi: { ton: "uyari", metin: "Eksik bilgi" },
  tutar_uyusmazligi: { ton: "uyari", metin: "Tutar uyuşmuyor" },
  yanlis_hesap: { ton: "uyari", metin: "Yanlış hesap" },
  basarili: { ton: "ok", metin: "Onaylandı" },
  reddedildi: { ton: "sorun", metin: "Reddedildi" },
  iade_bekliyor: { ton: "notr", metin: "İade bekliyor" },
  kismi_iade: { ton: "notr", metin: "Kısmi iade" },
  tam_iade: { ton: "notr", metin: "Tam iade" },
};

export const PAKET_ROZETI: Record<string, { ton: EtiketTonu; metin: string }> = {
  aktif: { ton: "ok", metin: "Aktif" },
  beklemede: { ton: "notr", metin: "Başlamadı" },
  bitti: { ton: "notr", metin: "Bitti" },
  suresi_doldu: { ton: "notr", metin: "Süresi doldu" },
  iptal: { ton: "notr", metin: "İptal" },
};
export const paketRozeti = (durum: string) => PAKET_ROZETI[durum] ?? { ton: "notr" as const, metin: durum };

export const IADE_METNI: Record<string, string> = {
  bekliyor: "İade talebiniz inceleniyor.",
  onaylandi: "İade onaylandı; yönetim parayı bankadan gönderecek.",
  tamamlandi: "İade yapıldı.",
  reddedildi: "İade talebi reddedildi.",
  iptal: "İade talebi iptal edildi.",
};

/** Dekont yüklenebilir: havale + henüz karara bağlanmamış ve kontrolde olmayan ödeme. Son söz sunucuda. */
export const dekontYuklenebilir = (o: OgrenciOdemeGorunumu): boolean => o.yontem === "havale" && o.durum !== "kontrol" && ODEME_ACIK_DURUMLARI.includes(o.durum);

export type Yapilacak = { tur: "dekont"; odeme: OgrenciOdemeGorunumu } | { tur: "bekle"; odeme: OgrenciOdemeGorunumu } | null;

/** Tek "ne yapmalıyım" satırı: önce dekont bekleyen ödeme, yoksa kontrolde olan. */
export function yapilacak(odemeler: readonly OgrenciOdemeGorunumu[]): Yapilacak {
  const d = odemeler.find(dekontYuklenebilir);
  if (d) return { tur: "dekont", odeme: d };
  const k = odemeler.find((o) => o.durum === "kontrol");
  return k ? { tur: "bekle", odeme: k } : null;
}

export const DEKONT_UZANTI_METNI = "PDF, JPG veya PNG · en çok 5 MB";

/** Tarayıcı tarafı ön kontrol (kolaylık); asıl doğrulama sunucuda içerik imzasıyla yapılır. */
export function dekontDenetle(d: { type: string; size: number }): string | null {
  if (d.size === 0) return "Dosya boş görünüyor.";
  if (d.size > DEKONT_BAYT_SINIRI) return "Dosya 5 MB'tan büyük. Daha küçük bir dosya seçin.";
  if (!Object.values(DEKONT_ICERIK_TURLERI).includes(d.type)) return "Yalnız PDF, JPG veya PNG yüklenebilir.";
  return null;
}

export const DEKONT_SUNUCU_METNI: Record<string, string> = {
  DEKONT_BOS: "Dosya boş görünüyor.",
  DEKONT_COK_FAZLA: "Bu ödeme için yüklenebilecek dosya sayısı doldu. Yeni dosya gerekiyorsa akademiyle görüşün.",
  DEKONT_COK_BUYUK: "Dosya 5 MB'tan büyük. Daha küçük bir dosya seçin.",
  DEKONT_TUR_DESTEKLENMIYOR: "Yalnız PDF, JPG veya PNG yüklenebilir.",
  DEKONT_AKTIF_ICERIK: "Bu PDF güvenlik nedeniyle kabul edilmedi. Bankanızdan yeniden indirin ya da ekran görüntüsü yükleyin.",
  DEKONT_YONTEM_UYGUN_DEGIL: "Bu ödeme için dekont yüklenemez.",
};

export const iadeEdilebilirPaketler = (p: readonly OgrenciPaketGorunumu[]) => p.filter((x) => x.iadeEdilebilir && !x.acikIadeTalebiId);

/** Telafi ve açılış hakları ders paketi değildir; sade gösterim için ayrı satır. */
export const paketBasligi = (p: OgrenciPaketGorunumu): string =>
  p.telafi ? "Telafi hakkı" : `${p.dersSayisi} derslik ${p.dersTuru === "grup" ? "grup" : p.dersTuru === "bireysel" ? "bireysel" : ""} paket`.replace("  ", " ");
/** Hakkın nerede geçtiği. Tür başlıkta yazıyorsa yinelenmez. */
export const paketKapsami = (p: OgrenciPaketGorunumu): string =>
  `${p.bransAd ? `${p.bransAd} derslerinde` : "Bütün branşlarda"}${p.telafi && p.dersTuru ? `, ${p.dersTuru === "grup" ? "grup" : "bireysel"} derste` : ""} geçer`;

/** Kartla ödeme dönüşü (sorgu `kart`) ve sunucu kuralları için kullanıcı metni. */
export const KART_DONUS_METNI: Record<string, { tamam: boolean; mesaj: string }> = {
  basarili: { tamam: true, mesaj: "Ödemeniz alındı. Ders hakkınız tanımlandı." },
  basarisiz: { tamam: false, mesaj: "Kartla ödeme tamamlanmadı. Kartınızdan para çekildiyse akademiyle iletişime geçin; tekrar deneyebilirsiniz." },
  inceleniyor: { tamam: true, mesaj: "Ödemeniz alındı, kontrol ediliyor. Sonuç birkaç dakika içinde burada görünür." },
};
export const KART_SUNUCU_METNI: Record<string, string> = {
  KART_ODEME_KAPALI: "Kartla ödeme şu an açık değil. Havale ile ödeyebilirsiniz.",
  KART_ODEME_UYGUN_DEGIL: "Bu ödeme artık kartla ödenemez. Sayfayı yenileyin.",
  KART_ODEME_EPOSTA_YOK: "Kartla ödeme için hesabınızda e-posta adresi olmalı. Akademiyle iletişime geçin.",
};
