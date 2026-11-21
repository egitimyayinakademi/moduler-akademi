import { expect, test, type Page } from "@playwright/test";
import { girisYap, gorsel, tasmaYok, YONETICI } from "../yardimci";
import { git } from "./dikey";
import { planTohumu, planTohumunuKapat } from "../veri";
import { surucu } from "./surucu";

const gunSonra = (n: number) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Istanbul" }).format(Date.now() + n * 86_400_000);

/**
 * Gerçek API + akademi_test: yönetici Dersler'den yeni ders planlar (canlı çakışma kontrolü, öğretmen çakışması reddi, haftalık seri) ve dersi düzenler
 * (saat değişimi: önce/sonra, kaydet). Web: Pencere; mobil: adım kabuğu ve alt sayfa. Veriyi bu senaryo üretir, yalnız yetkin öğretmenler ve kurs tohumdan gelir.
 */
test.describe("Ders sihirbazı ve düzenleme (gerçek API)", () => {
  test("yeni ders → çakışma reddi → seri → saat düzenleme", async ({ page }, info) => {
    test.skip(info.project.name === "mobil-yatay", "Gerçek API senaryosu iki yerleşimde yeter");
    test.setTimeout(240_000);
    const t = await planTohumu();
    const s = surucu(page, info);
    try {
      await page.goto("/dersler");
      await girisYap(page, YONETICI);
      await s.yerlesimDogrula();

      const planla = async (ogretmen: string, gun: string, saat: string, hafta = "1") => {
        await s.dokun(page.getByRole("button", { name: /Yeni ders/ }));
        const d = page.getByRole("dialog", { name: "Yeni ders" });
        await expect(d).toBeVisible();
        await d.getByLabel("Kurs").selectOption({ label: t.kurs });
        await d.getByLabel("Öğretmen").selectOption({ label: ogretmen });
        if (s.mobil) await s.dokun(d.getByRole("button", { name: "Devam" }));
        await d.getByLabel("Tarih").fill(gun);
        await d.getByLabel("Saat").fill(saat);
        if (hafta !== "1") await d.getByLabel("Kaç hafta tekrar").fill(hafta);
        return d;
      };
      const yayinla = async (d: ReturnType<Page["getByRole"]>, ad: RegExp | string) => {
        if (s.mobil) await s.dokun(d.getByRole("button", { name: "Devam" }));
        await s.dokun(d.getByRole("button", { name: ad }));
      };

      // 1) Tek ders: canlı kontrol temiz, yayınla.
      const gun = gunSonra(3);
      let d = await planla(t.ogretmenA, gun, "11:00");
      await expect(d.getByText("✓ Çakışma yok")).toBeVisible();
      await yayinla(d, "Dersi yayınla");
      await expect(page.getByRole("status").filter({ hasText: "Ders yayınlandı, öğrenciler görebilir." })).toBeVisible();
      await expect(page.getByRole("button", { name: new RegExp(t.kurs) }).first()).toBeVisible();

      // 2) Aynı öğretmen, kesişen saat: kart görünür, ana düğme kapanmaz, sunucu yine reddeder; form korunur.
      d = await planla(t.ogretmenA, gun, "11:30");
      await expect(d.getByText(/bu saatte başka derste/)).toBeVisible();
      await gorsel(page, `sihirbaz-cakisma-${info.project.name}`);
      await tasmaYok(page);
      const ana = d.getByRole("button", { name: "Dersi yayınla" });
      if (s.mobil) await s.dokun(d.getByRole("button", { name: "Devam" }));
      await expect(ana).toBeEnabled();
      await s.dokun(ana);
      await expect(d.getByText(/başka dersi var/)).toBeVisible();
      await page.reload();

      // 3) Başka öğretmenle 3 haftalık seri.
      d = await planla(t.ogretmenB, gunSonra(5), "15:00", "3");
      await expect(d.getByText("✓ Çakışma yok")).toBeVisible();
      await yayinla(d, "3 dersi yayınla");
      await expect(page.getByRole("status").filter({ hasText: "3 ders yayınlandı, öğrenciler görebilir." })).toBeVisible();

      // 4) Düzenleme: ilk dersin saatini değiştir, önce/sonra, kaydet.
      await git(page, "/dersler");
      await s.dokun(page.getByRole("button", { name: new RegExp(t.kurs) }).first());
      await s.dokun(page.getByRole("button", { name: "Düzenle" }));
      const du = page.getByRole("dialog", { name: "Dersi düzenle" });
      await du.getByLabel("Saat").fill("13:00");
      await s.dokun(du.getByRole("button", { name: "Değişiklikleri gözden geçir" }));
      await expect(du.getByText("Saat değişti")).toBeVisible();
      await gorsel(page, `duzenle-onay-${info.project.name}`);
      await tasmaYok(page);
      await s.dokun(du.getByRole("button", { name: "Değişikliği kaydet" }));
      await expect(page.getByRole("status").filter({ hasText: "Ders güncellendi." })).toBeVisible();
      await git(page, "/dersler");
      await expect(page.getByRole("main")).toContainText("13:00");
    } finally {
      await planTohumunuKapat(t);
    }
  });
});
