import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { onbellekTemizle } from "../../shared/sorgu";
import { sahteKullanici, sar } from "../../test/yardimci";
import { satirCoz, listeCoz } from "./api";
import { BildirimSaglayici } from "./hooks";
import { BildirimMobil } from "./mobile/BildirimMobil";
import { zamanYaz } from "./ortak";
import { BildirimWeb } from "./web/BildirimWeb";

const yanit = (status: number, govde?: unknown) => new Response(govde === undefined ? null : JSON.stringify(govde), { status });
const B = (ek = {}) => ({ id: "b1", olay: "ders.plan_degisti", baslik: "Ders saati değişti", metin: "Matematik dersi 02.02.2031 13:00 için güncellendi.", hedefYol: "/randevularim", olusmaAt: "2031-01-31T10:00:00Z", okunduAt: null, ...ek });

function sahteSunucu(liste: unknown[] = [B()], okunmamis = 1, sonraki: string | null = null) {
  const yazmalar: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (yol: string, s: RequestInit = {}) => {
    if ((s.method ?? "GET") === "GET") {
      if (yol.startsWith("/bildirimlerim")) return yanit(200, { bildirimler: liste, okunmamisSayisi: okunmamis, sonraki });
      return yanit(404, { kod: "BULUNAMADI", parametreler: {} });
    }
    yazmalar.push(yol);
    return yanit(200, { okunmamisSayisi: 0 });
  }));
  return { yazmalar };
}

const ogrenci = sahteKullanici("ogrenci");
const ac = (G: () => React.JSX.Element) => sar(
  <BildirimSaglayici>
    <Routes><Route path="/bildirimler" element={<G />} /><Route path="/randevularim" element={<p>Randevularım ekranı</p>} /></Routes>
  </BildirimSaglayici>,
  { kullanici: ogrenci, yol: "/bildirimler" },
);

afterEach(() => { vi.unstubAllGlobals(); onbellekTemizle(); });

describe("model", () => {
  it("biçim dışı satır düşer; açık yönlendirme yolu bağlantısız kalır", () => {
    expect(satirCoz({ id: 1 })).toBeNull();
    expect(satirCoz(B({ hedefYol: "//kotu.example" }))?.hedefYol).toBeNull();
    expect(satirCoz(B({ hedefYol: "https://kotu.example" }))?.hedefYol).toBeNull();
    expect(satirCoz(B())?.hedefYol).toBe("/randevularim");
    expect(listeCoz({ bildirimler: [B(), { x: 1 }], okunmamisSayisi: 1, sonraki: null }).bildirimler).toHaveLength(1);
    expect(() => listeCoz({ bildirimler: "x" })).toThrow();
  });
  it("zaman: bugün saatle, başka gün tarihle", () => {
    const simdi = new Date("2031-01-31T12:00:00Z");
    expect(zamanYaz("2031-01-31T10:00:00Z", simdi)).toBe("Bugün 13:00");
    expect(zamanYaz("2031-01-20T10:00:00Z", simdi)).toMatch(/^20 Oca 13:00$/);
  });
});

describe.each([["web", BildirimWeb], ["mobil", BildirimMobil]] as const)("Bildirimler %s", (ad, G) => {
  it("liste, okunmamış ayrımı ve sayı görünür", async () => {
    sahteSunucu([B(), B({ id: "b2", baslik: "Eski haber", okunduAt: "2031-01-31T11:00:00Z" })]);
    ac(G);
    expect(await screen.findByText("Ders saati değişti")).toBeInTheDocument();
    expect(screen.getByText("Okunmamış:")).toBeInTheDocument();
    expect(screen.getAllByText("Eski haber")).toHaveLength(1);
    expect(screen.getByText(ad === "web" ? "1 okunmamış bildirim" : "1 yeni")).toBeInTheDocument();
  });

  it("satıra basınca okundu yazılır ve ilgili ekrana gidilir", async () => {
    const { yazmalar } = sahteSunucu();
    ac(G);
    await userEvent.click(await screen.findByRole("button", { name: /Ders saati değişti/ }));
    expect(await screen.findByText("Randevularım ekranı")).toBeInTheDocument();
    expect(yazmalar).toEqual(["/bildirimlerim/b1/okundu"]);
  });

  it("okunmuş satıra basınca yeniden okundu yazılmaz", async () => {
    const { yazmalar } = sahteSunucu([B({ okunduAt: "2031-01-31T11:00:00Z" })], 0);
    ac(G);
    await userEvent.click(await screen.findByRole("button", { name: /Ders saati değişti/ }));
    await screen.findByText("Randevularım ekranı");
    expect(yazmalar).toEqual([]);
  });

  it("hepsini okundu say", async () => {
    const { yazmalar } = sahteSunucu();
    ac(G);
    await userEvent.click(await screen.findByRole("button", { name: "Hepsini okundu say" }));
    await waitFor(() => expect(yazmalar).toEqual(["/bildirimlerim/tumunu-okundu"]));
  });

  it("boş durum: bildirim yok, okundu eylemi yok", async () => {
    sahteSunucu([], 0);
    ac(G);
    expect(await screen.findByText("Bildiriminiz yok")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Hepsini okundu say" })).toBeNull();
  });

  it("daha eski bildirimler sayfası eklenir", async () => {
    const f = vi.fn(async (yol: string) => {
      if (yol.includes("oncesi=")) return yanit(200, { bildirimler: [B({ id: "b9", baslik: "Çok eski" })], okunmamisSayisi: 1, sonraki: null });
      return yanit(200, { bildirimler: [B()], okunmamisSayisi: 1, sonraki: "2031-01-31T10:00:00.000Z" });
    });
    vi.stubGlobal("fetch", f);
    ac(G);
    await userEvent.click(await screen.findByRole("button", { name: "Daha eski bildirimler" }));
    expect(await screen.findByText("Çok eski")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Daha eski bildirimler" })).toBeNull();
  });
});
