/** Tüm ekran kayıtları burada toplanır; içe aktarmak kaydı yapar. */
import { ayarlarEkrani } from "../../features/ayarlar";
import { davetEkrani } from "../../features/davet";
import { derslerEkrani } from "../../features/ders";
import { genelEkrani } from "../../features/genel";
import { takvimEkrani } from "../../features/takvim";
import { dersBulEkrani } from "../../features/dersbul";
import { denetimEkrani } from "../../features/denetim";
import { girisEkrani } from "../../features/giris";
import { kurslarEkrani } from "../../features/kurs";
import { ogrencilerEkrani } from "../../features/ogrenci";
import { paketlerEkrani } from "../../features/paket";
import { satisEkrani } from "../../features/satis";
import { paketlerimEkrani } from "../../features/paketlerim";
import { finansEkrani } from "../../features/finans";
import { iceAktarEkrani } from "../../features/iceaktar";
import { iadeEkrani } from "../../features/iade";
import { ogretmenlerEkrani } from "../../features/ogretmen";
import { bugunEkrani, gecmisEkrani, programEkrani } from "../../features/ogretmengun";
import { personelEkrani } from "../../features/personel";
import { randevularimEkrani } from "../../features/randevu";
import { randevularEkrani } from "../../features/randevular";
import { velilerEkrani } from "../../features/veli";
import { bildirimEkrani } from "../../features/bildirim";
import { raporlarEkrani } from "../../features/rapor";
import { cocukKatilimEkrani, cocukOdemeEkrani, cocukProgramEkrani } from "../../features/cocuk";
import { menuEkrani } from "./menu";

export const TUM_EKRANLAR = [girisEkrani, davetEkrani, genelEkrani, takvimEkrani, derslerEkrani, dersBulEkrani, randevularimEkrani, randevularEkrani, personelEkrani, kurslarEkrani, paketlerEkrani, satisEkrani, finansEkrani, iadeEkrani, paketlerimEkrani, ogrencilerEkrani, ogretmenlerEkrani, bugunEkrani, programEkrani, gecmisEkrani, velilerEkrani, ayarlarEkrani, iceAktarEkrani, denetimEkrani, bildirimEkrani, raporlarEkrani, cocukProgramEkrani, cocukKatilimEkrani, cocukOdemeEkrani, menuEkrani] as const;
