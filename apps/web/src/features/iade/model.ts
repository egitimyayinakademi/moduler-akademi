import type { EtiketTonu } from "../../ui";
import { paraYaz } from "../paket/model";
import type { HakDuzeltmeGorunumu, IadeOnizlemeGorunumu, IadeTalebiGorunumu } from "./api";

export { paraYaz };

/** Liste tek akış: para iadesi ve hak düzeltme aynı kuyrukta, türü satırda yazar. */
export type Kayit = { tur: "iade"; v: IadeTalebiGorunumu } | { tur: "duzeltme"; v: HakDuzeltmeGorunumu };

export const kayitAnahtari = (k: Kayit) => `${k.tur}:${k.v.id}`;

type Gorunum = { metin: string; ton: EtiketTonu; simge: string };
const IADE_DURUM: Record<string, Gorunum> = {
  bekliyor: { metin: "Onay bekliyor", ton: "uyari", simge: "…" },
  onaylandi: { metin: "Banka işlemi bekliyor", ton: "uyari", simge: "!" },
  tamamlandi: { metin: "İade yapıldı", ton: "ok", simge: "✓" },
  reddedildi: { metin: "Reddedildi", ton: "sorun", simge: "×" },
  iptal: { metin: "İptal edildi", ton: "notr", simge: "•" },
};
const DUZELTME_DURUM: Record<string, Gorunum> = {
  bekliyor: { metin: "Onay bekliyor", ton: "uyari", simge: "…" },
  onaylandi: { metin: "Uygulandı", ton: "ok", simge: "✓" },
  reddedildi: { metin: "Reddedildi", ton: "sorun", simge: "×" },
  iptal: { metin: "İptal edildi", ton: "notr", simge: "•" },
};
const BILINMEYEN: Gorunum = { metin: "Bilinmiyor", ton: "notr", simge: "•" };

export const durumGorunumu = (k: Kayit): Gorunum => (k.tur === "iade" ? IADE_DURUM : DUZELTME_DURUM)[k.v.durum] ?? BILINMEYEN;

/** Açık: üzerinde biri bir şey yapmalı. İade onaydan sonra da açıktır (banka işlemi bekler). */
export const acikMi = (k: Kayit): boolean => k.v.durum === "bekliyor" || (k.tur === "iade" && k.v.durum === "onaylandi");

const sonIslemAt = (k: Kayit): number => Date.parse((k.tur === "iade" ? k.v.tamamlanmaAt : null) ?? k.v.karar?.at ?? k.v.onayAt ?? k.v.olusmaAt);

/** Açıklar üstte, en eski önce (sıra bekleyen); kapananlar altta, en yeni önce. Kapanan geçmiş kısa tutulur. */
export function kayitlariSirala(iadeler: readonly IadeTalebiGorunumu[], duzeltmeler: readonly HakDuzeltmeGorunumu[], kapaliSiniri = 20): { acik: Kayit[]; kapali: Kayit[] } {
  const hepsi: Kayit[] = [...iadeler.map((v) => ({ tur: "iade" as const, v })), ...duzeltmeler.map((v) => ({ tur: "duzeltme" as const, v }))];
  const acik = hepsi.filter(acikMi).sort((a, b) => Date.parse(a.v.olusmaAt) - Date.parse(b.v.olusmaAt));
  const kapali = hepsi.filter((k) => !acikMi(k)).sort((a, b) => sonIslemAt(b) - sonIslemAt(a)).slice(0, kapaliSiniri);
  return { acik, kapali };
}

export const adetMetni = (adet: number): string => (adet > 0 ? `+${adet}` : `−${Math.abs(adet)}`);

export function kayitBasligi(k: Kayit): string {
  return k.tur === "iade" ? `para iadesi · ${k.v.istenenDers} ders` : `hak düzeltme ${adetMetni(k.v.adet)}`;
}

/** Kişi adları personel listesi yetkisi istemez: kendisi "Siz", öğrenci talebi "öğrenci", diğerleri "başka bir yetkili". */
export function talepEdenMetni(k: Kayit, kullaniciId: string): string {
  if (k.v.talepEdenId === kullaniciId) return "Siz";
  if (k.tur === "iade" && k.v.kaynak === "ogrenci") return "Öğrenci";
  return "Başka bir yetkili";
}

export const IZIN = { iadeTalep: "iade.talep", iadeOnayla: "iade.onayla", finansDuzenle: "finans.duzenle", duzelt: "hak.duzelt", duzeltOnayla: "hak.duzelt.onayla" } as const;

