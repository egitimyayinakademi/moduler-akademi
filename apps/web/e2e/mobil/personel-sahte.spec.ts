import { expect, test } from "@playwright/test";
import { davetIziYok, gorsel, sahteDavetKabul, sahteDenetimUclari, sahteOturum, sahtePersonelUclari, SAHTE_DAVET, sifreDomdaYok, tasmaYok, WEB_KOKU_ } from "../yardimci";

const IZINLER = ["personel.goruntule", "personel.duzenle", "ayar.goruntule", "denetim.oku"];
const SIFRE = "e2e-sahte-yeni-sifre";

/** MOBİL arayüz akışları, uçlar tarayıcıda taklit (API sözleşmesini değil arayüzü sınar). */
test.describe("mobil: Personel (sahte uçlar)", () => {
  test("gruplu liste + alt sayfa, tek ana eylem; ekleme, güvenlik onayı, bağlantı tek sefer", async ({ page }) => {
    await sahteOturum(page, IZINLER);
    const uclar = await sahtePersonelUclari(page);
    await page.goto("/personel");

    await expect(page.getByRole("heading", { name: "Davet bekleyenler" })).toBeVisible();
    await expect(page.getByRole("table")).toHaveCount(0);
    await expect(page.getByRole("complementary")).toHaveCount(0);
    await tasmaYok(page);
    await gorsel(page, "mobil-personel");

    const ana = page.getByRole("button", { name: "Personel ekle" });
    await expect(ana).toBeVisible();
    expect((await ana.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await ana.tap();

    const form = page.getByRole("dialog", { name: "Personel ekle" });
    await expect(form.getByLabel("Ad soyad")).toBeFocused();
    expect(await form.getByLabel("Telefon").evaluate((el) => getComputedStyle(el).fontSize)).toBe("16px");
    await form.getByLabel("Ad soyad").fill("Ayşe Can");
    await form.getByLabel("E-posta").fill("ayse@ornek.test");
    await form.getByLabel("Telefon").fill("05559998877");
    await form.getByRole("checkbox", { name: /Destek/ }).check();
    await gorsel(page, "mobil-personel-ekle");
    await form.getByRole("button", { name: "Devam et" }).tap();

    const onay = page.getByRole("dialog", { name: "Personeli ekle" });
    await expect(onay).toContainText("Kişi bilgisi yazmayın.");
    await onay.getByLabel("Gerekçe").fill("Yeni işe başladı");
    await onay.getByRole("button", { name: "Personeli ekle" }).tap();
    const guvenlik = page.getByRole("dialog", { name: "Güvenlik onayı" });
    await guvenlik.getByLabel("Şifre").fill("e2e-sahte-sifre");
    await sifreDomdaYok(page, guvenlik.getByLabel("Şifre"), "e2e-sahte-sifre");
    await guvenlik.getByRole("button", { name: "Onayla ve devam et" }).tap();

    const davet = page.getByRole("dialog", { name: "Davet bağlantısı" });
    await expect(davet).toContainText(`/davet#${SAHTE_DAVET}`);
    await gorsel(page, "mobil-personel-davet");
    await tasmaYok(page);
    await davetIziYok(page, SAHTE_DAVET);
    expect(uclar.yazmalar).toHaveLength(2);

    await davet.getByRole("button", { name: "Kapat" }).tap();
    await expect(davet).toHaveCount(0);
    expect(await page.content()).not.toContain(SAHTE_DAVET);
    await expect(page.getByRole("status")).toContainText("Ayşe Can eklendi.");
    await davetIziYok(page, SAHTE_DAVET);
  });

  test("rol alt sayfası ve davet yenileme; kendi satırı kapalı ve açıklamalı", async ({ page }) => {
    await sahteOturum(page, IZINLER);
    const uclar = await sahtePersonelUclari(page);
    uclar.dogrulandi = true;
    await page.goto("/personel");

    await page.getByRole("button", { name: /Sahte Yönetici/ }).tap();
    let sayfa = page.getByRole("dialog", { name: "Personel ayrıntısı" });
    await expect(sayfa).toContainText("Kendi rolünüzü değiştiremez");
    await expect(sayfa.getByRole("button", { name: "Rolleri değiştir" })).toHaveCount(0);
    await gorsel(page, "mobil-personel-kendi");
    await sayfa.getByRole("button", { name: "Kapat" }).tap();

    await page.getByRole("button", { name: /Elif Kaya/ }).tap();
    sayfa = page.getByRole("dialog", { name: "Personel ayrıntısı" });
    await gorsel(page, "mobil-personel-ayrinti");
    await sayfa.getByRole("button", { name: "Rolleri değiştir" }).tap();
    const rol = page.getByRole("dialog", { name: "Rolleri değiştir" });
    await rol.getByRole("checkbox", { name: /Planlama/ }).check();
    await gorsel(page, "mobil-personel-roller");
    await rol.getByRole("button", { name: "Devam et" }).tap();
    const onay = page.getByRole("dialog", { name: "Rolleri değiştir" });
    await expect(onay).toContainText("Finans → Finans, Planlama");
    await onay.getByLabel("Gerekçe").fill("Görev değişti");
    await onay.getByRole("button", { name: "Rolleri kaydet" }).tap();
    await expect(page.getByRole("dialog", { name: "Personel ayrıntısı" }).getByRole("status")).toContainText("roller güncellendi");
    await page.getByRole("dialog", { name: "Personel ayrıntısı" }).getByRole("button", { name: "Kapat" }).tap();

    await page.getByRole("button", { name: /Mert Aydın/ }).tap();
    await page.getByRole("dialog", { name: "Personel ayrıntısı" }).getByRole("button", { name: "Daveti yenile" }).tap();
    const yenile = page.getByRole("dialog", { name: "Daveti yenile" });
    await yenile.getByLabel("Gerekçe").fill("Bağlantı iletilemedi");
    await yenile.getByRole("button", { name: "Yeni bağlantı oluştur" }).tap();
    await expect(page.getByRole("dialog", { name: "Davet bağlantısı" })).toContainText(SAHTE_DAVET);
    await davetIziYok(page, SAHTE_DAVET);
  });

  test("Menü sekmesinde Personel ve Ayarlar ayrı", async ({ page }) => {
    await sahteOturum(page, IZINLER);
    await page.goto("/menu");
    await expect(page.getByRole("link", { name: "Personel", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Ayarlar", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Denetim Kaydı", exact: true })).toBeVisible();
  });
});

test.describe("mobil: Denetim ayrıntısı (sahte uçlar)", () => {
  test("gerekçe listede yok, satıra dokununca alt sayfada", async ({ page }) => {
    await sahteOturum(page, ["denetim.oku"]);
    await sahteDenetimUclari(page);
    await page.route(`${WEB_KOKU_}/denetim/1`, (r) =>
      r.request().resourceType() === "fetch"
        ? r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ kayit: { id: "1", zaman: "2026-11-06T01:15:00.000Z", eylem: "ayar.guncellendi", aktorAd: "Deniz Yılmaz", nesneTur: "ayar", nesneId: "iptal.ucretsiz_sure_saat", ozet: "6 -> 12", gerekce: "Dönem kuralı" } }) })
        : r.fallback(),
    );
    await page.goto("/denetim");
    const satir = page.getByRole("button", { name: /Ayar değiştirildi/ }).first();
    await expect(satir).toBeVisible();
    await expect(page.locator("body")).not.toContainText("Dönem kuralı");
    await satir.tap();
    const sayfa = page.getByRole("dialog", { name: "Kayıt ayrıntısı" });
    await expect(sayfa).toContainText("Dönem kuralı");
    await gorsel(page, "mobil-denetim-ayrinti");
    await tasmaYok(page);
    await sayfa.getByRole("button", { name: "Kapat" }).tap();
    await expect(page.locator("body")).not.toContainText("Dönem kuralı");
  });
});

