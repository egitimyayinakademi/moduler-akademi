import type { FastifyInstance } from "fastify";
import { islemBaglami } from "../../cekirdek/baglam";
import type { Sql } from "../../cekirdek/db/baglanti";
import type { Depolar } from "../../depolar";
import { OgretmenDersServisi } from "./ogretmen-ders-servis";

/**
 * G-17..G-20. Sözleşme: ekip/kararlar/14_faz1_yoklama.md. Sahiplik serviste: öğretmen yalnız kendi dersini görür; yabancı ve olmayan kimlik aynı 404.
 * Yazma uçları `Idempotency-Key` ister (ders ve hak durumu etkisi). Yönetim tamamlaması `yoklama.duzenle` ile `/ders-oturumlari/:id/tamamla`.
 */
export function ogretmenDersRotalariKaydet(app: FastifyInstance, sql: Sql, depolar: Depolar): void {
  const ders = new OgretmenDersServisi(sql, depolar);
  const oku = { config: { izin: "oturum.kendi.goruntule" } };
  const tamamla = { config: { izin: "yoklama.kendi.gir", idempotent: true } };
  const yapamadiOnizle = { config: { izin: "oturum.kendi.yapamadi" } };
  const yapamadi = { config: { izin: "oturum.kendi.yapamadi", idempotent: true } };
  const personelTamamla = { config: { izin: "yoklama.duzenle", idempotent: true } };
  const yoklamaDuzelt = { config: { izin: "yoklama.duzenle", idempotent: true } };

  app.get("/ogretmen/dersler", oku, async (istek) => ders.program(istek.query, islemBaglami(istek)));
  app.get<{ Params: { id: string } }>("/ogretmen/dersler/:id", oku, async (istek) => ders.ayrinti(istek.params.id, islemBaglami(istek)));
  // Bağlantı değeri yanıtta, idempotency kaydına girmez; görüntüleme denetime yazıldığı için POST.
  app.post<{ Params: { id: string } }>("/ogretmen/dersler/:id/baglanti", oku, async (istek) => ders.baglanti(istek.params.id, islemBaglami(istek)));
  app.post<{ Params: { id: string } }>("/ogretmen/dersler/:id/tamamla", tamamla, async (istek) => ders.tamamla(istek.params.id, istek.body, islemBaglami(istek)));
  app.get<{ Params: { id: string } }>("/ogretmen/dersler/:id/yapamadim-onizleme", yapamadiOnizle, async (istek) =>
    ders.yapamadimOnizle(istek.params.id, islemBaglami(istek)),
  );
  app.post<{ Params: { id: string } }>("/ogretmen/dersler/:id/yapamadim", yapamadi, async (istek) => ders.yapamadim(istek.params.id, istek.body, islemBaglami(istek)));
  // G-21: süresi geçmiş eksik yoklamayı girer / tamamlanmış yoklamayı düzeltir. Hak defterine yazmaz; gerekçe zorunlu.
  app.post<{ Params: { id: string } }>("/ders-oturumlari/:id/yoklama-duzelt", yoklamaDuzelt, async (istek) => ders.yoklamaDuzelt(istek.params.id, istek.body, islemBaglami(istek)));
  app.post<{ Params: { id: string } }>("/ders-oturumlari/:id/tamamla", personelTamamla, async (istek) => ders.personelTamamla(istek.params.id, istek.body, islemBaglami(istek)));
}
