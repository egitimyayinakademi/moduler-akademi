import { expect, test } from "@playwright/test";
import { gorsel, sahteOturum, tasmaYok } from "../yardimci";
import { KURS_IZINLERI, sahteDersUclari } from "../ortak/surucu";

/** Yatay telefon, L-19: mobil düzende kalır; yön değişince açık form ve yazılan değer kaybolmaz; alt sayfa sağda yarı genişlik. */
test.describe("mobil-yatay", () => {
  test("yatayda mobil düzen, taşma yok; dönünce form durur; geri tuşu sayfayı kapatır", async ({ page }) => {
    await sahteOturum(page, KURS_IZINLERI);
    await sahteDersUclari(page);
    await page.goto("/kurslar");
    await expect(page.locator('[data-yerlesim="mobile"]').first()).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Alt gezinme" })).toBeVisible();
    await tasmaYok(page);
    const sekme = page.getByRole("navigation", { name: "Alt gezinme" }).getByRole("link").first();
    expect((await sekme.boundingBox())!.height).toBeLessThanOrEqual(48);

    await page.getByRole("button", { name: "Branş ekle" }).tap();
    const form = page.getByRole("dialog", { name: "Branş ekle" });
    await form.getByLabel("Branş adı").fill("Kimya");
    const kutu = (await form.boundingBox())!;
    expect(kutu.x).toBeGreaterThanOrEqual(844 / 2 - 1);
    await gorsel(page, "yatay-alt-sayfa");

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(form.getByLabel("Branş adı")).toHaveValue("Kimya");
    expect((await form.boundingBox())!.x).toBe(0);
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(form.getByLabel("Branş adı")).toHaveValue("Kimya");

    // Android geri tuşu karşılığı: ekran terk edilmez, sayfa kapanır.
    await page.goBack();
    await expect(form).toHaveCount(0);
    await expect(page).toHaveURL(/\/kurslar$/);
  });

  test("Öğretmen ekle adım kabuğu yatayda sığar, ana eylem görünür", async ({ page }) => {
    await sahteOturum(page, KURS_IZINLERI);
    await sahteDersUclari(page);
    await page.goto("/ogretmenler");
    await page.getByRole("button", { name: "Öğretmen ekle" }).tap();
    const form = page.getByRole("dialog", { name: "Öğretmen ekle" });
    await expect(form.getByRole("button", { name: "İleri" })).toBeInViewport();
    await tasmaYok(page);
    await gorsel(page, "yatay-adim-kabugu");
  });
});
