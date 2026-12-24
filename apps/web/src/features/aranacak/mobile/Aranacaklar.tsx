import { useState } from "react";
import { AltSayfa, Bildirim, Dugme, Hata, Yukleniyor } from "../../../ui";
import type { AramaSonucu } from "../api";
import type { AramaCekirdegi, AranacaklarCekirdegi } from "../hooks";
import { donusMetni, nedenMetni } from "../model";
import { AramaIcerigi } from "../ortak";

const ILK = 5;

export function AramaSayfasi({ a, sonucla, mesgul }: { a: AramaCekirdegi; sonucla?: (s: AramaSonucu) => void; mesgul?: boolean }) {
  if (!a.kisi) return null;
  return (
    <AltSayfa etiket={`${a.kisi.ad} ile iletişim`} kapat={a.kapat}>
      <div className="onay">
        <AramaIcerigi a={a} tam />
        <div className="onay-eylem-mobil">
          {sonucla && <Dugme tur="metin" tam disabled={!!mesgul} onClick={() => sonucla("gorusuldu")}>Görüştüm, 3 gün sonra hatırlat</Dugme>}
          {sonucla && <Dugme tur="metin" tam disabled={!!mesgul} onClick={() => sonucla("ulasilamadi")}>Ulaşamadım, yarın hatırlat</Dugme>}
          <Dugme tur="metin" tam onClick={a.kapat}>Kapat</Dugme>
        </div>
      </div>
    </AltSayfa>
  );
}

/** MOBİL: satırın tamamı tek dokunuş; numara ve arama sonucu alttan açılan sayfada. Satırda ikinci düğme yok. */
export function AranacaklarMobil({ o }: { o: AranacaklarCekirdegi }) {
  const [hepsi, setHepsi] = useState(false);
  if (!o.gorur) return null;
  const liste = o.liste.veri ?? [];
  const simdi = new Date();
  return (
    <section className="gnm-aranacak" aria-label="Aranacaklar">
      <h2>Aranacaklar{liste.length > 0 && <span className="soluk"> {liste.length}</span>}</h2>
      {o.hata && <Bildirim ton="hata">{o.hata}</Bildirim>}
      {o.son && <Bildirim ton="ok" kapat={o.sonKapat} eylem={{ metin: "Geri al", tikla: () => void o.geriAl() }}>{o.son.ad} {donusMetni(o.son.sonuc)} yeniden listelenir.</Bildirim>}
      {o.liste.yukleniyor && <Yukleniyor />}
      {!o.liste.veri && o.liste.hata && <Hata tekrar={o.liste.yenile}>{o.liste.hata}</Hata>}
      {o.liste.veri && liste.length === 0 && <p className="soluk">Şu an aranması gereken kimse yok.</p>}
      <ul>
        {(hepsi ? liste : liste.slice(0, ILK)).map((a) => (
          <li key={a.ogrenciId}>
            <button type="button" onClick={() => void o.arama.ac(a)}>
              <span><strong>{a.ad}</strong><span className="soluk">{nedenMetni(a, simdi)}</span></span>
              <span className="gnm-ara">Ara</span>
            </button>
          </li>
        ))}
      </ul>
      {!hepsi && liste.length > ILK && <Dugme tur="metin" tam onClick={() => setHepsi(true)}>Tümünü gör ({liste.length})</Dugme>}
      <AramaSayfasi a={o.arama} sonucla={(s) => void o.sonucla(s)} mesgul={o.mesgul} />
    </section>
  );
}
