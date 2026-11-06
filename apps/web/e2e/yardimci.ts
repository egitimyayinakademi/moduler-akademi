import { existsSync, openSync, readFileSync, readSync, closeSync, statSync } from "node:fs";
import { join } from "node:path";
import { expect, type Locator, type Page } from "@playwright/test";
import { API_GUNLUGU, PAROLA_DOSYASI, WEB_KOKU } from "./ortam";

export const OGRENCI = "ogrenci@gelistirme.test";
export const YONETICI = "super_yonetici@gelistirme.test";

/** Kurulumun ürettiği geçici parola; assert iletisine ve çıktıya yazılmaz. */
export function parola(): string {
  const p = /^GELISTIRME_PAROLASI=(.+)$/m.exec(readFileSync(PAROLA_DOSYASI, "utf8"))?.[1]?.trim();
  if (!p) throw new Error("Test parolası okunamadı");
  return p;
}

export const gunlukBoyutu = () => (existsSync(API_GUNLUGU) ? statSync(API_GUNLUGU).size : 0);

function gunlukten(baslangic: number): string {
  const boyut = gunlukBoyutu();
  if (boyut <= baslangic) return "";
  const fd = openSync(API_GUNLUGU, "r");
  try {
    const b = Buffer.alloc(boyut - baslangic);
    readSync(fd, b, 0, b.length, baslangic);
    return b.toString("utf8");
  } finally {
    closeSync(fd);
  }
}

/** Doğrulama kodu API süreç çıktısından okunur (geliştirme göndericisi günlüğe yazar). Tek işçi: sıradaki kod bu girişindir. */
export async function kodBekle(baslangic: number): Promise<string> {
  let kod = "";
  await expect
    .poll(
      () => {
        const eslesmeler = [...gunlukten(baslangic).matchAll(/"gelistirmeKodu":"(\d{6})"/g)];
        kod = eslesmeler.at(-1)?.[1] ?? "";
        return kod !== "";
      },
      { message: "API çıktısında doğrulama kodu görünmedi", timeout: 10_000 },
    )
    .toBe(true);
  return kod;
}

/** Gerçek API ile iki adımlı giriş; eposta/şifre + kod. */
export async function girisYap(page: Page, eposta: string) {
  await page.getByLabel("E-posta").fill(eposta);
  await page.getByLabel("Şifre", { exact: true }).fill(parola());
  const baslangic = gunlukBoyutu();
  await page.getByRole("button", { name: "Devam et" }).click();
  await expect(page.getByRole("heading", { name: "Kodu girin" })).toBeVisible();
  await page.getByLabel("Doğrulama kodu").fill(await kodBekle(baslangic));
  await page.getByRole("button", { name: "Giriş yap" }).click();
}

const AYAR_ZAMANI = "2026-11-06T09:00:00.000Z";

export function sahteAyarlar() {
  return [
    { anahtar: "iptal.ucretsiz_sure_saat", deger: 6, birim: "saat", surum: 1, guncellemeAt: AYAR_ZAMANI },
    { anahtar: "telafi.gecerlilik_gun", deger: 60, birim: "gun", surum: 1, guncellemeAt: AYAR_ZAMANI },
    { anahtar: "min_katilimci.kontrol_saat", deger: 24, birim: "saat", surum: 1, guncellemeAt: AYAR_ZAMANI },
    { anahtar: "katilim.girme_sure_saat", deger: 24, birim: "saat", surum: 1, guncellemeAt: AYAR_ZAMANI },
    { anahtar: "hak.bitis_bildirim_gun", deger: [7, 1], birim: "gun", surum: 1, guncellemeAt: AYAR_ZAMANI },
    { anahtar: "hatirlatma.saat", deger: [24, 1], birim: "saat", surum: 1, guncellemeAt: AYAR_ZAMANI },
  ];
}

const json = (govde: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(govde) });

/** "Sahte" senaryolar: oturum ve uçlar tarayıcıda taklit edilir; yalnız arayüzü sınar, API sözleşmesini değil. */
export async function sahteOturum(page: Page, izinler: string[]) {
  await page.route(`${WEB_KOKU}/oturum/ben`, (r) =>
    r.fulfill(json({ kullanici: { id: "k1", adSoyad: "Sahte Yönetici", hesapTuru: "yonetici", roller: ["super_yonetici"], izinler } })),
  );
}

