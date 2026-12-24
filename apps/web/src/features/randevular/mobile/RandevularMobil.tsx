import { HassasAkis } from "../../../app/hassasIslem";
import { AltSayfa, Bildirim, Bos, Dugme, Hata, Segment, Yukleniyor } from "../../../ui";
import { saatYaz } from "../../../shared/tarih";
import { gunlereBol } from "../../randevu/model";
import { useRandevular } from "../hooks";
import { BOS_METNI, Durum, HaftaRandevulari, ILK_METIN, IstisnaDugmesi, OgrenciArama, Sonuc, istisnaOzeti, zaman } from "../ortak";

/** MOBİL: arama öne; öğrenci seçilince gün gruplu satırlar (saat, ders, öğretmen, durum); satıra dokun: alt sayfa, tek ana eylem "Randevuyu iptal et". */
export function RandevularMobil() {
  const o = useRandevular();
  const liste = o.liste.veri;
  const gruplar = liste ? gunlereBol(liste, (r) => r.baslangicAt, new Date()) : [];
  const s = o.secili;
  return (
    <div className="mobil-sayfa rm-sayfa" data-yerlesim="mobile">
      <header className="mobil-baslik"><h1>Randevular</h1></header>
      {!o.ogrenci && <p className="soluk">{ILK_METIN}</p>}
      <OgrenciArama tam />
      <HaftaRandevulari />
      {o.ogrenci && <Segment tam etiket="Randevu listesi" deger={o.kapsam} secenekler={[{ deger: "yaklasan", metin: "Yaklaşan" }, { deger: "gecmis", metin: "Geçmiş" }]} degistir={o.kapsamDegistir} />}
      {o.baglantiYok && <Bildirim ton="hata">Bağlantı yok. Bağlanınca tekrar deneyin.</Bildirim>}
      <Sonuc />
      {o.ogrenci && o.liste.yukleniyor && <Yukleniyor />}
      {o.ogrenci && !liste && o.liste.hata && <Hata tekrar={o.liste.yenile}>{o.liste.hata}</Hata>}
      {liste?.length === 0 && <Bos baslik={BOS_METNI}>{""}</Bos>}
      {gruplar.map((g) => (
        <section key={g.anahtar} className="ajanda-gun" aria-label={g.baslik}>
          <h2>{g.baslik}</h2>
          <ul>
            {g.ogeler.map((r) => (
              <li key={r.id}>
                <button type="button" className="ajanda-satir" onClick={() => o.sec(r.id)}>
                  <span className="saat">{saatYaz(r.baslangicAt)}</span>
                  <span className="ders"><strong>{r.kursAd}</strong><span className="soluk">{r.ogretmenAd}</span></span>
                  <Durum r={r} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {s && !o.istisnaAkis.islem && (
        <AltSayfa etiket="Randevu ayrıntısı" kapat={() => o.sec(null)}>
          <div className="onay">
            <h2>{s.kursAd}</h2>
            <p>{zaman(s)} · {s.ogretmenAd}</p>
            <p><Durum r={s} /></p>
            <div className="onay-eylem-mobil">
              {o.yazabilir && s.durum === "onaylandi" && s.iptalEdilebilir && <Dugme tam disabled={!o.cevrimici || o.iptalMesgul} onClick={() => void o.iptal(s.id)}>Randevuyu iptal et</Dugme>}
              <IstisnaDugmesi r={s} tam />
              <Dugme tur="metin" tam onClick={() => o.sec(null)}>Kapat</Dugme>
            </div>
          </div>
        </AltSayfa>
      )}
      <HassasAkis akis={o.istisnaAkis} kabuk="alt-sayfa" ozetle={istisnaOzeti} />
    </div>
  );
}
