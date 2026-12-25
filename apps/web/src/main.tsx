import "@akademi/shared/tarayici"; // ilk satır kalmalı
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import { OturumSaglayici } from "./app/oturum";
import { Uygulama } from "./app/Uygulama";
import { YeniSurumBildirimi } from "./pwa/YeniSurumBildirimi";
import "./styles/tokens.css";
import "./styles/global.css";
import "./styles/kabuk.css";
import "./ui/ui.css";
import { klavyeIzle } from "./ui/klavye";
import "./features/giris/giris.css";
import "./features/randevu/randevu.css";
import "./features/baglanti/baglanti.css";
import "./features/ana/ana.css";
import "./features/ayarlar/ayarlar.css";
import "./features/denetim/denetim.css";
import "./features/personel/personel.css";
import "./features/davet/davet.css";
import "./features/kurs/kurs.css";
import "./features/paket/paket.css";
import "./features/satis/satis.css";
import "./features/paketlerim/paketlerim.css";
import "./features/finans/finans.css";
import "./features/iceaktar/iceaktar.css";
import "./features/iade/iade.css";
import "./features/bildirim/bildirim.css";
import "./features/rapor/rapor.css";
import "./features/cocuk/cocuk.css";
import "./features/profil/profil.css";
import "./features/banka/banka.css";
import "./features/sifre/sifre.css";
import "./features/yasal/yasal.css";
import "./features/odev/odev.css";
import "./features/duyuru/duyuru.css";
import "./features/odemeler/odemeler.css";
import "./features/ogretmen/ogretmen.css";
import "./features/genel/genel.css";
import "./features/aranacak/aranacak.css";
import "./features/ogrenci/ogrenci.css";

klavyeIzle();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <OturumSaglayici>
      <>
        <BrowserRouter>
          <Uygulama />
        </BrowserRouter>
      </>
    </OturumSaglayici>
    <YeniSurumBildirimi />
  </StrictMode>,
);
