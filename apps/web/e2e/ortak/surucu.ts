import { expect, type Locator, type Page, type TestInfo } from "@playwright/test";
import { json, WEB_KOKU_ } from "../yardimci";

/**
 * Metinler iki yerleşimde aynı olduğundan senaryo tektir; fark yalnız burada: nereye dokunulur, form nerede açılır.
 * web: yan panel; mobil ve mobil-yatay: alt sayfa, adım kabuğu.
 */
export function surucu(page: Page, testInfo: TestInfo) {
  const mobil = testInfo.project.name !== "web";
  const dokun = (l: Locator) => (mobil ? l.tap() : l.click());
  return {
    mobil,
    dokun,
    /** Kurs ve branş formu: web yan panel, mobil adını taşıyan alt sayfa. */
    kursFormu: (baslik: string) => (mobil ? page.getByRole("dialog", { name: baslik }) : page.getByRole("complementary", { name: "Kurs ve branş formu" })),
    bransAc: async (ad: string) => {
      const kapsam = mobil ? page.getByRole("main") : page.getByRole("navigation", { name: "Branşlar" });
      await dokun(kapsam.getByRole("link", { name: new RegExp(ad) }));
      if (mobil) await expect(page.getByRole("heading", { name: ad, level: 1 })).toBeVisible();
      else await expect(page.getByRole("region", { name: ad })).toBeVisible();
    },
    bransIcerigi: (ad: string) => (mobil ? page.getByRole("main") : page.getByRole("region", { name: ad })),
    /** Kişi + branş: web tek form, mobil iki adım. Sonunda onay özeti açılır. */
    ogretmenDoldur: async (b: { ad: string; eposta: string; telefon: string; brans: string }) => {
      const form = mobil ? page.getByRole("dialog", { name: "Öğretmen ekle" }) : page.getByRole("complementary", { name: "Öğretmen formu" });
      await form.getByLabel("Ad soyad").fill(b.ad);
      await form.getByLabel("E-posta").fill(b.eposta);
      await form.getByLabel("Telefon").fill(b.telefon);
      if (mobil) await dokun(form.getByRole("button", { name: "İleri" }));
      await form.getByRole("checkbox", { name: new RegExp(b.brans) }).check();
      await dokun(form.getByRole("button", { name: mobil ? "Kaydet ve devam et" : "Devam et" }));
    },
    /** Tek seferlik bağlantı ekranının ana eylemi: web Kopyala, mobil Paylaş. */
    davetEylemi: mobil ? "Paylaş" : "Kopyala",
    /** Yerleşim gerçekten doğru mu: tablo ve yan panel yalnız webde. */
    yerlesimDogrula: async () => {
      await expect(page.locator(`[data-yerlesim="${mobil ? "mobile" : "web"}"]`).first()).toBeVisible();
    },
  };
}

export const KURS_IZINLERI = ["kurs.duzenle", "takvim.goruntule", "ogretmen.goruntule", "ogretmen.duzenle"];

const MAT = "11111111-1111-4111-8111-111111111111";

/** Ders uçlarının tarayıcıda taklidi. Sayfa isteği SPA'ya gider, yalnız fetch karşılanır. `reddet` yazmayı hataya çevirir. */
export async function sahteDersUclari(page: Page, reddet: (yol: string, g: Record<string, unknown>) => { status: number; govde: unknown } | null = () => null) {
  const branslar = [{ id: MAT, ad: "Matematik", aktif: true, surum: 1 }];
  const kurslar: Array<Record<string, unknown>> = [{ id: "c1", bransId: MAT, ad: "TYT Matematik", varsayilanTur: "grup", varsayilanSureDk: 60, varsayilanMin: 3, varsayilanMax: 8, aktif: true, surum: 1 }];
  const ogretmenler: Array<Record<string, unknown>> = [
    { id: "o1", kullaniciId: "u1", adSoyad: "Ayşe Hoca", durum: "aktif", hesapDurumu: "aktif", branslar: [{ id: MAT, ad: "Matematik" }], baglantiVar: true, surum: 2 },
    { id: "o2", kullaniciId: "u2", adSoyad: "Mert Can", durum: "aktif", hesapDurumu: "davet_bekliyor", branslar: [{ id: MAT, ad: "Matematik" }], baglantiVar: false, surum: 1 },
  ];
  const durum = { yazmalar: [] as Array<{ yol: string; yontem: string; g: Record<string, unknown> }>, dogrulandi: false };
  await page.route(`${WEB_KOKU_}/oturum/yeniden-dogrula`, (r) => {
    durum.dogrulandi = true;
    return r.fulfill({ status: 204 });
  });
  const isle = (kok: "branslar" | "kurslar" | "ogretmenler") => page.route(`${WEB_KOKU_}/${kok}**`, (r) => {
    const istek = r.request();
    if (istek.resourceType() !== "fetch") return r.fallback();
    const yol = new URL(istek.url()).pathname;
    if (istek.method() === "GET") {
      if (yol === "/branslar") return r.fulfill(json({ branslar }));
      if (yol === "/kurslar") return r.fulfill(json({ kurslar }));
      return r.fulfill(json({ ogretmenler }));
    }
    const g = istek.postDataJSON() as Record<string, unknown>;
    durum.yazmalar.push({ yol, yontem: istek.method(), g });
    const hata = reddet(yol, g);
    if (hata) return r.fulfill(json(hata.govde, hata.status));
    if (yol === "/branslar") {
      const b = { id: "22222222-2222-4222-8222-222222222222", ad: String(g.ad), aktif: true, surum: 1 };
      branslar.push(b);
      return r.fulfill(json({ brans: b }, 201));
    }
    if (yol === "/kurslar") {
      const k = { id: `c${kurslar.length + 1}`, surum: 1, aktif: true, ...g };
      kurslar.push(k);
      return r.fulfill(json({ kurs: k }, 201));
    }
    if (yol === "/ogretmenler") {
      if (!durum.dogrulandi) return r.fulfill(json({ kod: "YENIDEN_DOGRULAMA_GEREKLI", parametreler: {} }, 403));
      const o = { id: "o9", kullaniciId: "u9", adSoyad: g.adSoyad, durum: "aktif", hesapDurumu: "davet_bekliyor", branslar: [{ id: MAT, ad: "Matematik" }], baglantiVar: false, surum: 1 };
      ogretmenler.push(o);
      return r.fulfill(json({ ogretmen: o, davetBelirteci: SAHTE_BELIRTEC }, 201));
    }
    return r.fulfill(json({}));
  });
  await isle("branslar");
  await isle("kurslar");
  await isle("ogretmenler");
  return durum;
}

export const SAHTE_BELIRTEC = "e2e-sahte-ogretmen-daveti";
