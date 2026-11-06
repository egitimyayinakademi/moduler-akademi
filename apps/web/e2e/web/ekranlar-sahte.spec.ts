import { expect, test } from "@playwright/test";
import { gorsel, sahteAyarUclari, sahteDenetimUclari, sahteOturum, tasmaYok, sifreDomdaYok } from "../yardimci";

/** WEB arayüz akışları, uçlar tarayıcıda taklit (API sözleşmesini değil arayüzü sınar). */
test.describe("web: Ayarlar (sahte uçlar)", () => {
  test("gruplu form + yan panel; onay, gerekçe, güvenlik onayı, tekrar", async ({ page }) => {
    await sahteOturum(page, ["ayar.goruntule", "ayar.duzenle"]);
    const uclar = await sahteAyarUclari(page);
    await page.goto("/ayarlar");

    const panel = page.getByRole("complementary", { name: "Değişiklik özeti" });
    await expect(panel).toContainText("Henüz değişiklik yok");
    await page.getByLabel("Ücretsiz iptal süresi (saat)").fill("12");
    await expect(panel).toContainText("6 saat → 12 saat");
    await tasmaYok(page);
    await gorsel(page, "web-ayarlar");

    await panel.getByRole("button", { name: "Değişiklikleri kaydet" }).click();
    const onay = page.getByRole("dialog", { name: "Değişiklikleri onayla" });
    await onay.getByRole("button", { name: "Ayarı kaydet" }).click();
    await expect(onay).toContainText("Gerekçeyi en az 3 karakterle");
    await gorsel(page, "web-ayarlar-onay");
    expect(uclar.putlar).toHaveLength(0);

    await onay.getByLabel("Gerekçe").fill("Yeni dönem kuralı");
    await onay.getByRole("button", { name: "Ayarı kaydet" }).click();

    const guvenlik = page.getByRole("dialog", { name: "Güvenlik onayı" });
    await expect(guvenlik).toBeVisible();
    await expect(guvenlik.getByLabel("Şifre")).toBeFocused();
    await gorsel(page, "web-guvenlik");
    // Odak tuzağı gerçek tarayıcıda: Tab dışarı çıkmaz.
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press("Tab");
      await expect(guvenlik.locator(":focus")).toHaveCount(1);
    }
    await guvenlik.getByLabel("Şifre").fill("e2e-sahte-sifre");
    await sifreDomdaYok(page, guvenlik.getByLabel("Şifre"), "e2e-sahte-sifre");
    await guvenlik.getByRole("button", { name: "Onayla ve devam et" }).click();

    await expect(page.getByRole("status")).toContainText("Ayar kaydedildi");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(uclar.dogrulamalar).toBe(1);
    expect(uclar.putlar).toHaveLength(2); // 403 + tekrar
    expect(uclar.putlar[1]!.govde).toEqual({ deger: 12, surum: 1, gerekce: "Yeni dönem kuralı" });
  });

  test("düzenleme izni yoksa alanlar kapalı", async ({ page }) => {
    await sahteOturum(page, ["ayar.goruntule"]);
    await sahteAyarUclari(page);
    await page.goto("/ayarlar");
    await expect(page.getByLabel("Ücretsiz iptal süresi (saat)")).toBeDisabled();
    await expect(page.getByRole("complementary")).toContainText("değiştirme yetkiniz yok");
  });

  test("sayfa yenilemesi JSON değil ekran döner (/ayarlar SPA yolu)", async ({ page }) => {
    await sahteOturum(page, ["ayar.goruntule"]);
    await sahteAyarUclari(page);
    await page.goto("/ayarlar");
    await expect(page.getByRole("heading", { name: "Ayarlar" })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading", { name: "Ayarlar" })).toBeVisible();
  });
});

test.describe("web: Denetim Kaydı (sahte uçlar)", () => {
  test("izin yoksa menüde yok, adres erişim yok der", async ({ page }) => {
    await sahteOturum(page, ["ayar.goruntule"]);
    await page.goto("/denetim");
    await expect(page.getByRole("alert")).toContainText("erişim izniniz yok");
    await expect(page.getByRole("link", { name: "Denetim Kaydı" })).toHaveCount(0);
  });

  test("filtreli tablo, Türkçe eylem metni, imleçle daha fazla", async ({ page }) => {
    await sahteOturum(page, ["denetim.oku"]);
    const istekler = await sahteDenetimUclari(page);
    await page.goto("/denetim");
    const tablo = page.getByRole("table");
    await expect(tablo).toContainText("Ayar değiştirildi");
    await expect(tablo).toContainText("Ücretsiz iptal süresi: 6 → 12 saat");
    await expect(tablo).not.toContainText("ayar.guncellendi");
    await expect(tablo.getByRole("row")).toHaveCount(3);
    await gorsel(page, "web-denetim");

    await page.getByRole("button", { name: "Daha fazla göster" }).click();
    await expect(tablo.getByRole("row")).toHaveCount(4);
    await expect(page.getByRole("button", { name: "Daha fazla göster" })).toHaveCount(0);

    await page.getByLabel("İşlem").selectOption("ayar.guncellendi");
    await page.getByLabel("Başlangıç").fill("2026-11-01");
    await page.getByRole("button", { name: "Uygula" }).click();
    await expect.poll(() => istekler.at(-1)).toContain("eylem=ayar.guncellendi");
    expect(istekler.at(-1)).toContain("baslangic=2026-11-01T00%3A00%3A00%2B03%3A00");
    await tasmaYok(page);
  });
});
