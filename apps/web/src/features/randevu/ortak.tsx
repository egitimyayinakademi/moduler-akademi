import { Bildirim, Dugme, Etiket } from "../../ui";
import type { RandevuGorunumu } from "./api";
import { iptalEdilebilir, iptalKapali, iptalSonuMetni, katilimDurumu, randevuDurumu, zamanMetni } from "./model";
import { takvimeEkle } from "../../shared/takvimDosyasi";
import { hataMetni } from "../../shared/hata";
import { EksikKisi } from "./EksikKisi";
import { useRandevularim } from "./hooks";

export const BAGLANTI_YOK = "Bağlantı yok. Bağlanınca tekrar deneyin.";

/** Durum renk + simge + metin (mavisiz). Katılım girildiyse katılım, yoksa randevu durumu. */
export function DurumRozeti({ r }: { r: RandevuGorunumu }) {
  const d = katilimDurumu(r) ?? randevuDurumu(r);
  return <Etiket ton={d.ton} simge={d.simge}>{d.metin}</Etiket>;
}

export function SonucBildirimi() {
  const o = useRandevularim();
  if (!o.sonuc) return null;
  return <Bildirim ton={o.sonuc.tamam ? "ok" : "hata"} kapat={o.sonucuKapat}>{o.sonuc.mesaj}</Bildirim>;
}

/** Ayrıntı satırları: iki görünümde aynı bilgi. Başka öğrencinin verisi yok. */
export function AyrintiSatirlari({ r }: { r: RandevuGorunumu }) {
  return (
    <>
    <dl className="ayrinti">
      <dt>Tarih</dt><dd>{zamanMetni(r)}</dd>
      <dt>Öğretmen</dt><dd>{r.ogretmenAd}</dd>
      <dt>Tür</dt><dd>{r.tur === "grup" ? "Grup" : "Bireysel"}</dd>
      <dt>Durum</dt><dd><DurumRozeti r={r} /></dd>
      {r.durum === "onaylandi" && <><dt>İptal için son zaman</dt><dd>{iptalSonuMetni(r.iptalSonuAt)}</dd></>}
      {r.telafi && <><dt>Telafi</dt><dd>{r.telafi.durum === "bekliyor" ? `Bekliyor, son kullanım ${iptalSonuMetni(r.telafi.bitisAt)}` : r.telafi.durum === "kullanildi" ? "Kullanıldı" : "Süresi doldu"}</dd></>}
    </dl>
    <EksikKisi n={r.eksikKisi} />
    </>
  );
}

/** Süresi geçen randevu: düğme yerine sunucu reddiyle aynı metin (karar 5, 15). Ödeme bağlantısı yok. */
export function IptalKapaliAciklama({ r }: { r: RandevuGorunumu }) {
  if (!iptalKapali(r)) return null;
  return (
    <>
      <p className="soluk">{hataMetni("IPTAL_SURESI_GECTI", { saat: Math.round((Date.parse(r.baslangicAt) - Date.parse(r.iptalSonuAt)) / 3_600_000) })}</p>
      <p className="soluk">Derse katılmazsanız ders hakkınız geri verilmez.</p>
    </>
  );
}

/** Onaylı ve henüz bitmemiş ders telefon takvimine eklenebilir (kararlar/18). */
export function TakvimeEkle({ r, tam }: { r: RandevuGorunumu; tam?: boolean }) {
  if (r.durum !== "onaylandi" || Date.parse(r.bitisAt) <= Date.now()) return null;
  return <Dugme tur="metin" tam={!!tam} onClick={() => takvimeEkle(r)}>Takvime ekle</Dugme>;
}

export { iptalEdilebilir };
