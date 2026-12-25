import type { FastifyInstance } from "fastify";
import { islemBaglami } from "../../cekirdek/baglam";
import type { Sql } from "../../cekirdek/db/baglanti";
import type { Depolar } from "../../depolar";
import { IsListesiServisi } from "./is-listesi-servis";

/** G-22. Salt okunur, sorgu tabanlı; yetkisiz kalem türü servis içinde süzülür. Sözleşme: ekip/kararlar/15_faz1_duzeltme_is_listesi.md. */
export function isListesiRotalariKaydet(app: FastifyInstance, sql: Sql, depolar: Depolar): void {
  const liste = new IsListesiServisi(sql, depolar);
  app.get("/is-listesi", { config: { izin: "takvim.goruntule" } }, async (istek) => liste.listele(islemBaglami(istek)));
}
