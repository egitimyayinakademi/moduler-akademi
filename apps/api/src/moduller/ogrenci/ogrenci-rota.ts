import type { FastifyInstance } from "fastify";
import { islemBaglami } from "../../cekirdek/baglam";
import type { Sql } from "../../cekirdek/db/baglanti";
import type { Depolar } from "../../depolar";
import { OgrenciServisi } from "./ogrenci-servis";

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

  // P6-3. Kod hedefini değiştirenler (bağ kapat, birincil yap, veli telefonu): rota izni ogrenci.tam (Süper/Yönetici), servis ayrıca veli.baglanti da doğrular; yeniden doğrulama burada.
  const hassas = (izin: string) => ({ config: { izin, yenidenDogrulama: true } });
  app.get("/ogrenciler/is-kalemleri", yaz, async (istek) => ({ kalemler: await ogrenci.isKalemleri(islemBaglami(istek)) }));
  app.post<{ Params: { id: string } }>("/ogrenciler/:id/davet", yaz, async (istek, cevap) => cevap.status(201).send(await ogrenci.davetYenile(istek.params.id, islemBaglami(istek))));
  // Belirteç döndüren uçlar bilerek idempotent değil (karar 09).
  app.post<{ Params: { id: string } }>("/ogrenciler/:id/hesap", hassas("ogrenci.duzenle"), async (istek, cevap) => cevap.status(201).send(await ogrenci.hesapAc(istek.params.id, istek.body, islemBaglami(istek))));
  app.post<{ Params: { id: string } }>("/veliler/:id/davet", hassas("ogrenci.tam"), async (istek, cevap) => cevap.status(201).send(await ogrenci.veliDavet(istek.params.id, istek.body, islemBaglami(istek))));
  app.post<{ Params: { id: string } }>("/ogrenciler/:id/iletisim", hassas("ogrenci.duzenle"), async (istek) => ogrenci.iletisimDuzelt(istek.params.id, istek.body, islemBaglami(istek)));
  app.post<{ Params: { id: string } }>("/ogrenciler/:id/dogum-tarihi", hassas("ogrenci.tam"), async (istek) => ({ ogrenci: await ogrenci.dogumTarihiDuzelt(istek.params.id, istek.body, islemBaglami(istek)) }));
  app.post<{ Params: { id: string; veliId: string } }>("/ogrenciler/:id/veliler/:veliId/kapat", hassas("ogrenci.tam"), async (istek) =>
    ogrenci.bagKapat(istek.params.id, istek.params.veliId, istek.body, islemBaglami(istek)));
  app.post<{ Params: { id: string; veliId: string } }>("/ogrenciler/:id/veliler/:veliId/birincil", hassas("ogrenci.tam"), async (istek) =>
    ogrenci.birincilYap(istek.params.id, istek.params.veliId, istek.body, islemBaglami(istek)));
  app.post<{ Params: { id: string } }>("/veliler/:id/telefon", hassas("ogrenci.tam"), async (istek) => ogrenci.veliTelefonDuzelt(istek.params.id, istek.body, islemBaglami(istek)));

  app.post("/veliler/ara", veliBagla, async (istek) => ({ sonuc: await ogrenci.veliAra(istek.body, islemBaglami(istek)) }));
  // Numara açma: ayrı istek, yalnız veli.baglanti; denetime yazılır. GET olduğu için idempotency kaydı oluşmaz.
  app.get<{ Params: { id: string } }>("/veliler/:id/iletisim", veliBagla, async (istek) => ({ iletisim: await ogrenci.veliIletisimiAc(istek.params.id, islemBaglami(istek)) }));
  app.get("/veliler", { config: { izin: "veli.goruntule" } }, async (istek) => ({
    veliler: await ogrenci.veliListele(istek.query, islemBaglami(istek), istek.kimlik),
  }));
}
