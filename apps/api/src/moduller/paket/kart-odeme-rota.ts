import type { FastifyInstance, FastifyRequest } from "fastify";
import { islemBaglami } from "../../cekirdek/baglam";
import type { Sql } from "../../cekirdek/db/baglanti";
import type { Depolar } from "../../depolar";
import type { KartOdemeSaglayici } from "./iyzico";
import { KartOdemeServisi } from "./kart-odeme-servis";

export interface KartRotaSecenekleri {
  saglayici?: KartOdemeSaglayici;
  /** iyzico'nun tarayıcıyı geri göndereceği herkese açık köken (örn. https://online.yapozelders.com). Yoksa istek kökeninden kurulur. */
  genelAdres?: string;
}

/** Geri dönüş yolu: /odemelerim altında (ters vekil listesinde zaten var; ayrı vekil kuralı gerekmez). */
export const KART_DONUS_YOLU = "/odemelerim/kart/donus";

/**
 * Kartla ödeme uçları (0030). Başlatma: yalnız kendi ödemesi ya da velisi olunan çocuğunki (izin + DB). Geri dönüş: kimliksiz, CSRF dışı (iyzico'nun siteler arası form POST'u),
 * yalnız `token` okunur; sonuç her zaman iyzico'dan yeniden çekilir. Yanıt web'e 303 yönlendirmesidir: göreli adres, açık yönlendirme yok.
 */
export function kartOdemeRotalariKaydet(app: FastifyInstance, sql: Sql, depolar: Depolar, sec: KartRotaSecenekleri = {}): void {
  const servis = new KartOdemeServisi(sql, depolar, sec.saglayici, { error: (o, m) => app.log.error(o, m) });
  app.decorate("kartOdemeAcik", servis.acik);

  const kok = (istek: FastifyRequest) => sec.genelAdres?.replace(/\/$/, "") ?? `${istek.protocol}://${istek.host}`;
  app.post<{ Params: { id: string } }>("/odemelerim/:id/kart", { config: { izin: "odeme.kendi.goruntule" } }, async (istek) => {
    return servis.baslat(istek.params.id, islemBaglami(istek), kok(istek) + KART_DONUS_YOLU);
  });
  // Veli, çocuğunun ödemesini yapar (kararlar/17). Dönüşte kendi ekranına gidebilsin diye adrese sabit işaret eklenir.
  app.post<{ Params: { id: string; odemeId: string } }>("/cocuklarim/:id/odemeler/:odemeId/kart", { config: { izin: "odeme.cocuk.yap" } }, async (istek) =>
    servis.baslat(istek.params.odemeId, islemBaglami(istek), `${kok(istek)}${KART_DONUS_YOLU}?kim=veli`, istek.params.id));

  // Form gövdesi ayrıştırıcısı YALNIZ geri dönüş rotasının kapsülünde: kök örneğe eklenirse diğer uçlar (örn. /oturum/kod) siteler arası HTML formunu kabul eder (giriş CSRF'i).
  app.register(async (k) => {
    k.addContentTypeParser("application/x-www-form-urlencoded", { parseAs: "string", bodyLimit: 8 * 1024 }, (_i, govde, bitti) => {
      try { bitti(null, Object.fromEntries(new URLSearchParams(String(govde)))); } catch (e) { bitti(e as Error, undefined); }
    });
    k.post(KART_DONUS_YOLU, { bodyLimit: 8 * 1024, config: { acik: true, csrfMuaf: true, dakikadaEnCok: 30 } }, async (istek, cevap) => {
      const govde = (istek.body ?? {}) as Record<string, unknown>;
      const sonuc = await servis.donus(govde.token, istek.ip, String(istek.id));
      // Yalnız iki sabit hedef: sorgudan gelen değer adrese yazılmaz (açık yönlendirme yok).
      const hedef = (istek.query as { kim?: unknown }).kim === "veli" ? "/cocuk-odemeler" : "/odemelerim";
      return cevap.code(303).header("location", `${hedef}?kart=${sonuc}`).send();
    });
  });
}

declare module "fastify" {
  interface FastifyInstance { kartOdemeAcik?: boolean }
}
