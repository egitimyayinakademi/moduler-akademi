import { bakiyeHesapla, type HakSatiri } from "./hak-defteri";
import type { Kurus } from "./para";

export const IADE_FORMUL_SURUMU = 1;

export interface IadeGirdisi {
  /** Bu paket için ödenen net tutar (liste fiyatı değil). */
  odenenNetKurus: Kurus;
  /** Paketin ücretli ders sayısı (telafi/açılış hariç). */
  paketDersSayisi: number;
  /** Bu paketin hak defteri satırları. */
  satirlar: readonly HakSatiri[];
  /** Daha önce paraya çevrilip iade edilen ders sayısı ve tutarı (toplamlar). */
  oncekiIadeDers?: number;
  oncekiIadeKurus?: Kurus;
  /** Verilmezse iade edilebilir tüm kullanılmayan dersler iade edilir. */
  istenenDers?: number;
}

export interface IadeSonucu {
  iadeDers: number;
  iadeKurus: Kurus;
  kalanIadeEdilebilirKurus: Kurus;
  formulSurumu: number;
}

/**
 * iade = kullanılmayan ders × (ödenen net ÷ paket ders sayısı), tamsayı kuruş.
 * Kümülatif: j ders için toplam iade = floor(ödenen × j ÷ paketDers). Yuvarlama farkı
 * böylece kendiliğinden son iadeye düşer; tüm dersler iade edilince toplam = ödenen tutar.
 * Telafi ve açılış hakları tabana girmez (bakiyeden düşülür).
 */
export function iadeHesapla(g: IadeGirdisi): IadeSonucu {
  if (!Number.isInteger(g.paketDersSayisi) || g.paketDersSayisi <= 0)
    throw new RangeError("Paket ders sayısı pozitif tamsayı olmalı");
  if (g.odenenNetKurus < 0n) throw new RangeError("Ödenen tutar negatif olamaz");
  const oncekiDers = g.oncekiIadeDers ?? 0;
  const oncekiKurus = g.oncekiIadeKurus ?? 0n;

  const tabanDisi = g.satirlar
    .filter((s) => s.tur === "telafi" || s.tur === "acilis")
    .reduce((t, s) => t + s.adet, 0);
  const kullanilmayan = Math.max(0, bakiyeHesapla(g.satirlar) - tabanDisi);
  const kalanDers = Math.max(0, Math.min(kullanilmayan, g.paketDersSayisi - oncekiDers));

  const istenen = g.istenenDers ?? kalanDers;
  if (!Number.isInteger(istenen) || istenen < 0 || istenen > kalanDers)
    throw new RangeError("İstenen ders sayısı iade edilebilir dersi aşıyor");

  const toplamDers = oncekiDers + istenen;
  const hedefToplam = (g.odenenNetKurus * BigInt(toplamDers)) / BigInt(g.paketDersSayisi);
  const iadeKurus = hedefToplam - oncekiKurus;
  if (iadeKurus < 0n) throw new RangeError("Önceki iade tutarı hesaplananı aşıyor");

  return {
    iadeDers: istenen,
    iadeKurus,
    kalanIadeEdilebilirKurus: g.odenenNetKurus - oncekiKurus - iadeKurus,
    formulSurumu: IADE_FORMUL_SURUMU,
  };
}
