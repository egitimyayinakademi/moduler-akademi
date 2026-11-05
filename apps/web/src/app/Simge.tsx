import type { SimgeAdi } from "./navigasyon";

const YOLLAR: Record<SimgeAdi, string> = {
  ev: "M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
  takvim: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  arama: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4",
  cuzdan: "M3 7h17v13H3zM3 7l3-3h11v3M16 13h2",
  kisi: "M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21c0-4 4-6 8-6s8 2 8 6",
  menu: "M4 7h16M4 12h16M4 17h16",
  cizelge: "M5 20V10M12 20V4M19 20v-7",
  zil: "M6 17V11a6 6 0 0 1 12 0v6l2 2H4zM10 21h4",
  liste: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
};

export function Simge({ ad }: { ad: SimgeAdi }) {
  return (
    <svg className="simge" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={YOLLAR[ad]} />
    </svg>
  );
}
