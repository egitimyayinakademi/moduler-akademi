import { Link, Navigate } from "react-router";
import { defineScreen } from "../defineScreen";
import { ilkYol, MENU_YOLU, webMenusu } from "../navigasyon";
import { HESAP_TURU_ADI, useCikis, useOturum } from "../oturum";
import { TemaSecici } from "../tema";

/** Web'de sol menü zaten sürekli açık: bu yola gelen web kullanıcısı ana ekrana döner. */
function MenuWeb() {
  const kullanici = useOturum();
  return <Navigate to={ilkYol(kullanici)} replace />;
}

/** Mobilde "Menü" sekmesi: izinli ekranlar gruplu liste + tema + hesap. */
function MenuMobil() {
  const kullanici = useOturum();
  const { cikisYap, mesgul, hata } = useCikis();
  return (
    <div className="mobil-sayfa">
      <header className="mobil-baslik">
        <h1>Menü</h1>
        <p className="soluk">{kullanici.adSoyad} · {HESAP_TURU_ADI[kullanici.hesapTuru]}</p>
      </header>
      {webMenusu(kullanici).map((grup) => (
        <section key={grup.baslik} className="mobil-menu-grup">
          <h2>{grup.baslik}</h2>
          <ul>
            {grup.ogeler.map((oge) => (
              <li key={oge.id}>
                <Link to={oge.yol} className="mobil-menu-satir">{oge.baslik}</Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <section className="mobil-menu-grup">
        <h2>Görünüm</h2>
        <TemaSecici sinif="tema-secici-genis" />
      </section>
      <section className="mobil-menu-grup">
        <h2>Hesap</h2>
        {hata && <p role="alert" className="sonuc sonuc-hata">{hata}</p>}
        <button type="button" className="dugme-ikincil dugme-tam" disabled={mesgul} onClick={() => void cikisYap()}>
          {mesgul ? "Çıkış yapılıyor…" : "Çıkış yap"}
        </button>
      </section>
    </div>
  );
}

export const menuEkrani = defineScreen({
  id: "menu",
  baslik: "Menü",
  yol: MENU_YOLU,
  izin: null,
  web: MenuWeb,
  mobile: MenuMobil,
});
