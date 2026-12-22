import { HassasAkis } from "../../../app/hassasIslem";
import { kisaTarihYaz } from "../../../shared/tarih";
import { AltSayfa, Bildirim, Dugme, MetinAlani } from "../../../ui";
import { METIN_TURLERI, turBul, useYasalMetinler, yasalOzeti } from "../yonetim";

/** MOBİL: ayar satırlarıyla aynı dilde iki satır; dokununca metin alt sayfada açılır. Yetki yoksa satır yalnız okunur. */
export function YasalMetinlerMobil() {
  const y = useYasalMetinler();
  if (!y.gorunur) return null;
  const v = y.kayit.veri;
  return (
    <section className="aym-grup" aria-label="Yasal metinler">
      <h2>Yasal metinler</h2>
      {y.akis.sonuc && !y.form && <Bildirim ton={y.akis.sonuc.tamam ? "ok" : "hata"} kapat={() => y.akis.setSonuc(null)}>{y.akis.sonuc.mesaj}</Bildirim>}
      <ul>
        {METIN_TURLERI.map((t) => {
          const m = v?.metinler[t.tur];
          return (
            <li key={t.tur}>
              <button type="button" className="aym-satir" disabled={!v} onClick={() => y.ac(t.tur)}>
                <span className="aym-ad">{t.baslik}</span>
                <span className="aym-deger">{v ? (m ? kisaTarihYaz(m.guncellemeAt) : "Girilmedi") : ""}</span>
                <span aria-hidden="true" className="aym-ok">›</span>
              </button>
            </li>
          );
        })}
      </ul>
      {y.form && y.akis.islem === null && (
        <AltSayfa etiket={turBul(y.form.tur).baslik} kapat={y.kapat} sinif="ys-katman">
          <form className="onay" noValidate onSubmit={y.devam}>
            <h2>{turBul(y.form.tur).baslik}</h2>
            {y.akis.sonuc && !y.akis.sonuc.tamam && <Bildirim ton="hata">{y.akis.sonuc.mesaj}</Bildirim>}
            {y.form.surum === 0 && <p className="soluk">{turBul(y.form.tur).bos}</p>}
            <MetinAlani data-ilk-odak="" etiket="Metin" rows={10} readOnly={!y.duzenlenebilir} value={y.form.metin} hata={y.form.hata} onChange={(e) => y.yaz(e.target.value)} />
            <div className="onay-eylem-mobil">
              {y.duzenlenebilir && <Dugme type="submit" tam disabled={!y.cevrimici}>Devam et</Dugme>}
              <Dugme tur="metin" tam onClick={y.kapat}>{y.duzenlenebilir ? "Vazgeç" : "Kapat"}</Dugme>
            </div>
          </form>
        </AltSayfa>
      )}
      <HassasAkis akis={y.akis} kabuk="alt-sayfa" ozetle={yasalOzeti} />
    </section>
  );
}
