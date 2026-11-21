import { useState } from "react";
import { Link } from "react-router";
import type { VeliGorunumu } from "@akademi/shared";
import { AltSayfa, Bildirim, Bos, Dugme, Girdi, Hata, Yukleniyor } from "../../../ui";
import { useVeliler } from "../hooks";
import { aramaYok, epostaMetni, Numara, useNumaraAc, VELI_BOS } from "../ortak";

/** Alt sayfa içeriği: sayfa her açılışta yeniden kurulur, açılan numara kapanınca kaybolur. */
function VeliAyrintisi({ veli, kapat }: { veli: VeliGorunumu; kapat: () => void }) {
  const durum = useNumaraAc(veli);
  const eposta = epostaMetni(veli, durum);
  return (
    <div className="onay">
      <h2>{veli.adSoyad}</h2>
      <section aria-label="Öğrenciler">
        <p className="soluk">Öğrenciler</p>
        {veli.cocuklar.length === 0 ? <p>—</p> : veli.cocuklar.map((c) => <p key={c.id}><Link className="og-tel" to={`/ogrenciler/${c.id}`}>{c.adSoyad}</Link></p>)}
      </section>
      <section aria-label="İletişim">
        <p className="soluk">İletişim</p>
        <p><Numara veli={veli} durum={durum} /></p>
        {eposta && <p className="o-kirilir">{eposta}</p>}
      </section>
      <div className="onay-eylem-mobil">
        {durum.acik?.telefon && <a className="dugme dugme-birincil dugme-tam" href={`tel:${durum.acik.telefon}`}>Ara</a>}
        <Dugme tur="metin" tam onClick={kapat}>Kapat</Dugme>
      </div>
    </div>
  );
}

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
          <VeliAyrintisi key={secili.id} veli={secili} kapat={() => setSecili(null)} />
        </AltSayfa>
      )}
    </div>
  );
}
