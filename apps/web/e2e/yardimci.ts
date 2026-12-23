import { existsSync, openSync, readFileSync, readSync, closeSync, statSync } from "node:fs";
import { join } from "node:path";
import { expect, type Locator, type Page } from "@playwright/test";
import { API_GUNLUGU, PAROLA_DOSYASI, WEB_KOKU } from "./ortam";
import { girisSayaclariniSifirla } from "./veri";

export const WEB_KOKU_ = WEB_KOKU;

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
  await girisSayaclariniSifirla();
  const baslangic = gunlukBoyutu();
  await page.getByRole("button", { name: "Devam et" }).click();
  const kodBasligi = page.getByRole("heading", { name: "Kodu girin" });
  const uyari = page.getByRole("alert");
  await expect(kodBasligi.or(uyari).first()).toBeVisible();
  if (!(await kodBasligi.isVisible())) throw new Error(`Giriş kod adımına geçmedi: ${(await uyari.first().textContent())?.slice(0, 160)}`);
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

export const json = (govde: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(govde) });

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
  // Aynı ekrandaki Yasal metinler bölümü: taklitsiz istek 401 alıp oturumu düşürür.
  await page.route(`${WEB_KOKU}/yasal-metinler/yonetim`, (r) => r.fulfill(json({ metinler: { aydinlatma: null, ders_kaydi_rizasi: null } })));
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

/** Türkiye günü, bugünden `geri` gün önce: "Bugün" grubu sabit tarihe bağlı kalıp ertesi gün kırılmasın. */
function trGunu(geri: number): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date(Date.now() - geri * 86_400_000));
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
    if (adres.searchParams.get("imlec")) return r.fulfill(json({ kayitlar: [kayit(3, trGunu(3))], sonrakiImlec: null }));
    return r.fulfill(json({ kayitlar: [kayit(1, trGunu(0)), kayit(2, trGunu(1))], sonrakiImlec: "imlec-2" }));
  });
  return istekler;
}

export const SAHTE_DAVET = "e2e-sahte-davet-belirteci";

/**
 * /personel uçlarını taklit eder: ilk yazma 403 YENIDEN_DOGRULAMA_GEREKLI, şifre onayından sonra başarı.
 * Oturum açan kullanıcı "k1": listede "(siz)" satırıdır. /personel yalnız fetch isteklerinde karşılanır, sayfa isteği SPA'ya gider.
 */
export async function sahtePersonelUclari(page: Page) {
  const liste = [
    { id: "k1", adSoyad: "Sahte Yönetici", eposta: "sahte@ornek.test", telefon: "+905550000001", roller: ["super_yonetici"], durum: "aktif", surum: 1 },
    { id: "p2", adSoyad: "Elif Kaya", eposta: "elif@ornek.test", telefon: "+905550000002", roller: ["finans"], durum: "aktif", surum: 3 },
    { id: "p3", adSoyad: "Mert Aydın", eposta: "mert@ornek.test", telefon: "+905550000003", roller: ["planlama"], durum: "davet_bekliyor", surum: 1 },
    { id: "p4", adSoyad: "Selin Demir", eposta: "selin@ornek.test", telefon: "+905550000004", roller: ["destek"], durum: "pasif", surum: 2 },
  ];
  const durum = { yazmalar: [] as Array<{ yontem: string; yol: string; govde: Record<string, unknown> }>, dogrulamalar: 0, dogrulandi: false };
  await page.route(`${WEB_KOKU}/oturum/yeniden-dogrula`, (r) => {
    durum.dogrulamalar += 1;
    durum.dogrulandi = true;
    return r.fulfill({ status: 204 });
  });
  await page.route(`${WEB_KOKU}/personel**`, (r) => {
    const istek = r.request();
    if (istek.resourceType() !== "fetch") return r.fallback();
    const yol = new URL(istek.url()).pathname;
    if (istek.method() === "GET") return r.fulfill(json({ personel: liste }));
    const govde = istek.postDataJSON() as Record<string, unknown>;
    durum.yazmalar.push({ yontem: istek.method(), yol, govde });
    if (!durum.dogrulandi) return r.fulfill(json({ kod: "YENIDEN_DOGRULAMA_GEREKLI", parametreler: {} }, 403));
    if (yol === "/personel") {
      const yeni = { id: "p9", adSoyad: String(govde.adSoyad), eposta: String(govde.eposta), telefon: String(govde.telefon), roller: govde.roller as string[], durum: "davet_bekliyor", surum: 1 };
      liste.push(yeni);
      return r.fulfill(json({ personel: yeni, davetBelirteci: SAHTE_DAVET }, 201));
    }
    if (yol.endsWith("/davet")) return r.fulfill(json({ davetBelirteci: SAHTE_DAVET }));
    const k = liste.find((x) => yol.startsWith(`/personel/${x.id}/`))!;
    if (yol.endsWith("/roller")) Object.assign(k, { roller: govde.roller, surum: k.surum + 1 });
    if (yol.endsWith("/pasiflestir")) k.durum = "pasif";
    if (yol.endsWith("/aktiflestir")) k.durum = "aktif";
    return r.fulfill(json({ personel: k }));
  });
  return durum;
}

/** Tarayıcıda hiçbir depoda ve adreste iz yok. */
export async function davetIziYok(page: Page, belirtec: string) {
  const iz = await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }, history.state, location.href, document.cookie]));
  expect(iz.includes(belirtec), "depo, geçmiş, adres veya çerezde belirteç").toBe(false);
}

/** Davet kabul ucu: durum ve gövde sınanır, sunucu taklit. */
export async function sahteDavetKabul(page: Page, yanit: { status: number; govde?: unknown } = { status: 204 }) {
  const govdeler: Array<Record<string, unknown>> = [];
  await page.route(`${WEB_KOKU}/oturum/ben`, (r) => r.fulfill(json({ kod: "OTURUM_YOK", parametreler: {} }, 401)));
  await page.route(`${WEB_KOKU}/oturum/davet-kabul`, (r) => {
    govdeler.push(r.request().postDataJSON() as Record<string, unknown>);
    return yanit.govde === undefined ? r.fulfill({ status: yanit.status }) : r.fulfill(json(yanit.govde, yanit.status));
  });
  return govdeler;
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
