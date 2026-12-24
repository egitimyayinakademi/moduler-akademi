import { z } from "zod";
import type { BankaBilgisi } from "./banka";
import type { HakKirilimi } from "./hak";
import { RANDEVU_DURUMLARI } from "./randevu";

/**
 * Veli paneli (Faz 3 dilim 4; ekip/faz3/04_veli_paneli.md). Kullanıcı kararı (2026-11-27): veli çocuğunun ders programını, devamını ve ödeme DURUMUNU görür;
 * yoklama/öğretmen notu, dekontun kendisi, ret gerekçesi ve hak ayrıntısı görünmez. 13 yaş altı çocuğu adına randevu alır ve iptal eder, 18 yaş altı çocuğunun ödemesini
 * yapar (PLAN 5; ekip/kararlar/17_veli_kvkk_kayit.md). 18 yaş altı ve aktif bağlı çocuk (yetki her istekte yaştan hesaplanır).
 */
export interface CocukOzeti {
  id: string;
  /** Yalnız ad (soyad yok): bildirim ve ekran metinleriyle aynı. */
  ad: string;
  /** 13 yaş altı: randevuyu veli alır ve iptal eder. 13-17 yaşta öğrenci kendi hesabıyla yapar, veli izler. */
  randevuAlabilir: boolean;
  odemeYapabilir: boolean;
  /** Kullanılabilir hak toplamı ve en yakın bitişi (kararlar/20); hak yoksa 0 ve null. `bitenHak`: o gün süresi dolacak ders sayısı. */
  kalanHak: number;
  hakBitisAt: string | null;
  bitenHak: number;
  /** Hakkın branşa ve türe göre dökümü (kararlar/22). Defter ayrıntısı değildir. */
  haklar: HakKirilimi[];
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
  /** Ders kaydı izlenebiliyorsa son izleme anı, değilse null. Bağlantı burada yok. */
  kayitBitisAt?: string | null;
  /** Bütün katılımcıların izni var: ders kaydedilebilir. */
  kayitAlinabilir?: boolean;
  /** Yaklaşan grup dersinin açılması için eksik kişi sayısı; eksik yoksa null. */
  eksikKisi?: number | null;
  /** Yalnız velinin randevuyu yönettiği çocukta (13 yaş altı) dolu; diğerlerinde false/null. */
  iptalEdilebilir: boolean;
  iptalSonuAt: string | null;
  planItirazEdilebilir: boolean;
}
export interface CocukProgrami { dersler: CocukDersi[]; sunucuSaati: string }

export interface CocukOdemesi {
  id: string;
  dersSayisi: number;
  dersTuru: "bireysel" | "grup";
  tutarKurus: number;
  yontem: "havale" | "elden" | "kart";
  /** Ödeme durumu (veli için ham durum; metni ekran üretir). Ret gerekçesi ve dekontun kendisi yok. */
  durum: string;
  olusmaAt: string;
  /** Havale açıklamasına yazılacak kod; yalnız ödeme açıkken. */
  eslestirmeKodu: string | null;
  /** Finansın "eksik bilgi" gibi ara notu; yalnız ödeme açıkken. */
  araNot: string | null;
  dekontVar: boolean;
  /** Son karar sunucuda (paket.kart_odeme_baslat); burası yalnız düğme için. */
  kartlaOdenebilir: boolean;
}
export interface CocukOdemeleri { odemeler: CocukOdemesi[]; banka: BankaBilgisi | null }

export const COCUK_PROGRAM_KAPSAMLARI = ["yaklasan", "gecmis"] as const;
const bosIseYok = (v: unknown) => (v === "" ? undefined : v);
/** GET /cocuklarim/:id/program?kapsam=yaklasan|gecmis */
export const cocukProgramSuzgecSemasi = z.strictObject({ kapsam: z.preprocess(bosIseYok, z.enum(COCUK_PROGRAM_KAPSAMLARI).default("yaklasan")) });
