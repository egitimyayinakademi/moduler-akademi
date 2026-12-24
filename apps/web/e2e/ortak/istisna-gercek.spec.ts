import { expect, test } from "@playwright/test";
import { girisYap, gorsel, parola, tasmaYok, YONETICI } from "../yardimci";
import { istisnaSonucu, istisnaTohumu } from "../veri";
import { surucu } from "./surucu";

/**
 * Gerçek API + akademi_test: yönetici (Süper) süresi geçmiş randevuya istisna verir: özet, gerekçe, şifre onayı, hak iadesi.
 * Web: tabloda satır düğmesi, Pencere; mobil: ayrıntı alt sayfası, ikinci adım.
 */
test.describe("Randevu istisnası (gerçek API)", () => {
  test("süresi geçmiş randevu: istisna ile iptal, hak iadesi, kaynak istisna", async ({ page }, info) => {
    test.skip(info.project.name === "mobil-yatay", "Gerçek API senaryosu iki yerleşimde yeter");
    test.setTimeout(120_000);
    const t = await istisnaTohumu();
    const s = surucu(page, info);
    await page.goto("/randevular");
    await girisYap(page, YONETICI);
    await s.yerlesimDogrula();

    await page.getByLabel("Öğrenciye göre bul").fill("Geliştirme");
    await s.dokun(page.getByRole("button", { name: /Öğrenci Geliştirme/ }).first());
    if (s.mobil) {
      await s.dokun(page.getByRole("button", { name: new RegExp(t.kurs) }));
      await s.dokun(page.getByRole("dialog", { name: "Randevu ayrıntısı" }).getByRole("button", { name: "İstisna ile iptal et" }));
    } else {
      const satir = page.getByRole("row").filter({ hasText: t.kurs });
      await expect(satir).toBeVisible();
      await s.dokun(satir.getByRole("button", { name: "İstisna ile iptal et" }));
    }
    const onay = page.getByRole("dialog", { name: "İstisna ile iptal et" });
    await expect(onay).toContainText("İptal süresi geçti. Bu iptal istisnadır.");
    await gorsel(page, `istisna-onay-${info.project.name}`);
    await tasmaYok(page);
    await onay.getByLabel("Gerekçe").fill("E2E istisna gerekçesi");
    await s.dokun(onay.getByRole("button", { name: "İstisna ile iptal et" }));

    const guvenlik = page.getByRole("dialog", { name: "Güvenlik onayı" });
    const basari = page.getByRole("status").filter({ hasText: "İstisna kaydedildi, ders hakkı geri verildi." });
    await expect(guvenlik.or(basari)).toBeVisible();
    if (await guvenlik.isVisible()) {
      await guvenlik.getByLabel("Şifre").fill(parola());
      await s.dokun(guvenlik.getByRole("button", { name: "Onayla ve devam et" }));
    }
    await expect(basari).toBeVisible();
    await expect(page.getByRole("button", { name: new RegExp(t.kurs) })).toHaveCount(0);

    const sonuc = await istisnaSonucu(t.randevuId);
    expect(sonuc).toEqual({ durum: "iptal", kaynak: "istisna", iade: 1 });
  });
});
