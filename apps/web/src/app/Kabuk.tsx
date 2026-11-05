import { NavLink, Outlet, useLocation } from "react-router";
import { MENU_YOLU, mobilSekmeleri, webMenusu, type MenuOgesi } from "./navigasyon";
import { HESAP_TURU_ADI, useCikis, useOturum } from "./oturum";
import { Simge } from "./Simge";
import { TemaSecici } from "./tema";
import { useYerlesim } from "./yerlesim";

/** Kabuk düzeni bir kez seçer: web = gruplu sol menü, mobil = rol başına sabit alt gezinme. */
export function Kabuk() {
  const yerlesim = useYerlesim();
  return yerlesim === "mobile" ? <MobilKabuk /> : <WebKabuk />;
}

function WebKabuk() {
  const kullanici = useOturum();
  const { cikisYap, mesgul, hata } = useCikis();
  return (
    <div className="web-kabuk" data-yerlesim="web">
      <a className="atla" href="#icerik">İçeriğe geç</a>
      <nav className="web-menu" aria-label="Ana menü">
        <div className="marka">Akademi</div>
        {webMenusu(kullanici).map((grup) => (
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
            <strong>{kullanici.adSoyad}</strong>
            <span>{HESAP_TURU_ADI[kullanici.hesapTuru]}</span>
          </div>
          <TemaSecici />
          {hata && <p role="alert" className="sonuc sonuc-hata">{hata}</p>}
          <button type="button" className="menu-cikis" disabled={mesgul} onClick={() => void cikisYap()}>
            {mesgul ? "Çıkış yapılıyor…" : "Çıkış yap"}
          </button>
        </div>
      </nav>
      <main id="icerik" className="web-icerik" tabIndex={-1}>
        <Outlet />
      </main>
    </div>
  );
}

function MobilKabuk() {
  const kullanici = useOturum();
  const { pathname } = useLocation();
  const sekmeler = mobilSekmeleri(kullanici);
  const menuAcik = pathname === MENU_YOLU;
  return (
    <div className="mobil-kabuk" data-yerlesim="mobile">
      <main id="icerik" className="mobil-icerik" tabIndex={-1}>
        <Outlet />
      </main>
      <nav className="alt-gezinme" aria-label="Alt gezinme" style={{ gridTemplateColumns: `repeat(${sekmeler.length + 1}, 1fr)` }}>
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
