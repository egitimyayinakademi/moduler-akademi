import { gunFarki, kisaTarihYaz } from "../../shared/tarih";
import type { AramaHedefi, AramaSonucu, Aranacak } from "./api";

export type AramaKisi = Pick<Aranacak, "ogrenciId" | "ad"> & Partial<Pick<Aranacak, "neden" | "hak" | "bitisAt" | "sonDersAt">>;

/** Satırdaki tek cümle: neden aranacak. */
export function nedenMetni(a: Aranacak, simdi: Date): string {
  const once = a.sonAramaSonucu === "ulasilamadi" ? ". Son aramada ulaşılamadı" : "";
  return `${neden(a, simdi)}${once}`;
}
function neden(a: Aranacak, simdi: Date): string {
  switch (a.neden) {
    case "sure_doluyor": {
      const gun = a.bitisAt ? gunFarki(a.bitisAt, simdi) : 0;
      return `${a.hak} ders hakkı ${gun <= 0 ? "bugün" : gun === 1 ? "yarın" : `${gun} gün sonra`} bitiyor`;
    }
    case "hak_bitti": return a.sonDersAt ? `Hakkı bitti, son dersi ${kisaTarihYaz(a.sonDersAt)}` : "Hakkı bitti";
    case "derse_gelmiyor": return a.sonDersAt ? `${gunFarki(simdi.toISOString(), new Date(a.sonDersAt))} gündür ders yok, ${a.hak} hakkı duruyor` : `Hiç ders almadı, ${a.hak} hakkı duruyor`;
  }
}

/** Arama sonucu işaretlenince liste satırının ne zaman döneceği. */
export const donusMetni = (s: AramaSonucu) => (s === "gorusuldu" ? "3 gün sonra" : "yarın");

/** Hazır mesaj: gönderilmez, personelin kendi WhatsApp'ında açılır; kişi okuyup değiştirir ve kendisi gönderir. */
export function mesajMetni(k: AramaKisi, h: AramaHedefi): string {
  const kim = h.velinin ? k.ad : "";
  const selam = `Merhaba ${h.kime},`;
  if (k.neden === "sure_doluyor" && k.bitisAt) return `${selam} ${kim ? `${kim} için ` : ""}${k.hak} ders hakkının süresi ${kisaTarihYaz(k.bitisAt)} tarihinde doluyor. Uygun olduğunuz bir gün için ders planlayalım mı?`;
  if (k.neden === "hak_bitti") return `${selam} ${kim ? `${kim} için ` : ""}ders hakkı bitti. Derslere devam etmek isterseniz yeni paket için yardımcı olalım.`;
  if (k.neden === "derse_gelmiyor") return `${selam} ${kim ? `${kim} ` : ""}bir süredir derse katılmadı, ${k.hak} ders hakkı duruyor. Uygun olduğunuz bir gün için ders planlayalım mı?`;
  return selam;
}

const rakam = (t: string) => t.replace(/\D/g, "");
export const aramaBagi = (t: string) => `tel:+${uluslararasi(t)}`;
export const whatsappBagi = (t: string, mesaj: string) => `https://wa.me/${uluslararasi(t)}?text=${encodeURIComponent(mesaj)}`;
/** "05xx…", "5xx…" ve "+90…" aynı numaraya çıkar. */
export function uluslararasi(t: string): string {
  const r = rakam(t);
  return r.startsWith("90") && r.length === 12 ? r : `90${r.replace(/^0/, "")}`;
}
