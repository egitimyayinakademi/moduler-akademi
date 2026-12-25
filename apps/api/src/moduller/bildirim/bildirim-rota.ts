import type { FastifyInstance } from "fastify";
import { islemBaglami } from "../../cekirdek/baglam";
import type { Sql } from "../../cekirdek/db/baglanti";
import type { Depolar } from "../../depolar";
import { BildirimServisi } from "./bildirim-servis";
import { bildirimKanallari } from "./kanal-ayari";

/**
 * Faz 3 dilim 1: bildirim merkezi. Herkes (oturum açmış hesap) yalnız kendi bildirimini görür; izin anahtarı yok, sahiplik servis + RLS'te.
 * Okundu işaretleri doğal idempotenttir (ikinci çağrı aynı sonucu verir), bu yüzden `idempotent` anahtarı istenmez.
 */
export function bildirimRotalariKaydet(app: FastifyInstance, sql: Sql, depolar: Depolar, kanal = bildirimKanallari()): void {
  const bildirim = new BildirimServisi(sql, depolar, kanal);
  const kendi = { config: { oturumGerekli: true } };
  app.get("/bildirimlerim", kendi, async (istek) => bildirim.listele(istek.query, islemBaglami(istek)));
  app.post("/bildirimlerim/tumunu-okundu", kendi, async (istek) => bildirim.tumunuOkunduYap(islemBaglami(istek)));
  app.post<{ Params: { id: string } }>("/bildirimlerim/:id/okundu", kendi, async (istek) => bildirim.okunduYap(istek.params.id, islemBaglami(istek)));
  // Dış iletim (0040). Yazmalar doğal idempotent.
  app.get("/bildirimlerim/ayarlar", kendi, async (istek) => bildirim.ayarlar(islemBaglami(istek)));
  app.post("/bildirimlerim/abonelik", kendi, async (istek) => bildirim.aboneOl(istek.body, istek.kimlik?.oturumId, islemBaglami(istek)));
  app.post("/bildirimlerim/abonelik/birak", kendi, async (istek) => bildirim.abonelikBirak(istek.body, islemBaglami(istek)));
  app.post("/bildirimlerim/tercih", kendi, async (istek) => bildirim.tercihYaz(istek.body, islemBaglami(istek)));
}
