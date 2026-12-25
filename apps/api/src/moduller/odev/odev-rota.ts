import type { FastifyInstance } from "fastify";
import { islemBaglami } from "../../cekirdek/baglam";
import type { Sql } from "../../cekirdek/db/baglanti";
import type { Depolar } from "../../depolar";
import { OdevServisi } from "./odev-servis";

/** Ödev (0034; ekip/kararlar/18_tamamlama.md). Yeni izin yok; sahiplik DB işlevlerinde. Yazmalar doğal olarak yinelenebilir. */
export function odevRotalariKaydet(app: FastifyInstance, sql: Sql, depolar: Depolar): void {
  const odev = new OdevServisi(sql, depolar);
  type Id = { Params: { id: string } };
  type Cocuk = { Params: { id: string; oturumId: string } };
  for (const [kok, oku, yaz] of [["/ogretmen/dersler", "oturum.kendi.goruntule", "oturum.kendi.goruntule"], ["/ders-oturumlari", "takvim.goruntule", "takvim.duzenle"]] as const) {
    app.get<Id>(`${kok}/:id/odev`, { config: { izin: oku } }, async (istek) => odev.oku(istek.params.id, islemBaglami(istek)));
    app.put<Id>(`${kok}/:id/odev`, { config: { izin: yaz } }, async (istek) => odev.yaz(istek.params.id, istek.body, islemBaglami(istek)));
    app.post<Id>(`${kok}/:id/odev/kaldir`, { config: { izin: yaz } }, async (istek) => odev.kaldir(istek.params.id, islemBaglami(istek)));
  }
  app.get("/odevlerim", { config: { izin: "randevu.kendi.goruntule" } }, async (istek) => odev.liste(islemBaglami(istek)));
  app.put<Id>("/odevlerim/:id/yapildi", { config: { izin: "randevu.kendi.goruntule" } }, async (istek) => odev.isaretle(istek.params.id, istek.body, islemBaglami(istek)));
  app.get<Id>("/cocuklarim/:id/odevler", { config: { izin: "cocuk.randevu.goruntule" } }, async (istek) => odev.liste(islemBaglami(istek), istek.params.id));
  app.put<Cocuk>("/cocuklarim/:id/odevler/:oturumId/yapildi", { config: { izin: "cocuk.randevu.goruntule" } }, async (istek) =>
    odev.isaretle(istek.params.oturumId, istek.body, islemBaglami(istek), istek.params.id));
}
