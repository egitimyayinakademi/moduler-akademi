import { expect, test } from "@playwright/test";
import { davetIziYok, gorsel, sahteDavetKabul, sahteDenetimUclari, sahteOturum, sahtePersonelUclari, SAHTE_DAVET, sifreDomdaYok, tasmaYok, WEB_KOKU_ } from "../yardimci";

const IZINLER = ["personel.goruntule", "personel.duzenle", "ayar.goruntule", "denetim.oku"];
const SIFRE = "e2e-sahte-yeni-sifre";

/** WEB arayüz akışları, uçlar tarayıcıda taklit (API sözleşmesini değil arayüzü sınar). */
test.describe("web: Personel (sahte uçlar)", () => {
  test("tablo + yan panel; ekleme, onay, güvenlik onayı, tekrar; bağlantı tek sefer; yerleşim değişince kaybolmaz", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: WEB_KOKU_ });
    await sahteOturum(page, IZINLER);
    const uclar = await sahtePersonelUclari(page);
    await page.goto("/personel");

    await expect(page.getByRole("table")).toContainText("Süper yönetici");
    await expect(page.getByRole("table")).not.toContainText("super_yonetici");
    await expect(page.getByRole("link", { name: "Personel" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Ayarlar" })).toBeVisible();
    await tasmaYok(page);
    await gorsel(page, "web-personel");

    await page.getByRole("button", { name: "Personel ekle" }).click();
    const panel = page.getByRole("complementary", { name: "Personel ayrıntısı" });
    await panel.getByLabel("Ad soyad").fill("Ayşe Can");
    await panel.getByLabel("E-posta").fill("ayse@ornek.test");
    await panel.getByLabel("Telefon").fill("05559998877");
    await panel.getByRole("checkbox", { name: /Finans/ }).check();
    await gorsel(page, "web-personel-ekle");
    await panel.getByRole("button", { name: "Devam et" }).click();

    const onay = page.getByRole("dialog", { name: "Personeli ekle" });
    await expect(onay).toContainText("Kişi bilgisi yazmayın.");
    await onay.getByLabel("Gerekçe").fill("Yeni işe başladı");
    await onay.getByRole("button", { name: "Personeli ekle" }).click();
    const guvenlik = page.getByRole("dialog", { name: "Güvenlik onayı" });
    await guvenlik.getByLabel("Şifre").fill("e2e-sahte-sifre");
    await sifreDomdaYok(page, guvenlik.getByLabel("Şifre"), "e2e-sahte-sifre");
    await guvenlik.getByRole("button", { name: "Onayla ve devam et" }).click();

    const davet = page.getByRole("dialog", { name: "Davet bağlantısı" });
    await expect(davet).toContainText(`/davet#${SAHTE_DAVET}`);
    await expect(davet).toContainText("Kişisel kanaldan iletin.");
    await gorsel(page, "web-personel-davet");
    expect(uclar.dogrulamalar).toBe(1);
    expect(uclar.yazmalar).toHaveLength(2);
    await davetIziYok(page, SAHTE_DAVET);

    await davet.getByRole("button", { name: "Kopyala" }).click();
    await expect(davet).toContainText("Bağlantı kopyalandı.");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`${WEB_KOKU_}/davet#${SAHTE_DAVET}`);

    // Escape kapatmaz; telefon yan çevrilir gibi yerleşim değişince bağlantı kaybolmaz.
    await page.keyboard.press("Escape");
    await expect(davet).toBeVisible();
    await page.setViewportSize({ width: 600, height: 800 });
    await expect(page.locator('[data-yerlesim="mobile"]').first()).toBeVisible();
    await expect(davet).toContainText(`/davet#${SAHTE_DAVET}`);
    await page.setViewportSize({ width: 1280, height: 800 });

    await davet.getByRole("button", { name: "Kapat" }).click();
    await expect(davet).toHaveCount(0);
    expect(await page.content()).not.toContain(SAHTE_DAVET);
    await expect(page.getByRole("status")).toContainText("Ayşe Can eklendi.");
    await expect(page.getByRole("table")).toContainText("Ayşe Can");
    await davetIziYok(page, SAHTE_DAVET);
  });

  test("rol değiştirme, pasifleştirme; kendi satırında kapalı ve açıklamalı", async ({ page }) => {
    await sahteOturum(page, IZINLER);
    const uclar = await sahtePersonelUclari(page);
    uclar.dogrulandi = true;
    await page.goto("/personel");
    const panel = page.getByRole("complementary", { name: "Personel ayrıntısı" });

    await page.getByRole("button", { name: "Sahte Yönetici (siz)" }).click();
    await expect(panel.getByRole("button", { name: "Rolleri değiştir" })).toBeDisabled();
    await expect(panel.getByRole("button", { name: "Pasifleştir" })).toBeDisabled();
    await expect(panel).toContainText("Kendi rolünüzü değiştiremez");
    await gorsel(page, "web-personel-kendi");

    await page.getByRole("button", { name: "Elif Kaya" }).click();
    await panel.getByRole("button", { name: "Rolleri değiştir" }).click();
    await panel.getByRole("checkbox", { name: /Destek/ }).check();
    await gorsel(page, "web-personel-roller");
    await panel.getByRole("button", { name: "Devam et" }).click();
    const onay = page.getByRole("dialog", { name: "Rolleri değiştir" });
    await expect(onay).toContainText("Finans → Finans, Destek");
    await onay.getByLabel("Gerekçe").fill("Görev değişti");
    await onay.getByRole("button", { name: "Rolleri kaydet" }).click();
    await expect(page.getByRole("status")).toContainText("roller güncellendi");
    expect(uclar.yazmalar[0]).toEqual({ yontem: "PUT", yol: "/personel/p2/roller", govde: { roller: ["finans", "destek"], surum: 3, gerekce: "Görev değişti" } });

    await panel.getByRole("button", { name: "Pasifleştir" }).click();
    await page.getByRole("dialog").getByLabel("Gerekçe").fill("Ayrıldı");
    await page.getByRole("dialog").getByRole("button", { name: "Pasifleştir" }).click();
    await expect(panel.getByRole("button", { name: "Aktifleştir" })).toBeVisible();
  });

  test("sayfa yenilemesi JSON değil ekran döner (/personel SPA yolu); izinsiz erişemez", async ({ page }) => {
    await sahteOturum(page, IZINLER);
    await sahtePersonelUclari(page);
    await page.goto("/personel");
    await expect(page.getByRole("heading", { name: "Personel", exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading", { name: "Personel", exact: true })).toBeVisible();
  });

  test("izinsiz yönetici: menüde yok, adres erişim yok der", async ({ page }) => {
    await sahteOturum(page, ["ayar.goruntule"]);
    await page.goto("/personel");
    await expect(page.getByRole("alert")).toContainText("erişim izniniz yok");
    await expect(page.getByRole("link", { name: "Personel" })).toHaveCount(0);
  });
});

test.describe("web: Denetim ayrıntısı (sahte uçlar)", () => {
  test("gerekçe listede yok, yan panelde GET /denetim/:id ile gelir", async ({ page }) => {
    await sahteOturum(page, ["denetim.oku"]);
    await sahteDenetimUclari(page);
    await page.route(`${WEB_KOKU_}/denetim/1`, (r) =>
      r.request().resourceType() === "fetch"
        ? r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ kayit: { id: "1", zaman: "2026-11-06T01:15:00.000Z", eylem: "ayar.guncellendi", aktorAd: "Deniz Yılmaz", nesneTur: "ayar", nesneId: "iptal.ucretsiz_sure_saat", ozet: "6 -> 12", gerekce: "Dönem kuralı" } }) })
        : r.fallback(),
    );
    await page.goto("/denetim");
    const tablo = page.getByRole("table");
    await expect(tablo).toContainText("Ayar değiştirildi");
    await expect(page.locator("body")).not.toContainText("Dönem kuralı");
    await tablo.getByRole("button").first().click();
    const panel = page.getByRole("complementary", { name: "Kayıt ayrıntısı" });
    await expect(panel).toContainText("Dönem kuralı");
    await expect(tablo).not.toContainText("Dönem kuralı");
    await gorsel(page, "web-denetim-ayrinti");
    await tasmaYok(page);
  });
});

