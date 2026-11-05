import { hataMetni } from "../../shared/hata";
import { DURUM_METNI, DURUM_SIMGESI, type Randevu, type RandevuDurumu } from "./model";

/** İptal süresi geçen randevuda düğme yerine kalan açıklama; sunucu reddiyle aynı metin. */
export function iptalKapaliMetni(r: Randevu): string {
  const saat = Math.round((Date.parse(r.baslangic) - Date.parse(r.iptalSonu)) / 3_600_000);
  return hataMetni("IPTAL_SURESI_GECTI", { saat });
}

export function DurumRozeti({ durum }: { durum: RandevuDurumu }) {
  return (
    <span className={`rozet rozet-${durum}`}>
      <span aria-hidden="true">{DURUM_SIMGESI[durum]}</span> {DURUM_METNI[durum]}
    </span>
  );
}

/** İşlem sonucu: ekran okuyucuya bildirilir (hata = alert, başarı = status). */
export function Sonuc({ sonuc }: { sonuc: { tamam: boolean; mesaj: string } | null }) {
  if (!sonuc) return null;
  return (
    <p role={sonuc.tamam ? "status" : "alert"} className={sonuc.tamam ? "sonuc sonuc-ok" : "sonuc sonuc-hata"}>
      {sonuc.mesaj}
    </p>
  );
}
