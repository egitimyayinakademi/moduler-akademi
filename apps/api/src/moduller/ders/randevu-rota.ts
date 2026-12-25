import type { FastifyInstance } from "fastify";
import { islemBaglami } from "../../cekirdek/baglam";
import type { Sql } from "../../cekirdek/db/baglanti";
import type { Depolar } from "../../depolar";
import { RandevuServisi } from "./randevu-servis";

/**
 * G-10, G-12..G-15, G-23. Sözleşme: ekip/kararlar/13_faz1_randevu.md.
 * Yazma uçları `Idempotency-Key` ister (hak etkisi var, Faz 0 kalıbı): çift gönderim ilk yanıtı tekrarlar. İstisna ayrıca yeniden doğrulama ister (karar 04/21).
 * Öğrenci uçlarında öğrenci kimliği istekte yok: oturumdan gelir (L-15); sahiplik serviste, yabancı randevu 404.
 */
export function randevuRotalariKaydet(app: FastifyInstance, sql: Sql, depolar: Depolar): void {
  const randevu = new RandevuServisi(sql, depolar);
  const kendiOku = { config: { izin: "randevu.kendi.goruntule" } };
  const kendiOlustur = { config: { izin: "randevu.kendi.olustur", idempotent: true } };
  const kendiIptal = { config: { izin: "randevu.kendi.iptal", idempotent: true } };
  const planItirazi = { config: { izin: "randevu.kendi.iptal", idempotent: true } };
  const personelOku = { config: { izin: "randevu.goruntule" } };
  const personelYaz = { config: { izin: "randevu.duzenle", idempotent: true } };
  const istisna = { config: { izin: "randevu.istisna", yenidenDogrulama: true, idempotent: true } };

  // Öğrenci
  app.get("/ders-bul", kendiOku, async (istek) => randevu.dersBul(istek.query, islemBaglami(istek)));
  app.get<{ Params: { id: string } }>("/ders-bul/:id/haftalar", { config: { izin: "randevu.kendi.olustur" } }, async (istek) => randevu.haftalar(istek.params.id, islemBaglami(istek)));
  app.get("/randevularim", kendiOku, async (istek) => randevu.randevularim(istek.query, islemBaglami(istek)));
  app.post("/randevularim", kendiOlustur, async (istek, cevap) => cevap.status(201).send({ randevu: await randevu.kendiOlustur(istek.body, islemBaglami(istek)) }));
  app.post<{ Params: { id: string } }>("/randevularim/:id/iptal", kendiIptal, async (istek) => ({
    randevu: await randevu.kendiIptal(istek.params.id, istek.body, islemBaglami(istek)),
  }));

  // Bekleme listesi (0035): hak ve randevu etkisi yok, doğal olarak yinelenebilir.
  app.put<{ Params: { id: string } }>("/ders-bul/:id/bekleme", { config: { izin: "randevu.kendi.olustur" } }, async (istek) => randevu.bekle(istek.params.id, istek.body, islemBaglami(istek)));
  app.get<{ Params: { id: string } }>("/ders-oturumlari/:id/bekleyenler", personelOku, async (istek) => randevu.bekleyenler(istek.params.id, islemBaglami(istek)));

  // Ders bağlantısı (G-16): değer yanıtta olduğu için idempotency kaydına girmez; iz ve denetim yazdığı için POST.
  app.post<{ Params: { id: string } }>("/randevularim/:id/baglanti", kendiOku, async (istek) => randevu.baglanti(istek.params.id, islemBaglami(istek)));

  // Plan itirazı (G-07): hak etkisi var (telafi), anahtar zorunlu. Öğrenci kimliği oturumdan, sahiplik serviste.
  app.post<{ Params: { id: string } }>("/randevularim/:id/plan-itirazi", planItirazi, async (istek) => ({
    randevu: await randevu.planItirazi(istek.params.id, istek.body, islemBaglami(istek)),
  }));

  // Personel
  app.get("/randevular", personelOku, async (istek) => randevu.personelListele(istek.query, islemBaglami(istek)));
  app.post("/randevular", personelYaz, async (istek, cevap) => cevap.status(201).send({ randevu: await randevu.personelOlustur(istek.body, islemBaglami(istek)) }));
  app.post<{ Params: { id: string } }>("/randevular/:id/iptal", personelYaz, async (istek) => ({
    randevu: await randevu.personelIptal(istek.params.id, istek.body, islemBaglami(istek)),
  }));
  app.post<{ Params: { id: string } }>("/randevular/:id/istisna", istisna, async (istek) => ({
    randevu: await randevu.istisna(istek.params.id, istek.body, islemBaglami(istek)),
  }));
}
