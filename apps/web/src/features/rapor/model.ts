import { gunAnahtar } from "../../shared/tarih";
import { paraYaz } from "../paket/model";

export { paraYaz };

export type RaporTuru = "ders" | "finans" | "hakedis";
export type Hazir = "bugun" | "hafta" | "otuz";
export const HAZIR_METNI: readonly { deger: Hazir; metin: string }[] = [
  { deger: "bugun", metin: "Bugün" },
  { deger: "hafta", metin: "Son 7 gün" },
  { deger: "otuz", metin: "Son 30 gün" },
];

export const gunKaydir = (g: string, n: number): string => new Date(Date.parse(`${g}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Hazır seçimin [bas, bit] aralığı; bitiş her zaman bugün (Türkiye günü). */
export function hazirAralik(h: Hazir, simdi: Date = new Date()): { bas: string; bit: string } {
  const bugun = gunAnahtar(simdi);
  return { bas: h === "bugun" ? bugun : gunKaydir(bugun, h === "hafta" ? -6 : -29), bit: bugun };
}

/** Aralık geçerli mi (API ile aynı sınır: ters olmaz, en çok 92 gün). */
export const aralikGecerli = (bas: string, bit: string): boolean =>
  /^\d{4}-\d{2}-\d{2}$/.test(bas) && /^\d{4}-\d{2}-\d{2}$/.test(bit) && bas <= bit && (Date.parse(bit) - Date.parse(bas)) / 86_400_000 < 92;

const gunBicimi = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", weekday: "short", timeZone: "UTC" });
export const gunYazi = (g: string): string => gunBicimi.format(new Date(`${g}T00:00:00Z`));

export const yontemMetni = (y: string): string => (y === "elden" ? "Elden" : y === "havale" ? "Havale / EFT" : y === "kart" ? "Kart (iyzico)" : y);

/** Sunulacak raporlar: izne göre. Biri yoksa ekranda hiç görünmez (API zaten 403 verir). */
export function gorunenRaporlar(izinler: readonly string[]): RaporTuru[] {
  const t: RaporTuru[] = [];
  if (izinler.includes("rapor.ders.goruntule")) t.push("ders");
  if (izinler.includes("rapor.finans.goruntule")) t.push("finans", "hakedis");
  return t;
}
