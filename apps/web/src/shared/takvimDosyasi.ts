/** Telefon ya da bilgisayar takvimine tek ders ekleme: istemcide .ics üretilir, hiçbir dış hizmete gidilmez. Ders bağlantısı bilerek yazılmaz (dosya paylaşılabilir). */
export interface TakvimDersi { id: string; kursAd: string; ogretmenAd: string; baslangicAt: string; bitisAt: string }

const an = (d: string | Date) => new Date(d).toISOString().replace(/[-:]|\.\d{3}/g, "");
const kacis = (m: string) => m.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, "\\n");
/** RFC 5545: satır en çok 75 bayt, devamı boşlukla başlar. Türkçe harf iki bayttır, bölme harf sınırında yapılır. */
function katla(satir: string): string {
  const olc = new TextEncoder();
  const parcalar: string[] = [];
  let p = "";
  for (const h of satir) {
    if (olc.encode(p + h).length > 74) { parcalar.push(p); p = ""; }
    p += h;
  }
  return [...parcalar, p].join("\r\n ");
}

export function takvimMetni(d: TakvimDersi, simdi: Date = new Date()): string {
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Akademi//Ders//TR", "METHOD:PUBLISH", "BEGIN:VEVENT",
    `UID:${d.id}@akademi-ders`, `DTSTAMP:${an(simdi)}`, `DTSTART:${an(d.baslangicAt)}`, `DTEND:${an(d.bitisAt)}`,
    `SUMMARY:${kacis(d.kursAd)}`, `DESCRIPTION:${kacis(`Öğretmen: ${d.ogretmenAd}. Derse uygulamadan girilir. Saat değişirse uygulamadaki bilgi geçerlidir.`)}`,
    "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${kacis(d.kursAd)}`, "TRIGGER:-PT30M", "END:VALARM",
    "END:VEVENT", "END:VCALENDAR", "",
  ].map(katla).join("\r\n");
}

export function takvimeEkle(d: TakvimDersi): void {
  const adres = URL.createObjectURL(new Blob([takvimMetni(d)], { type: "text/calendar;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = adres;
  a.download = "ders.ics";
  a.click();
  setTimeout(() => URL.revokeObjectURL(adres), 10_000);
}
