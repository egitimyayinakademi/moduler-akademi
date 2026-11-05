import { Navigate, Route, Routes, useLocation } from "react-router";
import { girisEkrani } from "../features/giris";
import { kayitliEkranlar, type EkranTanimi } from "./defineScreen";
import { TUM_EKRANLAR } from "./ekranlar";
import { Kabuk } from "./Kabuk";
import { ilkYol, webMenusu } from "./navigasyon";
import { izinVarMi, useOturum, useOturumBaglami, type OturumYokNedeni } from "./oturum";
import { useYerlesim } from "./yerlesim";

void TUM_EKRANLAR; // kayıtların yüklendiğinden emin ol

function EkranGorunumu({ ekran }: { ekran: EkranTanimi }) {
  const kullanici = useOturum();
  const yerlesim = useYerlesim();
  if (ekran.izin !== null && !izinVarMi(kullanici, ekran.izin)) {
    return <p role="alert" className="bos-durum">Bu ekrana erişim izniniz yok.</p>;
  }
  const Gorunum = yerlesim === "mobile" ? ekran.mobile : ekran.web;
  return <Gorunum />;
}

/** Henüz kodlanmamış menü öğeleri için sade yer tutucu. */
function Yakinda() {
  const kullanici = useOturum();
  const { pathname } = useLocation();
  const oge = webMenusu(kullanici).flatMap((g) => g.ogeler).find((o) => o.yol === pathname);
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
      <Route element={<Kabuk />}>
        <Route index element={<Navigate to={ilk} replace />} />
        {kayitliEkranlar()
          .filter((e) => !e.kabuksuz)
          .map((e) => (
            <Route key={e.id} path={e.yol} element={<EkranGorunumu ekran={e} />} />
          ))}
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
      {neden === "cikis" && pathname !== "/" && <Navigate to="/" replace />}
      <Gorunum />
    </>
  );
}

export function Uygulama() {
  const { durum, yenidenYukle } = useOturumBaglami();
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
          <button type="button" className="dugme" onClick={yenidenYukle}>Tekrar dene</button>
        </div>
      );
    case "yok":
      return <GirisKapisi neden={durum.neden} />;
    case "var":
      return <OturumluRotalar />;
  }
}
