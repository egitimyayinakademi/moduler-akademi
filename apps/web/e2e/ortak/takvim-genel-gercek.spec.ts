import { expect, test } from "@playwright/test";
import { girisYap, gorsel, tasmaYok, YONETICI } from "../yardimci";
import { genelTohumu } from "../veri";
import { maviler, temalarda } from "./dikey";

/**
 * Takvim ve Genel Bakış (gerçek API + akademi_test, web ve mobil ayrı yerleşim): bugünün, yoklaması girilmemiş dersi iki ekranda görünür;
 * açık ve koyu temada mavi tarama 0; yatay taşma yok. Genel Bakış kalemi "Dersi aç" ile Dersler'e götürür.
 */
test.describe("Genel Bakış ve Takvim (gerçek API)", () => {
  test("yoklaması eksik ders: Genel Bakış kalemi, Takvim bloğu/ajanda, ayrıntı, mavi tarama", async ({ page }, info) => {
    test.skip(info.project.name === "mobil-yatay", "Gerçek API senaryosu iki yerleşimde yeter");
    test.setTimeout(120_000);
    const mobil = info.project.name === "mobil";
    const t = await genelTohumu();
    await page.goto("/genel");
    await girisYap(page, YONETICI);

    // Genel Bakış
    await expect(page.getByRole("heading", { name: mobil ? "Bugün" : "Genel Bakış", level: 1 })).toBeVisible();
    const grup = page.getByRole("region", { name: "Bekleyen işler" });
    await expect(grup).toBeVisible();
    const satir = grup.getByRole("listitem").filter({ hasText: t.kurs });
    await expect(satir).toContainText("yoklama girilmedi (2 öğrenci)");
    await gorsel(page, `genel-${info.project.name}`);
    await tasmaYok(page);
    const genelMavi = await temalarda(page, async () => { await expect(satir).toBeVisible(); });
    expect(genelMavi, "Genel Bakış mavi").toEqual({ light: [], dark: [] });
    await satir.getByRole("link", { name: /Dersi aç/ }).click();
    await expect(page).toHaveURL(/\/takvim\?gun=[\d-]+&ders=/);
    await expect(mobil ? page.getByRole("dialog") : page.getByRole("complementary", { name: "Ders ayrıntısı" })).toContainText(t.ogretmenAd);

    // Takvim
    await page.goto("/takvim");
    await expect(page.getByRole("heading", { name: "Takvim", level: 1 })).toBeVisible();
    const blok = page.getByRole("button", { name: new RegExp(t.kurs) });
    if (mobil || t.saatBaslangicTR >= 8) {
      await expect(blok.first()).toBeVisible();
      if (mobil) await blok.first().tap(); else await blok.first().click();
      const ayrinti = mobil ? page.getByRole("dialog") : page.getByRole("complementary").or(page.locator(".tk-ayrinti"));
      await expect(ayrinti.first()).toContainText(t.ogretmenAd);
      await expect(ayrinti.first()).toContainText("2");
      await gorsel(page, `takvim-${info.project.name}`);
      await tasmaYok(page);
      const takvimMavi = await temalarda(page, async () => { await expect(ayrinti.first()).toBeVisible(); });
      expect(takvimMavi, "Takvim mavi").toEqual({ light: [], dark: [] });
    } else {
      // Gece saatinde 08:00 öncesi ders hafta ızgarasında yok (ızgara 08:00-24:00): yalnız ekran çökmedi kontrolü.
      await expect(page.getByRole("button", { name: "Bugün" })).toBeVisible();
      expect(await maviler(page)).toEqual([]);
    }
  });
});
