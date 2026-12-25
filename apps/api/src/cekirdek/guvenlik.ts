import type { FastifyInstance, FastifyServerOptions } from "fastify";

export const GIZLI = "[GIZLI]";

/** Değeri günlüğe/yanıta yazılmaması gereken başlıklar (küçük harf). */
const HASSAS_BASLIKLAR = new Set([
  "authorization", "proxy-authorization", "cookie", "set-cookie", "x-api-key", "x-auth-token",
  "x-csrf-token", "x-xsrf-token", "x-iyzi-signature", "x-iyzi-signature-v3", "x-hub-signature", "x-hub-signature-256",
]);
const HASSAS_BASLIK_DESENI = /(token|secret|signature|api-?key|password|parola|belirtec|bilet|eposta)/i;
const HASSAS_SORGU_DESENI = /(token|secret|signature|api-?key|key|password|parola|sifre|code|kod|auth|belirtec|bilet|eposta)/i;

/** Virgülle ayrılmış köken listesi (WEB_ORIGIN, MOBIL_ORIGIN). */
export function kokenListesi(ham: string): string[] {
  return ham.split(",").map((k) => k.trim()).filter(Boolean);
}

export const TRUST_PROXY_HATASI =
  "Üretimde TRUST_PROXY boş bırakılamaz: vekil arkasında tüm kullanıcılar tek IP sayılır. Vekil adresini (örn. loopback) ya da bilinçli doğrudan yayın için TRUST_PROXY=yok yazın.";

/**
 * TRUST_PROXY çözümü. `yok`: bilinçli doğrudan yayın, X-Forwarded-For yok sayılır. Üretimde boş değer açılışı durdurur;
 * geliştirmede boş `yok` ile aynıdır. Geçersiz değerleri Fastify açılışta reddeder.
 */
export function guvenilirVekilCoz(ham: string | undefined, uretim: boolean): string | undefined {
  const deger = ham?.trim();
  if (!deger) {
    if (uretim) throw new Error(TRUST_PROXY_HATASI);
    return undefined;
  }
  return deger.toLowerCase() === "yok" ? undefined : deger;
}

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

/**
 * Çerezli web istemcisi başka porttan/kökenden çağırır: yalnız izin listesindeki kökene kimlik bilgili CORS verilir.
 * Mobil (Capacitor) kökenleri ayrı listededir ve kimlik bilgili CORS almaz: mobil oturumu çerez değil Bearer taşır.
 * Liste boşsa hiç başlık eklenmez. `X-Istemci` özel başlık olduğu için ön kontrol (OPTIONS) burada yanıtlanır.
 */
export function corsKaydet(app: FastifyInstance, kokenler: readonly string[], mobilKokenler: readonly string[] = []): void {
  if (kokenler.length === 0 && mobilKokenler.length === 0) return;
  const web = new Set(kokenler);
  const mobil = new Set(mobilKokenler);
  app.addHook("onRequest", async (istek, cevap) => {
    const koken = istek.headers.origin;
    if (!koken || !(web.has(koken) || mobil.has(koken))) return;
    cevap.header("Access-Control-Allow-Origin", koken);
    if (web.has(koken)) cevap.header("Access-Control-Allow-Credentials", "true");
    cevap.header("Vary", "Origin");
    cevap.header("Access-Control-Expose-Headers", "Retry-After, X-Sunucu-Surum, Idempotency-Replayed");
    if (istek.method === "OPTIONS" && istek.headers["access-control-request-method"]) {
      cevap.header("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE");
      cevap.header("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Istemci, X-Istemci-Surum, Idempotency-Key");
      cevap.header("Access-Control-Max-Age", "600");
      return cevap.status(204).send();
    }
  });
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
