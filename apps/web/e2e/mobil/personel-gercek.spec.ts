import { randomBytes, randomInt } from "node:crypto";
import { expect, test } from "@playwright/test";
import { girisYap, parola, tasmaYok, YONETICI } from "../yardimci";

/** MOBİL akışı, gerçek API + akademi_test: alt sayfalarla ekle, davetle şifre belirle. */
test.describe("mobil: Personel ve davet (gerçek API)", () => {
  test("Süper yönetici ekler, kişi davetle şifresini belirler", async ({ page }) => {
    test.setTimeout(90_000);
    const ek = randomBytes(4).toString("hex");
    const eposta = `davetm-${ek}@e2e.test`;
    const ad = `Davetli ${ek}`;
    const telefon = `055${String(randomInt(10_000_000, 99_999_999))}`;
    const yeniSifre = `E2e-${randomBytes(9).toString("hex")}`;

    await page.goto("/personel");
    await girisYap(page, YONETICI);
    await expect(page.getByRole("heading", { name: "Aktif", exact: true })).toBeVisible();
    await tasmaYok(page);

    await page.getByRole("button", { name: "Personel ekle" }).tap();
    const form = page.getByRole("dialog", { name: "Personel ekle" });
    await form.getByLabel("Ad soyad").fill(ad);
    await form.getByLabel("E-posta").fill(eposta);
    await form.getByLabel("Telefon").fill(telefon);
    await form.getByRole("checkbox", { name: /Destek/ }).check();
    await form.getByRole("button", { name: "Devam et" }).tap();
    const onay = page.getByRole("dialog", { name: "Personeli ekle" });
    await onay.getByLabel("Gerekçe").fill("E2E mobil ekleme");
    await onay.getByRole("button", { name: "Personeli ekle" }).tap();

    const guvenlik = page.getByRole("dialog", { name: "Güvenlik onayı" });
    const davet = page.getByRole("dialog", { name: "Davet bağlantısı" });
    await expect(guvenlik.or(davet)).toBeVisible();
    if (await guvenlik.isVisible()) {
      await guvenlik.getByLabel("Şifre").fill(parola());
      await guvenlik.getByRole("button", { name: "Onayla ve devam et" }).tap();
    }
    const baglanti = (await davet.locator(".pd-baglanti").textContent())!;
    await davet.getByRole("button", { name: "Kapat" }).tap();
    await expect(page.getByRole("button", { name: new RegExp(ad) })).toBeVisible();
    // Kapanan katman geçmiş işaretini sonraki adımda geri alır (geriIleKapat.ts); o sırada başlayan gezinme yarıda kesilir.
    await page.waitForFunction(() => !(history.state as Record<string, unknown> | null)?.akademiKatman);

    await page.goto("/menu");
    await page.getByRole("button", { name: "Çıkış yap" }).tap();
    await expect(page.getByRole("heading", { name: "Giriş yap" })).toBeVisible();

    await page.goto(baglanti);
    await expect(page.locator('[data-yerlesim="mobile"]')).toBeVisible();
    expect(new URL(page.url()).hash).toBe("");
    await page.getByLabel("Yeni şifre", { exact: true }).fill(yeniSifre);
    await page.getByLabel("Yeni şifre (tekrar)").fill(yeniSifre);
    await page.getByRole("button", { name: "Şifreyi kaydet" }).tap();
    await expect(page.getByRole("status")).toContainText("Şifreniz oluşturuldu");
  });
});
