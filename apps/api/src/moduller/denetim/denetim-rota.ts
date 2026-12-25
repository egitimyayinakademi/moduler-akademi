import type { FastifyInstance } from "fastify";
import type { Depolar } from "../../depolar";
import { DenetimServisi } from "./denetim-servis";

export function denetimRotalariKaydet(app: FastifyInstance, depolar: Depolar): void {
  const denetim = new DenetimServisi(depolar);
  app.get("/denetim", { config: { izin: "denetim.oku" } }, async (istek) => denetim.listele(istek.query));
  app.get<{ Params: { id: string } }>(
    "/denetim/:id",
    { config: { izin: "denetim.oku" } },
    async (istek) => ({ kayit: await denetim.ayrinti(istek.params.id) }),
  );
}
