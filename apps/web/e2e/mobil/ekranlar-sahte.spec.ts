import { expect, test } from "@playwright/test";
import { gorsel, sahteAyarUclari, sahteDenetimUclari, sahteOturum, tasmaYok, sifreDomdaYok } from "../yardimci";

/** MOBİL arayüz akışları, uçlar tarayıcıda taklit (API sözleşmesini değil arayüzü sınar). */
test.describe("mobil: Ayarlar (sahte uçlar)", () => {
  test("grup listesi + tek ayar alt sayfası; onay, gerekçe, güvenlik onayı, tekrar; odak tuzağı", async ({ page }) => {
    await sahteOturum(page, ["ayar.goruntule", "ayar.duzenle"]);
    const uclar = await sahteAyarUclari(page);
    await page.goto("/ayarlar");

    await expect(page.getByRole("heading", { name: "İptal ve telafi" })).toBeVisible();
    await expect(page.getByRole("table")).toHaveCount(0);
    await expect(page.getByRole("complementary")).toHaveCount(0);
    await tasmaYok(page);
    await gorsel(page, "mobil-ayarlar");

    await page.getByRole("button", { name: /Ücretsiz iptal süresi/ }).tap();
    const sayfa = page.getByRole("dialog", { name: "Ücretsiz iptal süresi" });
    const alan = sayfa.getByLabel("Yeni değer (saat)");
    await expect(alan).toBeFocused();
    expect(await alan.evaluate((el) => getComputedStyle(el).fontSize)).toBe("16px");

    // Değer değişmeden ana düğme kapalı; odak tuzağı ve 44 px.
    const devam = sayfa.getByRole("button", { name: "Devam et" });
    await expect(devam).toBeDisabled();
    await alan.fill("12");
    await expect(devam).toBeEnabled();
    await gorsel(page, "mobil-ayar-sayfa");
    expect((await devam.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press("Tab");
      await expect(sayfa.locator(":focus")).toHaveCount(1);
    }

    await devam.tap();
    const onay = page.getByRole("dialog", { name: "Değişikliği onayla" });
    await expect(onay).toContainText("6 saat → 12 saat");
    await onay.getByLabel("Gerekçe").fill("Yeni dönem kuralı");
    await gorsel(page, "mobil-onay");
    await onay.getByRole("button", { name: "Ayarı kaydet" }).tap();

    const guvenlik = page.getByRole("dialog", { name: "Güvenlik onayı" });
    await gorsel(page, "mobil-guvenlik");
    await guvenlik.getByLabel("Şifre").fill("e2e-sahte-sifre");
    await sifreDomdaYok(page, guvenlik.getByLabel("Şifre"), "e2e-sahte-sifre");
    await guvenlik.getByRole("button", { name: "Onayla ve devam et" }).tap();

    await expect(page.getByRole("status")).toContainText("Ayar kaydedildi");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(uclar.putlar).toHaveLength(2);
    expect(uclar.putlar[1]!.govde).toEqual({ deger: 12, surum: 1, gerekce: "Yeni dönem kuralı" });
    await expect(page.getByRole("button", { name: /Ücretsiz iptal süresi/ })).toContainText("12 saat");
  });

  test("Escape alt sayfayı kapatır, taslak silinir, odak satıra döner", async ({ page }) => {
    await sahteOturum(page, ["ayar.goruntule", "ayar.duzenle"]);
    await sahteAyarUclari(page);
    await page.goto("/ayarlar");
    const satir = page.getByRole("button", { name: /Telafi hakkının geçerliliği/ });
    await satir.tap();
    await page.getByLabel("Yeni değer (gün)").fill("90");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(satir).toBeFocused();
    await expect(satir).toContainText("60 gün");
  });
});

test.describe("mobil: Denetim Kaydı (sahte uçlar)", () => {
  test("günlere ayrılmış liste, filtre alt sayfası, çipler, daha fazla", async ({ page }) => {
    await sahteOturum(page, ["denetim.oku"]);
    const istekler = await sahteDenetimUclari(page);
    await page.goto("/denetim");

    await expect(page.getByRole("table")).toHaveCount(0);
    await expect(page.getByRole("region", { name: "Bugün" })).toContainText("Ayar değiştirildi");
    await tasmaYok(page);
    await gorsel(page, "mobil-denetim");

    await page.getByRole("button", { name: "Daha fazla göster" }).tap();
    await expect(page.getByRole("button", { name: "Daha fazla göster" })).toHaveCount(0);
    expect(istekler.at(-1)).toContain("imlec=imlec-2");

    await page.getByRole("button", { name: "Filtre", exact: true }).tap();
    const sayfa = page.getByRole("dialog", { name: "Filtreler" });
    await gorsel(page, "mobil-filtre");
    await sayfa.getByLabel("İşlem").selectOption("oturum.cikis");
    await sayfa.getByRole("button", { name: "Filtreleri uygula" }).tap();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect.poll(() => istekler.at(-1)).toContain("eylem=oturum.cikis");

    const cip = page.getByRole("button", { name: "Çıkış yapıldı filtresini kaldır" });
    expect((await cip.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await cip.tap();
    await expect.poll(() => istekler.at(-1)).not.toContain("eylem=");
  });
});
