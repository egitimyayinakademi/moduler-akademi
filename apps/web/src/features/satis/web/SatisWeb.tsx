import { HassasAkis } from "../../../app/hassasIslem";
import { Dugme } from "../../../ui";
import { indirimOzeti, useSatis } from "../hooks";
import { Hatalar, IndirimBolumu, KayitSonucu, OdemeBolumu, OgrenciBolumu, OzetBolumu, PaketBolumu } from "../ortak";

/** WEB: tek ekran; solda dört kısa bölüm, sağda canlı özet ve kaydet düğmesi. Mobil görünümle düzen paylaşmaz. */
export function SatisWeb() {
  const k = useSatis();
  return (
    <div className="p-sayfa s-sayfa" data-yerlesim="web">
      <header className="pw-ust">
        <div>
          <h1>Yeni satış</h1>
          <p className="soluk">Paket satışını kaydeder. Ödeme onaylanınca öğrenciye ders hakkı açılır.</p>
        </div>
      </header>
      <Hatalar />
      {k.kayit ? <KayitSonucu /> : (
        <form className="s-govde" noValidate onSubmit={(e) => { e.preventDefault(); void k.kaydet(); }}>
          <div className="s-form">
            <OgrenciBolumu />
            <PaketBolumu />
            <IndirimBolumu />
            <OdemeBolumu />
          </div>
          <aside className="s-yan">
            <OzetBolumu />
            <Dugme type="submit" tam disabled={!k.cevrimici} mesgul={k.kaydediliyor} mesgulMetni="Kaydediliyor…">Satışı kaydet</Dugme>
          </aside>
        </form>
      )}
      <HassasAkis akis={k.hassas} kabuk="pencere" ozetle={indirimOzeti} />
    </div>
  );
}