test.describe("mobil: Davet (sahte uçlar)", () => {
  test("adres çubuğu temizlenir, 16 px, ana düğme altta, başarıda girişe döner", async ({ page }) => {
    const govdeler = await sahteDavetKabul(page);
    await page.goto(`/davet#${SAHTE_DAVET}`);
    await expect(page.getByRole("heading", { name: "Şifrenizi belirleyin" })).toBeVisible();
    await expect(page.locator('[data-yerlesim="mobile"]')).toBeVisible();
    expect(new URL(page.url()).hash).toBe("");
    await davetIziYok(page, SAHTE_DAVET);
    await tasmaYok(page);
    await gorsel(page, "mobil-davet");

    const alan = page.getByLabel("Yeni şifre", { exact: true });
    expect(await alan.evaluate((el) => getComputedStyle(el).fontSize)).toBe("16px");
    await alan.fill(SIFRE);
    await page.getByLabel("Yeni şifre (tekrar)").fill(SIFRE);
    await sifreDomdaYok(page, alan, SIFRE);
    const ana = page.getByRole("button", { name: "Şifreyi kaydet" });
    expect((await ana.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await ana.tap();

    await expect(page.getByRole("heading", { name: "Giriş yap" })).toBeVisible();
    await expect(page.getByRole("status")).toContainText("Şifreniz oluşturuldu");
    expect(govdeler).toEqual([{ belirtec: SAHTE_DAVET, parola: SIFRE }]);
  });

  test("yan çevirince belirteç kaybolmaz; telefon yatayda da mobil düzende kalır (L-19)", async ({ page }) => {
    const govdeler = await sahteDavetKabul(page);
    await page.goto(`/davet#${SAHTE_DAVET}`);
    await expect(page.locator('[data-yerlesim="mobile"]')).toBeVisible();
    await page.setViewportSize({ width: 812, height: 375 });
    await expect(page.locator('[data-yerlesim="mobile"]')).toBeVisible();
    await expect(page.locator('[data-yerlesim="web"]')).toHaveCount(0);
    await page.getByLabel("Yeni şifre", { exact: true }).fill(SIFRE);
    await page.getByLabel("Yeni şifre (tekrar)").fill(SIFRE);
    await page.getByRole("button", { name: "Şifreyi kaydet" }).tap();
    await expect(page.getByRole("heading", { name: "Giriş yap" })).toBeVisible();
    expect(govdeler[0]!.belirtec).toBe(SAHTE_DAVET);
  });
});
