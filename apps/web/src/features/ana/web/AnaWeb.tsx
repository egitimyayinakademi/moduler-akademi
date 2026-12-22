import { Link } from "react-router";
import { Hata, Yukleniyor } from "../../../ui";
import { gunBasligi, saatYaz } from "../../../shared/tarih";
import { DurumRozeti } from "../../randevu/ortak";
import { useAna } from "../hooks";
import { HakMetni, SiradakiKatil } from "../ortak";

/** WEB: solda sıradaki ders ve sonraki dersler, sağda haklar ve ödeme. Mobil görünümle düzen paylaşmaz; `useAna` çekirdeğini paylaşır. */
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
                    <span className="ders"><strong>{r.kursAd}</strong><span className="soluk">{r.ogretmenAd}</span></span>
                    <DurumRozeti r={r} />
                  </li>
                ))}
              </ul>
              <Link to="/randevularim" className="gn-eylem">Tüm randevularım</Link>
            </div>
          )}
        </section>
        <aside className="og-panel" aria-label="Haklarım ve ödemem">
          <h2>Ders hakkım</h2>
          {a.paketler.yukleniyor && <Yukleniyor />}
          {!a.paketler.veri && a.paketler.hata && <Hata tekrar={a.paketler.yenile}>{a.paketler.hata}</Hata>}
          {a.hak && <HakMetni hak={a.hak} />}
          {a.odeme && <><h2>Ödeme</h2><p>{a.odeme.metin}</p></>}
          <Link to="/haklarim">{a.odeme ? a.odeme.eylem : "Paketlerim ve ödemelerim"}</Link>
        </aside>
      </div>
    </div>
  );
}
