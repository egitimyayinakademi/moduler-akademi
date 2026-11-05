import type { FastifyInstance, FastifyRequest } from "fastify";
import { izinVarMi, UygulamaHatasi, type Kimlik } from "@akademi/shared";

export type KimlikCozucu = (istek: FastifyRequest) => Kimlik | null | Promise<Kimlik | null>;

declare module "fastify" {
  interface FastifyRequest {
    kimlik: Kimlik | null;
  }
  interface FastifyContextConfig {
    /** Rota için gereken izin anahtarı (örn. "ogrenci.goruntule"). */
    izin?: string;
    /** Bilinçli olarak herkese açık rota (örn. /saglik). Varsayılan: kapalı. */
    acik?: boolean;
    /** Yazma rotasında Idempotency-Key zorunlu. */
    idempotent?: boolean;
  }
}

/**
 * Varsayılan ret: rota `config.acik: true` ya da `config.izin` bildirmediyse
 * istek 403 YETKISIZ ile durur. Kimlik yoksa 401 KIMLIK_GEREKLI.
 * Kaynak sahipliği (bu öğrenci bu veliye bağlı mı vb.) servis katmanında ayrıca denetlenir.
 */
export function yetkiKaydet(app: FastifyInstance, cozucu: KimlikCozucu): void {
  app.decorateRequest("kimlik", null);
  app.addHook("preHandler", async (istek) => {
    const cfg = istek.routeOptions.config ?? {};
    if (cfg.acik === true) return;
    istek.kimlik = await cozucu(istek);
    if (!cfg.izin) throw new UygulamaHatasi("YETKISIZ", {});
    if (!istek.kimlik) throw new UygulamaHatasi("KIMLIK_GEREKLI", {});
    if (!izinVarMi(istek.kimlik, cfg.izin)) {
      // Gerekli izin adı yalnız sunucu günlüğüne yazılır; istemciye sızmaz.
      istek.log.warn({ gerekliIzin: cfg.izin, kullaniciId: istek.kimlik.kullaniciId }, "yetkisiz erisim");
      throw new UygulamaHatasi("YETKISIZ", {});
    }
  });
}
