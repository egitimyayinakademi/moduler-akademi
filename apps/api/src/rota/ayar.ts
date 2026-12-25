import type { FastifyInstance } from "fastify";
import type { Sql } from "../db/baglanti";
import type { Depolar } from "../depo";
import { AyarServisi, islemBaglami } from "../servis";

export function ayarRotalariKaydet(app: FastifyInstance, sql: Sql, depolar: Depolar): void {
  const ayar = new AyarServisi(sql, depolar);
  app.get("/ayarlar", { config: { izin: "ayar.goruntule" } }, async () => ({ ayarlar: await ayar.listele() }));

  app.put<{ Params: { anahtar: string } }>(
    "/ayarlar/:anahtar",
    { config: { izin: "ayar.duzenle", yenidenDogrulama: true } },
    async (istek) => ({ ayar: await ayar.guncelle(istek.params.anahtar, istek.body, islemBaglami(istek)) }),
  );
}
