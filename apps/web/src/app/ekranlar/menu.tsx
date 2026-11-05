import { Link, Navigate } from "react-router";
import { defineScreen } from "../defineScreen";
import { MENU_YOLU, WEB_MENU } from "../navigasyon";
import { ROL_ADI, useOturum } from "../oturum";
import { ilkYol } from "../navigasyon";
import { TemaSecici } from "../tema";

/** Web'de sol menü zaten sürekli açık: bu yola gelen web kullanıcısı ana ekrana döner. */
function MenuWeb() {
  const { rol } = useOturum();
  return <Navigate to={ilkYol(rol)} replace />;
}

/** Mobilde "Menü" sekmesi: tüm ekranlar gruplu liste + tema + hesap. */
function MenuMobil() {
  const { rol, ad } = useOturum();
  return (
    <div className="mobil-sayfa">
      <header className="mobil-baslik">
        <h1>Menü</h1>
        <p className="soluk">{ad} · {ROL_ADI[rol]}</p>
      </header>
      {WEB_MENU[rol].map((grup) => (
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
    </div>
  );
}

export const menuEkrani = defineScreen({
  id: "menu",
  baslik: "Menü",
  yol: MENU_YOLU,
  izin: "profil.kendi",
  web: MenuWeb,
  mobile: MenuMobil,
});
