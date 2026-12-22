import { DersBulMobil } from "../../dersbul/mobile/DersBulMobil";
import { useCocuk } from "../hooks";
import { CocukDurumu, CocukSecimi } from "../ortak";

/** MOBİL (veli): öğrencinin ajanda düzeni; çocuk seçimi başlığın altında tam genişlik. */
export function CocukDersBulMobil() {
  const { cocuk } = useCocuk();
  const durum = CocukDurumu();
  if (!cocuk) return <div className="mobil-sayfa" data-yerlesim="mobile"><header className="mobil-baslik"><h1>Ders bul</h1></header>{durum}</div>;
  return <DersBulMobil ust={<CocukSecimi tam onek="Randevu alınan öğrenci" />} />;
}
