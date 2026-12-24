import { expect, test } from "@playwright/test";
import { aranacakTohumu } from "../veri";
import { girisYap, tasmaYok, YONETICI } from "../yardimci";
import { surucu } from "./surucu";

/** Kararlar/20, gerçek API: veli paket ister, istek yöneticinin ana sayfasına düşer; yönetici biten hakkı görüp velinin numarasına ulaşır, sonucu işaretler ve geri alır. */
test("paket isteği ve aranacaklar uçtan uca", async ({ browser }, info) => {
  test.skip(info.project.name === "mobil-yatay", "Gerçek API senaryosu iki yerleşimde yeter");
  test.setTimeout(60_000);
  const t = await aranacakTohumu();
  const ac = async (eposta: string, yol: string) => {
    const baglam = await browser.newContext(info.project.use);
    const page = await baglam.newPage();
    await page.goto(yol);
    await girisYap(page, eposta);
    return { page, ...surucu(page, info), kapat: () => baglam.close() };
  };

  const v = await ac(t.veliEposta, "/cocuk-genel");
  await expect(v.page.getByRole("region", { name: "Kalan ders hakkı" })).toContainText("2 ders hakkı");
  await v.dokun(v.page.getByRole("button", { name: "Yeni paket iste" }));
  await expect(v.page.getByText(/akademiye iletildi/)).toBeVisible();
  await tasmaYok(v.page);
  await v.page.reload();
  await expect(v.page.getByText(/akademiye iletildi/)).toBeVisible();
  await expect(v.page.getByRole("button", { name: "Yeni paket iste" })).toHaveCount(0);
  await v.kapat();

  const y = await ac(YONETICI, "/genel");
  const isler = y.page.getByRole("region", { name: "Bekleyen işler" });
  await expect(isler).toContainText(t.ogrenci);
  const liste = y.page.getByRole("region", { name: "Aranacaklar" });
  await expect(liste.getByRole("listitem").first()).toBeVisible();
  const tumu = liste.getByRole("button", { name: /Tümünü gör/ });
  if (await tumu.isVisible()) await y.dokun(tumu);
  const satir = liste.getByRole("listitem").filter({ hasText: t.ogrenci });
  await expect(satir).toContainText(/2 ders hakkı (yarın|1 gün sonra|bugün) bitiyor/);
  await tasmaYok(y.page);
  await y.dokun(y.mobil ? satir.getByRole("button") : satir.getByRole("button", { name: new RegExp(`^Ara\\s*: ${t.ogrenci}$`) }));
  const pencere = y.page.getByRole("dialog", { name: `${t.ogrenci} ile iletişim` });
  await expect(pencere.getByRole("link", { name: "Telefonla ara" })).toHaveAttribute("href", `tel:${t.telefon}`);
  await y.dokun(pencere.getByRole("button", { name: /^Görüştüm/ }));
  await expect(satir).toHaveCount(0);
  await y.dokun(y.page.getByRole("button", { name: "Geri al" }));
  await expect(satir).toHaveCount(1);

  await y.dokun(isler.getByRole("button", { name: new RegExp(`^Kapat\\s*: ${t.ogrenci}$`) }));
  await expect(isler.getByText(t.ogrenci)).toHaveCount(0);
  await y.kapat();
});
