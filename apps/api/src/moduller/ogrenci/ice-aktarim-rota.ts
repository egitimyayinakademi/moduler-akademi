import type { FastifyInstance } from "fastify";
import { ICE_AKTARIM_BAYT_SINIRI } from "@akademi/shared";
import { islemBaglami } from "../../cekirdek/baglam";
import type { Sql } from "../../cekirdek/db/baglanti";
import type { Depolar } from "../../depolar";
import { IceAktarimServisi } from "./ice-aktarim-servis";

export function iceAktarimRotalariKaydet(app: FastifyInstance, sql: Sql, depolar: Depolar): void {
  const iceAktarim = new IceAktarimServisi(sql, depolar);
  // text/plain Fastify'da yerleşik; text/csv yalnız bu uç için anlamlı, metin olarak ayrıştırılır.
  app.addContentTypeParser("text/csv", { parseAs: "string" }, (_istek, govde, bitti) => { bitti(null, govde); });
  app.post(
    "/ice-aktarim/ogrenci/on-izleme",
    { bodyLimit: ICE_AKTARIM_BAYT_SINIRI, config: { izin: "ogrenci.duzenle" } },
    async (istek) => iceAktarim.ogrenciOnIzleme(istek.body, islemBaglami(istek), (istek.query as { uygulama?: string }).uygulama === "1"),
  );
  // Dilim 6: gerçek aktarım. Hassas işlem (yeniden doğrulama); yetki DB'de de zorlanır (ogrenci.duzenle + finans.duzenle).
  const aktarimYaz = { bodyLimit: ICE_AKTARIM_BAYT_SINIRI, config: { izin: "ogrenci.duzenle", yenidenDogrulama: true } };
  app.post("/ice-aktarim/ogrenci/uygula", aktarimYaz, async (istek, cevap) => cevap.status(201).send(await iceAktarim.ogrenciUygula(istek.body, islemBaglami(istek))));
  app.post<{ Params: { id: string } }>(
    "/ice-aktarim/:id/iptal",
    { config: { izin: "ogrenci.duzenle", yenidenDogrulama: true } },
    async (istek) => iceAktarim.iptalEt(istek.params.id, islemBaglami(istek)),
  );
  app.get("/ice-aktarim/gecmis", { config: { izin: "ogrenci.duzenle" } }, async () => ({ aktarimlar: await iceAktarim.gecmis() }));
}
