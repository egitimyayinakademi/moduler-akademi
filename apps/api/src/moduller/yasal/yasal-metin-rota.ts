import type { FastifyInstance } from "fastify";
import { islemBaglami } from "../../cekirdek/baglam";
import type { Sql } from "../../cekirdek/db/baglanti";
import type { Depolar } from "../../depolar";
import { DersKaydiServisi } from "./ders-kaydi-servis";
import { YasalMetinServisi } from "./yasal-metin-servis";

/** Yasal metinler ve ders kaydı (0033; ekip/kararlar/17_veli_kvkk_kayit.md). Aydınlatma metni girişsiz okunur; metin değiştirmek hassas işlemdir. */
export function yasalMetinRotalariKaydet(app: FastifyInstance, sql: Sql, depolar: Depolar): void {
  const yasal = new YasalMetinServisi(sql, depolar);
  const kendi = { config: { oturumGerekli: true } };
  app.get("/yasal-metinler/aydinlatma", { config: { acik: true } }, async () => yasal.aydinlatma());
  app.get("/yasal-metinler/yonetim", { config: { izin: "ayar.goruntule" } }, async (istek) => yasal.yonetim(islemBaglami(istek)));
  app.put<{ Params: { tur: string } }>("/yasal-metinler/yonetim/:tur", { config: { izin: "ayar.duzenle", yenidenDogrulama: true } }, async (istek) => ({
    metin: await yasal.yaz(istek.params.tur, istek.body, islemBaglami(istek)),
  }));
  // Aydınlatma yalnız öğrenci ve veliye giriş sonrası gösterilir (veri sahibi olarak kayıt olanlar); öğretmen ve yönetim sayfadan okur.
  app.get("/yasal-metinler/durumum", kendi, async (istek) => yasal.durumum(islemBaglami(istek), !!istek.kimlik?.turler.some((t) => t === "ogrenci" || t === "veli")));
  app.post("/yasal-metinler/okudum", kendi, async (istek) => yasal.okudum(istek.body, islemBaglami(istek)));
  app.post("/yasal-metinler/kayit-izni", kendi, async (istek) => yasal.kayitIzni(istek.body, islemBaglami(istek)));

  const kayit = new DersKaydiServisi(sql, depolar);
  type Id = { Params: { id: string } };
  // Öğretmen kendi dersinde (sahiplik DB'de), yönetim takvim yetkisiyle. Yazma doğal olarak yinelenebilir: aynı bağlantı aynı sonucu verir.
  for (const [kok, oku, yaz] of [["/ogretmen/dersler", "oturum.kendi.goruntule", "oturum.kendi.goruntule"], ["/ders-oturumlari", "takvim.goruntule", "takvim.duzenle"]] as const) {
    app.get<Id>(`${kok}/:id/kayit`, { config: { izin: oku } }, async (istek) => kayit.durum(istek.params.id, islemBaglami(istek)));
    app.put<Id>(`${kok}/:id/kayit`, { config: { izin: yaz } }, async (istek) => kayit.yaz(istek.params.id, istek.body, islemBaglami(istek)));
    app.post<Id>(`${kok}/:id/kayit/kaldir`, { config: { izin: yaz } }, async (istek) => kayit.kaldir(istek.params.id, islemBaglami(istek)));
  }
  // İzleme bağlantısı yalnız istenince verilir ve denetime yazılır: POST.
  app.post<Id>("/randevularim/:id/kayit", { config: { izin: "randevu.kendi.goruntule" } }, async (istek) => kayit.izle(istek.params.id, islemBaglami(istek)));
  app.post<{ Params: { id: string; randevuId: string } }>("/cocuklarim/:id/dersler/:randevuId/kayit", { config: { izin: "cocuk.randevu.goruntule" } }, async (istek) =>
    kayit.izle(istek.params.randevuId, islemBaglami(istek), istek.params.id));
}
