import type { FastifyInstance } from "fastify";
import type { Sql } from "../db/baglanti";
import type { Depolar } from "../depo";
import { islemBaglami, PaketServisi } from "../servis";

/**
 * Faz 2 dilim 1 (G1-G5). Rota (izin + HTTP) -> servis -> depo. Sözleşme: ekip/faz2/01_gereksinim_tasarim.md.
 * Satış, onay ve ret `idempotent`: aynı anahtarla tekrar aynı yanıtı döner (P1). Hak yazma yalnız DB işlevindedir.
 * İndirimli satışta ve redde yeniden doğrulama servis içinde istenir (indirimsiz satışta istenmez): rota yapılandırması isteğe göre değişemez.
 */
export function paketRotalariKaydet(app: FastifyInstance, sql: Sql, depolar: Depolar): void {
  const paket = new PaketServisi(sql, depolar);
  const oku = { config: { izin: "paket.goruntule" } };
  const yaz = { config: { izin: "paket.duzenle" } };
  const satisYaz = { config: { izin: "paket.duzenle", idempotent: true } };
  const finansOku = { config: { izin: "finans.goruntule" } };
  const odemeYaz = { config: { izin: "finans.duzenle", idempotent: true } };

  app.get("/paketler", oku, async (istek) => ({ paketler: await paket.tanimlar(istek.query, islemBaglami(istek)) }));
  app.post("/paketler", yaz, async (istek, cevap) => cevap.status(201).send({ paket: await paket.tanimEkle(istek.body, islemBaglami(istek)) }));
  app.put<{ Params: { id: string } }>("/paketler/:id", yaz, async (istek) => ({ paket: await paket.tanimGuncelle(istek.params.id, istek.body, islemBaglami(istek)) }));
  app.post<{ Params: { id: string } }>("/paketler/:id/pasiflestir", yaz, async (istek) => ({
    paket: await paket.tanimPasiflestir(istek.params.id, istek.body, islemBaglami(istek)),
  }));

  app.get("/satislar", finansOku, async (istek) => ({ satislar: await paket.satislar(istek.query, islemBaglami(istek)) }));
  app.post("/satislar", satisYaz, async (istek, cevap) => cevap.status(201).send({ satis: await paket.satisEkle(istek.body, islemBaglami(istek)) }));
  app.post<{ Params: { id: string } }>("/odemeler/:id/onayla", odemeYaz, async (istek) => ({
    satis: await paket.odemeOnayla(istek.params.id, istek.body, islemBaglami(istek)),
  }));
  app.post<{ Params: { id: string } }>("/odemeler/:id/reddet", odemeYaz, async (istek) => ({
    satis: await paket.odemeReddet(istek.params.id, istek.body, islemBaglami(istek)),
  }));

  app.get("/finans-ayarlari", finansOku, async (istek) => ({ ayarlar: await paket.finansAyarlari(islemBaglami(istek)) }));
  app.put<{ Params: { anahtar: string } }>(
    "/finans-ayarlari/:anahtar",
    { config: { izin: "ayar.duzenle", yenidenDogrulama: true } },
    async (istek) => ({ ayar: await paket.finansAyarGuncelle(istek.params.anahtar, istek.body, islemBaglami(istek)) }),
  );
}
