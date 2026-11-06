import { randomBytes, randomInt } from "node:crypto";
import { expect, test } from "@playwright/test";
import { girisYap, kodBekle, gunlukBoyutu, parola, YONETICI } from "../yardimci";

/** WEB akışı, gerçek API + akademi_test: ekle, davet bağlantısıyla şifre belirle, yeni hesapla gir; denetimde gerekçe yalnız ayrıntıda. */
test.describe("web: Personel ve davet (gerçek API)", () => {
  test("Süper yönetici ekler, kişi davetle şifresini belirler ve girer; bağlantı ikinci kez çalışmaz", async ({ page }) => {
    test.setTimeout(90_000);
    const ek = randomBytes(4).toString("hex");
    const eposta = `davet-${ek}@e2e.test`;
    const ad = `Davetli ${ek}`;
    const telefon = `055${String(randomInt(10_000_000, 99_999_999))}`;
    const yeniSifre = `E2e-${randomBytes(9).toString("hex")}`;
    const gerekce = `E2E gerekce ${ek}`;

    await page.goto("/personel");
    await girisYap(page, YONETICI);
    await expect(page.getByRole("table")).toContainText("Süper yönetici");

    await page.getByRole("button", { name: "Personel ekle" }).click();
    const panel = page.getByRole("complementary", { name: "Personel ayrıntısı" });
    await panel.getByLabel("Ad soyad").fill(ad);
    await panel.getByLabel("E-posta").fill(eposta);
    await panel.getByLabel("Telefon").fill(telefon);
    await panel.getByRole("checkbox", { name: /Planlama/ }).check();
    await panel.getByRole("button", { name: "Devam et" }).click();
    const onay = page.getByRole("dialog", { name: "Personeli ekle" });
    await onay.getByLabel("Gerekçe").fill(gerekce);
    await onay.getByRole("button", { name: "Personeli ekle" }).click();

    const guvenlik = page.getByRole("dialog", { name: "Güvenlik onayı" });
    const davet = page.getByRole("dialog", { name: "Davet bağlantısı" });
    await expect(guvenlik.or(davet)).toBeVisible();
    if (await guvenlik.isVisible()) {
      await guvenlik.getByLabel("Şifre").fill(parola());
      await guvenlik.getByRole("button", { name: "Onayla ve devam et" }).click();
    }
    const baglanti = (await davet.locator(".pd-baglanti").textContent())!;
    expect(new URL(baglanti).pathname).toBe("/davet");
    expect(new URL(baglanti).hash.length).toBeGreaterThan(10);
    await davet.getByRole("button", { name: "Kapat" }).click();
    await expect(page.getByRole("table")).toContainText(ad);
    await expect(page.getByRole("table")).toContainText("Davet bekliyor");

    // Denetim: gerekçe listede yok, ayrıntıda var.
    await page.getByRole("link", { name: "Denetim Kaydı" }).click();
    const tablo = page.getByRole("table");
    await expect(tablo).toContainText("Personel eklendi");
    await expect(page.locator("body")).not.toContainText(gerekce);
    await tablo.getByRole("row").filter({ hasText: "Personel eklendi" }).first().getByRole("button").click();
    await expect(page.getByRole("complementary", { name: "Kayıt ayrıntısı" })).toContainText(gerekce);

    await page.getByRole("button", { name: "Çıkış yap" }).click();
    await expect(page.getByRole("heading", { name: "Giriş yap" })).toBeVisible();

    // Davet: adres temizlenir, politika sunucuda da işler, şifre belirlenir.
    await page.goto(baglanti);
    await expect(page.getByRole("heading", { name: "Şifrenizi belirleyin" })).toBeVisible();
    expect(new URL(page.url()).hash).toBe("");
    await page.getByLabel("Yeni şifre", { exact: true }).fill(`x-${eposta}-x`);
    await page.getByLabel("Yeni şifre (tekrar)").fill(`x-${eposta}-x`);
    await page.getByRole("button", { name: "Şifreyi kaydet" }).click();
    await expect(page.getByText("Şifre e-postanızı içeremez.")).toBeVisible();

    await page.getByLabel("Yeni şifre", { exact: true }).fill(yeniSifre);
    await page.getByLabel("Yeni şifre (tekrar)").fill(yeniSifre);
    await page.getByRole("button", { name: "Şifreyi kaydet" }).click();
    await expect(page.getByRole("status")).toContainText("Şifreniz oluşturuldu");

    // Yeni hesapla iki adımlı giriş.
    await page.getByLabel("E-posta").fill(eposta);
    await page.getByLabel("Şifre", { exact: true }).fill(yeniSifre);
    const baslangic = gunlukBoyutu();
    await page.getByRole("button", { name: "Devam et" }).click();
    await page.getByLabel("Doğrulama kodu").fill(await kodBekle(baslangic));
    await page.getByRole("button", { name: "Giriş yap" }).click();
    await expect(page.getByRole("navigation", { name: "Ana menü" })).toContainText(ad);
    await expect(page.getByRole("link", { name: "Personel" })).toHaveCount(0);
    await page.getByRole("button", { name: "Çıkış yap" }).click();

    // Tek kullanımlık: aynı bağlantı nedeni belli etmeyen metne düşer.
    await page.goto(baglanti);
    await page.getByLabel("Yeni şifre", { exact: true }).fill(yeniSifre);
    await page.getByLabel("Yeni şifre (tekrar)").fill(yeniSifre);
    await page.getByRole("button", { name: "Şifreyi kaydet" }).click();
    await expect(page.getByRole("alert")).toContainText("Bu davet bağlantısı kullanılamıyor");
  });

  test("sayfa isteği JSON değil ekran; /davet API'ye gitmez", async ({ page, request }) => {
    const sayfa = await request.get("/personel", { headers: { Accept: "text/html" } });
    expect(sayfa.headers()["content-type"]).toContain("text/html");
    const api = await request.get("/personel", { headers: { Accept: "application/json" } });
    expect(api.status()).toBe(401);
    const davet = await request.get("/davet", { headers: { Accept: "text/html" } });
    expect(await davet.text()).toContain('id="root"');
    await page.goto("/davet");
    await expect(page.getByRole("alert")).toContainText("Bu davet bağlantısı kullanılamıyor");
  });
});
