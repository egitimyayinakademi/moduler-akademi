import { expect, test } from "@playwright/test";
import { girisYap, gorsel, tasmaYok, YONETICI } from "../yardimci";
import { planTohumu, planTohumunuKapat } from "../veri";
import { surucu } from "./surucu";

/**
 * Gerçek API + akademi_test (kararlar/21): dersin bütün planlaması Takvim'den çıkmadan yapılır. Boş yerden ders eklenir, takvimde öğretmeniyle görünür,
 * aynı yerden öğretmeni değiştirilir. Web boş saate tıklar; mobil günün "+" düğmesine dokunur.
 */
test("takvimden: boş yere ders ekle → takvimde gör → öğretmenini değiştir", async ({ page }, info) => {
  test.skip(info.project.name === "mobil-yatay", "Gerçek API senaryosu iki yerleşimde yeter");
  test.setTimeout(180_000);
  const t = await planTohumu();
  const s = surucu(page, info);
  try {
    await page.goto("/takvim");
    await girisYap(page, YONETICI);
    await expect(page.getByRole("heading", { name: "Takvim", level: 1 })).toBeVisible();
    await s.dokun(page.getByRole("button", { name: "Sonraki" }));

    if (s.mobil) await s.dokun(page.getByRole("button", { name: /Çarşamba: ders ekle$/ }));
    else await page.getByRole("group", { name: /^Çar / }).locator(".tk-sutun-govde").click({ position: { x: 20, y: 48 * 3 + 30 } }); // 11:30
    const d = page.getByRole("dialog", { name: "Yeni ders" });
    await expect(d).toBeVisible();
    await d.getByLabel("Kurs").selectOption({ label: t.kurs });
    await d.getByLabel("Öğretmen").selectOption({ label: t.ogretmenA });
    if (s.mobil) {
      await s.dokun(d.getByRole("button", { name: "Devam" }));
      await d.getByLabel("Saat").fill("11:30");
    }
    await expect(d.getByLabel("Tarih")).not.toHaveValue("");
    await expect(d.getByLabel("Saat")).toHaveValue("11:30");
    await expect(d.getByText("✓ Çakışma yok")).toBeVisible();
    if (s.mobil) await s.dokun(d.getByRole("button", { name: "Devam" }));
    await s.dokun(d.getByRole("button", { name: "Dersi yayınla" }));
    await expect(page.getByRole("status").filter({ hasText: "Ders yayınlandı, öğrenciler görebilir." })).toBeVisible();

    const ders = page.getByRole("button", { name: new RegExp(t.kurs) }).first();
    await expect(ders).toContainText("11:30");
    await expect(ders).toContainText(t.ogretmenA);
    await gorsel(page, `takvim-plan-${info.project.name}`);
    await tasmaYok(page);

    await s.dokun(ders);
    await s.dokun(page.getByRole("button", { name: "Düzenle" }));
    const du = page.getByRole("dialog", { name: "Dersi düzenle" });
    await du.getByLabel("Öğretmen").selectOption({ label: t.ogretmenB });
    await s.dokun(du.getByRole("button", { name: "Değişiklikleri gözden geçir" }));
    await expect(du.getByText("Öğretmen değişti")).toBeVisible();
    await s.dokun(du.getByRole("button", { name: "Değişikliği kaydet" }));
    await expect(du).toBeHidden();
    if (s.mobil) await s.dokun(page.getByRole("dialog", { name: "Ders ayrıntısı" }).getByRole("button", { name: "Kapat" }).last());
    await expect(ders).toContainText(t.ogretmenB);
  } finally {
    await planTohumunuKapat(t);
  }
});