/**
 * /ayarlar uçlarını taklit eder: ilk PUT 403 YENIDEN_DOGRULAMA_GEREKLI, şifre onayından sonra başarı.
 * Dönen `putlar` gelen gövdeleri, `dogrulamalar` şifre onayı sayısını tutar.
 */
export async function sahteAyarUclari(page: Page) {
  const ayarlar = sahteAyarlar();
  const durum = { putlar: [] as Array<{ yol: string; govde: Record<string, unknown> }>, dogrulamalar: 0, dogrulandi: false };
  await page.route(`${WEB_KOKU}/oturum/yeniden-dogrula`, (r) => {
    durum.dogrulamalar += 1;
    durum.dogrulandi = true;
    return r.fulfill({ status: 204 });
  });
  await page.route(`${WEB_KOKU}/ayarlar`, (r) => (r.request().resourceType() === "fetch" ? r.fulfill(json({ ayarlar })) : r.fallback()));
  await page.route(`${WEB_KOKU}/ayarlar/*`, (r) => {
    const yol = decodeURIComponent(new URL(r.request().url()).pathname);
    const govde = r.request().postDataJSON() as Record<string, unknown>;
    durum.putlar.push({ yol, govde });
    if (!durum.dogrulandi) return r.fulfill(json({ kod: "YENIDEN_DOGRULAMA_GEREKLI", parametreler: {} }, 403));
    const a = ayarlar.find((x) => yol.endsWith(`/${x.anahtar}`))!;
    Object.assign(a, { deger: govde.deger, surum: a.surum + 1 });
    return r.fulfill(json({ ayar: a }));
  });
  return durum;
}

/** Tek sayfa: 50 kayıt + imleç; ikinci sayfa son. */
export async function sahteDenetimUclari(page: Page) {
  const istekler: string[] = [];
  const kayit = (i: number, gun: string) => ({
    id: String(i), zaman: `${gun}T0${i % 9}:15:00.000Z`, eylem: i % 2 ? "ayar.guncellendi" : "oturum.giris_basarili",
    aktorAd: "Deniz Yılmaz", nesneTur: i % 2 ? "ayar" : "oturum", nesneId: i % 2 ? "iptal.ucretsiz_sure_saat" : "6f1d2c3b-4a59-4e68-9b7a-8c0d1e2f3a4b", ozet: i % 2 ? "6 -> 12" : null,
  });
  await page.route(`${WEB_KOKU}/denetim?*`, (r) => {
    const adres = new URL(r.request().url());
    istekler.push(adres.search);
    if (adres.searchParams.get("imlec")) return r.fulfill(json({ kayitlar: [kayit(3, "2026-11-04")], sonrakiImlec: null }));
    return r.fulfill(json({ kayitlar: [kayit(1, "2026-11-06"), kayit(2, "2026-11-05")], sonrakiImlec: "imlec-2" }));
  });
  return istekler;
}

/** Şifre yazıldıktan sonra çağrılır: değer alanda ama value özniteliğinde ve sayfa HTML'inde yok (B-35). */
export async function sifreDomdaYok(page: Page, alan: Locator, deger: string) {
  await expect(alan).toHaveValue(deger);
  expect(await alan.getAttribute("value"), "value özniteliği").toBeNull();
  expect(await page.evaluate((d) => document.documentElement.outerHTML.includes(d), deger), "sayfa HTML'i").toBe(false);
}

/** E2E_GORSEL=dizin verilirse ekran görüntüsü alır (tasarım gözden geçirmesi için); sınama yapmaz. */
export async function gorsel(page: Page, ad: string) {
  const dizin = process.env.E2E_GORSEL;
  if (dizin) await page.screenshot({ path: join(dizin, `${ad}.png`), fullPage: false });
}

/** Sayfa yatay taşmıyor. */
export async function tasmaYok(page: Page) {
  const fark = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(fark, "yatay taşma").toBeLessThanOrEqual(0);
}
