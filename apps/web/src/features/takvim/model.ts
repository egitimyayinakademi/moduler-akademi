import { gunEkle, haftaBasi } from "@akademi/shared";
import type { OturumGorunumu } from "../ders/api";
import { gunAnahtar, saatYaz } from "../../shared/tarih";

export const SAAT_BASI = 8;
export const SAAT_SONU = 24;
export const SAAT_YUKSEKLIGI = 48;
export const GUN_ADLARI = ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"] as const;

/** Yerel (Türkiye) dakika: gün başından. Cihaz saat dilimine bakmaz. */
export function gunDakikasi(iso: string): number {
  const [s, d] = saatYaz(iso).split(":").map(Number);
  return (s ?? 0) * 60 + (d ?? 0);
}

export interface Yerlesim { oturum: OturumGorunumu; ust: number; yukseklik: number; serit: number; seritSayisi: number; cakisma: boolean }

/**
 * Bir sütunun (gün ya da öğretmen) bloklarını yerleştirir: süre kadar uzayan blok, kesişenler yan yana şeritte.
 * Aynı öğretmenin kesişen blokları `cakisma` (sorun çerçevesi) alır. Izgara 08:00-24:00 ile kırpılır.
 */
export function sutunYerlesimi(oturumlar: readonly OturumGorunumu[]): Yerlesim[] {
  const sirali = [...oturumlar].sort((x, y) => x.baslangicAt.localeCompare(y.baslangicAt) || x.id.localeCompare(y.id));
  const yerler: Yerlesim[] = [];
  let kume: Yerlesim[] = [];
  let kumeBitis = -1;
  let seritBitis: number[] = [];
  const kapat = () => {
    const sayi = Math.max(1, ...kume.map((k) => k.serit + 1));
    for (const k of kume) k.seritSayisi = sayi;
  };
  for (const o of sirali) {
    const bas = Math.max(gunDakikasi(o.baslangicAt), SAAT_BASI * 60);
    const bit = Math.min(Math.max(gunDakikasi(o.bitisAt), bas + 15), SAAT_SONU * 60);
    if (bas >= kumeBitis) { kapat(); kume = []; seritBitis = []; kumeBitis = -1; }
    let serit = seritBitis.findIndex((e) => e <= bas);
    if (serit === -1) serit = seritBitis.length;
    seritBitis[serit] = bit;
    kumeBitis = Math.max(kumeBitis, bit);
    const y: Yerlesim = { oturum: o, ust: ((bas - SAAT_BASI * 60) / 60) * SAAT_YUKSEKLIGI, yukseklik: Math.max(((bit - bas) / 60) * SAAT_YUKSEKLIGI, 18), serit, seritSayisi: 1, cakisma: false };
    yerler.push(y);
    kume.push(y);
  }
  kapat();
  for (const p of yerler) for (const q of yerler) {
    if (p !== q && p.oturum.ogretmenId === q.oturum.ogretmenId && p.oturum.baslangicAt < q.oturum.bitisAt && q.oturum.baslangicAt < p.oturum.bitisAt) p.cakisma = true;
  }
  return yerler;
}

/** Ay ızgarası: ayın ilk haftasının pazartesisinden, ayın son gününü içeren haftanın sonuna (4-6 hafta; API sınırı 42 gün). */
export function ayGunleri(odak: string): string[] {
  const ay = odak.slice(0, 7);
  const bas = haftaBasi(`${ay}-01`);
  const gunler: string[] = [];
  for (let g = bas; g.slice(0, 7) <= ay; g = gunEkle(g, 7)) for (let i = 0; i < 7; i++) gunler.push(gunEkle(g, i));
  return gunler;
}
/** Odağı ay ay kaydırır; hedef ayın ilk gününe iner (31 Ocak + 1 ay belirsiz olmasın). */
export function ayKaydir(odak: string, fark: number): string {
  const d = new Date(`${odak.slice(0, 7)}-01T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + fark);
  return d.toISOString().slice(0, 10);
}

/** Haftanın günleri (Pzt-Cmt, Pazar'da ders varsa o da). */
export function haftaGunleri(odak: string, oturumlar: readonly OturumGorunumu[]): string[] {
  const pzt = haftaBasi(odak);
  const gunler = Array.from({ length: 6 }, (_, i) => gunEkle(pzt, i));
  const pazar = gunEkle(pzt, 6);
  if (oturumlar.some((o) => gunAnahtar(o.baslangicAt) === pazar)) gunler.push(pazar);
  return gunler;
}

export const gunAdi = (g: string) => GUN_ADLARI[(new Date(`${g}T12:00:00Z`).getUTCDay() + 6) % 7]!;
export const gunNo = (g: string) => Number(g.slice(8, 10));
export const saatler = Array.from({ length: SAAT_SONU - SAAT_BASI }, (_, i) => SAAT_BASI + i);

const AN_ADIMI_DK = 30;
/** Boş sütunda dokunulan yükseklik (px) → yarım saate inen başlangıç, "14:30". Izgara dışına taşmaz. */
export function saatBul(y: number): string {
  const dk = Math.floor((y / SAAT_YUKSEKLIGI) * 60 / AN_ADIMI_DK) * AN_ADIMI_DK;
  const son = (SAAT_SONU - SAAT_BASI) * 60 - AN_ADIMI_DK;
  const t = SAAT_BASI * 60 + Math.min(Math.max(dk, 0), son);
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}
/** Dokunulan an ileride mi: geçmiş saate ders eklenmez. */
export const gelecekMi = (gun: string, saat: string, simdi = Date.now()) => Date.parse(`${gun}T${saat}:00+03:00`) > simdi;
