import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { onbellekTemizle } from "../../shared/sorgu";
import { sahteKullanici, sar } from "../../test/yardimci";
import { PaketSaglayici } from "./hooks";
import { PaketlerMobil } from "./mobile/PaketlerMobil";
import { BOS_PAKET, bransaGore, kurusCoz, kurusMetni, paketGovdesi, paketiDenetle, paraYaz } from "./model";
import { PaketlerWeb } from "./web/PaketlerWeb";

const MAT = "11111111-1111-4111-8111-111111111111";
const FIZ = "22222222-2222-4222-8222-222222222222";
const yanit = (status: number, govde?: unknown) => new Response(govde === undefined ? null : JSON.stringify(govde), { status });
const paket = (id: string, ad: string, bransId: string, dersSayisi: number, fiyatKurus: number, aktif = true) =>
  ({ id, kod: id, ad, tur: "bireysel" as const, bransId, dersSayisi, gecerlilikGun: 90, fiyatKurus, aktif, surum: 2 });

function sahteSunucu(paketler = [paket("p1", "Matematik 10 Ders", MAT, 10, 450_000), paket("p2", "Matematik 5 Ders", MAT, 5, 250_000), paket("p3", "Eski Fizik", FIZ, 8, 300_000, false)]) {
  const branslar = [{ id: MAT, ad: "Matematik", aktif: true, surum: 1 }, { id: FIZ, ad: "Fizik", aktif: true, surum: 1 }];
  const yazmalar: Array<{ yontem: string; yol: string; g: Record<string, unknown> }> = [];
  vi.stubGlobal("fetch", vi.fn(async (yol: string, s: RequestInit = {}) => {
    const yontem = s.method ?? "GET";
    if (yontem === "GET") return yol === "/paketler" ? yanit(200, { paketler }) : yol === "/branslar" ? yanit(200, { branslar }) : yanit(404, { kod: "BULUNAMADI", parametreler: {} });
    yazmalar.push({ yontem, yol, g: JSON.parse(String(s.body)) as Record<string, unknown> });
    return yanit(200, {});
  }));
  return { yazmalar };
}

const yetkili = sahteKullanici("yonetici", { izinler: ["paket.goruntule", "paket.duzenle", "takvim.goruntule"] });
const salt = sahteKullanici("yonetici", { izinler: ["paket.goruntule", "takvim.goruntule"] });

const agac = (G: () => React.JSX.Element) => (
  <PaketSaglayici><Routes><Route path="/paketler" element={<G />} /></Routes></PaketSaglayici>
);
const ac = (G: () => React.JSX.Element, kullanici = yetkili) => sar(agac(G), { kullanici, yol: "/paketler" });

afterEach(() => { vi.unstubAllGlobals(); onbellekTemizle(); });

describe("paket modeli", () => {
  it("fiyat: Türkçe yazım kuruşa çevrilir; geçersiz null", () => {
    expect(kurusCoz("4500")).toBe(450_000);
    expect(kurusCoz("4.500")).toBe(450_000);
    expect(kurusCoz("4.500,50")).toBe(450_050);
    expect(kurusCoz("99,5")).toBe(9_950);
    expect(kurusCoz(" 1250 ₺ ")).toBe(125_000);
    for (const kotu of ["", "0", "abc", "4,500,5", "12.34", "-5", "1000001", "4500,123"]) expect(kurusCoz(kotu), kotu).toBeNull();
    expect(kurusMetni(450_000)).toBe("4500");
    expect(kurusMetni(450_050)).toBe("4500,50");
    expect(kurusMetni(9_905)).toBe("99,05");
  });

  it("denetim: sunucunun reddedeceği değerler gönderilmez; düzenlemede branş istenmez", () => {
    expect(paketiDenetle(BOS_PAKET, true)).toMatchObject({ ad: expect.any(String), bransId: expect.any(String), fiyat: expect.any(String) });
    const tamam = { ...BOS_PAKET, ad: "Paket A", bransId: MAT, fiyat: "1000" };
    expect(paketiDenetle(tamam, true)).toEqual({});
    expect(paketiDenetle({ ...tamam, bransId: "" }, false)).toEqual({});
    expect(paketiDenetle({ ...tamam, dersSayisi: "0" }, true).dersSayisi).toBeDefined();
    expect(paketiDenetle({ ...tamam, dersSayisi: "201" }, true).dersSayisi).toBeDefined();
    expect(paketiDenetle({ ...tamam, gecerlilikGun: "731" }, true).gecerlilikGun).toBeDefined();
    expect(paketGovdesi({ ...tamam, ad: " Paket A ", fiyat: "4.500,50" })).toEqual({ ad: "Paket A", dersSayisi: 10, gecerlilikGun: 90, fiyatKurus: 450_050 });
  });

  it("liste: branş adı sırasıyla, aktif paket önce", () => {
    const g = bransaGore([paket("a", "X", MAT, 10, 1, false), paket("b", "Y", MAT, 5, 1), paket("c", "Z", FIZ, 3, 1)], [{ id: MAT, ad: "Matematik", aktif: true, surum: 1 }, { id: FIZ, ad: "Fizik", aktif: true, surum: 1 }]);
    expect(g.map((x) => x.bransAdi)).toEqual(["Fizik", "Matematik"]);
    expect(g[1]!.paketler.map((p) => p.id)).toEqual(["b", "a"]);
    expect(paraYaz(450_000).replace(/\s/g, "")).toMatch(/4\.?500/);
    expect(paraYaz(450_050).replace(/\s/g, "")).toMatch(/4\.?500,50/);
  });
});

