import { useState, type ReactNode } from "react";
import { Bildirim, Bos, Dugme, Hata, Secim, Segment, Yukleniyor } from "../../../ui";
import { saatYaz } from "../../../shared/tarih";
import { gunlereBol } from "../../randevu/model";
import { FILTRE_BOS, HIC_DERS_YOK, useDersBul } from "../hooks";
import { BAGLANTI_YOK, Ozet, SatirAlti, SonucBildirimi } from "../ortak";
import type { DersBulSatiri } from "../../randevu/api";

function Gunler({ dersler }: { dersler: readonly DersBulSatiri[] }) {
  const o = useDersBul();
  const gruplar = gunlereBol(dersler, (d) => d.baslangicAt, new Date(o.sunucuSaati));
  return (
    <>
      {gruplar.map((g) => (
        <section key={g.anahtar} className="db-gun" aria-label={g.baslik}>
          <h2>{g.baslik}</h2>
          <ul>
            {g.ogeler.map((d) => (
              <li key={d.oturumId}>
                <button type="button" className="db-satir" aria-pressed={d.oturumId === o.seciliId} onClick={() => o.sec(d.oturumId)}>
                  <span className="saat">{saatYaz(d.baslangicAt)}</span>
                  <span className="ders"><strong>{d.kursAd}</strong><SatirAlti d={d} /></span>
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
 * WEB: iki sütun. Solda gün gruplu satırlar (saat, ders, tür, öğretmen, kalan yer), sağda seçili ders ve "Randevuyu onayla".
 * Hak satırı salt okunur (L-15). Mobil görünümle düzen paylaşmaz; `useDersBul` çekirdeğini paylaşır. Metinler: ekip/faz1/03_ekranlar 7.
 */
/** `ust`: başlığın altındaki ek satır (velide çocuk seçimi). */
export function DersBulWeb({ ust }: { ust?: ReactNode }) {
  const o = useDersBul();
  const [doluAcik, setDoluAcik] = useState(false);
  return (
    <div className="db-sayfa" data-yerlesim="web">
      <header className="rw-ust">
        <div><h1>Ders bul</h1><p className="soluk">Önümüzdeki 14 gündeki açık dersler. Randevu bir ders hakkı kullanır.</p></div>
        <div className="db-filtre">
          <Segment etiket="Tür" deger={o.tur} secenekler={[{ deger: "hepsi", metin: "Hepsi" }, { deger: "bireysel", metin: "Bireysel" }, { deger: "grup", metin: "Grup" }]} degistir={o.turYaz} />
          <Secim etiket="Kurs" value={o.kursId} secenekler={[{ deger: "", metin: "Tüm kurslar" }, ...o.kurslar.map((k) => ({ deger: k.id, metin: k.ad }))]} onChange={(e) => o.kursYaz(e.target.value)} />
        </div>
      </header>
      {ust}
      {o.baglantiYok && <Bildirim ton="hata">{BAGLANTI_YOK}</Bildirim>}
      {!o.secili && <SonucBildirimi />}
      <div className="db-govde">
        <section className="db-liste" aria-label="Açık dersler">
          {o.liste.yukleniyor && <Yukleniyor />}
          {!o.liste.veri && o.liste.hata && <Hata tekrar={o.liste.yenile}>{o.liste.hata}</Hata>}
          {o.liste.veri && o.tumuSayisi === 0 && <Bos baslik={HIC_DERS_YOK}>{""}</Bos>}
          {o.tumuSayisi > 0 && o.acik.length === 0 && o.dolu.length === 0 && (
            <div><p className="soluk">{FILTRE_BOS}</p><Dugme tur="ikincil" onClick={o.filtreTemizle}>Filtreleri temizle</Dugme></div>
          )}
          <Gunler dersler={o.acik} />
          {o.dolu.length > 0 && (
            <div className="db-dolu">
              <Dugme tur="metin" aria-expanded={doluAcik} onClick={() => setDoluAcik((a) => !a)}>Dolu dersler ({o.dolu.length})</Dugme>
              {doluAcik && <Gunler dersler={o.dolu} />}
            </div>
          )}
        </section>
        <aside className="db-panel" aria-label="Seçili ders">
          {!o.secili ? <p className="soluk">Ayrıntı için bir ders seçin.</p> : <Ozet d={o.secili} />}
        </aside>
      </div>
    </div>
  );
}
