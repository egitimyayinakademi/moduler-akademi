import type { FastifyInstance, FastifyServerOptions } from "fastify";

export const GIZLI = "[GIZLI]";

/** Değeri günlüğe/yanıta yazılmaması gereken başlıklar (küçük harf). */
const HASSAS_BASLIKLAR = new Set([
  "authorization", "proxy-authorization", "cookie", "set-cookie", "x-api-key", "x-auth-token",
  "x-csrf-token", "x-xsrf-token", "x-iyzi-signature", "x-iyzi-signature-v3", "x-hub-signature", "x-hub-signature-256",
]);
const HASSAS_BASLIK_DESENI = /(token|secret|signature|api-?key|password|parola)/i;
const HASSAS_SORGU_DESENI = /(token|secret|signature|api-?key|key|password|parola|sifre|code|kod|auth)/i;

export function hassasBaslikMi(ad: string): boolean {
  const a = ad.toLowerCase();
  return HASSAS_BASLIKLAR.has(a) || HASSAS_BASLIK_DESENI.test(a);
}

/** Başlık nesnesinin kopyasını döner; hassas başlıkların değeri GIZLI olur. */
export function basliklariMaskele(basliklar: Record<string, unknown> | undefined): Record<string, unknown> {
  const c: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(basliklar ?? {})) c[k] = hassasBaslikMi(k) ? GIZLI : v;
  return c;
}

/** URL'deki hassas sorgu parametrelerinin değerini maskeler (yol korunur). */
export function urlMaskele(url: string): string {
  const i = url.indexOf("?");
  if (i < 0) return url;
  const sorgu = url
    .slice(i + 1)
    .split("&")
    .map((p) => {
      const e = p.indexOf("=");
      if (e < 0) return p;
      return HASSAS_SORGU_DESENI.test(p.slice(0, e)) ? `${p.slice(0, e)}=${GIZLI}` : p;
    })
    .join("&");
  return `${url.slice(0, i)}?${sorgu}`;
}

interface IstekBenzeri {
  method?: string;
  url?: string;
  hostname?: string;
  host?: string;
  ip?: string;
  remoteAddress?: string;
  remotePort?: number;
  headers?: Record<string, unknown>;
}

/**
 * İstek günlüğü ayarı: istek serileştirici yalnız güvenli alanları yazar, başlıklar maskelenir;
 * ek olarak pino `redact` ile başlık/çerez/Authorization yolları ikinci kez gizlenir.
 * `log` false ise günlük kapalı kalır.
 */
export function gunlukSecenekleri(log: FastifyServerOptions["logger"] | undefined): FastifyServerOptions["logger"] {
  if (!log) return false;
  const taban = log === true ? {} : (log as Record<string, unknown>);
  const mevcutSer = (taban.serializers ?? {}) as Record<string, unknown>;
  return {
    ...taban,
    redact: {
      paths: [
        "req.headers.authorization", "req.headers.cookie", 'req.headers["proxy-authorization"]',
        'req.headers["x-api-key"]', 'res.headers["set-cookie"]', "req.body", "res.body",
      ],
      censor: GIZLI,
    },
    serializers: {
      ...mevcutSer,
      req(r: IstekBenzeri) {
        return {
          method: r.method,
          url: r.url ? urlMaskele(r.url) : r.url,
          host: r.host ?? r.hostname,
          remoteAddress: r.ip ?? r.remoteAddress,
          headers: basliklariMaskele(r.headers),
        };
      },
    },
  } as FastifyServerOptions["logger"];
}

export interface GuvenlikSecenekleri {
  /** TLS arkasında (üretim) true: Strict-Transport-Security eklenir. */
  hsts?: boolean;
}

/**
 * API yanıtlarına asgari güvenlik başlıkları (hata, 404 ve idempotency tekrarı dahil tüm yanıtlar).
 * API JSON döner: tarayıcıda içerik çalıştırma/çerçeveleme/önbellekleme kapatılır.
 */
export function guvenlikBasliklariKaydet(app: FastifyInstance, sec: GuvenlikSecenekleri = {}): void {
  app.addHook("onSend", async (_istek, cevap, yuk) => {
    cevap.header("X-Content-Type-Options", "nosniff");
    cevap.header("Referrer-Policy", "no-referrer");
    cevap.header("Cache-Control", "no-store");
    cevap.header("Pragma", "no-cache");
    cevap.header("X-Frame-Options", "DENY");
    cevap.header("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    cevap.header("Cross-Origin-Resource-Policy", "same-origin");
    cevap.header("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    if (sec.hsts) cevap.header("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    return yuk;
  });
}
