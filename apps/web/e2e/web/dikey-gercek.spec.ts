import { expect, test, type Page } from "@playwright/test";
import { OGRENCI, YONETICI } from "../yardimci";
import { git, oturumAc, temalarda } from "../ortak/dikey";
import { dikeyTohum } from "../veri";

/**
 * WEB, gerçek API + akademi_test (Faz 1 kapısı madde 6): yönetim dersi görür → öğrenci Ders Bul'dan randevu alır → Randevularım'da süre içinde iptal eder;
 * ikinci dersle ders iptali dalı; öğretmen yoklama alır ve dersi tamamlar; açık ve koyu temada mavi taraması. Mobil: ../mobil/dikey-gercek.spec.ts.
 */
test.describe("web: dikey dilim (gerçek API)", () => {
  test.setTimeout(240_000);
  // Giriş hız sınırı (hesap+IP 10/15 dk): öğrenci ve yönetici oturumları dosya başına bir kez açılır, testler paylaşır.
  test.describe.configure({ mode: "serial" });
  let ogr: Page;
  let yon: Page;
  test.beforeAll(async ({ browser }, info) => {
    ogr = await oturumAc(browser, info, OGRENCI, "/ders-bul");
    yon = await oturumAc(browser, info, YONETICI, "/dersler");
  });
  test.afterAll(async () => {
    await ogr?.context().close();
    await yon?.context().close();
  });

  test("randevu al → süre içinde iptal; ders iptali dalı; yönetim ve öğrenci ekranları", async () => {
    const t = await dikeyTohum();
    await git(ogr, "/ders-bul");
    await git(yon, "/dersler");

    // Yönetim: ders listede, panelde randevu yok.
    await yon.getByRole("button", { name: new RegExp(t.kursA) }).click();
    const panel = yon.getByRole("complementary", { name: "Ders ayrıntısı" });
    await expect(panel).toContainText(t.kursA);
    await expect(panel).toContainText("Randevusu olan öğrenci yok.");

    // Öğrenci: Ders Bul, hak satırı salt okunur, randevu.
    await expect(ogr.locator('[data-yerlesim="web"]').first()).toBeVisible();
    await ogr.getByRole("button", { name: new RegExp(t.kursA) }).click();
    const ozet = ogr.getByRole("complementary", { name: "Seçili ders" });
    await expect(ozet).toContainText("1 hak kullanılır");
    await expect(ozet.getByRole("combobox")).toHaveCount(0);
    await ozet.getByRole("button", { name: "Randevuyu onayla" }).click();
    await expect(ogr.getByRole("status").filter({ hasText: "Randevunuz onaylandı." })).toBeVisible();

    // Randevularım: gerçek liste, iptal.
    await git(ogr, "/randevularim");
    const satir = ogr.getByRole("row").filter({ hasText: t.kursA });
    await expect(satir).toBeVisible();
    await satir.getByRole("button").first().click();
    const detay = ogr.getByRole("complementary", { name: "Randevu ayrıntısı" });
    await expect(detay).toContainText("İptal için son zaman");
    await detay.getByRole("button", { name: "Randevuyu iptal et" }).click();
    await detay.getByRole("button", { name: "Hakkımı geri ver" }).click();
    await expect(ogr.getByRole("status").filter({ hasText: "Randevunuz iptal edildi, ders hakkınız geri verildi." })).toBeVisible();
    await expect(ogr.getByRole("row").filter({ hasText: t.kursA })).toHaveCount(0);

    // Ders iptali dalı: öğrenci B'yi alır, yönetim dersi iptal eder.
    await git(ogr, "/ders-bul");
    await ogr.getByRole("button", { name: new RegExp(t.kursB) }).click();
    await ogr.getByRole("complementary", { name: "Seçili ders" }).getByRole("button", { name: "Randevuyu onayla" }).click();
    await expect(ogr.getByRole("status").filter({ hasText: "Randevunuz onaylandı." })).toBeVisible();

    await yon.reload();
    await yon.getByRole("button", { name: new RegExp(t.kursB) }).click();
    const yonPanel = yon.getByRole("complementary", { name: "Ders ayrıntısı" });
    await expect(yonPanel.getByText("Öğrenci Geliştirme")).toBeVisible();
    await yonPanel.getByRole("button", { name: "Dersi iptal et" }).click();
    const iptal = yon.getByRole("dialog", { name: "Dersi iptal et" });
    await expect(iptal).toContainText("1 öğrenci etkilenir");
    await iptal.getByLabel("Gerekçe").fill("E2E ders iptali");
    await iptal.getByRole("button", { name: "Dersi iptal et" }).click();
    await expect(yon.getByRole("status").filter({ hasText: "Ders iptal edildi." })).toBeVisible();

    // Öğrenci artık yaklaşan listede B'yi görmez.
    await git(ogr, "/randevularim");
    await expect(ogr.getByRole("row").filter({ hasText: t.kursB })).toHaveCount(0);

  });

  test("öğretmen: Bugün'de süren ders, yoklama, eksikte uyarı, tamamla", async ({ browser }, info) => {
    const t = await dikeyTohum();
    const ogrt = await oturumAc(browser, info, t.ogretmen, "/bugun");
    await expect(ogrt.getByRole("heading", { name: "Bugün", level: 1 })).toBeVisible();
    // Süren ders tek yerde durur; yoklama girişi ders bloğundadır.
    const blok = ogrt.locator("section, article").filter({ hasText: t.kursY }).filter({ has: ogrt.getByRole("link", { name: "Yoklama gir" }) }).last();
    for (const ad of t.yoklamaOgrencileri) await expect(blok).toContainText(ad);
    await blok.getByRole("link", { name: "Yoklama gir" }).click();
    for (const ad of t.yoklamaOgrencileri) await expect(ogrt.getByText(ad)).toBeVisible();
    await expect(ogrt.getByText("0/2 girildi")).toBeVisible();

    // Eksikle tamamlanmaz: metin görünür, istek gitmez.
    await ogrt.getByRole("radiogroup", { name: `${t.yoklamaOgrencileri[0]} yoklaması` }).getByRole("radio", { name: /^Katıldı/ }).click();
    await ogrt.getByRole("button", { name: "Dersi tamamla" }).click();
    await expect(ogrt.getByText(/1 öğrencinin katılımı girilmedi/)).toBeVisible();

    await ogrt.getByRole("radiogroup", { name: `${t.yoklamaOgrencileri[1]} yoklaması` }).getByRole("radio", { name: /^Katılmadı/ }).click();
    await ogrt.getByRole("button", { name: "Dersi tamamla" }).click();
    const ozet = ogrt.getByRole("dialog", { name: "Yoklama özeti" });
    await expect(ozet).toContainText("Katıldı 1 · Geç katıldı 0 · Katılmadı 1");
    await expect(ozet).toContainText(`${t.yoklamaOgrencileri[1]} için ders hakkı geri verilmez.`);
    await ozet.getByRole("button", { name: "Dersi tamamla" }).click();
    await expect(ogrt.getByRole("status").filter({ hasText: "Ders tamamlandı." })).toBeVisible();
    await expect(ogrt.getByText("✓ Tamamlandı")).toBeVisible();
    await expect(ogrt.getByRole("radiogroup")).toHaveCount(0);
    // Öğretmen yanıtında kişi verisi yok.
    await expect(ogrt.locator("main")).not.toContainText(/@|\+90|doğum/i);
    await ogrt.context().close();
  });

  test("açık ve koyu tema: mavi tarama 0 (Ders Bul, Randevularım, Dersler, Öğretmen Bugün)", async ({ browser }, info) => {
    const t = await dikeyTohum();
    const ogrt = await oturumAc(browser, info, t.ogretmen, "/bugun");
    const kontroller: Array<[string, () => Promise<Record<"light" | "dark", string[]>>]> = [
      ["Ders Bul", () => temalarda(ogr, async () => { await git(ogr, "/ders-bul"); await expect(ogr.getByRole("heading", { name: "Ders bul" })).toBeVisible(); })],
      ["Randevularım", () => temalarda(ogr, async () => { await git(ogr, "/randevularim"); await expect(ogr.getByRole("heading", { name: "Randevularım" })).toBeVisible(); })],
      ["Dersler", () => temalarda(yon, async () => { await git(yon, "/dersler"); await expect(yon.getByRole("heading", { name: "Dersler" })).toBeVisible(); })],
      ["Öğretmen Bugün", () => temalarda(ogrt, async () => { await git(ogrt, "/bugun"); await expect(ogrt.getByRole("heading", { name: "Bugün", level: 1 })).toBeVisible(); })],
    ];
    for (const [ad, calistir] of kontroller) {
      const s = await calistir();
      expect(s.light, `${ad} açık tema`).toEqual([]);
      expect(s.dark, `${ad} koyu tema`).toEqual([]);
    }
    await ogrt.context().close();
  });
});
