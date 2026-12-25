import type { FastifyInstance } from "fastify";
import { islemBaglami } from "../../cekirdek/baglam";
import type { Sql } from "../../cekirdek/db/baglanti";
import type { Depolar } from "../../depolar";
import { type ParolaBaglantisiHedefi, ParolaBaglantisiServisi } from "./parola-baglantisi-servis";

export function parolaBaglantisiRotalariKaydet(app: FastifyInstance, sql: Sql, depolar: Depolar): void {
  // Şifre yenileme bağlantısı (kararlar/16). Belirteç yanıtta bir kez döner: bilerek idempotent değil.
  const parolaBaglantisi = new ParolaBaglantisiServisi(sql, depolar);
  const parolaBaglantisiYaz = { config: { izin: "hesap.parola_baglantisi", yenidenDogrulama: true } };
  const hedefler: [string, ParolaBaglantisiHedefi][] = [["/ogrenciler", "ogrenci"], ["/ogretmenler", "ogretmen"], ["/veliler", "veli"]];
  for (const [kok, tur] of hedefler) {
    app.post<{ Params: { id: string } }>(`${kok}/:id/parola-baglantisi`, parolaBaglantisiYaz, async (istek, cevap) =>
      cevap.status(201).send(await parolaBaglantisi.uret(tur, istek.params.id, istek.body, islemBaglami(istek))));
  }
}
