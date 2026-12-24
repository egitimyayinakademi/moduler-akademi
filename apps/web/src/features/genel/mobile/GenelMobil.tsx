import { useState } from "react";
import { Link } from "react-router";
import { sunucuSimdi } from "../../../shared/api";
import { saatYaz } from "../../../shared/tarih";
import { Bildirim, Dugme, Hata, Yukleniyor } from "../../../ui";
import { AranacaklarMobil } from "../../aranacak/mobile/Aranacaklar";
import { paraYaz } from "../../paket/model";
import { BOS, bugunOzeti, GRUPLAR, useGenel, type Grup } from "../hooks";

const ILK = 3;

/** Dersler telefonda tek satır: kaç ders, sıradaki hangisi. Ayrıntı Takvim sekmesinde. */
function BugunSatiri() {
  const o = useGenel();
  if (!o.bugun.veri) return null;
  const { liste, siradakiId } = bugunOzeti(o.bugun.veri, sunucuSimdi());
  const s = liste.find((d) => d.id === siradakiId);
  return (
    <Link to="/takvim" className="gnm-bugun">
      <span><strong>{liste.length === 0 ? "Bugün ders yok" : `Bugün ${liste.length} ders`}</strong>{s ? <span>Sıradaki {saatYaz(s.baslangicAt)}, {s.kursAd}</span> : liste.length > 0 && <span>Hepsi bitti</span>}</span>
      <span aria-hidden="true">›</span>
    </Link>
  );
}

/**
 * MOBİL: önce insanın yapacağı iş. Bekleyen işler sarı satırlar (satırın tamamı bağlantı), sonra Aranacaklar (dokun: numara), en üstte günün tek satır özeti.
 * Web görünümüyle düzen paylaşmaz; `useGenel` çekirdeğini paylaşır.
 */
export function GenelMobil() {
  const o = useGenel();
  const [acik, setAcik] = useState<ReadonlySet<Grup>>(new Set());
  return (
    <div className="mobil-sayfa gnm-sayfa" data-yerlesim="mobile">
      <header className="mobil-baslik"><h1>Bugün</h1>{o.satisYapar && <Link to="/satis/yeni" className="dugme">Yeni satış</Link>}</header>
      {o.baglantiYok && <Bildirim ton="hata">Bağlantı yok. Bağlanınca tekrar deneyin.</Bildirim>}
      <BugunSatiri />
      <section className="gnm-isler" aria-label="Bekleyen işler">
        <h2>Bekleyen işler</h2>
        {o.yukleniyor && <Yukleniyor />}
        {!o.hazir && o.hata && <Hata tekrar={o.yenile}>{o.hata}</Hata>}
        {o.isYok && <p className="soluk">{BOS}</p>}
        {o.istekler.hata && <Bildirim ton="hata">{o.istekler.hata}</Bildirim>}
        <ul>
          {o.bekleyenOdeme.sayi > 0 && <li><Link to="/finans"><span><strong>{o.bekleyenOdeme.sayi} ödeme</strong> onay bekliyor, {paraYaz(o.bekleyenOdeme.toplamKurus)}</span><span aria-hidden="true">›</span></Link></li>}
          {o.istekler.istekler.map((i) => (
            <li key={i.ogrenciId} className="gnm-istek">
              <Link to={`/satis/yeni?ogrenci=${encodeURIComponent(i.ogrenciId)}`}><span><strong>{i.ad}</strong> için yeni paket istendi, {i.kalanHak > 0 ? `${i.kalanHak} hakkı kaldı` : "hakkı bitti"}</span><span aria-hidden="true">›</span></Link>
              <button type="button" onClick={() => void o.istekler.kapat(i)}>Kapat<span className="sr-only">: {i.ad}</span></button>
            </li>
          ))}
          {GRUPLAR.map((g) => {
            const liste = o.grup(g.grup);
            const gorunen = acik.has(g.grup) ? liste : liste.slice(0, ILK);
            return [
              ...gorunen.map((k) => <li key={k.id} className={k.ton === "sorun" ? "gnm-sorun" : undefined}><Link to={k.yol} aria-label={`${k.metin} ${k.eylem}`}><span>{k.metin}</span><span aria-hidden="true">›</span></Link></li>),
              liste.length > gorunen.length && <li key={`${g.grup}-tumu`}><Dugme tur="metin" tam onClick={() => setAcik((s) => new Set(s).add(g.grup))}>{g.baslik}: tümü ({liste.length})</Dugme></li>,
            ];
          })}
        </ul>
        {o.kesildi && <p className="soluk">Bazı türlerde liste kısaltıldı.</p>}
      </section>
      <AranacaklarMobil o={o.aranacaklar} />
    </div>
  );
}
