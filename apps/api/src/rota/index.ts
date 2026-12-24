import type { FastifyInstance } from "fastify";
import { ICE_AKTARIM_BAYT_SINIRI } from "@akademi/shared";
import type { Sql } from "../db/baglanti";
import type { Depolar } from "../depo";
import { bildirimRotalariKaydet } from "./bildirim";
import { raporRotalariKaydet } from "./rapor";
import { cocukRotalariKaydet } from "./cocuk";
import { yasalMetinRotalariKaydet } from "./yasal-metin";
import { odevRotalariKaydet } from "./odev";
import { duyuruRotalariKaydet } from "./duyuru";
import { aranacaklarRotalariKaydet } from "./aranacaklar";
import { dersRotalariKaydet } from "./ders";
import { dersOturumuRotalariKaydet } from "./ders-oturumu";
import { isListesiRotalariKaydet } from "./is-listesi";
import { ogrenciRotalariKaydet } from "./ogrenci";
import { ogretmenDersRotalariKaydet } from "./ogretmen-ders";
import { iadeRotalariKaydet } from "./iade";
import { paketRotalariKaydet } from "./paket";
import { kartOdemeRotalariKaydet, type KartRotaSecenekleri } from "./kart-odeme";
import { randevuRotalariKaydet } from "./randevu";
import { AyarServisi, DenetimServisi, IceAktarimServisi, islemBaglami, ParolaBaglantisiServisi, PersonelServisi, type ParolaBaglantisiHedefi } from "../servis";

/**
 * Yönetim uçları. Düzen: rota (izin + HTTP) -> servis (iş kuralı, işlem sınırı) -> depo (SQL). Rotada iş mantığı yok.
 * Sözleşme: ekip/kararlar/08_ayar_denetim_csv.md, 09_personel_davet_sms.md.
 */
