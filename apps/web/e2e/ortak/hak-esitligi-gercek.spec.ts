import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { girisYap, tasmaYok, YONETICI } from "../yardimci";
import { WEB_KOKU } from "../ortam";
import { hakDurumu, hakTohumu } from "../veri";

/**
 * Kapı 5: hak sayısı sorgu = API = ekran (web ve mobil ayrı yerleşim, aynı senaryo). Gerçek API + akademi_test.
 * Her adımda: veritabanı görünümü (paket.kullanilabilir_hak) = GET /ogrenciler/:id `kullanilabilirHak` = öğrenci ayrıntısındaki "Kalan hak".
 * Randevu ve iptal personel uçlarıyla gerçek yapılır. Defter değişmezi: randevu başına net hak yalnız -1 ya da 0.
 */
test.describe("Hak eşitliği: sorgu = API = ekran (gerçek API)", () => {
  test("randevu al -> iptal: her adımda üç kaynak aynı, net hak -1 / 0", async ({ page }, info) => {
    test.skip(info.project.name === "mobil-yatay", "Gerçek API senaryosu iki yerleşimde yeter");
    test.setTimeout(120_000);
    const mobil = info.project.name === "mobil";
    const t = await hakTohumu();
    await page.goto("/ogrenciler");
    await girisYap(page, YONETICI);

    const yaz = async (yol: string, govde: unknown) => {
      const r = await page.request.post(yol, { data: govde, headers: { origin: WEB_KOKU, "x-istemci": "web", "idempotency-key": randomUUID() } });
      expect(r.status(), `${yol} ${(await r.text()).slice(0, 160)}`).toBeLessThan(300);
      return (await r.json()) as { randevu: { id: string } };
    };
    const apiHak = async (): Promise<number> => {
      const r = await page.request.get(`/ogrenciler/${t.ogrenciId}`);
      expect(r.status()).toBe(200);
      return ((await r.json()) as { ogrenci: { kullanilabilirHak: number } }).ogrenci.kullanilabilirHak;
    };
    const ekranHak = async (): Promise<number> => {
      await page.goto(`/ogrenciler/${t.ogrenciId}`);
      const alan = mobil ? page.locator("span", { hasText: /^Kalan hak$/ }).locator("xpath=..") : page.locator("dt", { hasText: /^Kalan hak$/ }).locator("xpath=following-sibling::dd[1]");
      await expect(alan.first()).toBeVisible();
      // Toplamın yanında branş dökümü de yazar: yalnız sayıdan oluşan ilk metin düğümü toplamdır.
      return alan.first().evaluate((el) => {
        const gez = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        while (gez.nextNode()) { const m = gez.currentNode.textContent?.trim() ?? ""; if (/^\d+$/.test(m)) return Number(m); }
        return Number.NaN;
      });
    };
    const uc = async (beklenen: number, ad: string) => {
      const db = (await hakDurumu(t.ogrenciId)).kullanilabilir;
      const api = await apiHak();
      const ekran = await ekranHak();
      expect({ db, api, ekran }, ad).toEqual({ db: beklenen, api: beklenen, ekran: beklenen });
    };

    await uc(5, "açılış");
    const rv = await yaz("/randevular", { oturumId: t.oturumId, ogrenciId: t.ogrenciId });
    await uc(4, "randevu sonrası");
    await tasmaYok(page);
    await yaz(`/randevular/${rv.randevu.id}/iptal`, { gerekce: "E2E hak eşitliği" });
    await uc(5, "süre içi iptal sonrası");
    const { netler } = await hakDurumu(t.ogrenciId);
    expect(netler.length).toBeGreaterThan(0);
    for (const n of netler) expect([-1, 0], `randevu başına net hak ${n}`).toContain(n);
    expect(netler).toEqual([0]);
  });
});
