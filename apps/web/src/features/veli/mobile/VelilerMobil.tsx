import { useState } from "react";
import { Link } from "react-router";
import type { VeliGorunumu } from "@akademi/shared";
import { AltSayfa, Bildirim, Bos, Dugme, Girdi, Hata, Yukleniyor } from "../../../ui";
import { useVeliler } from "../hooks";
import { aramaYok, Numara, VELI_BOS } from "../ortak";

/** MOBİL: arama öne; satır: ad, öğrenci adları. Dokun: alt sayfa (öğrenciler, iletişim, yetkiliye "Ara"). `Fab` yok. */
export function VelilerMobil() {
  const v = useVeliler();
  const [secili, setSecili] = useState<VeliGorunumu | null>(null);
  const liste = v.liste.veri;
  return (
    <div className="mobil-sayfa o-sayfa" data-yerlesim="mobile">
      <header className="mobil-baslik"><h1>Veliler</h1></header>
      {v.baglantiYok && <Bildirim ton="hata">Bağlantı yok. Bağlanınca tekrar deneyin.</Bildirim>}
      <Girdi etiket="Ara" type="search" autoComplete="off" enterKeyHint="search" placeholder="Velinin adı ya da tam telefonu" value={v.arama} onChange={(e) => v.aramaYaz(e.target.value)} />
      {v.liste.yukleniyor && <Yukleniyor />}
      {!liste && v.liste.hata && <Hata tekrar={v.liste.yenile}>{v.liste.hata}</Hata>}
      {liste?.length === 0 && (v.arama.trim() ? <p className="soluk">{aramaYok(v.arama)}</p> : <Bos baslik="Henüz veli yok">{VELI_BOS}</Bos>)}
      {!!liste?.length && (
        <ul className="og-mobil-liste">
          {liste.map((x) => (
            <li key={x.id}>
              <button type="button" className="satir-dugme og-satir" onClick={() => setSecili(x)}>
                <strong>{x.adSoyad}</strong>
                <span className="soluk">{x.cocuklar.map((c) => c.adSoyad).join(", ") || "Öğrenci yok"}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {secili && (
        <AltSayfa etiket="Veli" kapat={() => setSecili(null)}>
          <div className="onay">
            <h2>{secili.adSoyad}</h2>
            <section aria-label="Öğrenciler">
              <p className="soluk">Öğrenciler</p>
              {secili.cocuklar.length === 0 ? <p>—</p> : secili.cocuklar.map((c) => <p key={c.id}><Link className="og-tel" to={`/ogrenciler/${c.id}`}>{c.adSoyad}</Link></p>)}
            </section>
            <section aria-label="İletişim">
              <p className="soluk">İletişim</p>
              <p><Numara veli={secili} /></p>
              {secili.eposta && <p className="o-kirilir">{secili.eposta}</p>}
            </section>
            <div className="onay-eylem-mobil">
              {secili.telefon && !secili.iletisimMaskeli && <a className="dugme dugme-birincil dugme-tam" href={`tel:${secili.telefon}`}>Ara</a>}
              <Dugme tur="metin" tam onClick={() => setSecili(null)}>Kapat</Dugme>
            </div>
          </div>
        </AltSayfa>
      )}
    </div>
  );
}