export function yonetimRotalariKaydet(app: FastifyInstance, sql: Sql, depolar: Depolar, kart: KartRotaSecenekleri = {}): void {
  const ayar = new AyarServisi(sql, depolar);
  const denetim = new DenetimServisi(depolar);
  const iceAktarim = new IceAktarimServisi(sql, depolar);
  const personel = new PersonelServisi(sql, depolar);

  app.get("/ayarlar", { config: { izin: "ayar.goruntule" } }, async () => ({ ayarlar: await ayar.listele() }));

  app.put<{ Params: { anahtar: string } }>(
    "/ayarlar/:anahtar",
    { config: { izin: "ayar.duzenle", yenidenDogrulama: true } },
    async (istek) => ({ ayar: await ayar.guncelle(istek.params.anahtar, istek.body, islemBaglami(istek)) }),
  );

  app.get("/denetim", { config: { izin: "denetim.oku" } }, async (istek) => denetim.listele(istek.query));
  app.get<{ Params: { id: string } }>(
    "/denetim/:id",
    { config: { izin: "denetim.oku" } },
    async (istek) => ({ kayit: await denetim.ayrinti(istek.params.id) }),
  );

  // Personel: PLAN 3'te yalnız Süper yönetici. Davet belirteci yanıtta bir kez döner: bu uçlar bilerek idempotent değil, belirteç kaydedilmesin.
  const personelYazma = { config: { izin: "personel.duzenle", yenidenDogrulama: true } };
  app.get("/personel", { config: { izin: "personel.goruntule" } }, async () => ({ personel: await personel.listele() }));
  app.post("/personel", personelYazma, async (istek, cevap) => {
    const sonuc = await personel.ekle(istek.body, islemBaglami(istek));
    return cevap.status(201).send(sonuc);
  });
  app.put<{ Params: { id: string } }>("/personel/:id/roller", personelYazma, async (istek) => ({
    personel: await personel.rolleriDegistir(istek.params.id, istek.body, islemBaglami(istek)),
  }));
  app.post<{ Params: { id: string } }>("/personel/:id/pasiflestir", personelYazma, async (istek) => ({
    personel: await personel.pasiflestir(istek.params.id, istek.body, islemBaglami(istek)),
  }));
  app.post<{ Params: { id: string } }>("/personel/:id/iletisim", personelYazma, async (istek) => ({
    personel: await personel.iletisimDuzelt(istek.params.id, istek.body, islemBaglami(istek)),
  }));
  app.post<{ Params: { id: string } }>("/personel/:id/aktiflestir", personelYazma, async (istek) => ({
    personel: await personel.aktiflestir(istek.params.id, istek.body, islemBaglami(istek)),
  }));
  app.post<{ Params: { id: string } }>("/personel/:id/davet", personelYazma, async (istek) =>
    personel.davetYenile(istek.params.id, istek.body, islemBaglami(istek)),
  );

  // Şifre yenileme bağlantısı (kararlar/16). Belirteç yanıtta bir kez döner: bilerek idempotent değil.
  const parolaBaglantisi = new ParolaBaglantisiServisi(sql, depolar);
  const parolaBaglantisiYaz = { config: { izin: "hesap.parola_baglantisi", yenidenDogrulama: true } };
  const hedefler: [string, ParolaBaglantisiHedefi][] = [["/ogrenciler", "ogrenci"], ["/ogretmenler", "ogretmen"], ["/veliler", "veli"]];
  for (const [kok, tur] of hedefler) {
    app.post<{ Params: { id: string } }>(`${kok}/:id/parola-baglantisi`, parolaBaglantisiYaz, async (istek, cevap) =>
      cevap.status(201).send(await parolaBaglantisi.uret(tur, istek.params.id, istek.body, islemBaglami(istek))));
  }

  dersRotalariKaydet(app, sql, depolar);
  ogrenciRotalariKaydet(app, sql, depolar);
  dersOturumuRotalariKaydet(app, sql, depolar);
  randevuRotalariKaydet(app, sql, depolar);
  ogretmenDersRotalariKaydet(app, sql, depolar);
  isListesiRotalariKaydet(app, sql, depolar);
  paketRotalariKaydet(app, sql, depolar);
  kartOdemeRotalariKaydet(app, sql, depolar, kart);
  iadeRotalariKaydet(app, sql, depolar);
  bildirimRotalariKaydet(app, sql, depolar);
  raporRotalariKaydet(app, sql, depolar);
  cocukRotalariKaydet(app, sql, depolar);
  yasalMetinRotalariKaydet(app, sql, depolar);
  odevRotalariKaydet(app, sql, depolar);
  duyuruRotalariKaydet(app, sql, depolar);
  aranacaklarRotalariKaydet(app, sql, depolar);

  // text/plain Fastify'da yerleşik; text/csv yalnız bu uç için anlamlı, metin olarak ayrıştırılır.
  app.addContentTypeParser("text/csv", { parseAs: "string" }, (_istek, govde, bitti) => { bitti(null, govde); });
  app.post(
    "/ice-aktarim/ogrenci/on-izleme",
    { bodyLimit: ICE_AKTARIM_BAYT_SINIRI, config: { izin: "ogrenci.duzenle" } },
    async (istek) => iceAktarim.ogrenciOnIzleme(istek.body, islemBaglami(istek), (istek.query as { uygulama?: string }).uygulama === "1"),
  );
  // Dilim 6: gerçek aktarım. Hassas işlem (yeniden doğrulama); yetki DB'de de zorlanır (ogrenci.duzenle + finans.duzenle).
  const aktarimYaz = { bodyLimit: ICE_AKTARIM_BAYT_SINIRI, config: { izin: "ogrenci.duzenle", yenidenDogrulama: true } };
  app.post("/ice-aktarim/ogrenci/uygula", aktarimYaz, async (istek, cevap) => cevap.status(201).send(await iceAktarim.ogrenciUygula(istek.body, islemBaglami(istek))));
  app.post<{ Params: { id: string } }>(
    "/ice-aktarim/:id/iptal",
    { config: { izin: "ogrenci.duzenle", yenidenDogrulama: true } },
    async (istek) => iceAktarim.iptalEt(istek.params.id, islemBaglami(istek)),
  );
  app.get("/ice-aktarim/gecmis", { config: { izin: "ogrenci.duzenle" } }, async () => ({ aktarimlar: await iceAktarim.gecmis() }));
}
