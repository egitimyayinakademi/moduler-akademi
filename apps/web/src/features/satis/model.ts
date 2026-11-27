import type { OdemeYontemi, PaketTanimiGorunumu } from "@akademi/shared";
import { kurusCoz } from "../paket/model";

export const YONTEM_SECENEKLERI = [
  { deger: "havale", metin: "Havale / EFT" },
  { deger: "elden", metin: "Elden (makbuz)" },
] as const satisfies ReadonlyArray<{ deger: OdemeYontemi; metin: string }>;

/** Sihirbaz alanları yazılırken metindir; sayıya yalnız `satisiDenetle` geçtikten sonra çevrilir. */
export interface SatisTaslak {
  ogrenciId: string;
  ogrenciAd: string;
  paketId: string;
  indirim: string;
  yontem: OdemeYontemi;
  referans: string;
  notMetni: string;
}

export const BOS_SATIS: SatisTaslak = { ogrenciId: "", ogrenciAd: "", paketId: "", indirim: "", yontem: "havale", referans: "", notMetni: "" };

export interface SatisHatalari {
  ogrenciId?: string;
  paketId?: string;
  indirim?: string;
  referans?: string;
  notMetni?: string;
}

export interface SatisOzeti {
  listeKurus: number;
  indirimKurus: number;
  netKurus: number;
}

/** Boş indirim 0'dır; geçersiz yazım null (ekran tahmin yürütmez). */
export function indirimKurus(metin: string): number | null {
  return metin.trim() === "" ? 0 : kurusCoz(metin);
}

/** Canlı özet: paket seçilmediyse null. İndirim geçersizse 0 sayılır, hata alan altında gösterilir. */
export function ozetle(paket: PaketTanimiGorunumu | undefined, indirim: string): SatisOzeti | null {
  if (!paket) return null;
  const ind = indirimKurus(indirim) ?? 0;
  const indirimli = Math.min(ind, paket.fiyatKurus);
  return { listeKurus: paket.fiyatKurus, indirimKurus: indirimli, netKurus: paket.fiyatKurus - indirimli };
}

/** Adım 1: kim ve ne. */
export function kimNeyiDenetle(t: SatisTaslak): SatisHatalari {
  const h: SatisHatalari = {};
  if (!t.ogrenciId) h.ogrenciId = "Listeden bir öğrenci seçin.";
  if (!t.paketId) h.paketId = "Bir paket seçin.";
  return h;
}

/** Adım 2: tutar. İndirim paket fiyatını aşamaz; yüzde tavanını sunucu denetler (ayar değişebilir). */
export function tutariDenetle(t: SatisTaslak, paket: PaketTanimiGorunumu | undefined): SatisHatalari {
  const h: SatisHatalari = {};
  const ind = indirimKurus(t.indirim);
  if (ind === null) h.indirim = "İndirimi lira olarak yazın, örneğin 500 ya da 500,50.";
  else if (paket && ind >= paket.fiyatKurus) h.indirim = "İndirim paket fiyatından az olmalı.";
  return h;
}

/** Adım 3: ödeme. Elden ödemede makbuz notu zorunlu (sunucu da ister). */
export function odemeyiDenetle(t: SatisTaslak): SatisHatalari {
  const h: SatisHatalari = {};
  const ref = t.referans.trim();
  if (t.yontem === "elden" && ref.length < 3) h.referans = "Makbuz numarasını ya da notunu yazın (en az 3 karakter).";
  else if (ref.length > 80) h.referans = "En çok 80 karakter yazın.";
  if (t.notMetni.trim().length > 200) h.notMetni = "En çok 200 karakter yazın.";
  return h;
}

export function satisiDenetle(t: SatisTaslak, paket: PaketTanimiGorunumu | undefined): SatisHatalari {
  return { ...kimNeyiDenetle(t), ...tutariDenetle(t, paket), ...odemeyiDenetle(t) };
}

export interface SatisGovdesi {
  ogrenciId: string;
  paketTanimiId: string;
  yontem: OdemeYontemi;
  indirimKurus: number;
  referans?: string;
  notMetni?: string;
  indirimGerekce?: string;
}

/** Yalnız `satisiDenetle` boş döndükten sonra çağrılır. Boş alan gönderilmez (sunucu strict). */
export function satisGovdesi(t: SatisTaslak): SatisGovdesi {
  const g: SatisGovdesi = { ogrenciId: t.ogrenciId, paketTanimiId: t.paketId, yontem: t.yontem, indirimKurus: indirimKurus(t.indirim) ?? 0 };
  if (t.referans.trim()) g.referans = t.referans.trim();
  if (t.notMetni.trim()) g.notMetni = t.notMetni.trim();
  return g;
}
