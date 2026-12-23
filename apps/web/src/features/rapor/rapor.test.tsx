import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { onbellekTemizle } from "../../shared/sorgu";
import { sahteKullanici, sar } from "../../test/yardimci";
import { dersCoz, finansCoz } from "./api";
import { RaporSaglayici } from "./hooks";
import { aralikGecerli, gorunenRaporlar, hazirAralik } from "./model";
import { RaporMobil } from "./mobile/RaporMobil";
import { RaporWeb } from "./web/RaporWeb";

const yanit = (govde: unknown) => new Response(JSON.stringify(govde), { status: 200 });
const DERS = {
  bas: "2031-01-25", bit: "2031-01-31",
  gunler: [{ gun: "2031-01-30", planli: 2, tamamlanan: 1, iptal: 1, randevu: 5 }, { gun: "2031-01-31", planli: 0, tamamlanan: 0, iptal: 0, randevu: 0 }],
  toplam: { planli: 2, tamamlanan: 1, iptal: 1, randevu: 5, minKatilimciIptali: 1 },
  ogretmenler: [{ ogretmenId: "o1", ad: "Fatma Demir", planli: 2, tamamlanan: 1, iptal: 1 }],
};
const FINANS = {
  bas: "2031-01-25", bit: "2031-01-31",
  tahsilat: { adet: 2, kurus: 350000 },
  iade: { adet: 1, kurus: 120000 },
  netKurus: 230000,
  gunler: [{ gun: "2031-01-30", adet: 2, kurus: 350000, iadeAdet: 0, iadeKurus: 0 }, { gun: "2031-01-31", adet: 0, kurus: 0, iadeAdet: 1, iadeKurus: 120000 }],
  yontemler: [{ yontem: "elden", adet: 2, kurus: 350000 }],
  bekleyen: { adet: 1, kurus: 100000, enEskiAt: "2031-01-30T10:00:00Z" },
};

function sahteSunucu(ders: unknown = DERS, finans: unknown = FINANS) {
  const f = vi.fn(async (yol: string) => {
    if (yol.startsWith("/rapor/ders")) return yanit(ders);
    if (yol.startsWith("/rapor/finans")) return yanit(finans);
    return new Response(JSON.stringify({ kod: "BULUNAMADI", parametreler: {} }), { status: 404 });
  });
  vi.stubGlobal("fetch", f);
  return f;
}
const ac = (G: () => React.JSX.Element, izinler: string[]) =>
  sar(<RaporSaglayici><G /></RaporSaglayici>, { kullanici: sahteKullanici("yonetici", { izinler }), yol: "/raporlar" });

afterEach(() => { vi.unstubAllGlobals(); onbellekTemizle(); });

describe("model", () => {
  it("izne göre raporlar; aralık sınırları; hazır aralık bitişi bugündür", () => {
    expect(gorunenRaporlar(["rapor.ders.goruntule"])).toEqual(["ders"]);
    expect(gorunenRaporlar(["rapor.finans.goruntule", "rapor.ders.goruntule"])).toEqual(["ders", "finans", "hakedis"]);
    expect(gorunenRaporlar([])).toEqual([]);
    expect(aralikGecerli("2031-01-01", "2031-01-31")).toBe(true);
    expect(aralikGecerli("2031-02-01", "2031-01-31")).toBe(false);
    expect(aralikGecerli("2031-01-01", "2031-12-31")).toBe(false);
    expect(aralikGecerli("", "2031-01-31")).toBe(false);
    const a = hazirAralik("hafta", new Date("2031-01-31T12:00:00Z"));
    expect(a).toEqual({ bas: "2031-01-25", bit: "2031-01-31" });
    expect(hazirAralik("bugun", new Date("2031-01-31T22:30:00Z"))).toEqual({ bas: "2031-02-01", bit: "2031-02-01" }); // TR gece yarısını geçti
  });
  it("biçim dışı yanıt hata sayılır", () => {
    expect(dersCoz(DERS).toplam.randevu).toBe(5);
    expect(finansCoz(FINANS).bekleyen.enEskiAt).toBe("2031-01-30T10:00:00Z");
    expect(() => dersCoz({ ...DERS, toplam: { planli: "x" } })).toThrow();
    expect(() => finansCoz({ bas: "a" })).toThrow();
    expect(() => finansCoz({ ...FINANS, iade: undefined })).toThrow();
    expect(() => dersCoz(null)).toThrow();
  });
});

