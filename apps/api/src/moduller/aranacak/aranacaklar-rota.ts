import type { FastifyInstance } from "fastify";
import { islemBaglami } from "../../cekirdek/baglam";
import type { Sql } from "../../cekirdek/db/baglanti";
import type { Depolar } from "../../depolar";
import { AranacaklarServisi } from "./aranacaklar-servis";

/** Aranacaklar ve paket isteği (0039; ekip/kararlar/20_gemini_tartismasi.md). Yeni izin ve yeni üst yol yok. Yazmalar doğal olarak yinelenebilir; para ve hak etkisi yok. */
export function aranacaklarRotalariKaydet(app: FastifyInstance, sql: Sql, depolar: Depolar): void {
  const servis = new AranacaklarServisi(sql, depolar);
  type Id = { Params: { id: string } };
  const ara = { config: { izin: "ogrenci.duzenle" } };
  const sat = { config: { izin: "paket.duzenle" } };
  app.get("/ogrenciler/aranacaklar", ara, async (istek) => servis.listele(islemBaglami(istek)));
  app.put<Id>("/ogrenciler/:id/arandi", ara, async (istek) => servis.isaretle(istek.params.id, istek.body, islemBaglami(istek)));
  app.get("/paketler/istekler", sat, async (istek) => servis.istekler(islemBaglami(istek)));
  app.put<Id>("/paketler/istekler/:id/kapat", sat, async (istek) => servis.istekKapat(istek.params.id, islemBaglami(istek)));
  const ogrenci = { config: { izin: "hak.kendi.goruntule" } };
  app.get("/odemelerim/paket-istegi", ogrenci, async (istek) => servis.istekDurumu(islemBaglami(istek)));
  app.put("/odemelerim/paket-istegi", ogrenci, async (istek) => servis.istekGonder(islemBaglami(istek)));
  const veli = { config: { izin: "odeme.cocuk.yap" } };
  app.get<Id>("/cocuklarim/:id/paket-istegi", veli, async (istek) => servis.istekDurumu(islemBaglami(istek), istek.params.id));
  app.put<Id>("/cocuklarim/:id/paket-istegi", veli, async (istek) => servis.istekGonder(islemBaglami(istek), istek.params.id));
}
