import { NavLink, Outlet, useLocation } from "react-router";
import { MENU_YOLU, MOBIL_SEKMELER, WEB_MENU, type MenuOgesi } from "./navigasyon";
import { ROL_ADI, useOturum } from "./oturum";
import { Simge } from "./Simge";
import { TemaSecici } from "./tema";
import { useYerlesim } from "./yerlesim";

/** Kabuk düzeni bir kez seçer: web = gruplu sol menü, mobil = rol başına sabit alt gezinme. */
export function Kabuk() {
  const yerlesim = useYerlesim();
  return yerlesim === "mobile" ? <MobilKabuk /> : <WebKabuk />;
}

function WebKabuk() {
  const { rol, ad } = useOturum();
  return (
    <div className="web-kabuk" data-yerlesim="web">
      <a className="atla" href="#icerik">İçeriğe geç</a>
      <nav className="web-menu" aria-label="Ana menü">
        <div className="marka">Akademi</div>
        {WEB_MENU[rol].map((grup) => (
          <div className="menu-grubu" key={grup.baslik}>
            <h2 className="menu-grup-baslik">{grup.baslik}</h2>
            <ul>
              {grup.ogeler.map((oge) => (
                <li key={oge.id}>
                  <NavLink to={oge.yol} className="menu-baglanti">
                    <Simge ad={oge.simge} />
                    <span>{oge.baslik}</span>
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
        <div className="menu-alt">
          <div className="kisi">
            <strong>{ad}</strong>
            <span>{ROL_ADI[rol]}</span>
          </div>
          <TemaSecici />
        </div>
      </nav>
      <main id="icerik" className="web-icerik" tabIndex={-1}>
        <Outlet />
      </main>
    </div>
  );
}

function MobilKabuk() {
  const { rol } = useOturum();
  const { pathname } = useLocation();
  const sekmeler = MOBIL_SEKMELER[rol];
  const menuAcik = pathname === MENU_YOLU;
  return (
    <div className="mobil-kabuk" data-yerlesim="mobile">
      <main id="icerik" className="mobil-icerik" tabIndex={-1}>
        <Outlet />
      </main>
      <nav className="alt-gezinme" aria-label="Alt gezinme">
        {sekmeler.map((s: MenuOgesi) => (
          <NavLink key={s.id} to={s.yol} className="sekme">
            <Simge ad={s.simge} />
            <span>{s.baslik}</span>
          </NavLink>
        ))}
        <NavLink to={MENU_YOLU} className="sekme" aria-current={menuAcik ? "page" : undefined}>
          <Simge ad="menu" />
          <span>Menü</span>
        </NavLink>
      </nav>
    </div>
  );
}
