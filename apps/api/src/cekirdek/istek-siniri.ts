import type { FastifyInstance } from "fastify";
import { UygulamaHatasi } from "@akademi/shared";

declare module "fastify" {
  interface FastifyContextConfig {
    /** Bu rotaya özel, daha dar dakikalık IP sınırı (girişsiz ve dış servise giden rota). Genel sınıra ek olarak sayılır. */
    dakikadaEnCok?: number;
    /** Sınır sayımına girmez (yalnız sağlık denetimi). */
    sinirMuaf?: boolean;
  }
}

/** Okul gibi tek IP'den çıkan kalabalık normal kullanımda takılmasın: saniyede 20 istek. */
export const VARSAYILAN_ISTEK_SINIRI = 1200;
const PENCERE_MS = 60_000;

/** IPv6'da tek abone /64 alır: adres adres sayılırsa sınır kolayca aşılır. */
export function sinirAnahtari(ip: string): string {
  if (!ip.includes(":")) return ip;
  if (/^::ffff:[\d.]+$/i.test(ip)) return ip.slice(7);
  const [bas = "", son = ""] = ip.toLowerCase().split("::");
  const b = bas ? bas.split(":") : [];
  const s = ip.includes("::") && son ? son.split(":") : [];
  const tam = ip.includes("::") ? [...b, ...Array<string>(Math.max(0, 8 - b.length - s.length)).fill("0"), ...s] : b;
  return `${tam.slice(0, 4).map((p) => p.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}

/**
 * IP başına dakikalık genel istek sınırı (kararlar/23). Tek API süreci olduğu için sayaç bellektedir; pencere dolunca tablo boşalır, büyümez.
 * Giriş, kod ve parola sınırları bundan bağımsızdır ve veritabanındadır (`moduller/kimlik/oturum-servis.ts`).
 * IP `trustProxy` ile çözülür: vekil listesi yanlışsa herkes tek IP sayılır (`guvenilirVekilCoz` üretimde boş değeri reddeder).
 */
export function istekSiniriKaydet(app: FastifyInstance, dakikada: number, simdi: () => number = Date.now): void {
  let baslangic = simdi();
  const sayac = new Map<string, number>();
  const say = (anahtar: string, limit: number) => {
    const n = (sayac.get(anahtar) ?? 0) + 1;
    sayac.set(anahtar, n);
    if (n > limit) throw new UygulamaHatasi("COK_ISTEK", { retryAfter: Math.max(1, Math.ceil((baslangic + PENCERE_MS - simdi()) / 1000)) });
  };
  app.addHook("onRequest", async (istek) => {
    const cfg = istek.routeOptions.config ?? {};
    if (cfg.sinirMuaf === true) return;
    if (simdi() - baslangic >= PENCERE_MS) { sayac.clear(); baslangic = simdi(); }
    const ip = sinirAnahtari(istek.ip);
    say(ip, dakikada);
    if (cfg.dakikadaEnCok !== undefined) say(`${istek.routeOptions.url}\n${ip}`, cfg.dakikadaEnCok);
  });
}
