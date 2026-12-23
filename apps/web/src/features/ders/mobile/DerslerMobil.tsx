import { HassasAkis } from "../../../app/hassasIslem";
import { AltSayfa, Bildirim, Bos, Dugme, Fab, Hata, Segment, Yukleniyor } from "../../../ui";
import { saatYaz } from "../../../shared/tarih";
import { gunlereBol } from "../../randevu/model";
import { DersKaydi } from "../../kayit";
import { DersOdevi } from "../../odev/DersOdevi";
import { useDersler } from "../hooks";
import { SihirbazMobil } from "../../dersplan/mobile/SihirbazMobil";
import { DuzenleMobil, EtkilenenSayfasi } from "../../dersplan/mobile/DuzenleMobil";
import { AyrintiSatirlari, BAGLANTI_YOK, Bekleyenler, BOS_METNI, Durum, Eylemler, OgrenciEkleme, Randevulari, SonucBildirimi, islemOzeti, minEksik, turMetni } from "../ortak";

/**
 * MOBİL: Segment + gün gruplu satırlar (saat, ders, öğretmen, durum). Ayrıntı `AltSayfa`: tek ana eylem tam genişlik, diğerleri metin düğme;
 * öğrenci ekleme aynı sayfada ikinci adım. Öğrenci listesi 5 ad + "tümü". Web görünümüyle düzen paylaşmaz; `useDersler` çekirdeğini paylaşır.
 */
export function DerslerMobil() {
  const o = useDersler();
  const liste = o.liste.veri?.oturumlar;
  const s = o.secili;
  const gruplar = liste ? gunlereBol(liste, (x) => x.baslangicAt, new Date()) : [];
  return (
    <div className="mobil-sayfa rm-sayfa" data-yerlesim="mobile">
      <header className="mobil-baslik"><h1>Dersler</h1></header>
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
      {s && !o.duzenleAcik && !o.etkilenenId && (
        <AltSayfa etiket="Ders ayrıntısı" kapat={o.kapat}>
          <div className="onay">
            <h2>{s.kursAd}</h2>
            {o.ekleAcik ? <OgrenciEkleme tam /> : (
              <>
                <AyrintiSatirlari o={s} />
                <SonucBildirimi />
                <h3>Öğrenciler</h3>
                <Randevulari sinir={5} />
                {s.durum === "yayinda" && <Bekleyenler dersId={s.id} />}
                {(s.durum === "yayinda" || s.durum === "tamamlandi") && <DersOdevi key={`odev-${s.id}`} sahip="yonetim" dersId={s.id} yazabilir={o.duzenlenebilir} tam />}
                {(s.durum === "yayinda" || s.durum === "tamamlandi") && <DersKaydi key={s.id} sahip="yonetim" dersId={s.id} yazabilir={o.duzenlenebilir} tam />}
                <div className="onay-eylem-mobil">
                  <Eylemler o={s} tam />
                  <Dugme tur="ikincil" tam onClick={o.kapat}>Kapat</Dugme>
                </div>
              </>
            )}
          </div>
        </AltSayfa>
      )}
      {o.duzenlenebilir && !s && <Fab onClick={o.yeniAc}>Yeni ders</Fab>}
      {o.duzenleAcik && s && <DuzenleMobil oturum={s} onBitti={o.duzenleBitti} kapat={o.duzenleKapat} />}
      {o.etkilenenId && <EtkilenenSayfasi dersId={o.etkilenenId} baslik={s ? s.kursAd : ""} kapat={o.etkilenenKapat} />}
      {o.yeniAcik && <SihirbazMobil onBitti={o.yeniBitti} kapat={o.yeniKapat} />}
      <HassasAkis akis={o.akis} kabuk="alt-sayfa" ozetle={islemOzeti} />
    </div>
  );
}
