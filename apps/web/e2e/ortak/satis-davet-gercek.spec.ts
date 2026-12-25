import { expect, test, type Page } from "@playwright/test";
import { girisYap, parola, tasmaYok, YONETICI } from "../yardimci";
import { satisTohumu } from "../veri";
import { surucu } from "./surucu";

/**
 * Kararlar/19, gerçek API. Sahte verili testler sunucunun gerçek yanıtını görmediği için Paketler ve Yeni satış ekranı hiç açılmıyor, veli hiç giriş yapamıyor,
 * iade talebi hiç açılamıyordu. Bu senaryo üçünü baştan sona yürür: paket ekle, sat, onayla, iade sınırını gör, veliyi davet et, veli girip paketi görsün.
 */
test("paket, satış, onay, iade ön izlemesi ve veli daveti uçtan uca", async ({ browser }, info) => {
  test.skip(info.project.name === "mobil-yatay", "Gerçek API senaryosu iki yerleşimde yeter");
  test.setTimeout(80_000);
  const t = await satisTohumu();
  const paket = `Satış paketi ${t.ek}`;
  const ac = async (eposta: string, yol: string) => {
    const baglam = await browser.newContext(info.project.use);
    const page = await baglam.newPage();
    await page.goto(yol);
    await girisYap(page, eposta);
    return { page, ...surucu(page, info), kapat: () => baglam.close() };
  };
  /** Gerekçe (isteniyorsa) ve gerekirse şifre onayı. */
  const hassas = async (page: Page, dokun: (l: ReturnType<Page["getByRole"]>) => Promise<void>, dugme: string, sonuc: ReturnType<Page["getByText"]>, gerekceli = true) => {
    if (gerekceli) await page.getByLabel(/Gerekçe/).fill("E2E gerekçe");
    await dokun(page.getByRole("dialog").getByRole("button", { name: dugme, exact: true }));
    const guvenlik = page.getByRole("dialog", { name: "Güvenlik onayı" });
    await expect(guvenlik.or(sonuc).first()).toBeVisible();
    if (await guvenlik.isVisible()) {
      await guvenlik.getByLabel("Şifre").fill(parola());
      await dokun(guvenlik.getByRole("button", { name: "Onayla ve devam et" }));
    }
    await expect(sonuc).toBeVisible();
  };

  // 1) Paket: liste gerçek API yanıtıyla açılır, yeni paket eklenir.
  const y = await ac(YONETICI, "/paketler");
  await y.dokun(y.page.getByRole("button", { name: "Paket ekle" }).first());
  await y.page.getByLabel("Paket adı").fill(paket);
  await y.page.getByRole("combobox", { name: "Branş", exact: true }).selectOption({ label: t.brans });
  await y.page.getByLabel("Ders sayısı").fill("8");
  await y.page.getByLabel("Liste fiyatı (₺)").fill("4500,50");
  await tasmaYok(y.page);
  await y.dokun(y.page.getByRole("button", { name: "Kaydet", exact: true }));
  await expect(y.page.getByText(`${paket} eklendi.`)).toBeVisible();
  await expect(y.page.getByLabel("Paket adı")).toHaveCount(0); // form kapanırken uygulama geri gider: bitmeden sayfa değiştirme

  // 2) Elden satış. Mobilde aynı form üç adım: kim ve ne, tutar, ödeme.
  await y.page.goto("/satis/yeni");
  const ileri = async () => { if (y.mobil) await y.dokun(y.page.getByRole("button", { name: "İleri", exact: true })); };
  await y.page.getByLabel("Öğrenci ara").fill(t.ogrenci);
  await y.dokun(y.page.getByRole("button", { name: new RegExp(`^${t.ogrenci}`) }));
  await y.dokun(y.page.getByRole("button", { name: new RegExp(`^${paket}`) }));
  await ileri();
  await ileri();
  await y.dokun(y.page.getByRole("button", { name: "Elden (makbuz)" }));
  await y.page.getByLabel(/Makbuz no/).fill(`MKB-${t.ek}`);
  await tasmaYok(y.page);
  await y.dokun(y.page.getByRole("button", { name: "Satışı kaydet" }));
  await expect(y.page.getByText(`${t.ogrenci} için ₺4.500,50 tutarında ödeme onay bekliyor.`)).toBeVisible();

  // 3) İkinci kişi (Finans) onaylar.
  const f = await ac("finans@gelistirme.test", "/finans");
  if (f.mobil) {
    // Mobil tek kart gösterir: sıra "Sonraki" ile gezilir.
    const kart = f.page.getByRole("region", { name: /^Ödeme \d+ \/ \d+$/ });
    await expect(kart).toBeVisible();
    for (let i = 0; i < 40 && !(await kart.getByText(t.ogrenci).first().isVisible()); i++) await f.dokun(f.page.getByRole("button", { name: "Sonraki" }));
    await expect(kart.getByText(t.ogrenci).first()).toBeVisible();
  } else await f.dokun(f.page.getByRole("button", { name: new RegExp(t.ogrenci) }).first());
  const onayla = f.page.getByRole("button", { name: "Onayla…", exact: true });
  await expect(onayla).toBeEnabled();
  await f.dokun(onayla);
  await hassas(f.page, f.dokun, "Ödemeyi onayla", f.page.getByText(new RegExp(`${t.ogrenci} · ₺4\\.500,50 onaylandı`)), false);

  // 4) İade ön izlemesi: kullanılmamış paketin tamamı iade edilebilir; kısmi seçimde tutar değişir.
  await f.page.goto("/finans/iade");
  await f.dokun(f.page.getByRole("button", { name: "Yeni iade talebi" }));
  await f.page.getByRole("combobox", { name: "Öğrenci", exact: true }).selectOption({ label: t.ogrenci });
  await f.page.getByRole("combobox", { name: "Paket", exact: true }).selectOption({ index: 1 });
  await expect(f.page.getByText(/iade edilebilir: 8 ders/)).toBeVisible();
  await f.page.getByLabel("İade edilecek ders").fill("2");
  await expect(f.page.getByText("₺1.125,12")).toBeVisible();
  await f.kapat();

  // 5) Veli daveti: yönetici bağlantıyı üretir, veli şifresini belirleyip girer ve çocuğunun ödemesini görür.
  await y.page.goto("/ogrenciler");
  await y.page.getByLabel(/ara/i).first().fill(t.ogrenci);
  await y.dokun(y.page.getByRole("main").getByText(t.ogrenci).first());
  await expect(y.page.getByText("Henüz giriş yapmadı")).toBeVisible();
  await y.dokun(y.page.getByRole("button", { name: "Davet et" }));
  await y.dokun(y.page.getByRole("button", { name: "Devam et" }));
  await hassas(y.page, y.dokun, "Davet bağlantısı oluştur", y.page.locator(".pd-baglanti"));
  const baglanti = (await y.page.locator(".pd-baglanti").textContent())!.trim();
  await y.kapat();

  const baglam = await browser.newContext(info.project.use);
  const v = await baglam.newPage();
  await v.goto(baglanti);
  await v.getByLabel("Yeni şifre", { exact: true }).fill(parola());
  await v.getByLabel("Yeni şifre (tekrar)").fill(parola());
  await v.getByRole("button", { name: "Şifreyi kaydet" }).click();
  await expect(v.getByRole("status")).toContainText("Şifreniz oluşturuldu");
  await v.goto("/cocuk-odemeler");
  await girisYap(v, t.veliEposta);
  await expect(v.getByText("₺4.500,50").first()).toBeVisible();
  await tasmaYok(v);
  await baglam.close();
});
