import type { FastifyInstance } from "fastify";
import { ICE_AKTARIM_BAYT_SINIRI } from "@akademi/shared";
import type { Sql } from "../db/baglanti";
import type { Depolar } from "../depo";
import { AyarServisi, DenetimServisi, IceAktarimServisi, islemBaglami } from "../servis";

/**
 * Yönetim uçları. Düzen: rota (izin + HTTP) -> servis (iş kuralı, işlem sınırı) -> depo (SQL). Rotada iş mantığı yok.
 * Sözleşme: ekip/kararlar/08_ayar_denetim_csv.md.
 */
export function yonetimRotalariKaydet(app: FastifyInstance, sql: Sql, depolar: Depolar): void {
  const ayar = new AyarServisi(sql, depolar);
  const denetim = new DenetimServisi(depolar);
  const iceAktarim = new IceAktarimServisi(sql, depolar);

  app.get("/ayarlar", { config: { izin: "ayar.goruntule" } }, async () => ({ ayarlar: await ayar.listele() }));

  app.put<{ Params: { anahtar: string } }>(
    "/ayarlar/:anahtar",
    { config: { izin: "ayar.duzenle", yenidenDogrulama: true } },
    async (istek) => ({ ayar: await ayar.guncelle(istek.params.anahtar, istek.body, islemBaglami(istek)) }),
  );

  // denetim.oku hiçbir role bağlı değil (B-01, kullanıcı kararı bekliyor): bağlanana kadar kimse okuyamaz.
  app.get("/denetim", { config: { izin: "denetim.oku" } }, async (istek) => denetim.listele(istek.query));

  // text/plain Fastify'da yerleşik; text/csv yalnız bu uç için anlamlı, metin olarak ayrıştırılır.
  app.addContentTypeParser("text/csv", { parseAs: "string" }, (_istek, govde, bitti) => { bitti(null, govde); });
  app.post(
    "/ice-aktarim/ogrenci/on-izleme",
    { bodyLimit: ICE_AKTARIM_BAYT_SINIRI, config: { izin: "ogrenci.duzenle" } },
    async (istek) => iceAktarim.ogrenciOnIzleme(istek.body, islemBaglami(istek)),
  );
}
