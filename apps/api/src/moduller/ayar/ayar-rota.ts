import type { FastifyInstance } from "fastify";
import { islemBaglami } from "../../cekirdek/baglam";
import type { Sql } from "../../cekirdek/db/baglanti";
import type { Depolar } from "../../depolar";
import { AyarServisi } from "./ayar-servis";

export function ayarRotalariKaydet(app: FastifyInstance, sql: Sql, depolar: Depolar): void {
  const ayar = new AyarServisi(sql, depolar);
  app.get("/ayarlar", { config: { izin: "ayar.goruntule" } }, async () => ({ ayarlar: await ayar.listele() }));

  app.put<{ Params: { anahtar: string } }>(
    "/ayarlar/:anahtar",
    { config: { izin: "ayar.duzenle", yenidenDogrulama: true } },
    async (istek) => ({ ayar: await ayar.guncelle(istek.params.anahtar, istek.body, islemBaglami(istek)) }),
  );
}