describe.each([["web", RaporWeb], ["mobil", RaporMobil]] as const)("Raporlar %s", (ad, G) => {
  it("yalnız ders raporu izni: Dersler gelir, tahsilat sekmesi yok, finans uç noktası çağrılmaz", async () => {
    const f = sahteSunucu();
    ac(G, ["rapor.ders.goruntule"]);
    expect(await screen.findByText("Fatma Demir")).toBeInTheDocument();
    expect(screen.getByLabelText("Ders özeti")).toHaveTextContent("5");
    expect(screen.getByText(/1 ders minimum katılımcı/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Tahsilat" })).toBeNull();
    expect(f.mock.calls.some(([y]) => String(y).startsWith("/rapor/finans"))).toBe(false);
    if (ad === "web") expect(screen.getByRole("table")).toBeInTheDocument();
    else expect(screen.queryByRole("table")).toBeNull();
  });

  it("iki izin: sekme geçişi tahsilat özetini ve bekleyeni gösterir", async () => {
    sahteSunucu();
    ac(G, ["rapor.ders.goruntule", "rapor.finans.goruntule"]);
    await screen.findByText("Fatma Demir");
    await userEvent.click(screen.getByRole("button", { name: "Tahsilat" }));
    const ozet = await screen.findByLabelText("Tahsilat özeti");
    expect(ozet).toHaveTextContent("3.500");
    expect(ozet).toHaveTextContent("1 ·");
    expect(screen.getByText("Elden")).toBeInTheDocument();
    expect(ozet).toHaveTextContent(/İade.*1\.200.*Net.*2\.300/);
    // Yalnız iade olan gün de dökümde; ödeme olan günde iade webde çizgi, mobilde hiç yazılmaz.
    const gunluk = screen.getByRole("region", { name: "Günlük" });
    if (ad === "web") expect(within(gunluk).getAllByRole("row").map((s) => s.lastElementChild!.textContent)).toEqual(["İade", "–", expect.stringContaining("1.200")]);
    else expect(within(gunluk).getAllByRole("listitem").map((s) => /iade/.test(s.textContent!))).toEqual([false, true]);
  });

  it("yalnız iade olan aralık boş sayılmaz; net eksi görünür", async () => {
    sahteSunucu(DERS, { ...FINANS, tahsilat: { adet: 0, kurus: 0 }, netKurus: -120000, yontemler: [], gunler: [FINANS.gunler[1]] });
    ac(G, ["rapor.finans.goruntule"]);
    expect(await screen.findByLabelText("Tahsilat özeti")).toHaveTextContent(/Net.*-.*1\.200/);
    expect(screen.queryByText("Bu aralıkta tahsilat yok")).toBeNull();
  });

  it("aralık değişince istek yeni tarihlerle atılır; geçersiz aralıkta istek atılmaz", async () => {
    const f = sahteSunucu();
    ac(G, ["rapor.ders.goruntule"]);
    await screen.findByText("Fatma Demir");
    await userEvent.click(screen.getByRole("button", { name: "Bugün" }));
    await waitFor(() => expect(f.mock.calls.filter(([y]) => String(y).startsWith("/rapor/ders")).length).toBeGreaterThanOrEqual(2));
    const son = String(f.mock.calls.filter(([y]) => String(y).startsWith("/rapor/ders")).at(-1)![0]);
    const m = /bas=(\d{4}-\d{2}-\d{2})&bit=(\d{4}-\d{2}-\d{2})/.exec(son)!;
    expect(m[1]).toBe(m[2]);
    await userEvent.click(screen.getByRole("button", { name: "Özel" }));
    const sayim = f.mock.calls.length;
    const bas = screen.getByLabelText("Başlangıç");
    await userEvent.clear(bas);
    await userEvent.type(bas, "2099-01-01");
    expect(await screen.findByRole("alert")).toHaveTextContent("Tarih aralığı geçersiz");
    expect(f.mock.calls.length).toBe(sayim);
  });

  it("boş aralık: ders yok mesajı", async () => {
    sahteSunucu({ ...DERS, gunler: [], ogretmenler: [], toplam: { planli: 0, tamamlanan: 0, iptal: 0, randevu: 0, minKatilimciIptali: 0 } });
    ac(G, ["rapor.ders.goruntule"]);
    expect(await screen.findByText("Bu aralıkta ders yok")).toBeInTheDocument();
  });

  it("sunucu hatasında hata ve tekrar dene görünür", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ kod: "SUNUCU_HATASI", parametreler: {} }), { status: 500 })));
    ac(G, ["rapor.finans.goruntule"]);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });
});
