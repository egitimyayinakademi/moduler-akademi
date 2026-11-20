import type { Browser, Locator, Page, TestInfo } from "@playwright/test";
import { girisYap } from "../yardimci";

export const OGRETMEN = "ogretmen@gelistirme.test";

/** Her rol kendi tarayıcı bağlamında (çerezler karışmaz); proje ayarları (görünüm boyutu, dokunma) aynen taşınır. */
export async function oturumAc(browser: Browser, info: TestInfo, eposta: string, adres: string): Promise<Page> {
  const ctx = await browser.newContext({ ...info.project.use, baseURL: info.project.use.baseURL });
  const page = await ctx.newPage();
  await page.goto(adres);
  await girisYap(page, eposta);
  return page;
}

/**
 * Mavi tarama (kullanıcı tercihi: mavi ve turkuaz yok). Görünen her öğenin metin, zemin ve çerçeve rengi HSL'e çevrilir;
 * doygun ve orta aydınlıkta 185-255 derece tonu bulgudur. Tarayıcının varsayılan bağlantı mavisi de buna takılır.
 */
export async function maviler(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const bulunan = new Set<string>();
    const hsl = (r: number, g: number, b: number) => {
      r /= 255; g /= 255; b /= 255;
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
      if (d === 0) return { h: 0, s: 0, l };
      const s = d / (1 - Math.abs(2 * l - 1));
      const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
      return { h: ((h * 60) + 360) % 360, s, l };
    };
    for (const el of Array.from(document.querySelectorAll("body *"))) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || r.right < 0 || r.bottom < 0) continue;
      const st = getComputedStyle(el);
      if (st.visibility === "hidden" || st.display === "none") continue;
      const metin = Array.from(el.childNodes).some((n) => n.nodeType === 3 && (n.textContent ?? "").trim() !== "");
      for (const alan of ["color", "backgroundColor", "borderTopColor", "borderBottomColor"] as const) {
        if (alan === "color" && !metin) continue;
        const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/.exec(st[alan]);
        if (!m) continue;
        if (m[4] !== undefined && Number(m[4]) < 0.3) continue;
        if (alan.startsWith("border") && parseFloat(st[alan === "borderTopColor" ? "borderTopWidth" : "borderBottomWidth"]) === 0) continue;
        const { h, s, l } = hsl(Number(m[1]), Number(m[2]), Number(m[3]));
        if (h >= 185 && h <= 255 && s > 0.25 && l > 0.08 && l < 0.92) bulunan.add(`${el.tagName.toLowerCase()}.${String(el.className).split(" ")[0] ?? ""} ${alan} ${st[alan]}`);
      }
    }
    return [...bulunan].slice(0, 10);
  });
}

/** Açık ve koyu temada mavi taraması: tema "Otomatik" olduğundan sistem renk şeması yeter. */
export async function temalarda(page: Page, tara: () => Promise<void>): Promise<Record<"light" | "dark", string[]>> {
  const sonuc = { light: [] as string[], dark: [] as string[] };
  for (const tema of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: tema });
    await tara();
    sonuc[tema] = await maviler(page);
  }
  return sonuc;
}

export const dokunucu = (page: Page, mobil: boolean) => (l: Locator) => (mobil ? l.tap() : l.click());

/** Gezinti sürerken (SPA yönlendirmesi) tam sayfa adresi iptal olabilir (net::ERR_ABORTED): bir kez daha denenir. */
export async function git(page: Page, adres: string): Promise<void> {
  try {
    await page.goto(adres);
  } catch (e) {
    if (!String(e).includes("ERR_ABORTED")) throw e;
    await page.goto(adres);
  }
}
