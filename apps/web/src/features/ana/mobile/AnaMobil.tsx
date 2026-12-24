import { Link } from "react-router";
import { Hata, Yukleniyor } from "../../../ui";
import { gunBasligi, saatYaz } from "../../../shared/tarih";
import { EksikKisi } from "../../randevu/EksikKisi";
import { useAna } from "../hooks";
import { HakBlogu } from "../../aranacak/HakBlogu";
import { OdevOzeti } from "../../odev/OdevOzeti";
import { SiradakiKatil } from "../ortak";

/** MOBİL: tek sütun. Önce sıradaki ders (tam genişlik "Derse katıl"), sonra bekleyen ödeme, ödev, ders sayacı ve sonraki dersler. Web görünümüyle düzen paylaşmaz. */
export function AnaMobil() {
  const a = useAna();
  const s = a.siradaki;
  return (
    <div className="mobil-sayfa an-mobil" data-yerlesim="mobile">
      <header className="mobil-baslik"><h1>Ana Sayfam</h1></header>
      {a.randevular.yukleniyor && <Yukleniyor />}
      {!a.randevular.veri && a.randevular.hata && <Hata tekrar={a.randevular.yenile}>{a.randevular.hata}</Hata>}
      {s && (
        <section className="og-siradaki an-siradaki" aria-label="Sıradaki dersiniz">
          <span className="soluk">{gunBasligi(s.baslangicAt, a.bugun)}</span>
          <strong className="an-saat">{saatYaz(s.baslangicAt)}</strong>
          <span><strong>{s.kursAd}</strong> · {s.ogretmenAd}</span>
          <SiradakiKatil r={s} tam />
        </section>
      )}
      {a.randevular.veri && !s && (
        <section aria-label="Sıradaki dersiniz" className="an-bos">
          <p>Yaklaşan onaylı dersiniz yok.</p>
          <Link to="/ders-bul" className="dugme dugme-tam an-dugme">Ders bul</Link>
        </section>
      )}
      {a.odeme && <Link to="/haklarim" className="an-odeme"><span>{a.odeme.metin}</span><span aria-hidden="true">›</span></Link>}
      {!a.paketler.veri && a.paketler.hata && <Hata tekrar={a.paketler.yenile}>{a.paketler.hata}</Hata>}
      <OdevOzeti cocukId={null} yol="/odevlerim" />
      {a.hak && <HakBlogu kalan={a.hak.ders} telafi={a.hak.telafi} bitisAt={a.hak.enYakinBitis} biten={a.hak.biten} haklar={a.hak.haklar} iste={!a.odeme} tam />}
      {a.sonraki.length > 0 && (
        <section className="ajanda-gun" aria-label="Sonraki dersler">
          <h2>Sonraki dersler</h2>
          <ul>
            {a.sonraki.map((r) => (
              <li key={r.id}>
                <Link to="/randevularim" className="ajanda-satir">
                  <span className="saat">{saatYaz(r.baslangicAt)}</span>
                  <span className="ders"><strong>{r.kursAd}</strong><span className="soluk">{gunBasligi(r.baslangicAt, a.bugun)}</span><EksikKisi n={r.eksikKisi} kisa /></span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
