import { useState } from "react";
import { AdimKabugu, Dugme } from "../../../ui";
import { gunYaz } from "../../../shared/tarih";
import { YeniOgretmenMobil } from "../../ogretmen/mobile/YeniOgretmenMobil";
import { useSihirbaz, yerelAn, type SihirbazOnerisi } from "../hooks";
import { DersAlanlari, KatilimAlanlari, KontrolKarti, SunucuHatasi, ZamanAlanlari, yayinMetni } from "../ortak";

const BASLIK = "Yeni ders";

/**
 * MOBİL: `AdimKabugu` tam ekran, 3 adım: 1 Ders (kurs, öğretmen) → 2 Zaman (tarih, saat, süre, tekrar; çakışma kartı alt düğmenin üstünde) →
 * 3 Katılım ve yayın (tür, min/max, katlı ayarlar, özet). "Devam" çakışmada da açık. Son adımda "Dersi yayınla" + metin "Taslak kaydet".
 */
export function SihirbazMobil({ onBitti, kapat, baslangic }: SihirbazOnerisi & { kapat: () => void; baslangic?: Parameters<typeof useSihirbaz>[1] }) {
  const c = useSihirbaz({ onBitti }, baslangic);
  const [adim, setAdim] = useState(1);
  const adimHatasi = (a: number) => (a === 1 ? !c.f.kursId || !c.f.ogretmenId : a === 2 ? !c.f.gun || !c.f.saat : false);

  function ileri() {
    if (adimHatasi(adim)) { c.hatalariGoster(); return; }
    setAdim(adim + 1);
  }
  const geri = () => (adim > 1 ? setAdim(adim - 1) : kapat());

  if (c.ogretmenEkle) return <YeniOgretmenMobil branslar={c.kurs ? [c.kurs.bransId] : []} onEklendi={c.ogretmenEklendi} kapat={c.ogretmenEkleKapat} />;
  return (
    <AdimKabugu
      baslik={BASLIK} adim={adim} toplam={3} geri={geri}
      altEylem={adim < 3
        ? <Dugme tam onClick={ileri}>Devam</Dugme>
        : (
          <>
            <Dugme tam disabled={c.mesgul} onClick={() => void c.gonder("yayinda")}>{yayinMetni(c)}</Dugme>
            <Dugme tam tur="metin" disabled={c.mesgul} onClick={() => void c.gonder("taslak")}>Taslak kaydet</Dugme>
          </>
        )}
    >
      {adim === 1 && c.f.gun && <p className="soluk">{gunYaz(yerelAn(c.f.gun, c.f.saat || "12:00"))}{c.f.saat ? `, ${c.f.saat}` : ""}</p>}
      {adim === 1 && <DersAlanlari c={c} />}
      {adim === 2 && (<><ZamanAlanlari c={c} /><KontrolKarti c={c} /></>)}
      {adim === 3 && (<><KatilimAlanlari c={c} /><KontrolKarti c={c} /><SunucuHatasi c={c} /></>)}
    </AdimKabugu>
  );
}
