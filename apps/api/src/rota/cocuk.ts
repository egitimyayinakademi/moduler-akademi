import type { FastifyInstance } from "fastify";
import type { Sql } from "../db/baglanti";
import type { Depolar } from "../depo";
import { CocukServisi, islemBaglami } from "../servis";

/** Faz 3 dilim 4: veli paneli. Yalnız GET. İzinler veli rolünün sabit izinleridir (`yetki.ts`); sahiplik servis + RLS. */
export function cocukRotalariKaydet(app: FastifyInstance, sql: Sql, depolar: Depolar): void {
  const cocuk = new CocukServisi(sql, depolar);
  app.get("/cocuklarim", { config: { izin: "cocuk.goruntule" } }, async (istek) => cocuk.cocuklar(islemBaglami(istek)));
  app.get<{ Params: { id: string } }>("/cocuklarim/:id/program", { config: { izin: "cocuk.randevu.goruntule" } }, async (istek) => cocuk.program(istek.params.id, istek.query, islemBaglami(istek)));
  app.get<{ Params: { id: string } }>("/cocuklarim/:id/odemeler", { config: { izin: "odeme.cocuk.goruntule" } }, async (istek) => cocuk.odemeler(istek.params.id, islemBaglami(istek)));
}
