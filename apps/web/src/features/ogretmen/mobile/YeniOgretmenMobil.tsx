import { OgretmenSaglayici, useEklemeBitince } from "../hooks";
import { Katmanlar } from "./OgretmenlerMobil";

function Adimlar({ kapat }: { kapat: () => void }) {
  useEklemeBitince(kapat);
  return <Katmanlar />;
}

/** MOBİL: ders formundan açılan öğretmen ekleme; tam ekran iki adım, bitince ders formuna döner. */
export function YeniOgretmenMobil({ branslar, onEklendi, kapat }: { branslar: string[]; onEklendi: (id: string | null) => void; kapat: () => void }) {
  return <OgretmenSaglayici ilkForm={{ branslar }} onEklendi={onEklendi}><Adimlar kapat={kapat} /></OgretmenSaglayici>;
}
