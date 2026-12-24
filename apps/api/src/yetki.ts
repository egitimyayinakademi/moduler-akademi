import type { FastifyInstance, FastifyRequest } from "fastify";
import { izinVarMi, UygulamaHatasi, type Kimlik } from "@akademi/shared";

/** Kimlik + bu oturumun yeniden doğrulama durumu (alan yoksa geçersiz sayılır). */
export interface YetkiKimligi extends Kimlik {
  yenidenDogrulamaGecerli?: boolean;
  /** Bu isteğin oturumu; bildirim aboneliği ona bağlanır. */
  oturumId?: string;
}

export type KimlikCozucu = (istek: FastifyRequest) => YetkiKimligi | null | Promise<YetkiKimligi | null>;

declare module "fastify" {
  interface FastifyRequest {
    kimlik: YetkiKimligi | null;
  }
  interface FastifyContextConfig {
    /** Rota için gereken izin anahtarı (örn. "ogrenci.goruntule"). */
    izin?: string;
    /** Bilinçli olarak herkese açık rota (örn. /saglik). Varsayılan: kapalı. */
    acik?: boolean;
    /** Yalnız geçerli oturum ister, izin aramaz (örn. /oturum/ben). Oturum yoksa 401 OTURUM_YOK. */
    oturumGerekli?: boolean;
    /** Hassas rota: son 5 dakikada yeniden doğrulama yoksa 403 YENIDEN_DOGRULAMA_GEREKLI. */
    yenidenDogrulama?: boolean;
    /** Yazma rotasında Idempotency-Key zorunlu. */
    idempotent?: boolean;
  }
}

/**
 * Varsayılan ret: rota `config.acik: true`, `config.oturumGerekli: true` ya da `config.izin` bildirmediyse
 * istek 403 YETKISIZ ile durur. Kimlik yoksa 401 KIMLIK_GEREKLI (`oturumGerekli` rotada OTURUM_YOK).
 * Kaynak sahipliği (bu öğrenci bu veliye bağlı mı vb.) servis katmanında ayrıca denetlenir.
 */
export function yetkiKaydet(app: FastifyInstance, cozucu: KimlikCozucu): void {
  app.decorateRequest("kimlik", null);
  app.addHook("preHandler", async (istek) => {
    const cfg = istek.routeOptions.config ?? {};
    if (cfg.acik === true) return;
    istek.kimlik = await cozucu(istek);
    if (cfg.oturumGerekli === true && !cfg.izin) {
      if (!istek.kimlik) throw new UygulamaHatasi("OTURUM_YOK", {});
    } else {
      if (!cfg.izin) throw new UygulamaHatasi("YETKISIZ", {});
      if (!istek.kimlik) throw new UygulamaHatasi("KIMLIK_GEREKLI", {});
      if (!izinVarMi(istek.kimlik, cfg.izin)) {
        // Gerekli izin adı yalnız sunucu günlüğüne yazılır; istemciye sızmaz.
        istek.log.warn({ gerekliIzin: cfg.izin, kullaniciId: istek.kimlik.kullaniciId }, "yetkisiz erisim");
        throw new UygulamaHatasi("YETKISIZ", {});
      }
    }
    if (cfg.yenidenDogrulama === true && istek.kimlik.yenidenDogrulamaGecerli !== true) {
      throw new UygulamaHatasi("YENIDEN_DOGRULAMA_GEREKLI", {});
    }
  });
}
