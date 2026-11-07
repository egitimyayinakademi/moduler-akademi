import { DERS_SURELERI, KONTENJAN_EN_COK, type DersTuru } from "@akademi/shared";
import type { Brans, Kurs, KursGovdesi } from "./api";

export const AD_EN_AZ = 2;
export const AD_EN_COK = 120;

export const TUR_SECENEKLERI = [
  { deger: "grup", metin: "Grup" },
  { deger: "bireysel", metin: "Bireysel" },
] as const satisfies ReadonlyArray<{ deger: DersTuru; metin: string }>;

export const SURE_SECENEKLERI = DERS_SURELERI.map((d) => ({ deger: d as number, metin: `${d} dk` }));

/** Form taslağı: sayı alanları yazılırken metindir. */
export interface KursTaslak {
  ad: string;
  tur: DersTuru;
  sureDk: number;
  min: string;
  max: string;
}

export interface KursHatalari {
  ad?: string;
  min?: string;
  max?: string;
}

export const BOS_KURS: KursTaslak = { ad: "", tur: "grup", sureDk: 60, min: "1", max: "8" };

export const kurstanTaslak = (k: Kurs): KursTaslak => ({ ad: k.ad, tur: k.varsayilanTur, sureDk: k.varsayilanSureDk, min: String(k.varsayilanMin), max: String(k.varsayilanMax) });

export function adHatasi(ad: string): string | undefined {
  const t = ad.trim();
  if (t.length < AD_EN_AZ) return `En az ${AD_EN_AZ} karakter yazın.`;
  if (t.length > AD_EN_COK) return `En çok ${AD_EN_COK} karakter yazın.`;
  return undefined;
}

const tamSayi = (m: string) => (/^\d{1,4}$/.test(m.trim()) ? Number(m.trim()) : NaN);

/** Sunucunun reddedeceği değerler gönderilmeden yakalanır; son söz sunucunundur (DB CHECK `kurs_kontenjan`). Bireyselde kontenjan 1 kişidir, alan çıkmaz. */
export function kursuDenetle(t: KursTaslak): KursHatalari {
  const h: KursHatalari = {};
  const ad = adHatasi(t.ad);
  if (ad) h.ad = ad;
  if (t.tur === "grup") {
    const min = tamSayi(t.min);
    const max = tamSayi(t.max);
    if (!(min >= 1 && min <= KONTENJAN_EN_COK)) h.min = `1 ile ${KONTENJAN_EN_COK} arasında bir sayı yazın.`;
    if (!(max >= 1 && max <= KONTENJAN_EN_COK)) h.max = `1 ile ${KONTENJAN_EN_COK} arasında bir sayı yazın.`;
    else if (min > max) h.max = "En çok kişi, en az kişiden küçük olamaz.";
  }
  return h;
}

export function kursGovdesi(t: KursTaslak): KursGovdesi {
  const bireysel = t.tur === "bireysel";
  return {
    ad: t.ad.trim(),
    varsayilanTur: t.tur,
    varsayilanSureDk: t.sureDk,
    varsayilanMin: bireysel ? 1 : tamSayi(t.min),
    varsayilanMax: bireysel ? 1 : tamSayi(t.max),
  };
}

export const kursOzeti = (k: Kurs): string =>
  k.varsayilanTur === "bireysel"
    ? `Bireysel · ${k.varsayilanSureDk} dk`
    : `Grup · ${k.varsayilanSureDk} dk · ${k.varsayilanMin}-${k.varsayilanMax} kişi`;

/** Öğretmenin bu ekranda gereken kısmı. */
export interface AtanabilirOgretmen {
  id: string;
  adSoyad: string;
  durum: string;
  branslar: ReadonlyArray<{ id: string; ad: string }>;
  surum: number;
}

export interface BransOzeti {
  brans: Brans;
  kurslar: Kurs[];
  ogretmenler: AtanabilirOgretmen[];
}

/** Aktif branşlar önce; kurslar aktif önce. Sayılar yalnız aktif kurs ve öğretmeni sayar. */
export function bransOzetleri(branslar: readonly Brans[], kurslar: readonly Kurs[], ogretmenler: readonly AtanabilirOgretmen[]): BransOzeti[] {
  return branslar
    .map((brans) => ({
      brans,
      kurslar: kurslar.filter((k) => k.bransId === brans.id).sort((a, b) => Number(b.aktif) - Number(a.aktif)),
      ogretmenler: ogretmenler.filter((o) => o.durum === "aktif" && o.branslar.some((b) => b.id === brans.id)),
    }))
    .sort((a, b) => Number(b.brans.aktif) - Number(a.brans.aktif));
}

export const aktifKursSayisi = (o: BransOzeti) => o.kurslar.filter((k) => k.aktif).length;
export const bransAltMetni = (o: BransOzeti) => `${aktifKursSayisi(o)} kurs · ${o.ogretmenler.length} öğretmen`;

export interface AtamaPlani {
  /** Yazılacak değişiklikler. */
  degisen: Array<{ ogretmen: AtanabilirOgretmen; branslar: string[] }>;
  /** Tek branşı buysa çıkarılamaz (en az bir branş, G-02). */
  engel: string | null;
}

/** İşaretli listeyi öğretmen başına branş listesine çevirir; değişmeyene istek gitmez. */
export function atamaPlani(bransId: string, secili: readonly string[], ogretmenler: readonly AtanabilirOgretmen[]): AtamaPlani {
  const plan: AtamaPlani = { degisen: [], engel: null };
  for (const o of ogretmenler) {
    const simdi = o.branslar.some((b) => b.id === bransId);
    const sonra = secili.includes(o.id);
    if (simdi === sonra) continue;
    const kalan = o.branslar.map((b) => b.id).filter((b) => b !== bransId);
    if (!sonra && kalan.length === 0) {
      plan.engel = `${o.adSoyad} için başka branş yok. Öğretmenin en az bir branşı olmalı.`;
      return plan;
    }
    plan.degisen.push({ ogretmen: o, branslar: sonra ? [...kalan, bransId] : kalan });
  }
  return plan;
}