describe("Paketler web", { timeout: 30_000 }, () => {
  it("branşa göre gruplu liste; ekleme yan panelde, fiyat kuruş olarak gider", async () => {
    const s = sahteSunucu();
    const k = userEvent.setup();
    ac(PaketlerWeb);
    const mat = await screen.findByRole("region", { name: "Matematik" });
    expect(within(mat).getByText("Matematik 10 Ders")).toBeInTheDocument();
    expect(within(mat).getByText("10 ders · 90 gün · Bireysel")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Fizik" })).getByText("Pasif")).toBeInTheDocument();

    await k.click(screen.getByRole("button", { name: "Paket ekle" }));
    const panel = screen.getByRole("complementary", { name: "Paket formu" });
    await k.click(within(panel).getByRole("button", { name: "Kaydet" }));
    expect(within(panel).getByText("En az 3 karakter yazın.")).toBeInTheDocument();
    expect(within(panel).getByText(/Fiyatı lira olarak yazın/)).toBeInTheDocument();
    await k.type(within(panel).getByLabelText("Paket adı"), "Matematik 20 Ders");
    await k.clear(within(panel).getByLabelText("Ders sayısı"));
    await k.type(within(panel).getByLabelText("Ders sayısı"), "20");
    await k.type(within(panel).getByLabelText("Liste fiyatı (₺)"), "8.250,50");
    await k.click(within(panel).getByRole("button", { name: "Kaydet" }));

    await waitFor(() => expect(s.yazmalar).toHaveLength(1));
    expect(s.yazmalar[0]).toEqual({ yontem: "POST", yol: "/paketler", g: { ad: "Matematik 20 Ders", dersSayisi: 20, gecerlilikGun: 90, fiyatKurus: 825_050, tur: "bireysel", bransId: MAT } });
  });

  it("düzenlemede branş ve tür seçilmez, sürüm gönderilir", async () => {
    const s = sahteSunucu();
    const k = userEvent.setup();
    ac(PaketlerWeb);
    await k.click(await screen.findByRole("button", { name: "Matematik 10 Ders: düzenle" }));
    const panel = screen.getByRole("complementary", { name: "Paket formu" });
    expect(within(panel).queryByLabelText("Branş")).toBeNull();
    expect(within(panel).getByText(/Branş ve tür sonradan değişmez/)).toBeInTheDocument();
    expect(within(panel).getByLabelText("Liste fiyatı (₺)")).toHaveValue("4500");
    await k.click(within(panel).getByRole("button", { name: "Kaydet" }));
    await waitFor(() => expect(s.yazmalar).toHaveLength(1));
    expect(s.yazmalar[0]).toEqual({ yontem: "PUT", yol: "/paketler/p1", g: { ad: "Matematik 10 Ders", dersSayisi: 10, gecerlilikGun: 90, fiyatKurus: 450_000, surum: 2 } });
  });

  it("yazma yetkisi yoksa düğme çıkmaz; liste görünür", async () => {
    sahteSunucu();
    ac(PaketlerWeb, salt);
    await screen.findByText("Matematik 10 Ders");
    expect(screen.queryByRole("button", { name: "Paket ekle" })).toBeNull();
    expect(screen.queryByRole("button", { name: /düzenle/ })).toBeNull();
  });

  it("branş yoksa paket eklenmez ve yönlendirir", async () => {
    vi.stubGlobal("fetch", vi.fn(async (yol: string) => (yol === "/paketler" ? yanit(200, { paketler: [] }) : yanit(200, { branslar: [] }))));
    ac(PaketlerWeb);
    expect(await screen.findByText(/önce Kurslar ve Branşlar ekranından bir branş ekleyin/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Paket ekle" })).toBeNull();
  });
});

describe("Paketler mobil", { timeout: 30_000 }, () => {
  it("liste satırı alt sayfa açar; kaydetme gövdesi web ile aynı", async () => {
    const s = sahteSunucu();
    const k = userEvent.setup();
    ac(PaketlerMobil);
    expect(await screen.findByText(/10 ders · 90 gün · Bireysel · /)).toBeInTheDocument();
    await k.click(screen.getByText("Matematik 5 Ders"));
    const sayfa = await screen.findByRole("dialog", { name: "Paketi düzenle" });
    expect(within(sayfa).getByRole("button", { name: "Paketi pasifleştir" })).toBeInTheDocument();
    await k.clear(within(sayfa).getByLabelText("Liste fiyatı (₺)"));
    await k.type(within(sayfa).getByLabelText("Liste fiyatı (₺)"), "2300");
    await k.click(within(sayfa).getByRole("button", { name: "Kaydet" }));
    await waitFor(() => expect(s.yazmalar).toHaveLength(1));
    expect(s.yazmalar[0]).toEqual({ yontem: "PUT", yol: "/paketler/p2", g: { ad: "Matematik 5 Ders", dersSayisi: 5, gecerlilikGun: 90, fiyatKurus: 230_000, surum: 2 } });
  });

  it("ana eylem Fab: yeni pakette branş ve tür seçilir", async () => {
    sahteSunucu();
    const k = userEvent.setup();
    ac(PaketlerMobil);
    await k.click(await screen.findByRole("button", { name: "Paket ekle" }));
    const sayfa = await screen.findByRole("dialog", { name: "Paket ekle" });
    expect(within(sayfa).getByLabelText("Branş")).toBeInTheDocument();
    expect(within(sayfa).getByRole("button", { name: "Grup" })).toBeInTheDocument();
  });
});
