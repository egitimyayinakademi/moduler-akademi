import { Navigate, Route, Routes, useLocation } from "react-router";
import { kayitliEkranlar, type EkranTanimi } from "./defineScreen";
import { TUM_EKRANLAR } from "./ekranlar";
import { Kabuk } from "./Kabuk";
import { ilkYol, WEB_MENU } from "./navigasyon";
import { izinVarMi, useOturum } from "./oturum";
import { useYerlesim } from "./yerlesim";

void TUM_EKRANLAR; // kayıtların yüklendiğinden emin ol

function EkranGorunumu({ ekran }: { ekran: EkranTanimi }) {
  const { rol } = useOturum();
  const yerlesim = useYerlesim();
  if (!izinVarMi(rol, ekran.izin)) {
    return <p role="alert" className="bos-durum">Bu ekrana erişim izniniz yok.</p>;
  }
  const Gorunum = yerlesim === "mobile" ? ekran.mobile : ekran.web;
  return <Gorunum />;
}

/** Henüz kodlanmamış menü öğeleri için sade yer tutucu. */
function Yakinda() {
  const { rol } = useOturum();
  const { pathname } = useLocation();
  const oge = WEB_MENU[rol].flatMap((g) => g.ogeler).find((o) => o.yol === pathname);
  return (
    <div className="bos-durum">
      <h1>{oge?.baslik ?? "Sayfa bulunamadı"}</h1>
      <p className="soluk">{oge ? "Bu ekran henüz hazır değil." : "Aradığınız sayfa yok."}</p>
    </div>
  );
}

export function Uygulama() {
  const { rol } = useOturum();
  return (
    <Routes>
      <Route element={<Kabuk />}>
        <Route index element={<Navigate to={ilkYol(rol)} replace />} />
        {kayitliEkranlar().map((e) => (
          <Route key={e.id} path={e.yol} element={<EkranGorunumu ekran={e} />} />
        ))}
        <Route path="*" element={<Yakinda />} />
      </Route>
    </Routes>
  );
}
