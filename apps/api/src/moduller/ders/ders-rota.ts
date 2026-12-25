import type { FastifyInstance } from "fastify";
import { islemBaglami } from "../../cekirdek/baglam";
import type { Sql } from "../../cekirdek/db/baglanti";
import type { Depolar } from "../../depolar";
import { OgretmenServisi } from "./ogretmen-servis";
import { KursServisi } from "../kurs";

/**
 * G-01, G-02. Rota (izin + HTTP) -> servis (iş kuralı, işlem) -> depo (SQL). Sözleşme: ekip/kararlar/11_faz1_cekirdek.md.
 * Davet belirteci yanıtta bir kez döner: bu uçlar bilerek idempotent değil, belirteç idempotency kaydına girmesin (karar 09).
 * Kurs ve branş yazmaları tekil kısıt ve sürümle korunur; yeniden doğrulama istemez. Hesaba dokunan öğretmen yazmaları ister (L-11).
 */
export function dersRotalariKaydet(app: FastifyInstance, sql: Sql, depolar: Depolar): void {
  const kurs = new KursServisi(sql, depolar);
  const ogretmen = new OgretmenServisi(sql, depolar);
  const takvimOku = { config: { izin: "takvim.goruntule" } };
  const kursYaz = { config: { izin: "kurs.duzenle" } };
  const ogretmenOku = { config: { izin: "ogretmen.goruntule" } };
  const ogretmenYaz = { config: { izin: "ogretmen.duzenle", yenidenDogrulama: true } };

  app.get("/branslar", takvimOku, async (istek) => ({ branslar: await kurs.branslar(islemBaglami(istek)) }));
  app.post("/branslar", kursYaz, async (istek, cevap) => cevap.status(201).send({ brans: await kurs.bransEkle(istek.body, islemBaglami(istek)) }));
  app.put<{ Params: { id: string } }>("/branslar/:id", kursYaz, async (istek) => ({
    brans: await kurs.bransGuncelle(istek.params.id, istek.body, islemBaglami(istek)),
  }));
  app.post<{ Params: { id: string } }>("/branslar/:id/pasiflestir", kursYaz, async (istek) => ({
    brans: await kurs.bransPasiflestir(istek.params.id, istek.body, islemBaglami(istek)),
  }));

  app.get("/kurslar", takvimOku, async (istek) => ({ kurslar: await kurs.kurslar(istek.query, islemBaglami(istek)) }));
  app.post("/kurslar", kursYaz, async (istek, cevap) => cevap.status(201).send({ kurs: await kurs.kursEkle(istek.body, islemBaglami(istek)) }));
  app.put<{ Params: { id: string } }>("/kurslar/:id", kursYaz, async (istek) => ({
    kurs: await kurs.kursGuncelle(istek.params.id, istek.body, islemBaglami(istek)),
  }));
  app.post<{ Params: { id: string } }>("/kurslar/:id/pasiflestir", kursYaz, async (istek) => ({
    kurs: await kurs.kursPasiflestir(istek.params.id, istek.body, islemBaglami(istek)),
  }));

  app.get("/ogretmenler", ogretmenOku, async (istek) => ({ ogretmenler: await ogretmen.listele(istek.query, islemBaglami(istek)) }));
  app.get<{ Params: { id: string } }>("/ogretmenler/:id", ogretmenOku, async (istek) => ({
    ogretmen: await ogretmen.ayrinti(istek.params.id, islemBaglami(istek)),
  }));
  app.post("/ogretmenler", ogretmenYaz, async (istek, cevap) => cevap.status(201).send(await ogretmen.ekle(istek.body, islemBaglami(istek))));
  app.put<{ Params: { id: string } }>("/ogretmenler/:id", ogretmenYaz, async (istek) => ({
    ogretmen: await ogretmen.guncelle(istek.params.id, istek.body, islemBaglami(istek)),
  }));
  // Yetkinlik hesaba ve ikinci etkene dokunmaz; yeniden doğrulama istemez, L-11 yine serviste.
  app.put<{ Params: { id: string } }>("/ogretmenler/:id/branslar", { config: { izin: "ogretmen.duzenle" } }, async (istek) => ({
    ogretmen: await ogretmen.branslariDegistir(istek.params.id, istek.body, islemBaglami(istek)),
  }));
  app.post<{ Params: { id: string } }>("/ogretmenler/:id/davet", ogretmenYaz, async (istek) =>
    ogretmen.davetYenile(istek.params.id, istek.body, islemBaglami(istek)),
  );
  app.post<{ Params: { id: string } }>("/ogretmenler/:id/pasiflestir", ogretmenYaz, async (istek) => ({
    ogretmen: await ogretmen.pasiflestir(istek.params.id, istek.body, islemBaglami(istek)),
  }));
}
