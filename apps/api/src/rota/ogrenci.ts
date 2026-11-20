import type { FastifyInstance } from "fastify";
import type { Sql } from "../db/baglanti";
import type { Depolar } from "../depo";
import { islemBaglami, OgrenciServisi } from "../servis";

/**
 * G-24..G-26 (ekip/faz1/04_p6_ogrenci_veli_kaydi.md). Rota (izin + HTTP) -> servis -> depo.
 * Kayıt yanıtında davet belirteci bir kez döner: bu uç bilerek idempotent değil, belirteç idempotency kaydına girmesin (karar 09).
 * Veli numarası hiçbir öğrenci yanıtında yok; veli listesi `veliKaydiniFiltrele` ile süzülür.
 */
export function ogrenciRotalariKaydet(app: FastifyInstance, sql: Sql, depolar: Depolar): void {
  const ogrenci = new OgrenciServisi(sql, depolar);
  const oku = { config: { izin: "ogrenci.goruntule" } };
  const yaz = { config: { izin: "ogrenci.duzenle" } };
  const veliBagla = { config: { izin: "veli.baglanti" } };

  app.get("/ogrenciler", oku, async (istek) => ({ ogrenciler: await ogrenci.listele(istek.query, islemBaglami(istek)) }));
  app.get<{ Params: { id: string } }>("/ogrenciler/:id", oku, async (istek) => ({
    ogrenci: await ogrenci.ayrinti(istek.params.id, islemBaglami(istek)),
  }));
  app.post("/ogrenciler", yaz, async (istek, cevap) => cevap.status(201).send(await ogrenci.kaydet(istek.body, islemBaglami(istek))));
  app.post<{ Params: { id: string } }>("/ogrenciler/:id/veliler", veliBagla, async (istek, cevap) =>
    cevap.status(201).send(await ogrenci.veliEkle(istek.params.id, istek.body, islemBaglami(istek))));

  app.post("/veliler/ara", veliBagla, async (istek) => ({ sonuc: await ogrenci.veliAra(istek.body, islemBaglami(istek)) }));
  app.get("/veliler", { config: { izin: "veli.goruntule" } }, async (istek) => ({
    veliler: await ogrenci.veliListele(istek.query, islemBaglami(istek), istek.kimlik),
  }));
}
