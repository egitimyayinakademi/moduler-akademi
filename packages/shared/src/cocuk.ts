import { z } from "zod";
import { RANDEVU_DURUMLARI } from "./randevu";

/**
 * Veli paneli (Faz 3 dilim 4; ekip/faz3/04_veli_paneli.md). Kullanıcı kararı (2026-11-27): veli çocuğunun ders programını, devamını ve ödeme DURUMUNU görür;
 * yoklama/öğretmen notu, dekont, ret gerekçesi ve hak ayrıntısı görünmez. Yalnız okuma. 18 yaş altı ve aktif bağlı çocuk (yetki her istekte yaştan hesaplanır).
 */
export interface CocukOzeti {
  id: string;
  /** Yalnız ad (soyad yok): bildirim ve ekran metinleriyle aynı. */
  ad: string;
}
export interface CocukListesi { cocuklar: CocukOzeti[] }

export interface CocukDersi {
  id: string;
  kursAd: string;
  ogretmenAd: string;
  baslangicAt: string;
  bitisAt: string;
  sureDk: number;
  tur: "bireysel" | "grup";
  /** Randevu durumu; `onay_bekliyor` = ödeme beklenirken yer tutuldu. */
  durum: (typeof RANDEVU_DURUMLARI)[number];
  /** katildi, gec_katildi, katilmadi, ogrenci_iptal, akademi_iptal, ogretmen_yapamadi, istisna; yoklama girilmemişse null. */
  katilim: string | null;
  /** Ders bağlantısının açılacağı an; onaylı ve bitmemiş derste dolu, değilse null. */
  baglantiAcilisAt?: string | null;
}
export interface CocukProgrami { dersler: CocukDersi[]; sunucuSaati: string }

export interface CocukOdemesi {
  id: string;
  dersSayisi: number;
  dersTuru: "bireysel" | "grup";
  tutarKurus: number;
  yontem: "havale" | "elden" | "kart";
  /** Ödeme durumu (veli için ham durum; metni ekran üretir). Ret gerekçesi, dekont ve banka bilgisi yok. */
  durum: string;
  olusmaAt: string;
}
export interface CocukOdemeleri { odemeler: CocukOdemesi[] }

export const COCUK_PROGRAM_KAPSAMLARI = ["yaklasan", "gecmis"] as const;
const bosIseYok = (v: unknown) => (v === "" ? undefined : v);
/** GET /cocuklarim/:id/program?kapsam=yaklasan|gecmis */
export const cocukProgramSuzgecSemasi = z.strictObject({ kapsam: z.preprocess(bosIseYok, z.enum(COCUK_PROGRAM_KAPSAMLARI).default("yaklasan")) });
