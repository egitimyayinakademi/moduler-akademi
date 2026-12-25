import type { FastifyInstance } from "fastify";
import { DEKONT_BAYT_SINIRI, DEKONT_ICERIK_TURLERI } from "@akademi/shared";
import { islemBaglami } from "../../cekirdek/baglam";
import type { Sql } from "../../cekirdek/db/baglanti";
import type { Depolar } from "../../depolar";
import { PaketServisi } from "./paket-servis";

/**
 * Faz 2 dilim 1 (G1-G5). Rota (izin + HTTP) -> servis -> depo. Sözleşme: ekip/faz2/01_gereksinim_tasarim.md.
 * Satış, onay ve ret `idempotent`: aynı anahtarla tekrar aynı yanıtı döner (P1). Hak yazma yalnız DB işlevindedir.
 * Onayda rota, indirimli satışta ve redde yeniden doğrulama servis içinde istenir (indirimsiz satışta istenmez): rota yapılandırması isteğe göre değişemez.
 */
export function paketRotalariKaydet(app: FastifyInstance, sql: Sql, depolar: Depolar): void {
  const paket = new PaketServisi(sql, depolar);
  // Dekont gövdesi ham ikili: yalnız bu üç tür ayrıştırılır (Buffer). Gerçek tür içerik imzasından belirlenir, Content-Type yalnız ayrıştırıcıyı seçer.
  for (const tur of Object.values(DEKONT_ICERIK_TURLERI)) app.addContentTypeParser(tur, { parseAs: "buffer", bodyLimit: DEKONT_BAYT_SINIRI }, (_i, govde, bitti) => { bitti(null, govde); });
  const dekontYukle = { bodyLimit: DEKONT_BAYT_SINIRI, config: { izin: "odeme.dekont.yukle" } };
  const ogrenciDekontYukle = { bodyLimit: DEKONT_BAYT_SINIRI, config: { izin: "odeme.kendi.dekont" } };
  const oku = { config: { izin: "paket.goruntule" } };
  const yaz = { config: { izin: "paket.duzenle" } };
  const satisYaz = { config: { izin: "paket.duzenle", idempotent: true } };
  const finansOku = { config: { izin: "finans.goruntule" } };
  // Onay hak yazar ve parayı kesinleştirir: ret gibi yeniden doğrulama ister (kararlar/23).
  const odemeOnay = { config: { izin: "finans.duzenle", idempotent: true, yenidenDogrulama: true } };
  const odemeYaz = { config: { izin: "finans.duzenle", idempotent: true } };

  app.get("/paketler", oku, async (istek) => ({ paketler: await paket.tanimlar(istek.query, islemBaglami(istek)) }));
  app.post("/paketler", yaz, async (istek, cevap) => cevap.status(201).send({ paket: await paket.tanimEkle(istek.body, islemBaglami(istek)) }));
  app.put<{ Params: { id: string } }>("/paketler/:id", yaz, async (istek) => ({ paket: await paket.tanimGuncelle(istek.params.id, istek.body, islemBaglami(istek)) }));
  app.post<{ Params: { id: string } }>("/paketler/:id/pasiflestir", yaz, async (istek) => ({
    paket: await paket.tanimPasiflestir(istek.params.id, istek.body, islemBaglami(istek)),
  }));

  app.get("/satislar", finansOku, async (istek) => ({ satislar: await paket.satislar(istek.query, islemBaglami(istek)) }));
  app.post("/satislar", satisYaz, async (istek, cevap) => cevap.status(201).send({ satis: await paket.satisEkle(istek.body, islemBaglami(istek)) }));
  app.post<{ Params: { id: string } }>("/odemeler/:id/onayla", odemeOnay, async (istek) => ({
    satis: await paket.odemeOnayla(istek.params.id, istek.body, islemBaglami(istek)),
  }));
  app.post<{ Params: { id: string } }>("/odemeler/:id/reddet", odemeYaz, async (istek) => ({
    satis: await paket.odemeReddet(istek.params.id, istek.body, islemBaglami(istek)),
  }));

  app.post<{ Params: { id: string } }>("/odemeler/:id/incele", odemeYaz, async (istek) => ({
    satis: await paket.odemeIncele(istek.params.id, istek.body, islemBaglami(istek)),
  }));

  // Dekont: idempotent DEĞİL (5 MiB gövde JSON parmak izine uygun değil); tekrar aynı dosya SHA-256 ile tek kayda iner. İndirme attachment, tür sabit, nosniff; CSP genel başlık kancasından (default-src none).
  app.post<{ Params: { id: string } }>("/odemeler/:id/dekont", dekontYukle, async (istek, cevap) =>
    cevap.status(201).send(await paket.dekontYukle(istek.params.id, istek.body, islemBaglami(istek), "personel")),
  );
  app.post<{ Params: { id: string } }>("/odemelerim/:id/dekont", ogrenciDekontYukle, async (istek, cevap) =>
    cevap.status(201).send(await paket.dekontYukle(istek.params.id, istek.body, islemBaglami(istek), "ogrenci")),
  );
  // Veli: yanıtta ödeme ayrıntısı yok, yalnız sonuç.
  app.post<{ Params: { id: string; odemeId: string } }>("/cocuklarim/:id/odemeler/:odemeId/dekont", { bodyLimit: DEKONT_BAYT_SINIRI, config: { izin: "odeme.cocuk.yap" } }, async (istek, cevap) => {
    await paket.dekontYukle(istek.params.odemeId, istek.body, islemBaglami(istek), "veli", istek.params.id);
    return cevap.status(201).send({ yuklendi: true });
  });
  const indir = async (id: string, istek: Parameters<typeof islemBaglami>[0], cevap: { header: (a: string, b: string) => unknown; send: (b: Buffer) => unknown }) => {
    const d = await paket.dekontIndir(id, islemBaglami(istek));
    cevap.header("content-type", DEKONT_ICERIK_TURLERI[d.tur]);
    cevap.header("content-disposition", `attachment; filename="dekont.${d.tur}"`);
    cevap.header("x-content-type-options", "nosniff");
    cevap.header("cache-control", "private, no-store");
    return cevap.send(d.icerik);
  };
  app.get<{ Params: { id: string } }>("/odemeler/:id/dekont", finansOku, async (istek, cevap) => indir(istek.params.id, istek, cevap));
  app.get<{ Params: { id: string } }>("/odemelerim/:id/dekont", { config: { izin: "odeme.kendi.goruntule" } }, async (istek, cevap) => indir(istek.params.id, istek, cevap));
  app.get("/odemelerim", { config: { izin: "odeme.kendi.goruntule" } }, async (istek) => ({
    odemeler: await paket.ogrenciOdemeleri(islemBaglami(istek), app.kartOdemeAcik === true), banka: await paket.havaleBankasi(islemBaglami(istek)),
  }));

  app.get("/finans-ayarlari", finansOku, async (istek) => ({ ayarlar: await paket.finansAyarlari(islemBaglami(istek)) }));
  // Havale için banka bilgisi (karar 04/35). Satışı yapan personel de okur; yalnız Süper ve Yönetici değiştirir.
  app.get("/finans-ayarlari/banka", finansOku, async (istek) => paket.bankaBilgisi(islemBaglami(istek)));
  app.put("/finans-ayarlari/banka", { config: { izin: "ayar.duzenle", yenidenDogrulama: true } }, async (istek) => paket.bankaBilgisiGuncelle(istek.body, islemBaglami(istek)));
  app.put<{ Params: { anahtar: string } }>(
    "/finans-ayarlari/:anahtar",
    { config: { izin: "ayar.duzenle", yenidenDogrulama: true } },
    async (istek) => ({ ayar: await paket.finansAyarGuncelle(istek.params.anahtar, istek.body, islemBaglami(istek)) }),
  );
}
