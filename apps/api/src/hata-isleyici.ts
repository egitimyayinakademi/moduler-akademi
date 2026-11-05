import type { FastifyError, FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { ZodError } from "zod";
import { UygulamaHatasi, type HataGovdesi } from "@akademi/shared";

function yanit(cevap: FastifyReply, hata: UygulamaHatasi) {
  if (hata.kod === "COK_FAZLA_DENEME") cevap.header("Retry-After", String(hata.parametreler.retryAfter));
  return cevap.status(hata.httpDurumu).send(hata.govde());
}

/** Tüm hatalar `{kod, parametreler}` sözleşmesine çevrilir; iç ayrıntı sızmaz. */
export function hataIsleyiciKaydet(app: FastifyInstance): void {
  app.setErrorHandler((hata: FastifyError | Error, istek: FastifyRequest, cevap: FastifyReply) => {
    if (hata instanceof UygulamaHatasi) return yanit(cevap, hata);
    if (hata instanceof ZodError) {
      return yanit(cevap, new UygulamaHatasi("DOGRULAMA_HATASI", {
        alanlar: hata.issues.map((i) => i.path.join(".")),
      }));
    }
    const durum = (hata as FastifyError).statusCode;
    if (typeof durum === "number" && durum >= 400 && durum < 500) {
      return yanit(cevap, new UygulamaHatasi("DOGRULAMA_HATASI", {}));
    }
    istek.log.error({ err: hata }, "beklenmeyen hata");
    return yanit(cevap, new UygulamaHatasi("SUNUCU_HATASI", {}));
  });

  app.setNotFoundHandler((_istek, cevap) => {
    const govde: HataGovdesi = { kod: "BULUNAMADI", parametreler: {} };
    return cevap.status(404).send(govde);
  });
}
