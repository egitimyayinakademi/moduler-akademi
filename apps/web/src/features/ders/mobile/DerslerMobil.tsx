import { Bildirim, Bos, Fab, Hata, Segment, Yukleniyor } from "../../../ui";
import { saatYaz } from "../../../shared/tarih";
import { gunlereBol } from "../../randevu/model";
import { useDersler } from "../hooks";
import { SihirbazMobil } from "../../dersplan/mobile/SihirbazMobil";
import { BAGLANTI_YOK, BOS_METNI, Durum, SonucBildirimi, minEksik, turMetni } from "../ortak";
import { useRandevular } from "../../randevular/hooks";
import { OgrenciRandevulariMobil } from "../../randevular/mobile/OgrenciRandevulariMobil";
import { OgrenciArama } from "../../randevular/ortak";
import { DersSayfasi } from "./DersSayfasi";

/**
 * MOBİL: Segment + gün gruplu satırlar (saat, ders, öğretmen, durum). Ayrıntı `AltSayfa`: tek ana eylem tam genişlik, diğerleri metin düğme;
 * öğrenci ekleme aynı sayfada ikinci adım. Öğrenci listesi 5 ad + "tümü". Web görünümüyle düzen paylaşmaz; `useDersler` çekirdeğini paylaşır.
 */
export function DerslerMobil() {
  const o = useDersler();
  const liste = o.liste.veri?.oturumlar;
  const s = o.secili;
  const ogrenci = useRandevular().ogrenci;
  const gruplar = liste ? gunlereBol(liste, (x) => x.baslangicAt, new Date()) : [];
  return (
    <div className="mobil-sayfa rm-sayfa" data-yerlesim="mobile">
      <header className="mobil-baslik"><h1>Dersler</h1></header>
      <OgrenciArama />
      {ogrenci ? <OgrenciRandevulariMobil /> : (
        <>
          <Segment tam etiket="Ders listesi" deger={o.segment} secenekler={[{ deger: "yaklasan", metin: "Yaklaşan" }, { deger: "taslak", metin: "Taslak" }, { deger: "gecmis", metin: "Geçmiş" }]} degistir={o.segmentDegistir} />
          {o.baglantiYok && <Bildirim ton="hata">{BAGLANTI_YOK}</Bildirim>}
          {(!s || o.duzenleAcik || !!o.etkilenenId) && <SonucBildirimi />}
          {o.liste.yukleniyor && <Yukleniyor />}
          {!o.liste.veri && o.liste.hata && <Hata tekrar={o.liste.yenile}>{o.liste.hata}</Hata>}
          {liste?.length === 0 && <Bos baslik={o.segment === "taslak" ? "Taslak ders yok." : BOS_METNI}>{""}</Bos>}
          {gruplar.map((g) => (
            <section key={g.anahtar} className="ajanda-gun" aria-label={g.baslik}>
              <h2>{g.baslik}</h2>
              <ul>
                {g.ogeler.map((x) => (
                  <li key={x.id}>
                    <button type="button" className="ajanda-satir" onClick={() => o.sec(x.id)}>
                      <span className="saat">{saatYaz(x.baslangicAt)}</span>
                      <span className="ders"><strong>{x.kursAd} · {turMetni(x.tur)}</strong><span className="soluk">{x.ogretmenAd}{minEksik(x) ? ` · ${minEksik(x)}` : ""}</span></span>
                      <Durum o={x} />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {o.duzenlenebilir && !s && <Fab onClick={o.yeniAc}>Yeni ders</Fab>}
          {o.yeniAcik && <SihirbazMobil onBitti={o.yeniBitti} kapat={o.yeniKapat} />}
          <DersSayfasi />
        </>
      )}
    </div>
  );
}
