import { expect, test, type Page } from "@playwright/test";
import { OGRENCI, YONETICI } from "../yardimci";
import { git, oturumAc, temalarda } from "../ortak/dikey";
import { dikeyTohum } from "../veri";

/**
 * MOBİL (375×812, dokunma), gerçek API + akademi_test (Faz 1 kapısı madde 6): Ders Bul alt sayfasından randevu → Randevularım alt sayfasında iptal;
 * ders iptali dalı (yönetim, mobil Dersler); öğretmen yoklama (ad altında 3 düğme, sabit çubuk); açık/koyu temada mavi taraması. Web: ../web/dikey-gercek.spec.ts.
 */
test.describe("mobil: dikey dilim (gerçek API)", () => {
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

  test("randevu al → süre içinde iptal; ders iptali dalı", async () => {
    const t = await dikeyTohum();
    await git(ogr, "/ders-bul");
    await git(yon, "/dersler");

    // Yönetim (mobil Dersler): ders satırı, alt sayfa, randevusu yok.
    await expect(yon.locator('[data-yerlesim="mobile"]').first()).toBeVisible();
    await yon.getByRole("button", { name: new RegExp(t.kursA) }).tap();
    const yonSayfa = yon.getByRole("dialog", { name: "Ders ayrıntısı" });
    await expect(yonSayfa).toContainText(t.kursA);
    await expect(yonSayfa).toContainText("Randevusu olan öğrenci yok.");
    await yonSayfa.getByRole("button", { name: "Kapat" }).tap();

    // Öğrenci: satıra dokun → alt sayfa özet → onay (tek dokunuşla randevu oluşmaz).
    await ogr.getByRole("button", { name: new RegExp(t.kursA) }).tap();
    const sayfa = ogr.getByRole("dialog", { name: "Seçili ders" });
    await expect(sayfa).toContainText("1 hak kullanılır");
    await sayfa.getByRole("button", { name: "Randevuyu onayla" }).tap();
    await expect(ogr.getByRole("status").filter({ hasText: "Randevunuz onaylandı." })).toBeVisible();

    // Randevularım: günlere ayrılmış ajanda, alt sayfa, iki adımlı iptal.
    await git(ogr, "/randevularim");
    await ogr.getByRole("button", { name: new RegExp(t.kursA) }).tap();
    const detay = ogr.getByRole("dialog", { name: "Randevu ayrıntısı" });
    await expect(detay).toContainText("İptal için son zaman");
    await detay.getByRole("button", { name: "İptal et" }).tap();
    await detay.getByRole("button", { name: "Hakkımı geri ver" }).tap();
    await expect(ogr.getByRole("status").filter({ hasText: "Randevunuz iptal edildi, ders hakkınız geri verildi." })).toBeVisible();
    await expect(ogr.getByRole("button", { name: new RegExp(t.kursA) })).toHaveCount(0);

    // Ders iptali dalı.
    await git(ogr, "/ders-bul");
    await ogr.getByRole("button", { name: new RegExp(t.kursB) }).tap();
    await ogr.getByRole("dialog", { name: "Seçili ders" }).getByRole("button", { name: "Randevuyu onayla" }).tap();
    await expect(ogr.getByRole("status").filter({ hasText: "Randevunuz onaylandı." })).toBeVisible();

    await yon.reload();
    await yon.getByRole("button", { name: new RegExp(t.kursB) }).tap();
    const yonB = yon.getByRole("dialog", { name: "Ders ayrıntısı" });
    await expect(yonB.getByText("Öğrenci Geliştirme")).toBeVisible();
    await yonB.getByRole("button", { name: "Dersi iptal et" }).tap();
    const iptal = yon.getByRole("dialog", { name: "Dersi iptal et" });
    await expect(iptal).toContainText("1 öğrenci etkilenir");
    await iptal.getByLabel("Gerekçe").fill("E2E ders iptali");
    await iptal.getByRole("button", { name: "Dersi iptal et" }).tap();
    await expect(yon.getByRole("status").filter({ hasText: "Ders iptal edildi." })).toBeVisible();

    await git(ogr, "/randevularim");
    await expect(ogr.getByRole("button", { name: new RegExp(t.kursB) })).toHaveCount(0);

  });

  test("öğretmen: Bugün'de süren dersten yoklama, ad altında 3 düğme, sabit çubuk, tamamla", async ({ browser }, info) => {
    const t = await dikeyTohum();
    const ogrt = await oturumAc(browser, info, t.ogretmen, "/bugun");
    const blok = ogrt.locator("section, article").filter({ hasText: t.kursY }).filter({ has: ogrt.getByRole("link", { name: "Yoklama gir" }) }).last();
    await blok.getByRole("link", { name: "Yoklama gir" }).tap();
    for (const ad of t.yoklamaOgrencileri) await expect(ogrt.getByText(ad)).toBeVisible();
    await expect(ogrt.getByRole("button", { name: /Dersi tamamla · 2 kaldı/ })).toBeVisible();

    // Düğmeler dokunma hedefi: en az 44 px.
    const radyo = ogrt.getByRole("radiogroup", { name: `${t.yoklamaOgrencileri[0]} yoklaması` }).getByRole("radio").first();
    expect((await radyo.boundingBox())!.height).toBeGreaterThanOrEqual(44);

    await ogrt.getByRole("button", { name: "Dersi tamamla · 2 kaldı" }).tap();
    await expect(ogrt.getByText(/2 öğrencinin katılımı girilmedi/)).toBeVisible();

    await ogrt.getByRole("radiogroup", { name: `${t.yoklamaOgrencileri[0]} yoklaması` }).getByRole("radio", { name: /^Katıldı/ }).tap();
    await ogrt.getByRole("radiogroup", { name: `${t.yoklamaOgrencileri[1]} yoklaması` }).getByRole("radio", { name: /^Geç katıldı/ }).tap();
    await ogrt.getByRole("button", { name: "Dersi tamamla" }).tap();
    const ozet = ogrt.getByRole("dialog", { name: "Yoklama özeti" });
    await expect(ozet).toContainText("Katıldı 1 · Geç katıldı 1 · Katılmadı 0");
    await ozet.getByRole("button", { name: "Dersi tamamla" }).tap();
    await expect(ogrt.getByRole("status").filter({ hasText: "Ders tamamlandı." })).toBeVisible();
    await expect(ogrt.getByRole("radiogroup")).toHaveCount(0);
    await ogrt.context().close();
  });

  test("açık ve koyu tema: mavi tarama 0, yatay taşma yok (Ders Bul, Randevularım, Dersler, Öğretmen Bugün)", async ({ browser }, info) => {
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
    for (const p of [ogr, yon, ogrt]) {
      const tasma = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(tasma, "yatay taşma").toBeLessThanOrEqual(1);
    }
    await ogrt.context().close();
  });
});
