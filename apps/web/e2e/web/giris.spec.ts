import { expect, test } from "@playwright/test";
import { girisYap, OGRENCI, parola, sifreDomdaYok, YONETICI } from "../yardimci";

/** WEB akışı, gerçek API + akademi_test. */
test.describe("web: giriş ve oturum", () => {
  test("oturumsuz korumalı adres girişe düşer, kabuk görünmez; adres korunur", async ({ page }) => {
    await page.goto("/randevularim");
    await expect(page.getByRole("heading", { name: "Giriş yap" })).toBeVisible();
    await expect(page.locator('[data-yerlesim="web"]')).toBeVisible();
    await expect(page.getByRole("navigation")).toHaveCount(0);
    expect(new URL(page.url()).pathname).toBe("/randevularim");
  });

  test("yanlış şifre: hesabı ele vermeyen metin, şifre silinir, e-posta kalır", async ({ page }) => {
    await page.goto("/");
    await page.getByLabel("E-posta").fill(OGRENCI);
    await page.getByLabel("Şifre", { exact: true }).fill("yanlis-sifre-e2e");
    await sifreDomdaYok(page, page.getByLabel("Şifre", { exact: true }), "yanlis-sifre-e2e");
    await page.getByRole("button", { name: "Devam et" }).click();
    await expect(page.getByRole("alert")).toContainText("E-posta veya şifre eşleşmedi");
    await expect(page.getByLabel("Şifre", { exact: true })).toHaveValue("");
    await expect(page.getByLabel("E-posta")).toHaveValue(OGRENCI);
    await expect(page.getByRole("heading", { name: "Kodu girin" })).toHaveCount(0);
  });

  test("yanlış kod reddedilir, kod adımında kalınır, kabuk açılmaz", async ({ page }) => {
    await page.goto("/");
    await page.getByLabel("E-posta").fill(OGRENCI);
    await page.getByLabel("Şifre", { exact: true }).fill(parola());
    await page.getByRole("button", { name: "Devam et" }).click();
    await page.getByLabel("Doğrulama kodu").fill("000000");
    await page.getByRole("button", { name: "Giriş yap" }).click();
    await expect(page.getByRole("alert")).toContainText("Kod doğrulanamadı");
    await expect(page.getByRole("navigation")).toHaveCount(0);
  });

  test("iki adımlı giriş: sol menü gelir, yenilemede oturum sürer, çıkış oturumu kapatır", async ({ page }) => {
    await page.goto("/");
    await girisYap(page, OGRENCI);
    const menu = page.getByRole("navigation", { name: "Ana menü" });
    await expect(menu).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Alt gezinme" })).toHaveCount(0);

    await page.reload();
    await expect(menu).toBeVisible();

    await page.getByRole("button", { name: "Çıkış yap" }).click();
    await expect(page.getByRole("heading", { name: "Giriş yap" })).toBeVisible();
    await expect(page).toHaveURL(/\/$/);

    await page.goto("/randevularim");
    await expect(page.getByRole("heading", { name: "Giriş yap" })).toBeVisible();
    await expect(page.getByRole("navigation")).toHaveCount(0);
  });

  test("Süper yönetici: Yönetim başlığında Personel, Ayarlar ve Denetim Kaydı ayrı sekmeler (kararlar 10, 12, 20)", async ({ page }) => {
    await page.goto("/");
    await girisYap(page, YONETICI);
    const menu = page.getByRole("navigation", { name: "Ana menü" });
    await menu.getByRole("link", { name: "Yönetim" }).click();
    const sekmeler = page.getByRole("navigation", { name: "Yönetim bölümü" });
    for (const ad of ["Ayarlar", "Personel", "Denetim Kaydı"]) await expect(sekmeler.getByRole("link", { name: ad })).toBeVisible();
    await page.getByRole("button", { name: "Çıkış yap" }).click();
    await expect(page.getByRole("heading", { name: "Giriş yap" })).toBeVisible();
  });
});

test.describe("web: vekil ve SPA yolları", () => {
  test("/ayarlar sayfa isteği HTML, fetch isteği API'ye gider; yenileme JSON göstermez", async ({ page, request }) => {
    const sayfa = await request.get("/ayarlar", { headers: { Accept: "text/html" } });
    expect(sayfa.headers()["content-type"]).toContain("text/html");
    expect(await sayfa.text()).toContain('id="root"');

    const api = await request.get("/ayarlar", { headers: { Accept: "application/json" } });
    expect(api.status()).toBe(401);
    expect(api.headers()["content-type"]).toContain("application/json");

    for (const yol of ["/ayarlar", "/denetim", "/ice-aktarim"]) {
      await page.goto(yol);
      await expect(page.getByRole("heading", { name: "Giriş yap" })).toBeVisible();
    }
  });
});
