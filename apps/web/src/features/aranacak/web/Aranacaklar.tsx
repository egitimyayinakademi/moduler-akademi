import { useState } from "react";
import { Link } from "react-router";
import { Bildirim, Dugme, Hata, Pencere, Yukleniyor } from "../../../ui";
import type { AramaSonucu } from "../api";
import type { AramaCekirdegi, AranacaklarCekirdegi } from "../hooks";
import { donusMetni, nedenMetni } from "../model";
import { AramaIcerigi } from "../ortak";

const ILK = 6;

export function AramaPenceresi({ a, sonucla, mesgul }: { a: AramaCekirdegi; sonucla?: (s: AramaSonucu) => void; mesgul?: boolean }) {
  if (!a.kisi) return null;
  return (
    <Pencere etiket={`${a.kisi.ad} ile iletişim`} kapat={a.kapat}>
      <div className="onay">
        <AramaIcerigi a={a} />
        <div className="onay-eylem-web">
          {sonucla && <Dugme tur="ikincil" disabled={!!mesgul} onClick={() => sonucla("gorusuldu")}>Görüştüm, 3 gün sonra hatırlat</Dugme>}
          {sonucla && <Dugme tur="ikincil" disabled={!!mesgul} onClick={() => sonucla("ulasilamadi")}>Ulaşamadım, yarın hatırlat</Dugme>}
          <Dugme tur="metin" onClick={a.kapat}>Kapat</Dugme>
        </div>
      </div>
    </Pencere>
  );
}

/** WEB: tek beyaz blok; satır = ad, neden, Ara. Arama sonucu, numaranın durduğu pencerede işaretlenir; kart yok. */
export function AranacaklarWeb({ o }: { o: AranacaklarCekirdegi }) {
  const [hepsi, setHepsi] = useState(false);
  if (!o.gorur) return null;
  const liste = o.liste.veri ?? [];
  const simdi = new Date();
  return (
    <section className="gb-blok gb-aranacak" aria-label="Aranacaklar">
      <header><h2>Aranacaklar</h2>{liste.length > 0 && <span className="soluk">{liste.length} kişi</span>}</header>
      {o.hata && <Bildirim ton="hata">{o.hata}</Bildirim>}
      {o.son && <p className="ar-geri" role="status">{o.son.ad} {donusMetni(o.son.sonuc)} yeniden listelenir. <button type="button" onClick={() => void o.geriAl()}>Geri al</button></p>}
      {o.liste.yukleniyor && <Yukleniyor />}
      {!o.liste.veri && o.liste.hata && <Hata tekrar={o.liste.yenile}>{o.liste.hata}</Hata>}
      {o.liste.veri && liste.length === 0 && <p className="soluk">Şu an aranması gereken kimse yok. Hakkı ya da süresi biten öğrenciler burada görünür.</p>}
      <ul>
        {(hepsi ? liste : liste.slice(0, ILK)).map((a) => (
          <li key={a.ogrenciId}>
            <Link to={`/ogrenciler/${a.ogrenciId}`}>{a.ad}</Link>
            <span className={`ar-neden ar-${a.neden}`}>{nedenMetni(a, simdi)}</span>
            <Dugme tur="ikincil" onClick={() => void o.arama.ac(a)}>Ara<span className="sr-only">: {a.ad}</span></Dugme>
          </li>
        ))}
      </ul>
      {!hepsi && liste.length > ILK && <Dugme tur="metin" onClick={() => setHepsi(true)}>Tümünü gör ({liste.length})</Dugme>}
      <AramaPenceresi a={o.arama} sonucla={(s) => void o.sonucla(s)} mesgul={o.mesgul} />
    </section>
  );
}
