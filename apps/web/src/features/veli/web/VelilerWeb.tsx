import { Link } from "react-router";
import { Bildirim, Bos, Girdi, Hata, Yukleniyor } from "../../../ui";
import { useVeliler } from "../hooks";
import type { VeliGorunumu } from "@akademi/shared";
import { aramaYok, epostaMetni, Numara, useNumaraAc, VELI_BOS } from "../ortak";

/** Satır başına durum: numara yalnız bu satırda açılır, satır kalkınca kapanır. */
function Iletisim({ veli }: { veli: VeliGorunumu }) {
  const durum = useNumaraAc(veli);
  const eposta = epostaMetni(veli, durum);
  return <><Numara veli={veli} durum={durum} />{eposta && <><br /><span className="o-kirilir soluk">{eposta}</span></>}</>;
}

/** WEB: arama + 3 sütunlu tablo: Veli, Öğrenciler (çip, öğrenciye geçer), İletişim. Doğum tarihi hiçbir rolde yok; numara maskeli gelir, "Göster" ile açılır (karar 28, 30). */
export function VelilerWeb() {
  const v = useVeliler();
  const liste = v.liste.veri;
  return (
    <div className="o-sayfa" data-yerlesim="web">
      <header className="ow-ust"><div><h1>Veliler</h1><p className="soluk">Veli kaydı öğrenci kaydından bağlanır.</p></div></header>
      {v.baglantiYok && <Bildirim ton="hata">Bağlantı yok. Bağlanınca tekrar deneyin.</Bildirim>}
      <section className="ow-liste" aria-label="Veli listesi">
        <Girdi etiket="Ara" type="search" autoComplete="off" placeholder="Velinin adı ya da tam telefonu" value={v.arama} onChange={(e) => v.aramaYaz(e.target.value)} />
        {v.liste.yukleniyor && <Yukleniyor />}
        {!liste && v.liste.hata && <Hata tekrar={v.liste.yenile}>{v.liste.hata}</Hata>}
        {liste?.length === 0 && (v.arama.trim() ? <p className="soluk">{aramaYok(v.arama)}</p> : <Bos baslik="Henüz veli yok">{VELI_BOS}</Bos>)}
        {!!liste?.length && (
          <table className="o-tablo">
            <caption className="sr-only">Veliler, öğrencileri ve iletişim bilgileri</caption>
            <thead><tr><th scope="col">Veli</th><th scope="col">Öğrenciler</th><th scope="col">İletişim</th></tr></thead>
            <tbody>
              {liste.map((x) => (
                <tr key={x.id}>
                  <td>{x.adSoyad}</td>
                  <td className="og-cipler">{x.cocuklar.length === 0 ? <span className="soluk">—</span> : x.cocuklar.map((c) => <Link key={c.id} className="og-cip" to={`/ogrenciler/${c.id}`}>{c.adSoyad}</Link>)}</td>
                  <td><Iletisim veli={x} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
