import { hataMetni } from "../../shared/hata";
import { Bildirim, Etiket, type EtiketTonu } from "../../ui";
import { DURUM_METNI, DURUM_SIMGESI, type Randevu, type RandevuDurumu } from "./model";

const DURUM_TONU: Record<RandevuDurumu, EtiketTonu> = { planli: "uyari", tamamlandi: "ok", iptal: "sorun", gelmedi: "sorun" };

/** İptal süresi geçen randevuda düğme yerine kalan açıklama; sunucu reddiyle aynı metin. */
export function iptalKapaliMetni(r: Randevu): string {
  const saat = Math.round((Date.parse(r.baslangic) - Date.parse(r.iptalSonu)) / 3_600_000);
  return hataMetni("IPTAL_SURESI_GECTI", { saat });
}

export function DurumRozeti({ durum }: { durum: RandevuDurumu }) {
  return <Etiket ton={DURUM_TONU[durum]} simge={DURUM_SIMGESI[durum]}>{DURUM_METNI[durum]}</Etiket>;
}

/** İşlem sonucu: ekran okuyucuya bildirilir (hata = alert, başarı = status). */
export function Sonuc({ sonuc }: { sonuc: { tamam: boolean; mesaj: string } | null }) {
  if (!sonuc) return null;
  return <Bildirim ton={sonuc.tamam ? "ok" : "hata"}>{sonuc.mesaj}</Bildirim>;
}
