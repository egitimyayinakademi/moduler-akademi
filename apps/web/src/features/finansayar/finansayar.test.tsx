import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { onbellekTemizle } from "../../shared/sorgu";
import { sahteKullanici, sar } from "../../test/yardimci";
import { FinansAyariMobil } from "./FinansAyariMobil";
import { FinansAyariWeb } from "./FinansAyariWeb";
import { yuzdeCoz } from "./hooks";

const yanit = (status: number, govde: unknown) => new Response(JSON.stringify(govde), { status });
function sahteSunucu() {
  const putlar: { yol: string; g: unknown }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (yol: string, s: RequestInit = {}) => {
    if ((s.method ?? "GET") === "GET") return yanit(200, { ayarlar: [{ anahtar: "odeme.dort_goz", deger: 1, surum: 3 }, { anahtar: "satis.indirim_tavan_yuzde", deger: 20, surum: 2 }] });
    putlar.push({ yol, g: JSON.parse(String(s.body)) });
    return yanit(200, { ayar: {} });
  }));
  return putlar;
}
const kisi = (...izinler: string[]) => sahteKullanici("yonetici", { izinler });
const YETKILI = kisi("finans.goruntule", "ayar.goruntule", "ayar.duzenle");

afterEach(() => { vi.unstubAllGlobals(); onbellekTemizle(); });

it("yüzde yalnız 0-100 tam sayı", () => {
  expect([yuzdeCoz("20"), yuzdeCoz("%25"), yuzdeCoz("0"), yuzdeCoz("100")]).toEqual([20, 25, 0, 100]);
  expect([yuzdeCoz("101"), yuzdeCoz("-1"), yuzdeCoz("12,5"), yuzdeCoz("")]).toEqual([null, null, null, null]);
});

describe.each([["web", FinansAyariWeb], ["mobil", FinansAyariMobil]] as const)("Satış ve ödeme kuralları %s", (ad, G) => {
  const tikla = async (ad_: RegExp | string) => userEvent.click(await screen.findByRole("button", { name: ad_ }));

  it("ikinci kişi onayı gerekçeyle ve kayıt sürümüyle kapatılır", async () => {
    const putlar = sahteSunucu();
    sar(<G />, { kullanici: YETKILI, yol: "/ayarlar" });
    await screen.findByText("Açık");
    if (ad === "mobil") { await tikla(/Ödemeyi ikinci kişi onaylar/); await tikla("Kapat"); }
    else await tikla("Ödemeyi ikinci kişi onaylar: kapat");
    expect(screen.getByText(/İade ve hak düzeltme yine iki farklı kişi ister/)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(/Gerekçe/), "tek yönetici");
    await tikla("Onayı kapat");
    expect(await screen.findByText("İkinci kişi onayı kapatıldı.")).toBeInTheDocument();
    expect(putlar).toEqual([{ yol: "/finans-ayarlari/odeme.dort_goz", g: { deger: 0, surum: 3, gerekce: "tek yönetici" } }]);
  });

  it("indirim sınırı aralık dışındaysa istek gitmez, geçerliyse kaydedilir", async () => {
    const putlar = sahteSunucu();
    sar(<G />, { kullanici: YETKILI, yol: "/ayarlar" });
    await screen.findByText("%20");
    await tikla(ad === "mobil" ? /En yüksek indirim/ : "En yüksek indirim: değiştir");
    const alan = screen.getByLabelText("İndirim sınırı (%)");
    await userEvent.clear(alan);
    await userEvent.type(alan, "150");
    await tikla("Devam et");
    expect(screen.getByText(/0 ile 100 arasında/)).toBeInTheDocument();
    await userEvent.clear(alan);
    await userEvent.type(alan, "30");
    await tikla("Devam et");
    await userEvent.type(screen.getByLabelText(/Gerekçe/), "kampanya");
    await tikla("Sınırı kaydet");
    await screen.findByText("En yüksek indirim %30 oldu.");
    expect(putlar).toEqual([{ yol: "/finans-ayarlari/satis.indirim_tavan_yuzde", g: { deger: 30, surum: 2, gerekce: "kampanya" } }]);
  });

  it("finansı görmeyene bölüm çıkmaz ve istek gitmez; ayar yetkisi olmayan değiştiremez", async () => {
    sahteSunucu();
    const g = sar(<G />, { kullanici: kisi("ayar.goruntule"), yol: "/ayarlar" });
    expect(screen.queryByText(/Satış ve ödeme/)).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
    g.unmount();
    sar(<G />, { kullanici: kisi("finans.goruntule", "ayar.goruntule"), yol: "/ayarlar" });
    await screen.findByText("%20");
    if (ad === "mobil") await tikla(/Ödemeyi ikinci kişi onaylar/);
    expect(screen.queryByRole("button", { name: /^Kapat$|: kapat$|: değiştir$/ })).toBeNull();
  });
});
