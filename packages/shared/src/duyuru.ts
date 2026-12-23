import { z } from "zod";
import { kimlikSemasi } from "./ders";
import { duzMetinSemasi } from "./odev";

/** Duyuru (0036; ekip/kararlar/18_tamamlama.md). Yalnız uygulama içi bildirim. Alıcılar gönderim anında hesaplanır. */
export const DUYURU_HEDEFLERI = ["herkes", "ogrenciler", "veliler", "ogretmenler", "kurs"] as const;
export type DuyuruHedefi = (typeof DUYURU_HEDEFLERI)[number];
export const DUYURU_BASLIK_EN_COK = 120;
export const DUYURU_METIN_EN_COK = 500;
/** 400: seçilen hedefte etkin hesabı olan kimse yok. */
export const DUYURU_ALICI_YOK = "DUYURU_ALICI_YOK";

const hedefAlanlari = { hedef: z.enum(DUYURU_HEDEFLERI), kursId: kimlikSemasi.nullable() };
const kursUyumu = (v: { hedef: DuyuruHedefi; kursId: string | null }) => (v.hedef === "kurs") === (v.kursId !== null);
export const duyuruHedefiSemasi = z.strictObject(hedefAlanlari).refine(kursUyumu, { path: ["kursId"] });
export const duyuruGonderIstegiSemasi = z.strictObject({
  baslik: duzMetinSemasi(3, DUYURU_BASLIK_EN_COK).refine((b) => !b.includes("\n")),
  metin: duzMetinSemasi(3, DUYURU_METIN_EN_COK),
  ...hedefAlanlari,
}).refine(kursUyumu, { path: ["kursId"] });
export type DuyuruGonderIstegi = z.infer<typeof duyuruGonderIstegiSemasi>;

export interface DuyuruGorunumu {
  id: string; baslik: string; metin: string; hedef: DuyuruHedefi; kursAd: string | null; aliciSayisi: number; gonderenAd: string; olusmaAt: string;
}
