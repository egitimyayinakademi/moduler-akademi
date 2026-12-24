import { useState } from "react";
import { Link } from "react-router";
import { Bildirim, Dugme, Hata, Pencere, Yukleniyor } from "../../../ui";
import type { AramaCekirdegi, AranacaklarCekirdegi } from "../hooks";
import { nedenMetni } from "../model";
import { AramaIcerigi } from "../ortak";

const ILK = 6;

export function AramaPenceresi({ a, arandi, mesgul }: { a: AramaCekirdegi; arandi?: () => void; mesgul?: boolean }) {
  if (!a.kisi) return null;
  return (
    <Pencere etiket={`${a.kisi.ad} ile iletişim`} kapat={a.kapat}>
      <div className="onay">
        <AramaIcerigi a={a} />
        <div className="onay-eylem-web">
          {arandi && <Dugme tur="ikincil" mesgul={!!mesgul} mesgulMetni="Kaydediliyor…" onClick={arandi}>Arandı, 3 gün sonra hatırlat</Dugme>}
          <Dugme tur="metin" onClick={a.kapat}>Kapat</Dugme>
        </div>
      </div>
    </Pencere>
  );
}

/** WEB: tek beyaz blok; satır = ad, neden, Ara, Arandı. Düğmeler satırda metin olarak durur, kart yok. */
export function AranacaklarWeb({ o }: { o: AranacaklarCekirdegi }) {
  const [hepsi, setHepsi] = useState(false);
  if (!o.gorur) return null;
  const liste = o.liste.veri ?? [];
  const simdi = new Date();
  return (
    <section className="gb-blok gb-aranacak" aria-label="Aranacaklar">
      <header><h2>Aranacaklar</h2>{liste.length > 0 && <span className="soluk">{liste.length} kişi</span>}</header>
      {o.hata && <Bildirim ton="hata">{o.hata}</Bildirim>}
      {o.son && <p className="ar-geri" role="status">{o.son.ad} 3 gün sonra yeniden listelenir. <button type="button" onClick={() => void o.geriAl()}>Geri al</button></p>}
      {o.liste.yukleniyor && <Yukleniyor />}
      {!o.liste.veri && o.liste.hata && <Hata tekrar={o.liste.yenile}>{o.liste.hata}</Hata>}
      {o.liste.veri && liste.length === 0 && <p className="soluk">Şu an aranması gereken kimse yok. Hakkı ya da süresi biten öğrenciler burada görünür.</p>}
      <ul>
        {(hepsi ? liste : liste.slice(0, ILK)).map((a) => (
          <li key={a.ogrenciId}>
            <Link to={`/ogrenciler/${a.ogrenciId}`}>{a.ad}</Link>
            <span className={`ar-neden ar-${a.neden}`}>{nedenMetni(a, simdi)}</span>
            <Dugme tur="ikincil" onClick={() => void o.arama.ac(a)}>Ara<span className="sr-only">: {a.ad}</span></Dugme>
            <Dugme tur="metin" disabled={o.mesgul} onClick={() => void o.arandi(a)}>Arandı<span className="sr-only">: {a.ad}</span></Dugme>
          </li>
        ))}
      </ul>
      {!hepsi && liste.length > ILK && <Dugme tur="metin" onClick={() => setHepsi(true)}>Tümünü gör ({liste.length})</Dugme>}
      <AramaPenceresi a={o.arama} arandi={() => { if (o.arama.kisi) void o.arandi(o.arama.kisi); }} mesgul={o.mesgul} />
    </section>
  );
}
