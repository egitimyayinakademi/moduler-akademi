import type { FastifyInstance } from "fastify";
import type { Sql } from "../db/baglanti";
import type { Depolar } from "../depo";
import { BildirimServisi, islemBaglami } from "../servis";

/**
 * Faz 3 dilim 1: bildirim merkezi. Herkes (oturum açmış hesap) yalnız kendi bildirimini görür; izin anahtarı yok, sahiplik servis + RLS'te.
 * Okundu işaretleri doğal idempotenttir (ikinci çağrı aynı sonucu verir), bu yüzden `idempotent` anahtarı istenmez.
 */
export function bildirimRotalariKaydet(app: FastifyInstance, sql: Sql, depolar: Depolar): void {
  const bildirim = new BildirimServisi(sql, depolar);
  const kendi = { config: { oturumGerekli: true } };
  app.get("/bildirimlerim", kendi, async (istek) => bildirim.listele(istek.query, islemBaglami(istek)));
  app.post("/bildirimlerim/tumunu-okundu", kendi, async (istek) => bildirim.tumunuOkunduYap(islemBaglami(istek)));
  app.post<{ Params: { id: string } }>("/bildirimlerim/:id/okundu", kendi, async (istek) => bildirim.okunduYap(istek.params.id, islemBaglami(istek)));
}
