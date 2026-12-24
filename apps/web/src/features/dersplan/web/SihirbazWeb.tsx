import { Dugme, Pencere } from "../../../ui";
import { YeniOgretmenWeb } from "../../ogretmen/web/YeniOgretmenWeb";
import { useSihirbaz, type SihirbazOnerisi } from "../hooks";
import { DersAlanlari, KatilimAlanlari, KontrolKarti, SunucuHatasi, ZamanAlanlari, yayinMetni } from "../ortak";

/**
 * WEB: tek ekran `Pencere` (860 px): solda 3 bölüm (Ders, Zaman, Katılım), sağda sabit Kontrol sütunu (canlı özet + çakışma kartı).
 * Ana "Dersi yayınla", ikincil "Taslak kaydet", metin "Vazgeç". Ana düğme çakışmada pasif olmaz; karar sunucuda (L-21).
 */
export function SihirbazWeb({ onBitti, kapat, baslangic }: SihirbazOnerisi & { kapat: () => void; baslangic?: Parameters<typeof useSihirbaz>[1] }) {
  const c = useSihirbaz({ onBitti }, baslangic);
  if (c.ogretmenEkle) return <YeniOgretmenWeb branslar={c.kurs ? [c.kurs.bransId] : []} onEklendi={c.ogretmenEklendi} kapat={c.ogretmenEkleKapat} />;
  return (
    <Pencere etiket="Yeni ders" kapat={kapat} sinif="sh-pencere">
      <form className="sh-web" onSubmit={(e) => { e.preventDefault(); void c.gonder("yayinda"); }} noValidate>
        <div className="sh-sol">
          <h2>Yeni ders</h2>
          <fieldset className="sh-bolum"><legend>Ders</legend><DersAlanlari c={c} /></fieldset>
          <fieldset className="sh-bolum"><legend>Zaman</legend><ZamanAlanlari c={c} /></fieldset>
          <fieldset className="sh-bolum"><legend>Katılım</legend><KatilimAlanlari c={c} /></fieldset>
          <SunucuHatasi c={c} />
          <div className="sh-eylem">
            <Dugme type="submit" tur="ana" disabled={c.mesgul}>{yayinMetni(c)}</Dugme>
            <Dugme type="button" tur="ikincil" disabled={c.mesgul} onClick={() => void c.gonder("taslak")}>Taslak kaydet</Dugme>
            <Dugme type="button" tur="metin" onClick={kapat}>Vazgeç</Dugme>
          </div>
        </div>
        <aside className="sh-sag"><KontrolKarti c={c} /></aside>
      </form>
    </Pencere>
  );
}
