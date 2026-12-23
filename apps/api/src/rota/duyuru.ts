import type { FastifyInstance } from "fastify";
import type { Sql } from "../db/baglanti";
import type { Depolar } from "../depo";
import { DuyuruServisi, islemBaglami } from "../servis";

/** Duyuru (0036). Gönderim geri alınamaz: anahtar zorunlu, çift tıklama ikinci duyuru üretmez. */
export function duyuruRotalariKaydet(app: FastifyInstance, sql: Sql, depolar: Depolar): void {
  const duyuru = new DuyuruServisi(sql, depolar);
  app.get("/duyurular", { config: { izin: "bildirim.goruntule" } }, async (istek) => duyuru.gecmis(islemBaglami(istek)));
  app.post("/duyurular/alici-sayisi", { config: { izin: "bildirim.duzenle" } }, async (istek) => duyuru.aliciSayisi(istek.body, islemBaglami(istek)));
  app.post("/duyurular", { config: { izin: "bildirim.duzenle", idempotent: true } }, async (istek, cevap) => cevap.status(201).send(await duyuru.gonder(istek.body, islemBaglami(istek))));
}
