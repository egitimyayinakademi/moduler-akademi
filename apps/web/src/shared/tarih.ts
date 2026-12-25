const TZ = "Europe/Istanbul";

const saatBicimi = new Intl.DateTimeFormat("tr-TR", { hour: "2-digit", minute: "2-digit", timeZone: TZ });
const gunBicimi = new Intl.DateTimeFormat("tr-TR", { weekday: "long", day: "numeric", month: "long", timeZone: TZ });
const kisaBicim = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", timeZone: TZ });
const yilliBicim = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", year: "numeric", timeZone: TZ });
const gunAnahtari = new Intl.DateTimeFormat("sv-SE", { timeZone: TZ }); // YYYY-AA-GG

export const saatYaz = (iso: string) => saatBicimi.format(new Date(iso));
export const gunYaz = (iso: string) => gunBicimi.format(new Date(iso));
export const kisaTarihYaz = (iso: string) => kisaBicim.format(new Date(iso));
/** Eski kayıtlar için yıl da yazılır. */
export const yilliTarihYaz = (iso: string) => yilliBicim.format(new Date(iso));
export const gunAnahtar = (iso: string | Date) => gunAnahtari.format(typeof iso === "string" ? new Date(iso) : iso);

/** "Bugün", "Yarın" veya uzun gün adı. */
export function gunBasligi(iso: string, simdi: Date): string {
  const fark = gunFarki(iso, simdi);
  if (fark === 0) return "Bugün";
  if (fark === 1) return "Yarın";
  return gunYaz(iso);
}

/** Cümle içinde: yalnız "bugün" ve "yarın" küçük harfle; gün ve ay adı büyük kalır ("26 Aralık Cumartesi"). */
export function cumleIciGun(iso: string, simdi: Date): string {
  const g = gunBasligi(iso, simdi);
  return g === "Bugün" || g === "Yarın" ? g.toLocaleLowerCase("tr-TR") : g;
}

/** Takvim günü farkı (Türkiye): bugün 0, yarın 1. */
export const gunFarki = (iso: string, simdi: Date): number => Math.round((Date.parse(gunAnahtar(iso)) - Date.parse(gunAnahtar(simdi))) / 86_400_000);
