import { DersBulWeb } from "../../dersbul/web/DersBulWeb";
import { useCocuk } from "../hooks";
import { CocukDurumu, CocukSecimi } from "../ortak";

/** WEB (veli): öğrencinin iki sütunlu Ders bul düzeni; başlığın altında kimin için alındığı. */
export function CocukDersBulWeb() {
  const { cocuk } = useCocuk();
  const durum = CocukDurumu();
  if (!cocuk) return <div className="db-sayfa" data-yerlesim="web"><h1>Ders bul</h1>{durum}</div>;
  return <DersBulWeb ust={<CocukSecimi onek="Randevu alınan öğrenci" />} />;
}
