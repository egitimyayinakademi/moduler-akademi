import type { FastifyInstance } from "fastify";
import type { Sql } from "../db/baglanti";
import type { Depolar } from "../depo";
import { RaporServisi, islemBaglami } from "../servis";

/** Faz 3 dilim 3: temel raporlar. Raporlar yalnız GET; izinler `yetki.ts` içinde. */
export function raporRotalariKaydet(app: FastifyInstance, sql: Sql, depolar: Depolar): void {
  const rapor = new RaporServisi(sql, depolar);
  app.get("/rapor/ders", { config: { izin: "rapor.ders.goruntule" } }, async (istek) => rapor.ders(istek.query, islemBaglami(istek)));
  app.get("/rapor/finans", { config: { izin: "rapor.finans.goruntule" } }, async (istek) => rapor.finans(istek.query, islemBaglami(istek)));
  // Öğretmen hakedişi (0037): ücret girmek hassas işlem; satır eklenir, silinmez.
  app.get("/rapor/hakedis", { config: { izin: "rapor.finans.goruntule" } }, async (istek) => rapor.hakedis(istek.query, islemBaglami(istek)));
  app.post("/rapor/hakedis/ucretler", { config: { izin: "finans.duzenle", yenidenDogrulama: true, idempotent: true } }, async (istek, cevap) => {
    await rapor.ucretEkle(istek.body, islemBaglami(istek));
    return cevap.status(201).send({ tamam: true });
  });
}
