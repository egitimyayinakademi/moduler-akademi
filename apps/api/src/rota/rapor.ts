import type { FastifyInstance } from "fastify";
import type { Sql } from "../db/baglanti";
import type { Depolar } from "../depo";
import { RaporServisi, islemBaglami } from "../servis";

/** Faz 3 dilim 3: temel raporlar. Yalnız GET (idempotent anahtar gerekmez); izinler `yetki.ts` içinde. */
export function raporRotalariKaydet(app: FastifyInstance, sql: Sql, depolar: Depolar): void {
  const rapor = new RaporServisi(sql, depolar);
  app.get("/rapor/ders", { config: { izin: "rapor.ders.goruntule" } }, async (istek) => rapor.ders(istek.query, islemBaglami(istek)));
  app.get("/rapor/finans", { config: { izin: "rapor.finans.goruntule" } }, async (istek) => rapor.finans(istek.query, islemBaglami(istek)));
}
