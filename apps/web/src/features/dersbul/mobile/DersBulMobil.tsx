import { useState, type ReactNode } from "react";
import { AltSayfa, Bildirim, Bos, Dugme, Hata, Secim, Segment, Yukleniyor } from "../../../ui";
import { saatYaz } from "../../../shared/tarih";
import type { DersBulSatiri } from "../../randevu/api";
import { gunlereBol } from "../../randevu/model";
import { FILTRE_BOS, HIC_DERS_YOK, useDersBul } from "../hooks";
import { BAGLANTI_YOK, Ozet, SatirAlti, SonucBildirimi } from "../ortak";

function Gunler({ dersler }: { dersler: readonly DersBulSatiri[] }) {
  const o = useDersBul();
  return (
    <>
      {gunlereBol(dersler, (d) => d.baslangicAt, new Date(o.sunucuSaati)).map((g) => (
        <section key={g.anahtar} className="ajanda-gun" aria-label={g.baslik}>
          <h2>{g.baslik}</h2>
          <ul>
            {g.ogeler.map((d) => (
              <li key={d.oturumId} className="db-mobil-oge">
                <button type="button" className="ajanda-satir" onClick={() => o.sec(d.oturumId)}>
                  <span className="saat">{saatYaz(d.baslangicAt)}</span>
                  <span className="ders"><strong>{d.kursAd}</strong><SatirAlti d={d} /></span>
                  <span className="db-arti" aria-hidden="true">+</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

/**
 * MOBİL: başlık, "Filtre" düğmesi ve çipleri, gün gruplu satırlar (44 px "+"). Satıra dokunmak alt sayfada özet + "Randevuyu onayla" açar:
 * randevu hak kullandığı için tek dokunuşla oluşmaz. Web görünümüyle düzen paylaşmaz; `useDersBul` çekirdeğini paylaşır.
 */
/** `ust`: başlığın altındaki ek satır (velide çocuk seçimi). */
export function DersBulMobil({ ust }: { ust?: ReactNode }) {
  const o = useDersBul();
  const [filtreAcik, setFiltreAcik] = useState(false);
  const [doluAcik, setDoluAcik] = useState(false);
  return (
    <div className="mobil-sayfa db-sayfa" data-yerlesim="mobile">
      <header className="mobil-baslik"><h1>Ders bul</h1></header>
      <div className="db-filtre-satir">
        <Dugme tur="ikincil" onClick={() => setFiltreAcik(true)}>Filtre{o.filtreli ? " (açık)" : ""}</Dugme>
        {o.tur !== "hepsi" && <span className="db-cip">{o.tur === "grup" ? "Grup" : "Bireysel"}</span>}
        {o.kursId && <span className="db-cip">{o.kurslar.find((k) => k.id === o.kursId)?.ad}</span>}
      </div>
      {ust}
      {o.baglantiYok && <Bildirim ton="hata">{BAGLANTI_YOK}</Bildirim>}
      {!o.secili && <SonucBildirimi />}
      {o.liste.yukleniyor && <Yukleniyor />}
      {!o.liste.veri && o.liste.hata && <Hata tekrar={o.liste.yenile}>{o.liste.hata}</Hata>}
      {o.liste.veri && o.tumuSayisi === 0 && <Bos baslik={HIC_DERS_YOK}>{""}</Bos>}
      {o.tumuSayisi > 0 && o.acik.length === 0 && o.dolu.length === 0 && (
        <div><p className="soluk">{FILTRE_BOS}</p><Dugme tur="ikincil" tam onClick={o.filtreTemizle}>Filtreleri temizle</Dugme></div>
      )}
      <Gunler dersler={o.acik} />
      {o.dolu.length > 0 && (
        <div className="db-dolu">
          <Dugme tur="metin" tam aria-expanded={doluAcik} onClick={() => setDoluAcik((a) => !a)}>Dolu dersler ({o.dolu.length})</Dugme>
          {doluAcik && <Gunler dersler={o.dolu} />}
        </div>
      )}

      {filtreAcik && (
        <AltSayfa etiket="Filtre" kapat={() => setFiltreAcik(false)}>
          <div className="onay">
            <h2>Filtre</h2>
            <Segment tam etiket="Tür" deger={o.tur} secenekler={[{ deger: "hepsi", metin: "Hepsi" }, { deger: "bireysel", metin: "Bireysel" }, { deger: "grup", metin: "Grup" }]} degistir={o.turYaz} />
            <Secim etiket="Kurs" value={o.kursId} secenekler={[{ deger: "", metin: "Tüm kurslar" }, ...o.kurslar.map((k) => ({ deger: k.id, metin: k.ad }))]} onChange={(e) => o.kursYaz(e.target.value)} />
            <div className="onay-eylem-mobil">
              <Dugme tam onClick={() => setFiltreAcik(false)}>Uygula</Dugme>
              <Dugme tur="metin" tam onClick={o.filtreTemizle}>Temizle</Dugme>
            </div>
          </div>
        </AltSayfa>
      )}
      {o.secili && (
        <AltSayfa etiket="Seçili ders" kapat={o.mesgul ? undefined : o.kapat}>
          <div className="onay">
            <Ozet d={o.secili} tam />
            <Dugme tur="metin" tam onClick={o.kapat}>Vazgeç</Dugme>
          </div>
        </AltSayfa>
      )}
    </div>
  );
}
