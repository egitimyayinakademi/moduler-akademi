import { HassasAkis } from "../../app/hassasIslem";
import { Dugme, Pencere } from "../../ui";
import { bankaOzeti, useBankaAyari } from "./hooks";
import { BankaAlanlari, BankaDurumu } from "./ortak";

/** WEB: Ayarlar sayfasının altında ayrı bölüm; düzenleme ortadaki pencerede. */
export function BankaAyariWeb() {
  const b = useBankaAyari();
  if (!b.gorunur) return null;
  const k = b.kayit.veri;
  return (
    <section className="bkw-bolum" aria-label="Havale bilgileri">
      <h2>Havale bilgileri</h2>
      <BankaDurumu b={b} />
      {b.duzenlenebilir && k && (
        <div className="onay-eylem-web">
          <Dugme tur="ikincil" disabled={!b.cevrimici} onClick={b.ac}>{k.banka ? "Değiştir" : "Hesap bilgisi ekle"}</Dugme>
          {k.banka && <Dugme tur="metin" disabled={!b.cevrimici} onClick={b.kaldir}>Kaldır</Dugme>}
        </div>
      )}
      {b.form && b.akis.islem === null && (
        <Pencere etiket="Havale bilgileri" kapat={b.kapat}>
          <form className="onay" noValidate onSubmit={b.devam}>
            <h2>Havale bilgileri</h2>
            <BankaAlanlari b={b} />
            <div className="onay-eylem-web">
              <Dugme type="submit">Devam et</Dugme>
              <Dugme tur="metin" onClick={b.kapat}>Vazgeç</Dugme>
            </div>
          </form>
        </Pencere>
      )}
      <HassasAkis akis={b.akis} kabuk="pencere" ozetle={bankaOzeti} />
    </section>
  );
}
