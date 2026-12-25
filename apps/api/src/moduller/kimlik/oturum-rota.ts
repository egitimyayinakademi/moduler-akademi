import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  davetKabulIstegiSemasi, girisIstegiSemasi, kodIstegiSemasi, parolaBaglantiIstegiSemasi, parolaDegistirIstegiSemasi, parolaKoduIstegiSemasi, parolaYenileIstegiSemasi,
  UygulamaHatasi, yenidenDogrulaIstegiSemasi, type ParolaYenilemeDurumu,
} from "@akademi/shared";
import { ISTEMCI_BASLIGI, oturumCereziSil, oturumCereziYaz } from "./cerez";
import type { IstekBaglami, OturumKimligi, OturumServisi } from "./oturum-servis";

function baglam(istek: FastifyRequest): IstekBaglami {
  const ua = istek.headers["user-agent"];
  return { ip: istek.ip, cihaz: ua ? ua.slice(0, 200) : null, istekId: String(istek.id), gunluk: istek.log };
}

export interface OturumRotaSecenekleri {
  /** Üretimde true. */
  guvenliCerez: boolean;
  webKokenleri: readonly string[];
  mobilKokenleri: readonly string[];
}

/** Sözleşme: ekip/kararlar/07_giris_oturum.md. */
export function oturumRotalariKaydet(app: FastifyInstance, servis: OturumServisi, sec: OturumRotaSecenekleri): void {
  const { guvenliCerez } = sec;
  const web = new Set(sec.webKokenleri);
  const mobilKoken = new Set(sec.mobilKokenleri);

  /** Kod doğrulama ve oturum açma; /oturum/kod ve (giriş kodu geçici kapalıyken) /oturum/giris ortak yolu. */
  async function oturumAc(istek: FastifyRequest, cevap: FastifyReply, girisBileti: string, kod: string) {
    const mobil = istek.headers[ISTEMCI_BASLIGI] === "mobil";
    // JS'in okuyabildiği belirteç tarayıcı kökenine verilmez. Yerel istemci Origin göndermez; Capacitor kökeni ayrı listede.
    // Reddedilen istek kod denemesi harcamaz. Her iki listede olan köken web sayılır.
    const koken = istek.headers.origin;
    if (mobil && koken !== undefined && (web.has(koken) || !mobilKoken.has(koken))) throw new UygulamaHatasi("KOKEN_REDDEDILDI", {});
    const s = await servis.kodDogrula(girisBileti, kod, mobil ? "mobil" : "web", baglam(istek));
    if (mobil) return { kullanici: s.kullanici, belirtec: s.belirtec };
    cevap.header("Set-Cookie", oturumCereziYaz(s.belirtec, s.maxAgeSn, guvenliCerez));
    return { kullanici: s.kullanici };
  }

  app.post("/oturum/giris", { config: { acik: true } }, async (istek, cevap) => {
    const { eposta, parola } = girisIstegiSemasi.parse(istek.body);
    const { girisBileti, kod } = await servis.giris(eposta, parola, baglam(istek));
    // Giriş kodu geçici kapalıysa (GIRIS_KODU_KAPALI=1) oturum burada açılır; kod istemciye çıkmaz.
    if (kod !== undefined) return { durum: "tamam", ...(await oturumAc(istek, cevap, girisBileti, kod)) };
    return { durum: "kod_gerekli", girisBileti };
  });

  app.post("/oturum/kod", { config: { acik: true } }, async (istek, cevap) => {
    const { girisBileti, kod } = kodIstegiSemasi.parse(istek.body);
    return oturumAc(istek, cevap, girisBileti, kod);
  });

  // Oturum açmaz: kullanıcı parolasıyla normal girişi yapar, SMS kodu da orada doğrulanır. Kimlik yok, çerez yok: başlık burada zorunlu.
  app.post("/oturum/davet-kabul", { config: { acik: true } }, async (istek, cevap) => {
    if (!String(istek.headers[ISTEMCI_BASLIGI] ?? "").trim()) throw new UygulamaHatasi("ISTEMCI_BASLIGI_GEREKLI", {});
    const { belirtec, parola } = davetKabulIstegiSemasi.parse(istek.body);
    await servis.davetKabul(belirtec, parola, baglam(istek));
    return cevap.status(204).send();
  });

  // Şifre yenileme (kararlar/16). Hiçbiri oturum açmaz; kişi yeni şifresiyle normal girişi yapar. Kimliksiz yazma: istemci başlığı zorunlu.
  const baslikZorunlu = (istek: FastifyRequest) => {
    if (!String(istek.headers[ISTEMCI_BASLIGI] ?? "").trim()) throw new UygulamaHatasi("ISTEMCI_BASLIGI_GEREKLI", {});
  };
  app.get("/oturum/parola-yenileme", { config: { acik: true } }, async (): Promise<ParolaYenilemeDurumu> => ({ kodAcik: servis.parolaKoduAcik }));
  app.post("/oturum/parola-kodu", { config: { acik: true } }, async (istek, cevap) => {
    baslikZorunlu(istek);
    const { eposta } = parolaKoduIstegiSemasi.parse(istek.body);
    const { bilet } = await servis.parolaKoduIste(eposta, baglam(istek));
    return cevap.status(202).send({ bilet });
  });
  app.post("/oturum/parola-yenile", { config: { acik: true } }, async (istek, cevap) => {
    baslikZorunlu(istek);
    const { bilet, kod, parola } = parolaYenileIstegiSemasi.parse(istek.body);
    await servis.parolaYenile(bilet, kod, parola, baglam(istek));
    return cevap.status(204).send();
  });
  app.post("/oturum/parola-baglantisi", { config: { acik: true } }, async (istek, cevap) => {
    baslikZorunlu(istek);
    const { belirtec, parola } = parolaBaglantiIstegiSemasi.parse(istek.body);
    await servis.parolaBaglantisiKullan(belirtec, parola, baglam(istek));
    return cevap.status(204).send();
  });
  app.post("/oturum/parola", { config: { oturumGerekli: true } }, async (istek, cevap) => {
    const { mevcutParola, yeniParola } = parolaDegistirIstegiSemasi.parse(istek.body);
    await servis.parolaDegistir(istek.kimlik as OturumKimligi, mevcutParola, yeniParola, baglam(istek));
    return cevap.status(204).send();
  });

  app.get("/oturum/ben", { config: { oturumGerekli: true } }, async (istek) => ({
    kullanici: (istek.kimlik as OturumKimligi).kullanici,
  }));

  // Profil ekranı: yalnız oturum sahibinin kendi iletişim bilgisi. Kimlik istekten değil oturumdan gelir; yazma yok (değişikliği akademi yapar).
  app.get("/oturum/profil", { config: { oturumGerekli: true } }, async (istek) => ({
    profil: await servis.profil(istek.kimlik as OturumKimligi),
  }));

  app.get("/oturum/oturumlar", { config: { oturumGerekli: true } }, async (istek) => ({ oturumlar: await servis.acikOturumlar(istek.kimlik as OturumKimligi) }));
  app.post("/oturum/oturumlar/digerlerini-kapat", { config: { oturumGerekli: true } }, async (istek) => ({
    kapatilan: await servis.digerOturumlariKapat(istek.kimlik as OturumKimligi, baglam(istek)),
  }));

  app.post("/oturum/cikis", { config: { oturumGerekli: true } }, async (istek, cevap) => {
    await servis.cikis(istek.kimlik as OturumKimligi, baglam(istek));
    cevap.header("Set-Cookie", oturumCereziSil(guvenliCerez));
    return cevap.status(204).send();
  });

  app.post("/oturum/yeniden-dogrula", { config: { oturumGerekli: true } }, async (istek, cevap) => {
    const { parola } = yenidenDogrulaIstegiSemasi.parse(istek.body);
    await servis.yenidenDogrula(istek.kimlik as OturumKimligi, parola, baglam(istek));
    return cevap.status(204).send();
  });
}
