import type { FastifyInstance } from "fastify";
import { islemBaglami } from "../../cekirdek/baglam";
import type { Sql } from "../../cekirdek/db/baglanti";
import type { Depolar } from "../../depolar";
import { DersOturumuServisi } from "./ders-oturumu-servis";

/**
 * G-04..G-08, G-16. Sözleşme: ekip/kararlar/12_faz1_ders_oturumu.md. Okuma `takvim.goruntule`, yazma `takvim.duzenle`.
 * Bu uçlar idempotent değil ve yeniden doğrulama istemez: ders yazmaları hesaba dokunmaz; çift gönderim öğretmen çakışmasına takılır, iptal/yayından al durum korumalıdır.
 * Bağlantı değeri yalnız ayrıntıda, `ogretmen.goruntule` izni olana (servis); liste ve yazma yanıtlarında yok.
 */
export function dersOturumuRotalariKaydet(app: FastifyInstance, sql: Sql, depolar: Depolar): void {
  const oturum = new DersOturumuServisi(sql, depolar);
  const oku = { config: { izin: "takvim.goruntule" } };
  const yaz = { config: { izin: "takvim.duzenle" } };

  app.get("/ders-oturumlari", oku, async (istek) => oturum.listele(istek.query, islemBaglami(istek)));
  app.get<{ Params: { id: string } }>("/ders-oturumlari/:id", oku, async (istek) => ({ oturum: await oturum.ayrinti(istek.params.id, islemBaglami(istek)) }));
  app.post("/ders-oturumlari", yaz, async (istek, cevap) => cevap.status(201).send({ oturum: await oturum.olustur(istek.body, islemBaglami(istek)) }));
  // Randevulu değişiklik (G-07): önizleme + `telafiyeAlinacak`; saat değişimi ile çakışan öğrencilerin telafisi tek işlem. Anahtar zorunlu değil: sürüm kilidi tekrar çağrıyı `CAKISMA` yapar.
  app.put<{ Params: { id: string } }>("/ders-oturumlari/:id", yaz, async (istek) => oturum.guncelle(istek.params.id, istek.body, islemBaglami(istek)));
  app.post<{ Params: { id: string } }>("/ders-oturumlari/:id/degisiklik-onizleme", yaz, async (istek) => oturum.planOnizle(istek.params.id, istek.body, islemBaglami(istek)));
  app.get<{ Params: { id: string } }>("/ders-oturumlari/:id/iptal-onizleme", yaz, async (istek) => oturum.iptalOnizle(istek.params.id, islemBaglami(istek)));
  app.get<{ Params: { id: string } }>("/ders-oturumlari/:id/etkilenenler", oku, async (istek) => oturum.etkilenenler(istek.params.id, islemBaglami(istek)));
  app.post<{ Params: { id: string } }>("/ders-oturumlari/:id/yayinla", yaz, async (istek) => ({
    oturum: await oturum.yayinla(istek.params.id, istek.body, islemBaglami(istek)),
  }));
  app.post<{ Params: { id: string } }>("/ders-oturumlari/:id/yayindan-al", yaz, async (istek) => ({
    oturum: await oturum.yayindanAl(istek.params.id, istek.body, islemBaglami(istek)),
  }));
  // Randevulu ders iptali her randevuyu telafiye alır (hak etkisi var). Anahtar zorunlu değil: durum korumalı, ikinci çağrı "zaten iptal" ile değişiklik yazmaz, ikinci telafi üretmez.
  app.post<{ Params: { id: string } }>("/ders-oturumlari/:id/iptal", yaz, async (istek) =>
    oturum.iptalEt(istek.params.id, istek.body, islemBaglami(istek)),
  );

  app.post("/ders-serileri/onizleme", yaz, async (istek) => oturum.seriOnizle(istek.body, islemBaglami(istek)));
  app.post("/ders-serileri", yaz, async (istek, cevap) => cevap.status(201).send(await oturum.seriOlustur(istek.body, islemBaglami(istek))));
}
