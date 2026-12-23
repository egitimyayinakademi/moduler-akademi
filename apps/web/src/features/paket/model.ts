import { KURUS_EN_COK, type DersTuru } from "@akademi/shared";
import type { Brans } from "../kurs/api";
import type { PaketGovdesi, PaketTanimi } from "./api";

export const AD_EN_AZ = 3;
export const AD_EN_COK = 80;
export const DERS_EN_COK = 200;
export const GUN_EN_COK = 730;

export const TUR_SECENEKLERI = [
  { deger: "bireysel", metin: "Bireysel" },
  { deger: "grup", metin: "Grup" },
] as const satisfies ReadonlyArray<{ deger: DersTuru; metin: string }>;

const bicim = (hane: 0 | 2) => new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY", minimumFractionDigits: hane, maximumFractionDigits: hane });
const tamPara = bicim(0);
const kurusluPara = bicim(2);

/** Kuruş (tamsayı) -> "₺1.250", kuruş varsa iki hane "₺4.500,50". Para ekranda hiçbir yerde float olarak tutulmaz. */
export const paraYaz = (kurus: number): string => (kurus % 100 === 0 ? tamPara : kurusluPara).format(kurus / 100);

/**
 * "1250", "1.250", "1.250,50", "1250,5" -> kuruş. Türkçe yazım: nokta binlik, virgül ondalık.
 * Geçersizse null: ekran tahmin yürütmez, sunucuya gitmez.
 */
export function kurusCoz(metin: string): number | null {
  const t = metin.trim().replace(/\s+/g, "").replace(/₺|TL/gi, "");
  if (!/^\d{1,3}(\.\d{3})*(,\d{1,2})?$|^\d+(,\d{1,2})?$/.test(t)) return null;
  const [tam = "", kesir = ""] = t.replace(/\./g, "").split(",");
  const kurus = Number(tam) * 100 + Number(kesir.padEnd(2, "0"));
  return Number.isSafeInteger(kurus) && kurus >= 1 && kurus <= KURUS_EN_COK ? kurus : null;
}

/** Düzenlemede fiyat alanına yazılan metin: gereksiz ",00" yok. */
export function kurusMetni(kurus: number): string {
  const tam = Math.floor(kurus / 100);
  const kesir = kurus % 100;
  return kesir === 0 ? String(tam) : `${tam},${String(kesir).padStart(2, "0")}`;
}

/** Form taslağı: sayı alanları yazılırken metindir. Branş ve tür yalnız yeni pakette seçilir. */
export interface PaketTaslak {
  ad: string;
  tur: DersTuru;
  bransId: string;
  dersSayisi: string;
  gecerlilikGun: string;
  fiyat: string;
}

export interface PaketHatalari {
  ad?: string;
  bransId?: string;
  dersSayisi?: string;
  gecerlilikGun?: string;
  fiyat?: string;
}

export const BOS_PAKET: PaketTaslak = { ad: "", tur: "bireysel", bransId: "", dersSayisi: "10", gecerlilikGun: "90", fiyat: "" };

export const paketTaslagi = (p: PaketTanimi): PaketTaslak => ({
  ad: p.ad, tur: p.tur, bransId: p.bransId, dersSayisi: String(p.dersSayisi), gecerlilikGun: String(p.gecerlilikGun), fiyat: kurusMetni(p.fiyatKurus),
});

const tamSayi = (m: string) => (/^\d{1,4}$/.test(m.trim()) ? Number(m.trim()) : NaN);

/** Sunucunun reddedeceği değerler gönderilmeden yakalanır; son söz sunucunundur. */
export function paketiDenetle(t: PaketTaslak, yeni: boolean): PaketHatalari {
  const h: PaketHatalari = {};
  const ad = t.ad.trim();
  if (ad.length < AD_EN_AZ) h.ad = `En az ${AD_EN_AZ} karakter yazın.`;
  else if (ad.length > AD_EN_COK) h.ad = `En çok ${AD_EN_COK} karakter yazın.`;
  if (yeni && !t.bransId) h.bransId = "Branş seçin.";
  const ders = tamSayi(t.dersSayisi);
  if (!(ders >= 1 && ders <= DERS_EN_COK)) h.dersSayisi = `1 ile ${DERS_EN_COK} arasında bir sayı yazın.`;
  const gun = tamSayi(t.gecerlilikGun);
  if (!(gun >= 1 && gun <= GUN_EN_COK)) h.gecerlilikGun = `1 ile ${GUN_EN_COK} gün arasında bir sayı yazın.`;
  if (kurusCoz(t.fiyat) === null) h.fiyat = "Fiyatı lira olarak yazın, örneğin 4500 ya da 4.500,50.";
  return h;
}

/** Yalnız `paketiDenetle` geçtikten sonra çağrılır. */
export function paketGovdesi(t: PaketTaslak): PaketGovdesi {
  return { ad: t.ad.trim(), dersSayisi: Number(t.dersSayisi.trim()), gecerlilikGun: Number(t.gecerlilikGun.trim()), fiyatKurus: kurusCoz(t.fiyat) ?? 0 };
}

export const turMetni = (t: DersTuru): string => (t === "bireysel" ? "Bireysel" : "Grup");

/** "10 ders · 90 gün · Bireysel". */
export const paketOzeti = (p: PaketTanimi): string => `${p.dersSayisi} ders · ${p.gecerlilikGun} gün · ${turMetni(p.tur)}`;

export interface BransGrubu {
  brans: Brans | null;
  bransAdi: string;
  paketler: PaketTanimi[];
}

/** Liste branşa göre gruplanır (branş adı sırasıyla); aktif paketler üstte, pasifler altta. */
export function bransaGore(paketler: readonly PaketTanimi[], branslar: readonly Brans[]): BransGrubu[] {
  const harita = new Map<string, Brans>(branslar.map((b) => [b.id, b]));
  const gruplar = new Map<string, BransGrubu>();
  for (const p of paketler) {
    const g = gruplar.get(p.bransId) ?? { brans: harita.get(p.bransId) ?? null, bransAdi: harita.get(p.bransId)?.ad ?? "Branş", paketler: [] };
    g.paketler.push(p);
    gruplar.set(p.bransId, g);
  }
  return [...gruplar.values()]
    .map((g) => ({ ...g, paketler: [...g.paketler].sort((a, b) => Number(b.aktif) - Number(a.aktif) || a.dersSayisi - b.dersSayisi || a.ad.localeCompare(b.ad, "tr")) }))
    .sort((a, b) => a.bransAdi.localeCompare(b.bransAdi, "tr"));
}
