import type { FastifyInstance } from "fastify";
import { islemBaglami } from "../../cekirdek/baglam";
import type { Sql } from "../../cekirdek/db/baglanti";
import type { Depolar } from "../../depolar";
import { PersonelServisi } from "./personel-servis";

/** Sözleşme: ekip/kararlar/09_personel_davet_sms.md. */
export function personelRotalariKaydet(app: FastifyInstance, sql: Sql, depolar: Depolar): void {
  const personel = new PersonelServisi(sql, depolar);
  // Personel: PLAN 3'te yalnız Süper yönetici. Davet belirteci yanıtta bir kez döner: bu uçlar bilerek idempotent değil, belirteç kaydedilmesin.
  const personelYazma = { config: { izin: "personel.duzenle", yenidenDogrulama: true } };
  app.get("/personel", { config: { izin: "personel.goruntule" } }, async () => ({ personel: await personel.listele() }));
  app.post("/personel", personelYazma, async (istek, cevap) => {
    const sonuc = await personel.ekle(istek.body, islemBaglami(istek));
    return cevap.status(201).send(sonuc);
  });
  app.put<{ Params: { id: string } }>("/personel/:id/roller", personelYazma, async (istek) => ({
    personel: await personel.rolleriDegistir(istek.params.id, istek.body, islemBaglami(istek)),
  }));
  app.post<{ Params: { id: string } }>("/personel/:id/pasiflestir", personelYazma, async (istek) => ({
    personel: await personel.pasiflestir(istek.params.id, istek.body, islemBaglami(istek)),
  }));
  app.post<{ Params: { id: string } }>("/personel/:id/iletisim", personelYazma, async (istek) => ({
    personel: await personel.iletisimDuzelt(istek.params.id, istek.body, islemBaglami(istek)),
  }));
  app.post<{ Params: { id: string } }>("/personel/:id/aktiflestir", personelYazma, async (istek) => ({
    personel: await personel.aktiflestir(istek.params.id, istek.body, islemBaglami(istek)),
  }));
  app.post<{ Params: { id: string } }>("/personel/:id/davet", personelYazma, async (istek) =>
    personel.davetYenile(istek.params.id, istek.body, islemBaglami(istek)),
  );
}
