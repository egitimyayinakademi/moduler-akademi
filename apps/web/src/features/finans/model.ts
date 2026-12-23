import type { OdemeDurumu } from "@akademi/shared";
import type { EtiketTonu } from "../../ui";
import { paraYaz } from "../paket/model";
import type { IncelemeDurumu, SatisGorunumu } from "./api";

export { paraYaz };

export const DURUM_METNI: Record<string, { metin: string; ton: EtiketTonu; simge: string }> = {
  bekleniyor: { metin: "Dekont yok", ton: "notr", simge: "•" },
  kontrol: { metin: "Kontrol ediliyor", ton: "uyari", simge: "…" },
  eksik_bilgi: { metin: "Eksik bilgi istendi", ton: "uyari", simge: "!" },
  tutar_uyusmazligi: { metin: "Tutar uyuşmuyor", ton: "uyari", simge: "!" },
  yanlis_hesap: { metin: "Yanlış hesap", ton: "uyari", simge: "!" },
};

export const durumGorunumu = (d: OdemeDurumu | string) => DURUM_METNI[d] ?? { metin: "Beklemede", ton: "notr" as EtiketTonu, simge: "•" };

export const INCELEME_METNI: Record<IncelemeDurumu, { dugme: string; baslik: string }> = {
  eksik_bilgi: { dugme: "Eksik bilgi iste…", baslik: "Eksik bilgi iste" },
  tutar_uyusmazligi: { dugme: "Tutar uyuşmuyor…", baslik: "Tutar uyuşmazlığını bildir" },
  yanlis_hesap: { dugme: "Yanlış hesap…", baslik: "Yanlış hesaba bildirim" },
};

export const yontemMetni = (y: string): string => (y === "elden" ? "Elden (makbuz)" : y === "kart" ? "Kart (iyzico)" : "Havale / EFT");

/** Dört göz: satışı kaydeden aynı ödemeyi onaylayamaz. Düğme kapatılır; asıl denetim API ve veritabanındadır. */
export const kendiSatisi = (s: SatisGorunumu, kullaniciId: string): boolean => s.olusturanId === kullaniciId;

/** Havalede dekont yokken onay açılmaz (inceleme için kayıt yok); elden ödemede dekont istenmez. */
export const dekontEksik = (s: SatisGorunumu): boolean => s.odeme?.yontem === "havale" && !s.odeme.dekont;

/** `ikinciKisi`: Ayarlar'daki "Ödemeyi ikinci kişi onaylar" kuralı (karar 04/37). Ayar okunamadıysa açık sayılır. */
export function onayEngeli(s: SatisGorunumu, kullaniciId: string, ikinciKisi = true): string | null {
  if (ikinciKisi && kendiSatisi(s, kullaniciId)) return "Bu satışı siz kaydettiniz. Onayı başka bir Finans ya da yönetici verir.";
  if (s.odeme?.yontem === "kart") return "Kartla ödeme iyzico sonucuyla kendiliğinden onaylanır; elle onaylanmaz.";
  if (dekontEksik(s)) return "Havale için dekont yüklenmeden onaylanamaz.";
  return null;
}

export function gecenSure(iso: string, simdi: number): string {
  const dk = Math.max(0, Math.floor((simdi - Date.parse(iso)) / 60_000));
  if (dk < 60) return dk < 1 ? "az önce" : `${dk} dk önce`;
  const sa = Math.floor(dk / 60);
  return sa < 24 ? `${sa} sa önce` : `${Math.floor(sa / 24)} gün önce`;
}

export function kuyrukOzeti(liste: readonly SatisGorunumu[], simdi: number): string {
  if (liste.length === 0) return "";
  const toplam = liste.reduce((t, s) => t + (s.odeme?.tutarKurus ?? 0), 0);
  return `Toplam ${liste.length} bekleyen · ${paraYaz(toplam)} · en eskisi ${gecenSure(liste[0]!.olusmaAt, simdi)}`;
}

export function paketOzetiMetni(s: SatisGorunumu): string {
  return `${s.dersSayisi} ders · ${s.gecerlilikGun} gün · ${s.dersTuru === "grup" ? "Grup" : "Bireysel"}`;
}

export function onaySonucuMetni(s: SatisGorunumu): string {
  const yer = s.yerTutmaSayisi > 0 ? ` Yer tutulan ${s.yerTutmaSayisi} ders hak yettiği kadarıyla otomatik onaylanır.` : "";
  return `Ödeme başarılı sayılır, ${s.dersSayisi} ders hakkı tanımlanır.${yer}`;
}
