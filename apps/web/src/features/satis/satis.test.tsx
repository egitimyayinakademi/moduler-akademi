import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { onbellekTemizle } from "../../shared/sorgu";
import { sahteKullanici, sar } from "../../test/yardimci";
import { SatisSaglayici } from "./hooks";
import { SatisMobil } from "./mobile/SatisMobil";
import { BOS_SATIS, indirimKurus, odemeyiDenetle, ozetle, satisGovdesi, satisiDenetle, tutariDenetle } from "./model";
import { SatisWeb } from "./web/SatisWeb";

const OG = "33333333-3333-4333-8333-333333333333";
const P1 = "p1";
const yanit = (status: number, govde?: unknown) => new Response(govde === undefined ? null : JSON.stringify(govde), { status });
const paket = (id: string, ad: string, fiyatKurus: number, aktif = true) =>
  ({ id, kod: id, ad, tur: "bireysel" as const, bransId: "b1", dersSayisi: 8, gecerlilikGun: 90, fiyatKurus, aktif, surum: 1 });
const PAKETLER = [paket(P1, "Matematik 8'li", 800_000), paket("p2", "Eski Paket", 500_000, false)];
const KAYIT = {
  satis: {
    id: "s1", ogrenciId: OG, paketTanimiId: P1, dersSayisi: 8, gecerlilikGun: 90, dersTuru: "bireysel", bransId: "b1", listeKurus: 800_000, indirimKurus: 0, netKurus: 800_000,
    durum: "odeme_bekliyor", olusturanId: "k1", olusmaAt: "2026-11-27T10:00:00Z", yerTutmaSayisi: 0,
    odeme: { id: "o1", satisId: "s1", yontem: "havale", tutarKurus: 800_000, durum: "bekliyor", eslestirmeKodu: "AKD-7K4Q2M9X", olusmaAt: "2026-11-27T10:00:00Z" },
  },
};

function sahteSunucu() {
  const yazmalar: Array<{ yol: string; g: Record<string, unknown>; basliklar: Record<string, string> }> = [];
  vi.stubGlobal("fetch", vi.fn(async (yol: string, s: RequestInit = {}) => {
    if ((s.method ?? "GET") === "GET") {
      if (yol === "/paketler") return yanit(200, { paketler: PAKETLER });
      if (yol.startsWith("/ogrenciler")) return yanit(200, { ogrenciler: [{ id: OG, adSoyad: "Elif Yılmaz", yasSinifi: "yas_13_17", hesapDurumu: "aktif", yaklasanDers: null }] });
      return yanit(404, { kod: "BULUNAMADI", parametreler: {} });
    }
    yazmalar.push({ yol, g: JSON.parse(String(s.body)) as Record<string, unknown>, basliklar: (s.headers ?? {}) as Record<string, string> });
    return yanit(201, KAYIT);
  }));
  return { yazmalar };
}

const yetkili = sahteKullanici("yonetici", { izinler: ["paket.goruntule", "paket.duzenle", "takvim.goruntule"] });
const agac = (G: () => React.JSX.Element) => <SatisSaglayici><Routes><Route path="/satis/yeni" element={<G />} /></Routes></SatisSaglayici>;
const ac = (G: () => React.JSX.Element) => sar(agac(G), { kullanici: yetkili, yol: "/satis/yeni" });

afterEach(() => { vi.unstubAllGlobals(); onbellekTemizle(); });

describe("satış modeli", () => {
  it("indirim: boş 0, Türkçe yazım kuruş, geçersiz null", () => {
    expect(indirimKurus("")).toBe(0);
    expect(indirimKurus("500,50")).toBe(50_050);
    expect(indirimKurus("abc")).toBeNull();
  });
  it("özet: net = liste - indirim; paket yoksa null", () => {
    expect(ozetle(undefined, "")).toBeNull();
    expect(ozetle(PAKETLER[0], "1.000")).toEqual({ listeKurus: 800_000, indirimKurus: 100_000, netKurus: 700_000 });
  });
  it("denetim: öğrenci/paket zorunlu, indirim paketi aşamaz, elden makbuz ister", () => {
    expect(satisiDenetle(BOS_SATIS, undefined)).toMatchObject({ ogrenciId: expect.any(String), paketId: expect.any(String) });
    expect(tutariDenetle({ ...BOS_SATIS, indirim: "8000" }, PAKETLER[0]).indirim).toBeDefined();
    expect(tutariDenetle({ ...BOS_SATIS, indirim: "10" }, PAKETLER[0])).toEqual({});
    expect(odemeyiDenetle({ ...BOS_SATIS, yontem: "elden" }).referans).toBeDefined();
    expect(odemeyiDenetle({ ...BOS_SATIS, yontem: "elden", referans: "MK-12" })).toEqual({});
  });
  it("gövde: boş alan gönderilmez", () => {
    expect(satisGovdesi({ ...BOS_SATIS, ogrenciId: OG, paketId: P1 })).toEqual({ ogrenciId: OG, paketTanimiId: P1, yontem: "havale", indirimKurus: 0 });
  });
});

