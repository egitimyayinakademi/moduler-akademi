import { expect, test } from "@playwright/test";
import { davetIziYok, gorsel, sahteOturum, sifreDomdaYok, tasmaYok } from "../yardimci";
import { KURS_IZINLERI, sahteDersUclari, SAHTE_BELIRTEC, surucu } from "./surucu";

/** Tek senaryo, üç yerleşim (web, mobil, mobil-yatay): ana yol + tek hata. Uçlar taklit; arayüzü sınar, API'yi değil. */
test.describe("Kurslar ve Branşlar (sahte uçlar)", () => {
  test("branş ve kurs ekler; bireysel kontenjan gitmez", async ({ page }, info) => {
    const s = surucu(page, info);
    await sahteOturum(page, KURS_IZINLERI);
    const uclar = await sahteDersUclari(page);
    await page.goto("/kurslar");
    await s.yerlesimDogrula();
    await expect(page.getByRole("link", { name: /Matematik/ }).first()).toBeVisible();
    await tasmaYok(page);
    await gorsel(page, `${info.project.name}-kurslar`);

    await s.dokun(page.getByRole("button", { name: "Branş ekle" }));
    const bForm = s.kursFormu("Branş ekle");
    await bForm.getByLabel("Branş adı").fill("Fizik");
    await s.dokun(bForm.getByRole("button", { name: "Kaydet" }));
    await expect(page.getByRole("status").filter({ hasText: "Fizik eklendi." })).toBeVisible();
    expect(uclar.yazmalar[0]).toMatchObject({ yol: "/branslar", g: { ad: "Fizik" } });

    await s.bransAc("Matematik");
    await gorsel(page, `${info.project.name}-brans`);
    await tasmaYok(page);
    await s.dokun(page.getByRole("button", { name: "Kurs ekle" }));
    const kForm = s.kursFormu("Kurs ekle");
    await kForm.getByLabel("Kurs adı").fill("Özel Ders");
    await s.dokun(kForm.getByRole("button", { name: "Bireysel" }));
    await s.dokun(kForm.getByRole("button", { name: "45 dk" }));
    await gorsel(page, `${info.project.name}-kurs-formu`);
    await tasmaYok(page);
    await s.dokun(kForm.getByRole("button", { name: "Kaydet" }));
    await expect(s.bransIcerigi("Matematik")).toContainText("Bireysel · 45 dk");
    expect(uclar.yazmalar[1]).toMatchObject({ yol: "/kurslar", g: { ad: "Özel Ders", varsayilanTur: "bireysel", varsayilanSureDk: 45, varsayilanMin: 1, varsayilanMax: 1 } });
  });

  test("aynı ad: form açık kalır, alan altında metin", async ({ page }, info) => {
    const s = surucu(page, info);
    await sahteOturum(page, KURS_IZINLERI);
    await sahteDersUclari(page, (yol) => (yol === "/branslar" ? { status: 409, govde: { kod: "CAKISMA", parametreler: { alan: "ad" } } } : null));
    await page.goto("/kurslar");
    await s.dokun(page.getByRole("button", { name: "Branş ekle" }));
    const form = s.kursFormu("Branş ekle");
    await form.getByLabel("Branş adı").fill("Matematik");
    await s.dokun(form.getByRole("button", { name: "Kaydet" }));
    await expect(form.getByText("Bu ad zaten kullanılıyor. Başka bir ad yazın.")).toBeVisible();
  });
});

test.describe("Öğretmenler (sahte uçlar)", () => {
  test("ekler: onay, şifre, tek seferlik bağlantı; depoda iz yok", async ({ page }, info) => {
    const s = surucu(page, info);
    await sahteOturum(page, KURS_IZINLERI);
    const uclar = await sahteDersUclari(page);
    await page.goto("/ogretmenler");
    await s.yerlesimDogrula();
    await expect(page.getByRole("link", { name: /Ayşe Hoca/ })).toBeVisible();
    if (s.mobil) await expect(page.getByRole("table")).toHaveCount(0);
    else await expect(page.getByRole("table")).toBeVisible();
    await tasmaYok(page);
    await gorsel(page, `${info.project.name}-ogretmenler`);

    await s.dokun(page.getByRole("button", { name: "Öğretmen ekle" }));
    await s.ogretmenDoldur({ ad: "Yeni Hoca", eposta: "yeni@ornek.test", telefon: "05551234567", brans: "Matematik" });
    const onay = page.getByRole("dialog", { name: "Öğretmeni ekle" });
    await onay.getByLabel("Gerekçe").fill("Yeni başladı");
    await gorsel(page, `${info.project.name}-ogretmen-onay`);
    await s.dokun(onay.getByRole("button", { name: "Öğretmeni ekle" }));
    const guvenlik = page.getByRole("dialog", { name: "Güvenlik onayı" });
    await guvenlik.getByLabel("Şifre").fill("e2e-sahte-sifre");
    await sifreDomdaYok(page, guvenlik.getByLabel("Şifre"), "e2e-sahte-sifre");
    await s.dokun(guvenlik.getByRole("button", { name: "Onayla ve devam et" }));

    const davet = page.getByRole("dialog", { name: "Davet bağlantısı" });
    await expect(davet).toContainText(`/davet#${SAHTE_BELIRTEC}`);
    await expect(davet.getByRole("button", { name: s.davetEylemi })).toBeVisible();
    await gorsel(page, `${info.project.name}-ogretmen-davet`);
    await davetIziYok(page, SAHTE_BELIRTEC);
    await tasmaYok(page);
    expect(uclar.yazmalar.at(-1)).toMatchObject({ yol: "/ogretmenler", g: { adSoyad: "Yeni Hoca", gerekce: "Yeni başladı" } });
    await s.dokun(davet.getByRole("button", { name: "Kapat" }));
    await expect(page.getByRole("link", { name: /Yeni Hoca/ })).toBeVisible();

    await s.dokun(page.getByRole("link", { name: /Ayşe Hoca/ }));
    await expect(page.getByRole("heading", { name: "Ayşe Hoca" })).toBeVisible();
    await expect(page).toHaveURL(/\/ogretmenler\/o1$/);
    await gorsel(page, `${info.project.name}-ogretmen-detay`);
    await tasmaYok(page);
  });

  test("telefon başka hesapta: onayda kalır, metni net", async ({ page }, info) => {
    const s = surucu(page, info);
    await sahteOturum(page, KURS_IZINLERI);
    await sahteDersUclari(page, (yol) => (yol === "/ogretmenler" ? { status: 409, govde: { kod: "CAKISMA", parametreler: { alan: "telefon" } } } : null));
    await page.goto("/ogretmenler");
    await s.dokun(page.getByRole("button", { name: "Öğretmen ekle" }));
    await s.ogretmenDoldur({ ad: "Yeni Hoca", eposta: "yeni@ornek.test", telefon: "05551234567", brans: "Matematik" });
    const onay = page.getByRole("dialog", { name: "Öğretmeni ekle" });
    await onay.getByLabel("Gerekçe").fill("Yeni başladı");
    await s.dokun(onay.getByRole("button", { name: "Öğretmeni ekle" }));
    await expect(onay.getByRole("alert")).toContainText("Bu telefon başka bir hesapta kayıtlı");
  });
});
