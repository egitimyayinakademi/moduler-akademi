import { Component, Fragment, Suspense, type ReactNode } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router";
import { davetEkrani } from "../features/davet";
import { girisEkrani } from "../features/giris";
import { aydinlatmaEkrani } from "../features/yasal";
import { sifreEkrani, sifreYenileEkrani, unuttumEkrani } from "../features/sifre";
import { kayitliEkranlar, type EkranTanimi } from "./defineScreen";
import { TUM_EKRANLAR } from "./ekranlar";
import { Kabuk } from "./Kabuk";
import { ESKI_ACILIS_YOLLARI, ilkYol, menuOgesiBul, TASINAN_YOLLAR } from "./navigasyon";
import { izinVarMi, useOturum, useOturumBaglami, type OturumYokNedeni } from "./oturum";
import { useYerlesim } from "./yerlesim";
import { Dugme, Hata, Yukleniyor } from "../ui";

void TUM_EKRANLAR; // kayıtların yüklendiğinden emin ol

/** Ekran paketi inemediyse (ağ koptu, sürüm değişti) beyaz ekran yerine yenileme önerilir. */
class EkranHataSiniri extends Component<{ children: ReactNode }, { hata: boolean }> {
  override state = { hata: false };
  static getDerivedStateFromError() {
    return { hata: true };
  }
  override render() {
    if (this.state.hata) return <Hata tekrar={() => window.location.reload()}>Bu ekran yüklenemedi. Bağlantınızı kontrol edip tekrar deneyin.</Hata>;
    return this.props.children;
  }
}

function EkranGorunumu({ ekran }: { ekran: EkranTanimi }) {
  const kullanici = useOturum();
  const yerlesim = useYerlesim();
  if (ekran.izin !== null && !(typeof ekran.izin === "string" ? [ekran.izin] : ekran.izin).some((i) => izinVarMi(kullanici, i))) {
    return <p role="alert" className="bos-durum">Bu ekrana erişim izniniz yok.</p>;
  }
  const Gorunum = yerlesim === "mobile" ? ekran.mobile : ekran.web;
  const Saglayici = ekran.saglayici ?? Fragment;
  // İki sınır: yerleşim değişince inen görünüm paketi sağlayıcıyı (form, tek seferlik bağlantı) sökmez.
  return (
    <EkranHataSiniri>
      <Suspense fallback={<Yukleniyor />}>
        <Saglayici>
          <Suspense fallback={<Yukleniyor />}>
            <Gorunum />
          </Suspense>
        </Saglayici>
      </Suspense>
    </EkranHataSiniri>
  );
}

/** Oturumdan bağımsız, kabuksuz: belirteç adres çubuğunda oturum yanıtını beklemez. */
function KabuksuzEkran({ ekran }: { ekran: EkranTanimi }) {
  const yerlesim = useYerlesim();
  const Gorunum = yerlesim === "mobile" ? ekran.mobile : ekran.web;
  const Saglayici = ekran.saglayici ?? Fragment;
  return <Saglayici><Gorunum /></Saglayici>;
}

/** Henüz kodlanmamış menü öğeleri için sade yer tutucu. */
function Yakinda() {
  const kullanici = useOturum();
  const { pathname } = useLocation();
  const oge = menuOgesiBul(kullanici, pathname);
  return (
    <div className="bos-durum">
      <h1>{oge?.baslik ?? "Sayfa bulunamadı"}</h1>
      <p className="soluk">{oge ? "Bu ekran henüz hazır değil." : "Aradığınız sayfa yok."}</p>
    </div>
  );
}

function OturumluRotalar() {
  const kullanici = useOturum();
  const ilk = ilkYol(kullanici);
  return (
    <Routes>
      <Route path={girisEkrani.yol} element={<Navigate to={ilk} replace />} />
      <Route path={unuttumEkrani.yol} element={<Navigate to={sifreEkrani.yol} replace />} />
      <Route element={<Kabuk />}>
        <Route index element={<Navigate to={ilk} replace />} />
        {ESKI_ACILIS_YOLLARI.filter((yol) => yol !== ilk && !menuOgesiBul(kullanici, yol)).map((yol) => <Route key={`eski${yol}`} path={yol} element={<Navigate to={ilk} replace />} />)}
        {TASINAN_YOLLAR.filter(([, yeni]) => menuOgesiBul(kullanici, yeni)).map(([eski, yeni]) => <Route key={eski} path={eski} element={<Navigate to={yeni} replace />} />)}
        {kayitliEkranlar()
          .filter((e) => !e.kabuksuz)
          .flatMap((e) => [e.yol, ...(e.altYollar ?? [])].map((yol) => (
            <Route key={yol} path={yol} element={<EkranGorunumu ekran={e} />} />
          )))}
        <Route path="*" element={<Yakinda />} />
      </Route>
    </Routes>
  );
}

/** Kabuk yok. Çıkışta adres sıfırlanır; süre bitince adres korunur, giriş sonrası aynı ekrana dönülür. */
function GirisKapisi({ neden }: { neden: OturumYokNedeni }) {
  const yerlesim = useYerlesim();
  const { pathname } = useLocation();
  const Gorunum = yerlesim === "mobile" ? girisEkrani.mobile : girisEkrani.web;
  return (
    <>
      {neden === "cikis" && pathname !== "/" && pathname !== girisEkrani.yol && <Navigate to="/" replace />}
      <Gorunum />
    </>
  );
}

export function Uygulama() {
  const { durum, yenidenYukle } = useOturumBaglami();
  const { pathname } = useLocation();
  if (pathname === davetEkrani.yol) return <KabuksuzEkran ekran={davetEkrani} />;
  if (pathname === sifreYenileEkrani.yol) return <KabuksuzEkran ekran={sifreYenileEkrani} />;
  if (pathname === aydinlatmaEkrani.yol) return <KabuksuzEkran ekran={aydinlatmaEkrani} />;
  switch (durum.durum) {
    case "yukleniyor":
      return (
        <div className="tam-ekran-durum">
          <p role="status">Yükleniyor…</p>
        </div>
      );
    case "hata":
      return (
        <div className="tam-ekran-durum">
          <p role="alert" className="sonuc sonuc-hata">{durum.mesaj}</p>
          <Dugme onClick={yenidenYukle}>Tekrar dene</Dugme>
        </div>
      );
    case "yok":
      if (pathname === unuttumEkrani.yol) return <KabuksuzEkran ekran={unuttumEkrani} />;
      return <GirisKapisi neden={durum.neden} />;
    case "var":
      return <OturumluRotalar />;
  }
}
