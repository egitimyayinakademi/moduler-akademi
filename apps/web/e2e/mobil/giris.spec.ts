import { expect, test } from "@playwright/test";
import { girisYap, OGRENCI, sifreDomdaYok, YONETICI } from "../yardimci";

/** MOBİL akışı (375 px, dokunmatik), gerçek API + akademi_test. Web senaryosunun kopyası değil, kendi akışı. */
test.describe("mobil: giriş ve oturum", () => {
  test("oturumsuz adres tam ekran girişe düşer; ana düğme başparmak bölgesinde, alanlar 16 px", async ({ page }) => {
    await page.goto("/randevularim");
    await expect(page.locator('[data-yerlesim="mobile"]')).toBeVisible();
    await expect(page.getByRole("heading", { name: "Giriş yap" })).toBeVisible();
    await expect(page.getByRole("navigation")).toHaveCount(0);

    const eposta = page.getByLabel("E-posta");
    expect(await eposta.evaluate((el) => getComputedStyle(el).fontSize)).toBe("16px");
    const dugme = await page.getByRole("button", { name: "Devam et" }).boundingBox();
    expect(dugme!.height).toBeGreaterThanOrEqual(44);
    expect(dugme!.y).toBeGreaterThan(812 / 2);
  });

  test("yanlış şifre: metin görünür, şifre silinir", async ({ page }) => {
    await page.goto("/");
    await page.getByLabel("E-posta").fill(OGRENCI);
    await page.getByLabel("Şifre", { exact: true }).fill("yanlis-sifre-e2e");
    await sifreDomdaYok(page, page.getByLabel("Şifre", { exact: true }), "yanlis-sifre-e2e");
    await page.getByRole("button", { name: "Devam et" }).tap();
    await expect(page.getByRole("alert")).toContainText("E-posta veya şifre eşleşmedi");
    await expect(page.getByLabel("Şifre", { exact: true })).toHaveValue("");
  });

  test("giriş sonrası alt gezinme, çıkış Menü'den", async ({ page }) => {
    await page.goto("/");
    await girisYap(page, OGRENCI);
    const alt = page.getByRole("navigation", { name: "Alt gezinme" });
    await expect(alt).toBeVisible();
    await expect(alt.getByRole("link")).toHaveText(["Ana", "Ders Bul", "Randevular", "Haklarım", "Menü"]);
    await expect(page.getByRole("navigation", { name: "Ana menü" })).toHaveCount(0);

    await alt.getByRole("link", { name: "Menü" }).tap();
    await page.getByRole("button", { name: "Çıkış yap" }).tap();
    await expect(page.getByRole("heading", { name: "Giriş yap" })).toBeVisible();
    await expect(page.getByRole("navigation")).toHaveCount(0);

    await page.goto("/randevularim");
    await expect(page.getByRole("heading", { name: "Giriş yap" })).toBeVisible();
  });

  test("Süper yönetici Menü'sünde Personel, Ayarlar ve Denetim Kaydı ayrı kalemler (kararlar 10, 12)", async ({ page }) => {
    await page.goto("/");
    await girisYap(page, YONETICI);
    await page.getByRole("navigation", { name: "Alt gezinme" }).getByRole("link", { name: "Menü" }).tap();
    await expect(page.getByRole("link", { name: "Ayarlar" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Personel", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Denetim Kaydı" })).toBeVisible();
    await page.getByRole("button", { name: "Çıkış yap" }).tap();
    await expect(page.getByRole("heading", { name: "Giriş yap" })).toBeVisible();
  });
});
