import { expect, test, type Page } from "@playwright/test";
import { girisYap, gorsel, parola, tasmaYok, YONETICI } from "../yardimci";
import { veliTohumu } from "../veri";
import { surucu } from "./surucu";

/** Kararlar/17, gerçek API: yönetim metinleri girer; veli metni okur, çocuğu adına randevu alıp bırakır, dekont yükler, kayıt izni verir; öğretmen kaydı ekler, veli izler. */
const KAYIT = "https://us02web.zoom.us/rec/share/e2e-deneme";
const PDF = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n");

test("veli işlemleri, KVKK metni ve ders kaydı uçtan uca", async ({ browser }, info) => {
  test.skip(info.project.name === "mobil-yatay", "Gerçek API senaryosu iki yerleşimde yeter");
  test.setTimeout(180_000);
  const ad = info.project.name;
  const t = await veliTohumu();
  const damga = Date.now();
  const ac = async (eposta: string, yol: string) => {
    const baglam = await browser.newContext(info.project.use);
    const page = await baglam.newPage();
    await page.goto(yol);
    await girisYap(page, eposta);
    return { page, ...surucu(page, info), kapat: () => baglam.close() };
  };
  const bak = async (page: Page, isim: string) => { await tasmaYok(page); await gorsel(page, `${ad}-${isim}`); };

  // 1) Yönetim iki metni girer (deneme metni; gerçek metin kullanıcıdan gelir).
  const y = await ac(YONETICI, "/ayarlar");
  for (const [baslik, metin] of [["KVKK aydınlatma metni", "DENEME aydınlatma metni"], ["Ders kaydı izin metni", "DENEME kayıt izni metni"]] as const) {
    const dugme = y.page.getByRole("button", { name: new RegExp(baslik) });
    await expect(dugme).toBeEnabled();
    await y.dokun(dugme);
    const form = y.page.getByRole("dialog", { name: baslik });
    await form.getByLabel("Metin").fill(`${metin} ${damga}\n\nİkinci paragraf.`);
    if (baslik.startsWith("KVKK")) await bak(y.page, "yasal-form");
    await y.dokun(form.getByRole("button", { name: "Devam et" }));
    const onay = y.page.getByRole("dialog", { name: new RegExp(baslik) });
    await onay.getByLabel("Gerekçe").fill("E2E metin");
    await y.dokun(onay.getByRole("button", { name: "Metni kaydet" }));
    const guvenlik = y.page.getByRole("dialog", { name: "Güvenlik onayı" });
    const tamam = y.page.getByText("Metin kaydedildi.");
    await expect(guvenlik.or(tamam).first()).toBeVisible();
    if (await guvenlik.isVisible()) {
      await guvenlik.getByLabel("Şifre").fill(parola());
      await y.dokun(guvenlik.getByRole("button", { name: "Onayla ve devam et" }));
    }
    await expect(tamam).toBeVisible();
  }
  await y.page.getByRole("region", { name: "Yasal metinler" }).scrollIntoViewIfNeeded();
  await bak(y.page, "yasal-ayar");
  await y.kapat();

  // 2) Girişsiz sayfa ve velinin okuması
  const acik = await browser.newContext(info.project.use);
  const p0 = await acik.newPage();
  await p0.goto("/giris");
  await expect(p0.getByRole("link", { name: "Kişisel verilerin korunması" })).toBeVisible();
  await bak(p0, "giris");
  await p0.goto("/aydinlatma");
  await expect(p0.getByText(new RegExp(`DENEME aydınlatma metni ${damga}`))).toBeVisible();
  await bak(p0, "aydinlatma");
  await acik.close();

  const v = await ac(t.veli, "/cocuk-genel");
  await expect(v.page.getByRole("button", { name: "Metni oku" })).toBeVisible();
  await expect(v.page.getByRole("heading", { name: "Ada" })).toBeVisible();
  await bak(v.page, "veli-genel");
  await v.dokun(v.page.getByRole("button", { name: "Metni oku" }));
  await expect(v.page.getByRole("dialog")).toContainText(`${damga}`);
  await bak(v.page, "aydinlatma-oku");
  await v.dokun(v.page.getByRole("button", { name: "Okudum" }));
  await expect(v.page.getByRole("button", { name: "Metni oku" })).toHaveCount(0);
  await v.page.reload();
  await expect(v.page.getByRole("heading", { name: "Ada" })).toBeVisible();
  await expect(v.page.getByRole("button", { name: "Metni oku" })).toHaveCount(0);

  // 3) Randevu al ve bırak
  await v.page.goto("/cocuk-program");
  await v.dokun(v.page.getByRole("main").getByRole("link", { name: "Ders bul" }));
  await expect(v.page.getByText("Randevu alınan öğrenci: Ada")).toBeVisible();
  await v.dokun(v.page.getByRole("button", { name: new RegExp(t.bulKurs) }));
  await expect(v.page.getByRole("button", { name: "Randevuyu onayla" })).toBeVisible();
  await bak(v.page, "veli-ders-bul");
  await v.dokun(v.page.getByRole("button", { name: "Randevuyu onayla" }));
  await v.dokun(v.page.getByRole("link", { name: "Ders programına git" }));
  const iptal = v.page.getByRole("button", { name: new RegExp(`İptal et: ${t.bulKurs}`) });
  await expect(iptal).toBeVisible();
  await bak(v.page, "veli-program");
  await v.dokun(iptal);
  await bak(v.page, "veli-iptal");
  await v.dokun(v.page.getByRole("dialog").getByRole("button", { name: "Randevuyu iptal et" }));
  await expect(v.page.getByText("Randevu iptal edildi, ders hakkı geri verildi.")).toBeVisible();
  await expect(v.page.getByText(t.bulKurs)).toHaveCount(0);

  // 4) Ödeme: kod ve dekont
  await v.page.goto("/cocuk-odemeler");
  await expect(v.page.getByText(t.kod)).toBeVisible();
  await bak(v.page, "veli-odeme");
  await v.page.getByLabel("Dekont dosyası").setInputFiles({ name: "dekont.pdf", mimeType: "application/pdf", buffer: PDF });
  await expect(v.page.getByText(/Dekontunuz alındı/)).toBeVisible();
  await expect(v.page.getByText("Ödeme kontrol ediliyor")).toBeVisible();
  await expect(v.page.getByRole("button", { name: /Dekont/ })).toHaveCount(0);

  // 5) İzin yokken öğretmen ekleyemez; izin verilince ekler, veli izler; izin geri alınınca kapanır
  const o = await ac(t.ogretmen, `/bugun/${t.kayitDersId}`);
  await expect(o.page.getByText("Bu dersi kaydetmeyin: 1 katılımcının kayıt izni yok.")).toBeVisible();
  await expect(o.page.getByRole("button", { name: "Kayıt bağlantısı ekle" })).toHaveCount(0);
  await v.page.goto("/profil");
  await v.dokun(v.page.getByRole("button", { name: "Metni oku ve izin ver: Ada" }));
  await bak(v.page, "kayit-izni");
  await v.dokun(v.page.getByRole("button", { name: "İzin veriyorum" }));
  await expect(v.page.getByText("İzin kaydedildi.")).toBeVisible();
  await bak(v.page, "veli-profil");
  await o.page.reload();
  await o.dokun(o.page.getByRole("button", { name: "Kayıt bağlantısı ekle" }));
  await o.page.getByLabel("Kayıt bağlantısı").fill(KAYIT);
  await bak(o.page, "ogretmen-kayit");
  await o.dokun(o.page.getByRole("region", { name: "Ders kaydı" }).getByRole("button", { name: "Kaydet" }));
  await expect(o.page.getByText(/Kayıt eklendi\. Derse katılanlar/)).toBeVisible();
  await o.kapat();

  await v.page.context().route(/zoom\.us\//, (r) => r.fulfill({ contentType: "text/html", body: "kayit" }));
  await v.page.goto("/cocuk-katilim");
  const izle = v.page.getByRole("button", { name: "Kaydı izle" });
  await expect(izle).toBeVisible();
  await bak(v.page, "veli-kayit");
  const [sekme] = await Promise.all([v.page.waitForEvent("popup"), v.dokun(izle)]);
  await expect.poll(() => sekme.url()).toBe(KAYIT);
  await sekme.close();
  await v.page.goto("/profil");
  await v.dokun(v.page.getByRole("button", { name: "İzni geri al: Ada" }));
  await expect(v.page.getByText(/İzin geri alındı/)).toBeVisible();
  await v.page.goto("/cocuk-katilim");
  await expect(v.page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(v.page.getByRole("button", { name: "Kaydı izle" })).toHaveCount(0);
  await v.kapat();
});