test.describe("web: Davet (sahte uçlar)", () => {
  test("adres çubuğu hemen temizlenir, şifre DOM'da yok, başarıda girişe döner", async ({ page }) => {
    const govdeler = await sahteDavetKabul(page);
    await page.goto(`/davet#${SAHTE_DAVET}`);
    await expect(page.getByRole("heading", { name: "Şifrenizi belirleyin" })).toBeVisible();
    await expect(page.locator('[data-yerlesim="web"]')).toBeVisible();
    await expect(page.getByRole("navigation")).toHaveCount(0);
    expect(new URL(page.url()).hash).toBe("");
    await davetIziYok(page, SAHTE_DAVET);
    await gorsel(page, "web-davet");

    await page.getByLabel("Yeni şifre", { exact: true }).fill(SIFRE);
    await page.getByLabel("Yeni şifre (tekrar)").fill(SIFRE);
    await sifreDomdaYok(page, page.getByLabel("Yeni şifre", { exact: true }), SIFRE);
    await page.getByRole("button", { name: "Şifreyi kaydet" }).click();

    await expect(page.getByRole("heading", { name: "Giriş yap" })).toBeVisible();
    await expect(page.getByRole("status")).toContainText("Şifreniz oluşturuldu");
    expect(new URL(page.url()).pathname).toBe("/giris");
    expect(govdeler).toEqual([{ belirtec: SAHTE_DAVET, parola: SIFRE }]);
    await davetIziYok(page, SAHTE_DAVET);
    await gorsel(page, "web-davet-basari");
  });

  test("DAVET_GECERSIZ: neden belli etmeyen metin, form kalkar; yenileyince aynı", async ({ page }) => {
    await sahteDavetKabul(page, { status: 401, govde: { kod: "DAVET_GECERSIZ", parametreler: {} } });
    await page.goto(`/davet#${SAHTE_DAVET}`);
    await page.getByLabel("Yeni şifre", { exact: true }).fill(SIFRE);
    await page.getByLabel("Yeni şifre (tekrar)").fill(SIFRE);
    await page.getByRole("button", { name: "Şifreyi kaydet" }).click();
    await expect(page.getByRole("alert")).toContainText("Bu davet bağlantısı kullanılamıyor");
    await expect(page.getByLabel("Yeni şifre", { exact: true })).toHaveCount(0);
    await gorsel(page, "web-davet-gecersiz");
    await page.reload();
    await expect(page.getByRole("alert")).toContainText("Bu davet bağlantısı kullanılamıyor");
  });
});
