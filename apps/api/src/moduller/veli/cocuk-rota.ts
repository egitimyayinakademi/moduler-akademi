import type { FastifyInstance } from "fastify";
import { islemBaglami } from "../../cekirdek/baglam";
import type { Sql } from "../../cekirdek/db/baglanti";
import type { Depolar } from "../../depolar";
import { RandevuServisi } from "../ders";
import { CocukServisi } from "./cocuk-servis";

/** Faz 3 dilim 4: veli paneli. Okuma, ders bağlantısı ve 13 yaş altı çocuk adına randevu (kararlar/17); ödeme uçları `paket.ts` ve `kart-odeme.ts` içinde. İzinler veli rolünün sabit izinleridir (`yetki.ts`); sahiplik servis + RLS. */
export function cocukRotalariKaydet(app: FastifyInstance, sql: Sql, depolar: Depolar): void {
  const cocuk = new CocukServisi(sql, depolar);
  const randevu = new RandevuServisi(sql, depolar);
  app.get("/cocuklarim", { config: { izin: "cocuk.goruntule" } }, async (istek) => cocuk.cocuklar(islemBaglami(istek)));
  app.get<{ Params: { id: string } }>("/cocuklarim/:id/program", { config: { izin: "cocuk.randevu.goruntule" } }, async (istek) => cocuk.program(istek.params.id, istek.query, islemBaglami(istek)));
  app.get<{ Params: { id: string } }>("/cocuklarim/:id/ders-bul", { config: { izin: "cocuk.randevu.olustur" } }, async (istek) => randevu.dersBul(istek.query, islemBaglami(istek), istek.params.id));
  app.get<{ Params: { id: string; oturumId: string } }>("/cocuklarim/:id/ders-bul/:oturumId/haftalar", { config: { izin: "cocuk.randevu.olustur" } }, async (istek) =>
    randevu.haftalar(istek.params.oturumId, islemBaglami(istek), istek.params.id));
  app.put<{ Params: { id: string; oturumId: string } }>("/cocuklarim/:id/ders-bul/:oturumId/bekleme", { config: { izin: "cocuk.randevu.olustur" } }, async (istek) =>
    randevu.bekle(istek.params.oturumId, istek.body, islemBaglami(istek), istek.params.id));
  // Hak etkisi var: anahtar zorunlu. Yanıt öğrenci görünümüdür (yalnız bu çocuğun randevusu).
  app.post<{ Params: { id: string } }>("/cocuklarim/:id/randevular", { config: { izin: "cocuk.randevu.olustur", idempotent: true } }, async (istek, cevap) =>
    cevap.status(201).send({ randevu: await randevu.kendiOlustur(istek.body, islemBaglami(istek), istek.params.id) }));
  app.post<{ Params: { id: string; randevuId: string } }>("/cocuklarim/:id/randevular/:randevuId/iptal", { config: { izin: "cocuk.randevu.iptal", idempotent: true } }, async (istek) => ({
    randevu: await randevu.kendiIptal(istek.params.randevuId, istek.body, islemBaglami(istek), istek.params.id),
  }));
  app.post<{ Params: { id: string; randevuId: string } }>("/cocuklarim/:id/randevular/:randevuId/plan-itirazi", { config: { izin: "cocuk.randevu.iptal", idempotent: true } }, async (istek) => ({
    randevu: await randevu.planItirazi(istek.params.randevuId, istek.body, islemBaglami(istek), istek.params.id),
  }));
  // Bağlantı ayrı istekle ve yalnız kişi isteyince verilir; iz yazdığı için POST. Yanıt idempotency kaydına girmez.
  app.post<{ Params: { id: string; randevuId: string } }>("/cocuklarim/:id/dersler/:randevuId/baglanti", { config: { izin: "cocuk.randevu.goruntule" } }, async (istek) =>
    cocuk.baglanti(istek.params.id, istek.params.randevuId, islemBaglami(istek)));
  app.get<{ Params: { id: string } }>("/cocuklarim/:id/odemeler", { config: { izin: "odeme.cocuk.goruntule" } }, async (istek) => cocuk.odemeler(istek.params.id, islemBaglami(istek), app.kartOdemeAcik === true));
}
