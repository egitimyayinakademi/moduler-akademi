import { randomBytes, randomInt } from "node:crypto";
import { expect, test } from "@playwright/test";
import { girisYap, parola, YONETICI } from "../yardimci";
import { surucu } from "./surucu";
import { git } from "./dikey";

/** Gerçek API + akademi_test: Süper yönetici branş + kurs + öğretmen ekler, kursu pasifleştirir. Yalnız web ve mobil dikey projelerinde. */
test.describe("Kurs ve öğretmen (gerçek API)", () => {

  test("branş, kurs, öğretmen ekle; davet bağlantısı; kursu pasifleştir", async ({ page }, info) => {
    test.skip(info.project.name === "mobil-yatay", "Gerçek API senaryosu iki yerleşimde yeter");
    test.setTimeout(180_000);
    const s = surucu(page, info);
    const ek = randomBytes(4).toString("hex");
    const brans = `Branş ${ek}`;
    const kurs = `Kurs ${ek}`;
    const ad = `Öğretmen ${ek}`;

    await page.goto("/kurslar");
    await girisYap(page, YONETICI);
    await s.yerlesimDogrula();

    await s.dokun(page.getByRole("button", { name: "Branş ekle" }));
    const bForm = s.kursFormu("Branş ekle");
    await bForm.getByLabel("Branş adı").fill(brans);
    await s.dokun(bForm.getByRole("button", { name: "Kaydet" }));
    await expect(page.getByRole("status").filter({ hasText: `${brans} eklendi.` })).toBeVisible();

    await s.bransAc(brans);
    await s.dokun(page.getByRole("button", { name: "Kurs ekle" }));
    const kForm = s.kursFormu("Kurs ekle");
    await kForm.getByLabel("Kurs adı").fill(kurs);
    await kForm.getByLabel("En az kişi").fill("2");
    await kForm.getByLabel("En çok kişi").fill("6");
    await s.dokun(kForm.getByRole("button", { name: "Kaydet" }));
    await expect(s.bransIcerigi(brans)).toContainText("Grup · 60 dk · 2-6 kişi");

    // Aynı ad: sunucu tekil kısıtı metne çevrilir.
    await s.dokun(page.getByRole("button", { name: "Kurs ekle" }));
    const kForm2 = s.kursFormu("Kurs ekle");
    await kForm2.getByLabel("Kurs adı").fill(kurs);
    await s.dokun(kForm2.getByRole("button", { name: "Kaydet" }));
    await expect(kForm2.getByText("Bu ad zaten kullanılıyor. Başka bir ad yazın.")).toBeVisible();
    await s.dokun(kForm2.getByRole("button", { name: "Vazgeç" }));
    await expect(kForm2).toHaveCount(0); // form kapanırken uygulama geri gider: bitmeden sayfa değiştirme

    await git(page, "/ogretmenler");
    await s.dokun(page.getByRole("button", { name: "Öğretmen ekle" }));
    await s.ogretmenDoldur({ ad, eposta: `ogretmen-${ek}@e2e.test`, telefon: `055${String(randomInt(10_000_000, 99_999_999))}`, brans });
    const onay = page.getByRole("dialog", { name: "Öğretmeni ekle" });
    await onay.getByLabel("Gerekçe").fill(`E2E ${ek}`);
    await s.dokun(onay.getByRole("button", { name: "Öğretmeni ekle" }));

    const guvenlik = page.getByRole("dialog", { name: "Güvenlik onayı" });
    const davet = page.getByRole("dialog", { name: "Davet bağlantısı" });
    await expect(guvenlik.or(davet)).toBeVisible();
    if (await guvenlik.isVisible()) {
      await guvenlik.getByLabel("Şifre").fill(parola());
      await s.dokun(guvenlik.getByRole("button", { name: "Onayla ve devam et" }));
    }
    const baglanti = (await davet.locator(".pd-baglanti").textContent())!;
    expect(new URL(baglanti).pathname).toBe("/davet");
    expect(new URL(baglanti).hash.length).toBeGreaterThan(10);
    await s.dokun(davet.getByRole("button", { name: "Kapat" }));
    const satir = page.getByRole("link", { name: new RegExp(ad) });
    await expect(satir).toBeVisible();

    await s.dokun(satir);
    await expect(page.getByRole("heading", { name: ad })).toBeVisible();
    await expect(page.getByRole("main")).toContainText(brans);
    await expect(page.getByRole("main")).toContainText("Davet bekliyor");

    // Ekran yolu ile API yolu aynı: sayfa yenileyince JSON değil ekran gelir.
    await page.reload();
    await expect(page.getByRole("heading", { name: ad })).toBeVisible();

    // Yetkin öğretmen branş sayfasında görünür; kurs pasifleşir.
    await git(page, "/kurslar");
    await s.bransAc(brans);
    await expect(s.bransIcerigi(brans)).toContainText(ad);
    if (s.mobil) {
      await s.dokun(page.getByRole("button", { name: new RegExp(kurs) }));
      await s.dokun(page.getByRole("dialog", { name: "Kursu düzenle" }).getByRole("button", { name: "Kursu pasifleştir" }));
    } else {
      await s.dokun(page.getByRole("button", { name: `${kurs}: pasifleştir` }));
    }
    const pasif = page.getByRole("dialog", { name: "Kursu pasifleştir" });
    await pasif.getByLabel("Gerekçe").fill("E2E temizlik");
    await s.dokun(pasif.getByRole("button", { name: "Pasifleştir" }));
    await expect(page.getByRole("status").filter({ hasText: `${kurs} pasifleştirildi.` })).toBeVisible();
  });
});
