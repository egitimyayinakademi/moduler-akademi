import { Bildirim, Dugme, Etiket, Girdi } from "../../ui";
import { durumBul, KATILIM_DURUMLARI, RANDEVU_DURUMLARI } from "../../shared/durumSozlugu";
import { gunYaz, saatYaz } from "../../shared/tarih";
import type { PersonelRandevuGorunumu } from "../ders/api";
import { useRandevular } from "./hooks";

export const BOS_METNI = "Bu görünümde randevu yok.";
export const ILK_METIN = "Randevuları görmek için öğrenci arayın. Derse göre görünüm Dersler ekranındadır.";
export const zaman = (r: PersonelRandevuGorunumu) => `${gunYaz(r.baslangicAt)}, ${saatYaz(r.baslangicAt)}`;

export function Durum({ r }: { r: PersonelRandevuGorunumu }) {
  const d = r.katilim ? durumBul(KATILIM_DURUMLARI, r.katilim) : durumBul(RANDEVU_DURUMLARI, r.durum);
  return <Etiket ton={d.ton} simge={d.simge}>{d.metin}</Etiket>;
}

export function Sonuc() {
  const o = useRandevular();
  return o.sonuc ? <Bildirim ton={o.sonuc.tamam ? "ok" : "hata"} kapat={o.sonucuKapat}>{o.sonuc.mesaj}</Bildirim> : null;
}

/** Öğrenci arama: ad yazılır, aday seçilir. Telefon ve doğum tarihi yok. */
export function OgrenciArama({ tam }: { tam?: boolean }) {
  const o = useRandevular();
  if (!o.ogrenciGorur) return <p className="soluk">Öğrenci aramak için yetkiniz yok.</p>;
  if (o.ogrenci) {
    return <p><strong>{o.ogrenci.adSoyad}</strong> <Dugme tur="metin" tam={!!tam} onClick={o.ogrenciTemizle}>Değiştir</Dugme></p>;
  }
  return (
    <div className="dr-ekle">
      <Girdi etiket="Öğrenci ara" type="search" autoComplete="off" placeholder="Öğrencinin adı" value={o.ara} onChange={(e) => o.araYaz(e.target.value)} />
      <ul className="dr-adaylar">
        {(o.adaylar.veri ?? []).slice(0, 8).map((a) => (
          <li key={a.id}><button type="button" className="dr-aday" onClick={() => o.ogrenciSec(a)}><strong>{a.adSoyad}</strong></button></li>
        ))}
      </ul>
      {o.ara.trim().length >= 2 && o.adaylar.veri?.length === 0 && <p className="soluk">&lsquo;{o.ara.trim()}&rsquo; ile eşleşen öğrenci yok.</p>}
    </div>
  );
}