describe("satış sihirbazı (web)", () => {
  it("öğrenci ve paket seçilir, kaydedilir, açıklama kodu görünür; pasif paket listelenmez", async () => {
    const { yazmalar } = sahteSunucu();
    const u = userEvent.setup();
    ac(SatisWeb);
    await screen.findByText(/Matematik 8'li ·/);
    expect(screen.queryByText(/Eski Paket/)).toBeNull();
    await u.type(screen.getByLabelText("Öğrenci ara"), "Elif");
    await u.click(await screen.findByRole("button", { name: /Elif Yılmaz/ }));
    await u.click(screen.getByRole("button", { name: /Matematik 8'li/ }));
    await u.click(screen.getByRole("button", { name: "Satışı kaydet" }));
    await screen.findByText("AKD-7K4Q2M9X");
    expect(yazmalar).toHaveLength(1);
    expect(yazmalar[0]!.yol).toBe("/satislar");
    expect(yazmalar[0]!.g).toEqual({ ogrenciId: OG, paketTanimiId: P1, yontem: "havale", indirimKurus: 0 });
    expect(JSON.stringify(yazmalar[0]!.basliklar)).toContain("Idempotency-Key");
  });

  it("eksik seçimle göndermez, hata gösterir", async () => {
    const { yazmalar } = sahteSunucu();
    const u = userEvent.setup();
    ac(SatisWeb);
    await screen.findByText(/Matematik 8'li ·/);
    await u.click(screen.getByRole("button", { name: "Satışı kaydet" }));
    expect(await screen.findByText("Listeden bir öğrenci seçin.")).toBeTruthy();
    expect(yazmalar).toHaveLength(0);
  });

  it("indirim varsa gerekçe penceresi açılır, gerekçe gövdeye girer", async () => {
    const { yazmalar } = sahteSunucu();
    const u = userEvent.setup();
    ac(SatisWeb);
    await screen.findByText(/Matematik 8'li ·/);
    await u.type(screen.getByLabelText("Öğrenci ara"), "Elif");
    await u.click(await screen.findByRole("button", { name: /Elif Yılmaz/ }));
    await u.click(screen.getByRole("button", { name: /Matematik 8'li/ }));
    await u.type(screen.getByLabelText(/İndirim/), "500");
    await u.click(screen.getByRole("button", { name: "Satışı kaydet" }));
    expect(yazmalar).toHaveLength(0);
    await u.type(await screen.findByLabelText(/Gerekçe/), "Kardeş indirimi");
    await u.click(screen.getAllByRole("button", { name: "Satışı kaydet" }).at(-1)!);
    await waitFor(() => expect(yazmalar).toHaveLength(1));
    expect(yazmalar[0]!.g).toMatchObject({ indirimKurus: 50_000, indirimGerekce: "Kardeş indirimi" });
  });
});

describe("satış sihirbazı (mobil)", () => {
  it("üç adımda ilerler ve kaydeder; ilk adımda seçim yoksa ilerlemez", async () => {
    const { yazmalar } = sahteSunucu();
    const u = userEvent.setup();
    ac(SatisMobil);
    await screen.findByText(/Matematik 8'li ·/);
    await u.click(screen.getByRole("button", { name: "İleri" }));
    expect(await screen.findByText("Listeden bir öğrenci seçin.")).toBeTruthy();
    await u.type(screen.getByLabelText("Öğrenci ara"), "Elif");
    await u.click(await screen.findByRole("button", { name: /Elif Yılmaz/ }));
    await u.click(screen.getByRole("button", { name: /Matematik 8'li/ }));
    await u.click(screen.getByRole("button", { name: "İleri" }));
    await screen.findByText(/Adım 2 \/ 3/);
    await u.click(screen.getByRole("button", { name: "İleri" }));
    await screen.findByText(/Adım 3 \/ 3/);
    await u.click(screen.getByRole("button", { name: "Satışı kaydet" }));
    await screen.findByText("AKD-7K4Q2M9X");
    expect(yazmalar).toHaveLength(1);
  });
});
