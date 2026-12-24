import type { IslemOzeti } from "../../app/hassasIslem";
import { useState } from "react";
import { Bildirim, Dugme, Etiket, Girdi, Hata, Yukleniyor } from "../../ui";
import { useSorgu } from "../../shared/sorgu";
import { gunlereBol } from "../randevu/model";
import { durumBul, KATILIM_DURUMLARI, RANDEVU_DURUMLARI } from "../../shared/durumSozlugu";
import { gunYaz, saatYaz } from "../../shared/tarih";
import { dersApi, type OturumGorunumu, type PersonelRandevuGorunumu } from "../ders/api";
import { istisnaTuru, useRandevular, type IstisnaIslemi } from "./hooks";

export const BOS_METNI = "Bu görünümde randevu yok.";
export const ILK_METIN = "Önümüzdeki 7 günün randevuları. Bir öğrencinin tüm randevuları için adını arayın.";
export const zaman = (r: PersonelRandevuGorunumu) => `${gunYaz(r.baslangicAt)}, ${saatYaz(r.baslangicAt)}`;

export function Durum({ r }: { r: PersonelRandevuGorunumu }) {
  const d = r.katilim ? durumBul(KATILIM_DURUMLARI, r.katilim) : durumBul(RANDEVU_DURUMLARI, r.durum);
  return <Etiket ton={d.ton} simge={d.simge}>{d.metin}</Etiket>;
}

export function Sonuc() {
  const o = useRandevular();
  const s = o.istisnaAkis.sonuc ?? o.sonuc;
  return s ? <Bildirim ton={s.tamam ? "ok" : "hata"} kapat={() => { o.sonucuKapat(); o.istisnaAkis.setSonuc(null); }}>{s.mesaj}</Bildirim> : null;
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

export const ISTISNA_DUGMESI = { iptal: "İstisna ile iptal et", katilmadi: "İstisna ile hakkı geri ver" } as const;

/** Onay özeti metni (faz1/03 bölüm 18). Hak değeri ("6 → 7") için personel uç yok: sunucu hakkı seçer. */
export function istisnaOzeti(i: IstisnaIslemi): IslemOzeti {
  return {
    baslik: ISTISNA_DUGMESI[i.tur], onayMetni: ISTISNA_DUGMESI[i.tur],
    satirlar: [
      `${i.randevu.ogrenciAd}, ${i.randevu.kursAd}, ${zaman(i.randevu)}`,
      i.tur === "iptal" ? "İptal süresi geçti. Bu iptal istisnadır." : "Öğrenci derse katılmadı. Bu iade istisnadır.",
      "Hak istisna olarak işaretlenir. İşlem adınızla denetim kaydına yazılır.",
    ],
  };
}

/** Satırdaki istisna düğmesi: yalnız `randevu.istisna` yetkisi ve uygun durumda. */
export function IstisnaDugmesi({ r, tam }: { r: PersonelRandevuGorunumu; tam?: boolean }) {
  const o = useRandevular();
  const tur = istisnaTuru(r);
  if (!o.istisnaVerebilir || !tur) return null;
  return <Dugme tur="metin" tam={!!tam} disabled={!o.cevrimici} onClick={() => o.istisnaBaslat(r)}>{ISTISNA_DUGMESI[tur]}</Dugme>;
}

/** Dersin randevuları: açılınca okunur. Öğrenci adına basınca onun bütün randevuları açılır. */
function DersRandevulari({ d }: { d: OturumGorunumu }) {
  const o = useRandevular();
  const [acik, setAcik] = useState(false);
  const s = useSorgu(acik ? `randevular?oturumId=${d.id}` : null, (x) => dersApi.randevular(d.id, x));
  const liste = (s.veri ?? []).filter((r) => r.durum !== "iptal");
  return (
    <details className="rv-ders" onToggle={(e) => setAcik(e.currentTarget.open)}>
      <summary><time dateTime={d.baslangicAt}>{saatYaz(d.baslangicAt)}</time><span><strong>{d.kursAd}</strong><span className="soluk">{d.ogretmenAd}</span></span><span>{d.randevuSayisi} öğrenci</span></summary>
      {s.yukleniyor && <Yukleniyor />}
      {!s.veri && s.hata && <Hata tekrar={s.yenile}>{s.hata}</Hata>}
      <ul>
        {liste.map((r) => (
          <li key={r.id}>
            <button type="button" className="satir-dugme" onClick={() => o.ogrenciSec({ id: r.ogrenciId, adSoyad: r.ogrenciAd })}>{r.ogrenciAd}</button>
            <Durum r={r} />
          </li>
        ))}
      </ul>
    </details>
  );
}

export function HaftaRandevulari() {
  const o = useRandevular();
  if (o.ogrenci || o.ara.trim().length >= 2) return null;
  if (o.hafta.yukleniyor) return <Yukleniyor />;
  if (!o.hafta.veri) return o.hafta.hata ? <Hata tekrar={o.hafta.yenile}>{o.hafta.hata}</Hata> : null;
  if (o.haftaDersleri.length === 0) return <p className="soluk">Önümüzdeki 7 günde randevu yok.</p>;
  return (
    <>
      {gunlereBol(o.haftaDersleri, (d) => d.baslangicAt, new Date()).map((g) => (
        <section key={g.anahtar} className="rv-gun" aria-label={g.baslik}><h2>{g.baslik}</h2>{g.ogeler.map((d) => <DersRandevulari key={d.id} d={d} />)}</section>
      ))}
    </>
  );
}
