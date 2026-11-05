import Fastify, { type FastifyInstance, type FastifyServerOptions } from "fastify";
import type { Depolar } from "./depo";
import { gunlukSecenekleri, guvenlikBasliklariKaydet } from "./guvenlik";
import { hataIsleyiciKaydet } from "./hata-isleyici";
import { BellekIdempotencyDeposu, idempotencyKaydet, type IdempotencyDeposu } from "./idempotency";
import { istemciSurumKaydet } from "./istemci-surum";
import { yetkiKaydet, type KimlikCozucu } from "./yetki";

declare module "fastify" {
  interface FastifyInstance {
    depolar: Depolar | undefined;
  }
}

export interface UygulamaSecenekleri {
  log?: FastifyServerOptions["logger"];
  /** İstekten kimlik çıkarır (oturum/belirteç). Verilmezse herkes anonim: korumalı rotalar 401. */
  kimlikCozucu?: KimlikCozucu;
  idempotencyDeposu?: IdempotencyDeposu;
  /** Veritabanı depoları (bağımlılık enjeksiyonu). Verilmezse `app.depolar` tanımsız kalır. */
  depolar?: Depolar;
  /** Bunun altındaki istemci sürümleri 426 alır. */
  enAzIstemciSurumu?: string;
  sunucuSurumu?: string;
  /** TLS arkasında (üretim) true: Strict-Transport-Security başlığı eklenir. */
  hsts?: boolean;
}

export async function buildApp(secenekler: UygulamaSecenekleri = {}): Promise<FastifyInstance> {
  const app = Fastify({ logger: gunlukSecenekleri(secenekler.log) });
  app.decorate("depolar", secenekler.depolar);

  guvenlikBasliklariKaydet(app, { hsts: secenekler.hsts });
  hataIsleyiciKaydet(app);
  istemciSurumKaydet(app, secenekler.enAzIstemciSurumu, secenekler.sunucuSurumu ?? "0.0.0");
  // Sıra önemli: önce yetki (kimlik), sonra idempotency (kimliğe göre anahtarlar).
  yetkiKaydet(app, secenekler.kimlikCozucu ?? (() => null));
  idempotencyKaydet(app, secenekler.idempotencyDeposu ?? new BellekIdempotencyDeposu());

  app.get("/saglik", { config: { acik: true } }, async () => ({ durum: "ok" }));

  return app;
}
