import { Link } from "react-router";
import { Hata, Yukleniyor } from "../../../ui";
import { gunBasligi, saatYaz } from "../../../shared/tarih";
import { EksikKisi } from "../../randevu/EksikKisi";
import { DurumRozeti } from "../../randevu/ortak";
import { useAna } from "../hooks";
import { HakBlogu } from "../../aranacak/HakBlogu";
import { OdevOzeti } from "../../odev/OdevOzeti";
import { SiradakiKatil } from "../ortak";

/** WEB: solda sıradaki ders ve sonraki dersler, sağda ders sayacı, varsa ödeme ve ödev. Mobil görünümle düzen paylaşmaz; `useAna` çekirdeğini paylaşır. */
export function AnaWeb() {
  const a = useAna();
  const s = a.siradaki;
  return (
    <div className="og-sayfa" data-yerlesim="web">
      <header className="rw-ust"><h1>Ana Sayfam</h1><Link to="/ders-bul" className="dugme dugme-birincil">Ders bul</Link></header>
      <div className="og-govde">
        <section aria-label="Derslerim">
          {a.randevular.yukleniyor && <Yukleniyor />}
          {!a.randevular.veri && a.randevular.hata && <Hata tekrar={a.randevular.yenile}>{a.randevular.hata}</Hata>}
          {s && (
            <div className="og-siradaki an-siradaki">
              <span className="soluk">Sıradaki dersiniz</span>
              <strong className="an-ders">{s.kursAd}</strong>
              <span>{gunBasligi(s.baslangicAt, a.bugun)}, {saatYaz(s.baslangicAt)}-{saatYaz(s.bitisAt)} · {s.ogretmenAd}</span>
              <SiradakiKatil r={s} />
            </div>
          )}
          {a.randevular.veri && !s && <p className="an-bos">Yaklaşan onaylı dersiniz yok.</p>}
          {a.sonraki.length > 0 && (
            <div className="og-gun">
              <h2>Sonraki dersler</h2>
              <ul>
                {a.sonraki.map((r) => (
                  <li key={r.id} className="an-satir">
                    <span>{gunBasligi(r.baslangicAt, a.bugun)}, {saatYaz(r.baslangicAt)}</span>
                    <span className="ders"><strong>{r.kursAd}</strong><span className="soluk">{r.ogretmenAd}</span><EksikKisi n={r.eksikKisi} kisa /></span>
                    <DurumRozeti r={r} />
                  </li>
                ))}
              </ul>
              <Link to="/randevularim" className="gn-eylem">Tüm randevularım</Link>
            </div>
          )}
        </section>
        <aside className="an-yan" aria-label="Haklarım ve ödevlerim">
          {a.paketler.yukleniyor && <Yukleniyor />}
          {!a.paketler.veri && a.paketler.hata && <Hata tekrar={a.paketler.yenile}>{a.paketler.hata}</Hata>}
          {a.hak && <HakBlogu kalan={a.hak.ders} telafi={a.hak.telafi} bitisAt={a.hak.enYakinBitis} biten={a.hak.biten} haklar={a.hak.haklar} iste={!a.odeme} />}
          {a.odeme && <Link to="/haklarim" className="an-odeme"><span>{a.odeme.metin}</span><span className="an-git">{a.odeme.eylem}</span></Link>}
          <OdevOzeti cocukId={null} yol="/odevlerim" />
        </aside>
      </div>
    </div>
  );
}
