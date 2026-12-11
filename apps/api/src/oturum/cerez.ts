import type { FastifyInstance, FastifyRequest } from "fastify";
import { UygulamaHatasi } from "@akademi/shared";

export const OTURUM_CEREZI = "akademi_oturum";
export const ISTEMCI_BASLIGI = "x-istemci";

/** Çerez başlığından tek değer okur; yoksa undefined. */
export function cerezOku(baslik: string | undefined, ad: string): string | undefined {
  if (!baslik) return undefined;
  for (const parca of baslik.split(";")) {
    const e = parca.indexOf("=");
    if (e > 0 && parca.slice(0, e).trim() === ad) return parca.slice(e + 1).trim() || undefined;
  }
  return undefined;
}

export function oturumCereziYaz(belirtec: string, maxAgeSn: number, guvenli: boolean): string {
  const bayraklar = [`${OTURUM_CEREZI}=${belirtec}`, "Path=/", "HttpOnly", "SameSite=Lax", `Max-Age=${maxAgeSn}`];
  if (guvenli) bayraklar.push("Secure");
  return bayraklar.join("; ");
}

export function oturumCereziSil(guvenli: boolean): string {
  return oturumCereziYaz("", 0, guvenli);
}

function bearerOku(istek: FastifyRequest): string | undefined {
  const m = /^Bearer\s+(\S+)$/i.exec(istek.headers.authorization ?? "");
  return m?.[1];
}

/** Bearer önceliklidir: Authorization varsa çerez yok sayılır (siteler arası istek bu başlığı ekleyemez). */
export function belirtecCikar(istek: FastifyRequest): string | undefined {
  return bearerOku(istek) ?? cerezOku(istek.headers.cookie, OTURUM_CEREZI);
}

const GUVENLI_YONTEMLER = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * CSRF savunması: oturumu çerezle taşıyan durum değiştiren istekte özel `X-Istemci` başlığı zorunludur.
 * Siteler arası form bu başlığı ekleyemez; fetch ise CORS ön kontrolüne (izinli köken listesi) takılır.
 * Savunma derinliği: `Origin` geldiyse sunucu da izin listesiyle karşılaştırır (tarayıcı davranışına tek başına güvenilmez).
 * Origin göndermeyen istemci (yerel araç, eski istemci) yalnız başlık denetimine tabidir.
 */
export function csrfKaydet(app: FastifyInstance, webKokenleri: readonly string[] = []): void {
  const izinli = new Set(webKokenleri);
  app.addHook("onRequest", async (istek) => {
    if (GUVENLI_YONTEMLER.has(istek.method)) return;
    // Yalnız açık (kimliksiz) ve açıkça işaretli uç: iyzico geri dönüşü siteler arası form POST'udur; çerez kullanmaz, kimlik doğurmaz.
    const cfg = istek.routeOptions.config as { acik?: boolean; csrfMuaf?: boolean } | undefined;
    if (cfg?.acik === true && cfg.csrfMuaf === true) return;
    if (bearerOku(istek)) return;
    if (cerezOku(istek.headers.cookie, OTURUM_CEREZI) === undefined) return;
    if (!String(istek.headers[ISTEMCI_BASLIGI] ?? "").trim()) throw new UygulamaHatasi("ISTEMCI_BASLIGI_GEREKLI", {});
    const koken = istek.headers.origin;
    if (koken !== undefined && !izinli.has(koken)) throw new UygulamaHatasi("KOKEN_REDDEDILDI", {});
  });
}
