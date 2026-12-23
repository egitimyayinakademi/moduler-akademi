import { useState } from "react";
import { HassasAkis } from "../../app/hassasIslem";
import { AltSayfa, Bildirim, Dugme, Girdi, Hata } from "../../ui";
import { finansAyarOzeti, ONAY_ACIKLAMASI, ONAY_BASLIGI, TAVAN_ACIKLAMASI, TAVAN_BASLIGI, useFinansAyari } from "./hooks";

/** MOBİL: ayar satırlarıyla aynı dilde iki satır; açıklama ve değişiklik alt sayfada. */
export function FinansAyariMobil() {
  const f = useFinansAyari();
  const [onaySayfasi, setOnaySayfasi] = useState(false);
  if (!f.gorunur) return null;
  const hazir = !!f.kayit.veri;
  return (
    <section className="aym-grup" aria-label="Satış ve ödeme kuralları">
      <h2>Satış ve ödeme</h2>
      {f.akis.sonuc && <Bildirim ton={f.akis.sonuc.tamam ? "ok" : "hata"} kapat={() => f.akis.setSonuc(null)}>{f.akis.sonuc.mesaj}</Bildirim>}
      {!hazir && f.kayit.hata && <Hata tekrar={f.kayit.yenile}>{f.kayit.hata}</Hata>}
      <ul>
        <li>
          <button type="button" className="aym-satir" disabled={!hazir} onClick={() => { f.akis.setSonuc(null); setOnaySayfasi(true); }}>
            <span className="aym-ad">{ONAY_BASLIGI}</span>
            <span className="aym-deger">{hazir ? (f.onayAcik ? "Açık" : "Kapalı") : ""}</span>
            <span aria-hidden="true" className="aym-ok">›</span>
          </button>
        </li>
        <li>
          <button type="button" className="aym-satir" disabled={!hazir} onClick={f.tavaniAc}>
            <span className="aym-ad">{TAVAN_BASLIGI}</span>
            <span className="aym-deger">{hazir ? `%${f.tavan}` : ""}</span>
            <span aria-hidden="true" className="aym-ok">›</span>
          </button>
        </li>
      </ul>
      {onaySayfasi && f.akis.islem === null && (
        <AltSayfa etiket={ONAY_BASLIGI} kapat={() => setOnaySayfasi(false)}>
          <div className="onay">
            <h2>{ONAY_BASLIGI}</h2>
            <p>{ONAY_ACIKLAMASI}</p>
            <div className="onay-eylem-mobil">
              {f.duzenlenebilir && <Dugme tam disabled={!f.cevrimici} onClick={() => { setOnaySayfasi(false); f.onayiDegistir(); }}>{f.onayAcik ? "Kapat" : "Aç"}</Dugme>}
              <Dugme tur="metin" tam onClick={() => setOnaySayfasi(false)}>Vazgeç</Dugme>
            </div>
          </div>
        </AltSayfa>
      )}
      {f.form && f.akis.islem === null && (
        <AltSayfa etiket={TAVAN_BASLIGI} kapat={f.formuKapat}>
          <form className="onay" noValidate onSubmit={f.tavanDevam}>
            <h2>{TAVAN_BASLIGI}</h2>
            {f.duzenlenebilir
              ? <Girdi data-ilk-odak="" etiket="İndirim sınırı (%)" aciklama={TAVAN_ACIKLAMASI} inputMode="numeric" autoComplete="off" value={f.form.metin} hata={f.form.hata} onChange={(e) => f.tavanYaz(e.target.value)} />
              : <p>{TAVAN_ACIKLAMASI}</p>}
            <div className="onay-eylem-mobil">
              {f.duzenlenebilir && <Dugme type="submit" tam disabled={!f.cevrimici}>Devam et</Dugme>}
              <Dugme tur="metin" tam onClick={f.formuKapat}>Vazgeç</Dugme>
            </div>
          </form>
        </AltSayfa>
      )}
      <HassasAkis akis={f.akis} kabuk="alt-sayfa" ozetle={finansAyarOzeti} />
    </section>
  );
}
