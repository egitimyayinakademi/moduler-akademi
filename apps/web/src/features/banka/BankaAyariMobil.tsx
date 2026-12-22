import { useState } from "react";
import { HassasAkis } from "../../app/hassasIslem";
import { AltSayfa, Dugme } from "../../ui";
import { bankaOzeti, useBankaAyari } from "./hooks";
import { BankaAlanlari, BankaDurumu } from "./ortak";

/** MOBİL: ayar satırlarıyla aynı dilde tek satır; dokununca bilgi ve düzenleme alt sayfada. */
export function BankaAyariMobil() {
  const b = useBankaAyari();
  const [acik, setAcik] = useState(false);
  if (!b.gorunur) return null;
  const k = b.kayit.veri;
  return (
    <section className="aym-grup" aria-label="Havale bilgileri">
      <h2>Havale</h2>
      <ul>
        <li>
          <button type="button" className="aym-satir" onClick={() => { b.akis.setSonuc(null); setAcik(true); }}>
            <span className="aym-ad">Hesap bilgileri</span>
            <span className="aym-deger">{k ? (k.banka ? k.banka.bankaAdi : "Girilmedi") : ""}</span>
            <span aria-hidden="true" className="aym-ok">›</span>
          </button>
        </li>
      </ul>
      {acik && !b.form && b.akis.islem === null && (
        <AltSayfa etiket="Havale bilgileri" kapat={() => setAcik(false)}>
          <div className="onay">
            <h2>Havale bilgileri</h2>
            <BankaDurumu b={b} />
            <div className="onay-eylem-mobil">
              {b.duzenlenebilir && k && <Dugme tam disabled={!b.cevrimici} onClick={b.ac}>{k.banka ? "Değiştir" : "Hesap bilgisi ekle"}</Dugme>}
              {b.duzenlenebilir && k?.banka && <Dugme tur="metin" tam disabled={!b.cevrimici} onClick={b.kaldir}>Kaldır</Dugme>}
              <Dugme tur="metin" tam onClick={() => setAcik(false)}>Kapat</Dugme>
            </div>
          </div>
        </AltSayfa>
      )}
      {b.form && b.akis.islem === null && (
        <AltSayfa etiket="Hesap bilgisini düzenle" kapat={b.kapat}>
          <form className="onay" noValidate onSubmit={b.devam}>
            <h2>{k?.banka ? "Hesap bilgisini değiştir" : "Hesap bilgisi ekle"}</h2>
            <BankaAlanlari b={b} />
            <div className="onay-eylem-mobil">
              <Dugme type="submit" tam>Devam et</Dugme>
              <Dugme tur="metin" tam onClick={b.kapat}>Vazgeç</Dugme>
            </div>
          </form>
        </AltSayfa>
      )}
      <HassasAkis akis={b.akis} kabuk="alt-sayfa" ozetle={bankaOzeti} />
    </section>
  );
}
