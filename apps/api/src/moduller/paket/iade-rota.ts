import type { FastifyInstance } from "fastify";
import { islemBaglami } from "../../cekirdek/baglam";
import type { Sql } from "../../cekirdek/db/baglanti";
import type { Depolar } from "../../depolar";
import { IadeServisi } from "./iade-servis";

/**
 * Faz 2 dilim 4: para iadesi ve hak düzeltme (iki kişi onayı). Rota (izin + HTTP) -> servis -> depo -> DEFINER işlev. Sözleşme: ekip/faz2/03_iade_duzeltme.md.
 * Personel talep/onay/ret/tamamlama ve düzeltme uçları yeniden doğrulama ister (PLAN 3: hassas işlem). Hepsi idempotent: aynı anahtar aynı yanıtı döner.
 * Öğrenci uçları kendi paketi ve kendi talebi içindir (sahiplik serviste + DB işlevinde). Okuma uçları RLS altındadır.
 */
export function iadeRotalariKaydet(app: FastifyInstance, sql: Sql, depolar: Depolar): void {
  const iade = new IadeServisi(sql, depolar);
  const hassas = (izin: string) => ({ config: { izin, idempotent: true, yenidenDogrulama: true } });
  const idempotent = (izin: string) => ({ config: { izin, idempotent: true } });

  // Personel: iade
  app.get("/iadeler/onizleme", { config: { izin: "iade.talep" } }, async (istek) => ({ onizleme: await iade.onizle(istek.query, islemBaglami(istek)) }));
  app.get("/iadeler", { config: { izin: "finans.goruntule" } }, async (istek) => ({ iadeler: await iade.listele(istek.query, islemBaglami(istek)) }));
  app.post("/iadeler", hassas("iade.talep"), async (istek, cevap) => cevap.status(201).send({ iade: await iade.talepEt(istek.body, islemBaglami(istek)) }));
  app.post<{ Params: { id: string } }>("/iadeler/:id/onayla", hassas("iade.onayla"), async (istek) => ({ iade: await iade.onayla(istek.params.id, istek.body, islemBaglami(istek)) }));
  app.post<{ Params: { id: string } }>("/iadeler/:id/reddet", hassas("iade.onayla"), async (istek) => ({ iade: await iade.reddet(istek.params.id, istek.body, islemBaglami(istek)) }));
  app.post<{ Params: { id: string } }>("/iadeler/:id/iptal", idempotent("iade.talep"), async (istek) => ({ iade: await iade.iptal(istek.params.id, istek.body, islemBaglami(istek)) }));
  app.post<{ Params: { id: string } }>("/iadeler/:id/tamamla", hassas("finans.duzenle"), async (istek) => ({ iade: await iade.tamamla(istek.params.id, istek.body, islemBaglami(istek)) }));

  // Öğrenci: Paketlerim ve kendi iade talebi (karar 15)
  app.get("/paketlerim", { config: { izin: "hak.kendi.goruntule" } }, async (istek) => ({ paketler: await iade.ogrenciPaketleri(islemBaglami(istek)) }));
  app.get<{ Params: { id: string } }>("/paketlerim/:id/iade-onizleme", { config: { izin: "iade.kendi.talep" } }, async (istek) => ({
    onizleme: await iade.ogrenciOnizle(istek.params.id, istek.query, islemBaglami(istek)),
  }));
  app.post<{ Params: { id: string } }>("/paketlerim/:id/iade-talebi", idempotent("iade.kendi.talep"), async (istek, cevap) =>
    cevap.status(201).send({ iade: await iade.ogrenciTalepEt(istek.params.id, istek.body, islemBaglami(istek)) }),
  );
  app.get("/iade-taleplerim", { config: { izin: "iade.kendi.talep" } }, async (istek) => ({ iadeler: await iade.ogrenciTalepleri(islemBaglami(istek)) }));
  app.post<{ Params: { id: string } }>("/iade-taleplerim/:id/iptal", idempotent("iade.kendi.talep"), async (istek) => ({
    iade: await iade.ogrenciIptal(istek.params.id, istek.body, islemBaglami(istek)),
  }));

  // Hak düzeltme: yalnız adet, para etkisi yok, iki kişi (PLAN 3: Süper, Yönetici)
  app.get("/hak-duzeltmeleri", { config: { izin: "hak.duzelt" } }, async (istek) => ({ duzeltmeler: await iade.duzeltmeListele(istek.query, islemBaglami(istek)) }));
  app.post("/hak-duzeltmeleri", hassas("hak.duzelt"), async (istek, cevap) => cevap.status(201).send({ duzeltme: await iade.duzeltmeEt(istek.body, islemBaglami(istek)) }));
  app.post<{ Params: { id: string } }>("/hak-duzeltmeleri/:id/onayla", hassas("hak.duzelt.onayla"), async (istek) => ({
    duzeltme: await iade.duzeltmeOnayla(istek.params.id, istek.body, islemBaglami(istek)),
  }));
  app.post<{ Params: { id: string } }>("/hak-duzeltmeleri/:id/reddet", hassas("hak.duzelt.onayla"), async (istek) => ({
    duzeltme: await iade.duzeltmeReddet(istek.params.id, istek.body, islemBaglami(istek)),
  }));
  app.post<{ Params: { id: string } }>("/hak-duzeltmeleri/:id/iptal", idempotent("hak.duzelt"), async (istek) => ({
    duzeltme: await iade.duzeltmeIptal(istek.params.id, istek.body, islemBaglami(istek)),
  }));
}
