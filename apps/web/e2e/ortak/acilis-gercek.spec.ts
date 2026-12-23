import { randomBytes } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { girisYap, gorsel, gunlukBoyutu, json, kodBekle, parola, sifreDomdaYok, tasmaYok, YONETICI } from "../yardimci";
import { acilisTohumu, girisSayaclariniSifirla } from "../veri";
import { surucu } from "./surucu";

/** Kararlar/16, gerçek API: ilk sayfa, ders bağlantısı, havale bilgisi, şifre değiştirme / unuttum / yönetim bağlantısı. Web ve mobil ayrı yerleşim, aynı senaryo. */
const ORNEK_IBAN = "TR330006100519786457841326"; // belgelerde kullanılan örnek, gerçek hesap değil
const yeniSifre = () => `E2e!${randomBytes(9).toString("base64url")}`;

test.describe("Açılış eksikleri (gerçek API)", () => {
  test.beforeEach(({}, info) => { test.skip(info.project.name === "mobil-yatay", "Gerçek API senaryosu iki yerleşimde yeter"); });

  async function derseGir(page: Page, dugme: string, dokun: (l: ReturnType<Page["getByRole"]>) => Promise<void>) {
    await page.context().route("https://zoom.us/**", (r) => r.fulfill({ contentType: "text/html", body: "ders" }));
    const [sekme] = await Promise.all([page.waitForEvent("popup"), dokun(page.getByRole("button", { name: dugme }).first())]);
    await expect.poll(() => sekme.url()).toBe("https://zoom.us/j/1234567890");
    expect(await sekme.evaluate(() => window.opener)).toBeNull();
    await sekme.close();
  }

  test("öğrenci, veli ve öğretmen ilk sayfasında dersini görür ve derse girer", async ({ browser }, info) => {
    test.setTimeout(120_000);
    const t = await acilisTohumu();
    for (const [kim, eposta, yol, dugme] of [["ogrenci", t.ogrenci, "/ana", "Derse katıl"], ["veli", t.veli, "/cocuk-genel", "Derse katıl"], ["ogretmen", t.ogretmen, "/bugun", "Derse gir"]] as const) {
      const baglam = await browser.newContext(info.project.use);
      const page = await baglam.newPage();
      const s = surucu(page, info);
      await page.goto("/");
      await girisYap(page, eposta);
      await expect(page).toHaveURL(new RegExp(`${yol}$`));
      await expect(page.getByText(t.kurs).first()).toBeVisible();
      await expect(page.getByRole("button", { name: dugme }).first()).toBeVisible();
      await tasmaYok(page);
      await gorsel(page, `${info.project.name}-${kim}-ilk`);
      await derseGir(page, dugme, s.dokun);
      await baglam.close();
    }
  });

  test("yönetim havale bilgisini girer, öğrenci görür; kaldırınca akademiye yönlendirilir", async ({ page }, info) => {
    test.setTimeout(90_000);
    const { mobil, dokun } = surucu(page, info);
    await page.goto("/ayarlar");
    await girisYap(page, YONETICI);
    const ac = async () => { if (mobil) await dokun(page.getByRole("button", { name: /Hesap bilgileri/ })); };
    const onayla = async (ad: string) => {
      const onay = page.getByRole("dialog", { name: /Havale bilgilerini/ });
      await onay.getByLabel("Gerekçe").fill("E2E havale");
      await dokun(onay.getByRole("button", { name: ad }));
      const guvenlik = page.getByRole("dialog", { name: "Güvenlik onayı" });
      await expect(guvenlik.or(page.getByRole("status")).first()).toBeVisible();
      if (await guvenlik.isVisible()) {
        await guvenlik.getByLabel("Şifre").fill(parola());
        await dokun(guvenlik.getByRole("button", { name: "Onayla ve devam et" }));
      }
      await expect(page.getByText(/Havale bilgileri (kaydedildi|kaldırıldı)\./)).toBeVisible();
    };
    await ac();
    await expect(page.getByText(/Henüz girilmedi/)).toBeVisible();
    await dokun(page.getByRole("button", { name: "Hesap bilgisi ekle" }));
    await page.getByLabel("Hesap sahibi").fill("Örnek Akademi");
    await page.getByLabel("Banka", { exact: true }).fill("Örnek Banka");
    await page.getByLabel("IBAN").fill(ORNEK_IBAN);
    await gorsel(page, `${info.project.name}-havale-form`);
    await dokun(page.getByRole("button", { name: "Devam et" }));
    await onayla("Bilgileri kaydet");
    await expect(page.getByText("TR33 0006 1005 1978 6457 8413 26")).toBeVisible();
    await gorsel(page, `${info.project.name}-havale`);
    await tasmaYok(page);
    await dokun(page.getByRole("button", { name: "Kaldır" }));
    await onayla("Bilgileri kaldır");
    await expect(page.getByText(/Henüz girilmedi/)).toBeVisible();
  });

  test("öğrenci ödeme ekranında hesap bilgisi (arayüz, sahte ödeme yanıtı)", async ({ page }, info) => {
    const t = await acilisTohumu();
    await page.route(/\/odemelerim$/, (r) => (r.request().resourceType() !== "fetch" ? r.fallback() : r.fulfill(json({
      odemeler: [{ odemeId: "o1", satisId: "s1", dersSayisi: 8, netKurus: 800_000, yontem: "havale", durum: "bekleniyor", eslestirmeKodu: "AKD-7K4Q2M9X", araNot: null, retNedeni: null, dekont: null, olusmaAt: new Date().toISOString() }],
      banka: { hesapSahibi: "Örnek Akademi", bankaAdi: "Örnek Banka", iban: ORNEK_IBAN },
    }))));
    await page.goto("/haklarim");
    await girisYap(page, t.ogrenci);
    await expect(page.getByText("TR33 0006 1005 1978 6457 8413 26")).toBeVisible();
    await tasmaYok(page);
    await gorsel(page, `${info.project.name}-odeme`);
  });

  test("şifre: değiştir, unuttum (kodla) ve yönetimin bağlantısı; her adımda eski şifre biter", async ({ page, browser }, info) => {
    test.setTimeout(150_000);
    const { dokun } = surucu(page, info);
    const t = await acilisTohumu();
    const giris = async (p: Page, sifre: string) => {
      await girisSayaclariniSifirla();
      await p.getByLabel("E-posta").fill(t.ogrenci);
      await p.getByLabel("Şifre", { exact: true }).fill(sifre);
      const bas = gunlukBoyutu();
      await dokun(p.getByRole("button", { name: "Devam et" }));
      await p.getByLabel("Doğrulama kodu").fill(await kodBekle(bas));
      await dokun(p.getByRole("button", { name: "Giriş yap" }));
      await expect(p).toHaveURL(/\/ana$/);
    };
    // 1) Oturum içinde değiştir
    await page.goto("/");
    await girisYap(page, t.ogrenci);
    await expect(page).toHaveURL(/\/ana$/);
    await page.goto("/profil");
    await dokun(page.getByRole("link", { name: "Şifremi değiştir" }));
    const bir = yeniSifre();
    await page.getByLabel("Şimdiki şifre").fill(parola());
    await page.getByLabel("Yeni şifre", { exact: true }).fill(bir);
    await page.getByLabel("Yeni şifre (tekrar)").fill(bir);
    await sifreDomdaYok(page, page.getByLabel("Yeni şifre", { exact: true }), bir);
    await gorsel(page, `${info.project.name}-sifre`);
    await dokun(page.getByRole("button", { name: "Şifreyi değiştir" }));
    await expect(page.getByText(/Şifreniz değişti\./)).toBeVisible();
    await page.goto("/ana"); // bu oturum açık kaldı
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    // 2) Unuttum, başka cihazda
    const baglam = await browser.newContext(info.project.use);
    const p2 = await baglam.newPage();
    await p2.goto("/giris");
    await gorsel(p2, `${info.project.name}-giris`);
    await dokun(p2.getByRole("link", { name: "Şifremi unuttum" }));
    await expect(p2.getByRole("heading", { name: "Şifremi unuttum" })).toBeVisible(); // giriş ekranında da "E-posta" kutusu var: yeni ekran beklenir
    await p2.getByLabel("E-posta").fill(t.ogrenci);
    const bas = gunlukBoyutu();
    await dokun(p2.getByRole("button", { name: "Kod gönder" }));
    await p2.getByLabel("Doğrulama kodu").fill(await kodBekle(bas));
    const iki = yeniSifre();
    await p2.getByLabel("Yeni şifre", { exact: true }).fill(iki);
    await p2.getByLabel("Yeni şifre (tekrar)").fill(iki);
    await gorsel(p2, `${info.project.name}-unuttum`);
    await tasmaYok(p2);
    await dokun(p2.getByRole("button", { name: "Şifreyi kaydet" }));
    await expect(p2.getByRole("status")).toContainText("Şifreniz değişti");
    await giris(p2, iki);
    await page.goto("/ana"); // ilk cihazdaki oturum kapandı
    await expect(page.getByRole("heading", { name: "Giriş yap" })).toBeVisible();

    // 3) Yönetimin tek kullanımlık bağlantısı
    await page.goto(`/ogrenciler/${t.ogrenciId}`);
    await girisYap(page, YONETICI);
    await dokun(page.getByRole("button", { name: "Şifre yenileme bağlantısı" }));
    const onay = page.getByRole("dialog", { name: "Şifre yenileme bağlantısı" });
    await onay.getByLabel("Gerekçe").fill("E2E telefonla istedi");
    await dokun(onay.getByRole("button", { name: "Bağlantı oluştur" }));
    const guvenlik = page.getByRole("dialog", { name: "Güvenlik onayı" });
    const adres = page.locator(".pd-baglanti");
    await expect(guvenlik.or(adres).first()).toBeVisible();
    if (await guvenlik.isVisible()) {
      await guvenlik.getByLabel("Şifre").fill(parola());
      await dokun(guvenlik.getByRole("button", { name: "Onayla ve devam et" }));
    }
    const baglanti = (await adres.textContent())!;
    const p3 = await baglam.newPage();
    await p3.goto(baglanti);
    await expect(p3.getByRole("heading", { name: "Yeni şifrenizi belirleyin" })).toBeVisible();
    expect(new URL(p3.url()).hash).toBe("");
    const uc = yeniSifre();
    await p3.getByLabel("Yeni şifre", { exact: true }).fill(uc);
    await p3.getByLabel("Yeni şifre (tekrar)").fill(uc);
    await dokun(p3.getByRole("button", { name: "Şifreyi kaydet" }));
    await expect.poll(() => new URL(p3.url()).pathname).not.toBe("/sifre-yenile");
    const temiz = await browser.newContext(info.project.use);
    const p4 = await temiz.newPage();
    await p4.goto(baglanti);
    const ikinciKez = yeniSifre();
    await p4.getByLabel("Yeni şifre", { exact: true }).fill(ikinciKez);
    await p4.getByLabel("Yeni şifre (tekrar)").fill(ikinciKez);
    await dokun(p4.getByRole("button", { name: "Şifreyi kaydet" }));
    await expect(p4.getByRole("alert")).toContainText("bağlantısı kullanılamıyor");
    await dokun(p4.getByRole("link", { name: "Giriş ekranına dön" }));
    await giris(p4, uc);
    await temiz.close();
    await baglam.close();
  });
});
