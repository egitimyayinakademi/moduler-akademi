import { Link, NavLink, Outlet, useLocation } from "react-router";
import { CihazBaglantisi } from "../features/bildirim/CihazBaglantisi";
import { AydinlatmaBildirimi } from "../features/yasal/ortak";
import { basliklar, bolumSekmeleri, MENU_YOLU, mobilSekmeleri, webMenusu, yolEslesir, type MenuOgesi } from "./navigasyon";
import { HESAP_TURU_ADI, useCikis, useOturum } from "./oturum";
import { Simge } from "./Simge";
import { TemaSecici } from "./tema";
import { useYerlesim } from "./yerlesim";

/**
 * Kabuk düzeni bir kez seçer: web = gruplu sol menü, mobil = rol başına sabit alt gezinme.
 * `main` iki düzende de ağacın aynı yerindedir: telefon yan çevrilince ekran sökülmez, tek seferlik davet bağlantısı kaybolmaz.
 */
export function Kabuk() {
  const yerlesim = useYerlesim();
  const web = yerlesim === "web";
  const { hesapTuru } = useOturum();
  return (
    <div className={web ? "web-kabuk" : "mobil-kabuk"} data-yerlesim={yerlesim}>
      <CihazBaglantisi />
      {web && <a className="atla" href="#icerik">İçeriğe geç</a>}
      {web && <WebMenu />}
      <main id="icerik" className={web ? "web-icerik" : "mobil-icerik"} tabIndex={-1}>
        {(hesapTuru === "ogrenci" || hesapTuru === "veli") && <AydinlatmaBildirimi tam={!web} />}
        {web && <BolumSekmeleri />}
        <Outlet />
      </main>
      {!web && <MobilGezinme />}
    </div>
  );
}

/** Yönetim: bölümün diğer ekranları. Web'e özgü; telefonda aynı bölümler Menü sayfasında listelenir. */
function BolumSekmeleri() {
  const kullanici = useOturum();
  const { pathname } = useLocation();
  const bolum = bolumSekmeleri(kullanici, pathname);
  if (!bolum) return null;
  return (
    <nav className="bolum-sekmeleri" aria-label={`${bolum.baslik} bölümü`}>
      {bolum.ogeler.map((oge) => <NavLink key={oge.id} to={oge.yol}>{oge.baslik}</NavLink>)}
    </nav>
  );
}

/** Yönetim: altı başlık; bağlantı, bölümün kişiye açık ilk ekranına gider. Tek ekran açıksa onun adı yazar. */
function YonetimBasliklari() {
  const kullanici = useOturum();
  const { pathname } = useLocation();
  return (
    <ul className="menu-basliklar">
      {basliklar(kullanici).map((g) => {
        const ilk = g.ogeler[0]!;
        const etkin = g.ogeler.some((oge) => yolEslesir(pathname, oge.yol));
        return (
          <li key={g.baslik}>
            <Link to={ilk.yol} className="menu-baglanti" aria-current={etkin ? "page" : undefined}>
              <Simge ad={ilk.simge} />
              <span>{g.ogeler.length === 1 ? ilk.baslik : g.baslik}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function WebMenu() {
  const kullanici = useOturum();
  const yonetim = kullanici.hesapTuru === "yonetici";
  const hesap = yonetim ? webMenusu(kullanici).find((g) => g.baslik === "Hesap")?.ogeler ?? [] : [];
  const { cikisYap, mesgul, hata } = useCikis();
  return (
    <nav className="web-menu" aria-label="Ana menü">
      <div className="marka">Akademi</div>
      {yonetim ? <YonetimBasliklari /> : webMenusu(kullanici).map((grup) => (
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
        {hesap.length > 0 && <ul className="menu-hesap">{hesap.map((oge) => <li key={oge.id}><NavLink to={oge.yol}>{oge.baslik}</NavLink></li>)}</ul>}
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
  );
}

function MobilGezinme() {
  const kullanici = useOturum();
  const { pathname } = useLocation();
  const sekmeler = mobilSekmeleri(kullanici);
  // Menüden açılan ekranda (Öğretmenler, Kurslar) etkin sekme Menü'dür.
  const menuAcik = !sekmeler.some((s) => yolEslesir(pathname, s.yol));
  return (
    <nav className="alt-gezinme" aria-label="Alt gezinme" style={{ gridTemplateColumns: `repeat(${sekmeler.length + 1}, 1fr)` }}>
      {sekmeler.map((s: MenuOgesi) => (
        <NavLink key={s.id} to={s.yol} className="sekme">
          <Simge ad={s.simge} />
          <span>{s.baslik}</span>
        </NavLink>
      ))}
      <Link to={MENU_YOLU} className="sekme" aria-current={menuAcik ? "page" : undefined}>
        <Simge ad="menu" />
        <span>Menü</span>
      </Link>
    </nav>
  );
}
