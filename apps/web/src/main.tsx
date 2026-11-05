import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import { OturumSaglayici, type Rol } from "./app/oturum";
import { Uygulama } from "./app/Uygulama";
import { RandevuDeposuSaglayici } from "./features/randevu/depoBaglami";
import "./styles/tokens.css";
import "./styles/global.css";
import "./styles/kabuk.css";
import "./features/randevu/randevu.css";

// Geliştirmede ?rol=yonetici gibi geçici seçim; üründe rol oturumdan gelir ("Rol değiştir (demo)" üründen çıktı).
function baslangicRolu(): Rol {
  if (import.meta.env.DEV) {
    const r = new URLSearchParams(location.search).get("rol");
    if (r === "ogrenci" || r === "ogretmen" || r === "veli" || r === "yonetici") return r;
  }
  return "ogrenci";
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <OturumSaglayici oturum={{ rol: baslangicRolu(), ad: "Deniz Yılmaz" }}>
      <RandevuDeposuSaglayici>
        <BrowserRouter>
          <Uygulama />
        </BrowserRouter>
      </RandevuDeposuSaglayici>
    </OturumSaglayici>
  </StrictMode>,
);
