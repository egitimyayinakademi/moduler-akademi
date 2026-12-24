import { useState } from "react";
import { Link } from "react-router";
import { bugunTR } from "@akademi/shared";
import { sunucuSimdi } from "../../../shared/api";
import { gunYaz, kisaTarihYaz, saatYaz } from "../../../shared/tarih";
import { Bildirim, Dugme, Hata, Yukleniyor } from "../../../ui";
import { AranacaklarWeb } from "../../aranacak/web/Aranacaklar";
import { paraYaz } from "../../paket/model";
import { BOS, bugunOzeti, GRUPLAR, useGenel, type Grup } from "../hooks";

const ILK = 4;

/** Koyu blok: günün saat çizgisi. Sıradaki ders öne çıkar, bitenler soluk. */
function BugunBlogu() {
  const o = useGenel();
  const { liste, siradakiId } = bugunOzeti(o.bugun.veri ?? [], sunucuSimdi());
  return (
    <section className="gb-blok gb-bugun" aria-label="Bugünün dersleri">
      <header><h2>Bugünün dersleri</h2><Link to="/takvim">Takvimi aç</Link></header>
      {o.bugun.yukleniyor && <Yukleniyor />}
      {!o.bugun.veri && o.bugun.hata && <Hata tekrar={o.bugun.yenile}>{o.bugun.hata}</Hata>}
      {o.bugun.veri && liste.length === 0 && <p>Bugün ders yok.</p>}
      <ol>
        {liste.map((d) => (
          <li key={d.id} className={d.id === siradakiId ? "gb-siradaki" : Date.parse(d.bitisAt) <= sunucuSimdi() ? "gb-bitti" : undefined}>
            <time dateTime={d.baslangicAt}>{saatYaz(d.baslangicAt)}</time>
            <span><strong>{d.kursAd}</strong><span>{d.ogretmenAd}</span></span>
            <span className="gb-dolu">{d.randevuSayisi}/{d.max}<span className="sr-only"> öğrenci</span></span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Sarı blok: karar ya da işlem bekleyen her şey; iş bitince satır kendiliğinden düşer. */
function IsBlogu() {
  const o = useGenel();
  const [acik, setAcik] = useState<ReadonlySet<Grup>>(new Set());
  return (
    <section className={o.isYok ? "gb-blok gb-is gb-is-yok" : "gb-blok gb-is"} aria-label="Bekleyen işler">
      <header><h2>Bekleyen işler</h2></header>
      {o.yukleniyor && <Yukleniyor />}
      {!o.hazir && o.hata && <Hata tekrar={o.yenile}>{o.hata}</Hata>}
      {o.isYok && <p>{BOS}</p>}
      {o.istekler.hata && <Bildirim ton="hata">{o.istekler.hata}</Bildirim>}
      <ul>
        {o.bekleyenOdeme.sayi > 0 && <li><span><strong>{o.bekleyenOdeme.sayi} ödeme</strong> onay bekliyor, toplam {paraYaz(o.bekleyenOdeme.toplamKurus)}</span><Link to="/finans" className="gn-eylem">İncele</Link></li>}
        {o.istekler.istekler.map((i) => (
          <li key={i.ogrenciId}>
            <span><strong>{i.ad}</strong> için yeni paket istendi <span className="soluk">({i.veliIstedi ? "velisi" : "kendisi"}, {kisaTarihYaz(i.olusmaAt)}, {i.kalanHak > 0 ? `${i.kalanHak} hakkı kaldı` : "hakkı bitti"})</span></span>
            <span className="gb-iki">
              <Link to={`/satis/yeni?ogrenci=${encodeURIComponent(i.ogrenciId)}`} className="gn-eylem">Satış aç</Link>
              <button type="button" className="gn-eylem" onClick={() => void o.istekler.kapat(i)}>Kapat<span className="sr-only">: {i.ad}</span></button>
            </span>
          </li>
        ))}
        {GRUPLAR.map((g) => {
          const liste = o.grup(g.grup);
          const gorunen = acik.has(g.grup) ? liste : liste.slice(0, ILK);
          return [
            ...gorunen.map((k) => <li key={k.id} className={k.ton === "sorun" ? "gb-sorun" : undefined}><span>{k.metin}</span><Link to={k.yol} className="gn-eylem">{k.eylem}</Link></li>),
            liste.length > gorunen.length && <li key={`${g.grup}-tumu`}><Dugme tur="metin" onClick={() => setAcik((s) => new Set(s).add(g.grup))}>{g.baslik}: tümünü gör ({liste.length})</Dugme></li>,
          ];
        })}
      </ul>
      {o.kesildi && <p className="soluk">Bazı türlerde liste kısaltıldı.</p>}
    </section>
  );
}

/** WEB: üç blok. Solda günün dersleri (koyu), sağda bekleyen işler (sarı), altta aranacaklar (beyaz). Sayaç kutusu yok. Mobil görünümle düzen paylaşmaz. */
export function GenelWeb() {
  const o = useGenel();
  return (
    <div className="gb-sayfa" data-yerlesim="web">
      <header className="rw-ust">
        <div><h1>Genel Bakış</h1><p className="soluk">{gunYaz(`${bugunTR()}T09:00:00+03:00`)}</p></div>
        {o.satisYapar && <Link to="/satis/yeni" className="dugme">Yeni satış</Link>}
      </header>
      {o.baglantiYok && <Bildirim ton="hata">Bağlantı yok. Bağlanınca tekrar deneyin.</Bildirim>}
      <div className="gb-izgara">
        <BugunBlogu />
        <IsBlogu />
        <AranacaklarWeb o={o.aranacaklar} />
      </div>
    </div>
  );
}