/**
 * Onay/ret engeli. İki kişi kuralı: talebi açan karar veremez. İstemci engeli yalnız kolaylık; asıl denetim API ve veritabanı işlevindedir (0024).
 * null: düğmeler açık.
 */
export function kararEngeli(k: Kayit, kullaniciId: string, izinler: readonly string[]): string | null {
  if (k.v.durum !== "bekliyor") return null;
  if (!izinler.includes(k.tur === "iade" ? IZIN.iadeOnayla : IZIN.duzeltOnayla)) return "Bu talebe karar verme yetkiniz yok.";
  if (k.v.talepEdenId === kullaniciId) return "Bu talebi siz açtınız. Onayı ya da reddi başka bir yetkili verir.";
  return null;
}

export const kararVerebilir = (k: Kayit, kullaniciId: string, izinler: readonly string[]) => k.v.durum === "bekliyor" && kararEngeli(k, kullaniciId, izinler) === null;

/** İptal: talebi açan ya da onay yetkilisi. İade onaydan sonra da (banka işlemi yapılmadan) iptal edilebilir. */
export function iptalEdebilir(k: Kayit, kullaniciId: string, izinler: readonly string[]): boolean {
  if (!acikMi(k)) return false;
  if (k.tur === "iade" && !izinler.includes(IZIN.iadeTalep)) return false;
  if (k.tur === "duzeltme" && !izinler.includes(IZIN.duzelt)) return false;
  return k.v.talepEdenId === kullaniciId || izinler.includes(k.tur === "iade" ? IZIN.iadeOnayla : IZIN.duzeltOnayla);
}

export const tamamlayabilir = (k: Kayit, izinler: readonly string[]) => k.tur === "iade" && k.v.durum === "onaylandi" && izinler.includes(IZIN.finansDuzenle);

export const BANKA_REF_EN_AZ = 3;
export const BANKA_REF_EN_COK = 80;
export function bankaRefHatasi(ref: string): string | undefined {
  const t = ref.trim();
  if (t.length < BANKA_REF_EN_AZ) return "Banka referansını yazın (en az 3 karakter).";
  if (t.length > BANKA_REF_EN_COK) return "Referans en çok 80 karakter olabilir.";
  return undefined;
}

/** Talepte dondurulan hesap ile şu anki hesap aynı mı. Değiştiyse onay sunucuda reddedilir; kullanıcı önceden görür. */
export function hesapDegistiMi(t: IadeTalebiGorunumu, guncel: IadeOnizlemeGorunumu | undefined): boolean {
  if (!guncel || (t.durum !== "bekliyor" && t.durum !== "onaylandi")) return false;
  return guncel.iadeDers !== t.istenenDers || guncel.iadeKurus !== t.hesapKurus;
}

export const dersBasi = (o: IadeOnizlemeGorunumu): number => (o.paketDersSayisi > 0 ? Math.floor(o.odenenNetKurus / o.paketDersSayisi) : 0);

/** İade isteği ders sayısı: boş = kullanılmayanın tamamı. */
export function istenenDersCoz(ham: string, enCok: number): { deger: number | null; hata?: string } {
  const t = ham.trim();
  if (t === "") return { deger: null };
  if (!/^\d+$/.test(t)) return { deger: null, hata: "Ders sayısını rakamla yazın." };
  const n = Number(t);
  if (n < 1) return { deger: null, hata: "En az 1 ders." };
  if (n > enCok) return { deger: null, hata: `En çok ${enCok} ders iade edilebilir.` };
  return { deger: n };
}

/** Düzeltme adedi: işaretli tamsayı, 0 olamaz, ±200. Eksi yön kalan haktan büyükse uyarı (asıl engel defter tetikleyicisi). */
export function adetCoz(ham: string): { deger: number | null; hata?: string } {
  const t = ham.trim().replace("−", "-");
  if (t === "") return { deger: null, hata: "Kaç ders ekleneceğini ya da düşüleceğini yazın." };
  if (!/^[+-]?\d+$/.test(t)) return { deger: null, hata: "Ders sayısını +2 ya da −1 gibi yazın." };
  const n = Number(t);
  if (n === 0) return { deger: null, hata: "Düzeltme 0 olamaz." };
  if (Math.abs(n) > 200) return { deger: null, hata: "En çok 200 ders." };
  return { deger: n };
}

export function tarihMetni(iso: string): string {
  return new Date(iso).toLocaleDateString("tr-TR", { day: "numeric", month: "short", year: "numeric" });
}
