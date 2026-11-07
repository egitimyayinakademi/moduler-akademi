import type { FastifyError, FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { ZodError } from "zod";
import { UygulamaHatasi, type HataGovdesi } from "@akademi/shared";
import { gunlukHatasi, mesgulHatasiMi, pgHataCevir } from "./db/pg-hata";

function yanit(cevap: FastifyReply, hata: UygulamaHatasi) {
  if ((hata.httpDurumu === 429 || hata.httpDurumu === 503) && hata.parametreler.retryAfter !== undefined) cevap.header("Retry-After", String(hata.parametreler.retryAfter));
  return cevap.status(hata.httpDurumu).send(hata.govde());
}

/** Tüm hatalar `{kod, parametreler}` sözleşmesine çevrilir; iç ayrıntı sızmaz. */
export function hataIsleyiciKaydet(app: FastifyInstance): void {
  app.setErrorHandler((hata: FastifyError | Error, istek: FastifyRequest, cevap: FastifyReply) => {
    if (hata instanceof UygulamaHatasi) {
      if (hata.kod === "SUNUCU_MESGUL") istek.log.warn(gunlukHatasi(hata.cause), "sunucu mesgul");
      return yanit(cevap, hata);
    }
    // aktorIslemi dışındaki eski yollar: kilit zaman aşımı ve kilitlenme 500 değil, yeniden denenebilir 503.
    if (mesgulHatasiMi(hata)) {
      istek.log.warn(gunlukHatasi(hata), "sunucu mesgul");
      return yanit(cevap, pgHataCevir(hata) as UygulamaHatasi);
    }
    if (hata instanceof ZodError) {
      return yanit(cevap, new UygulamaHatasi("DOGRULAMA_HATASI", {
        alanlar: hata.issues.map((i) => i.path.join(".")),
      }));
    }
    const durum = (hata as FastifyError).statusCode;
    if (typeof durum === "number" && durum >= 400 && durum < 500) {
      return yanit(cevap, new UygulamaHatasi("DOGRULAMA_HATASI", durum === 413 ? { kural: "GOVDE_COK_BUYUK" } : {}));
    }
    // PostgreSQL hatasının DETAIL, ileti ve parametreleri kişi verisi taşır (23P01 öğrenci kimliği): yalnız kod ve kısıt yazılır.
    istek.log.error(gunlukHatasi(hata), "beklenmeyen hata");
    return yanit(cevap, new UygulamaHatasi("SUNUCU_HATASI", {}));
  });

  app.setNotFoundHandler((_istek, cevap) => {
    const govde: HataGovdesi = { kod: "BULUNAMADI", parametreler: {} };
    return cevap.status(404).send(govde);
  });
}
