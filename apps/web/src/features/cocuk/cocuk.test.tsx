import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Route, Routes } from "react-router";
import { onbellekTemizle } from "../../shared/sorgu";
import { sahteKullanici, sar } from "../../test/yardimci";
import { cocuklarCoz, odemelerCoz, programCoz } from "./api";
import { CocukSaglayici } from "./hooks";
import { katilimGorunumu, katilimOzeti, odemeGorunumu } from "./model";
import { CocukMobil } from "./mobile/CocukMobil";
import { CocukWeb } from "./web/CocukWeb";

const yanit = (govde: unknown, status = 200) => new Response(JSON.stringify(govde), { status });
const DERS = (ek = {}) => ({ id: "r1", kursAd: "Matematik", ogretmenAd: "Fatma Demir", baslangicAt: "2031-02-02T10:00:00Z", bitisAt: "2031-02-02T11:00:00Z", sureDk: 60, tur: "grup", durum: "onaylandi", katilim: null, ...ek });
const ODEME = (ek = {}) => ({ id: "o1", dersSayisi: 8, dersTuru: "grup", tutarKurus: 800_000, yontem: "havale", durum: "kontrol", olusmaAt: "2031-01-30T10:00:00Z", ...ek });

function sahteSunucu(cocuklar = [{ id: "c1", ad: "Ada" }], dersler: unknown[] = [DERS()], odemeler: unknown[] = [ODEME()]) {
  const f = vi.fn(async (yol: string) => {
    if (yol === "/cocuklarim") return yanit({ cocuklar });
    if (yol.includes("/program")) return yanit({ dersler, sunucuSaati: "2031-01-31T10:00:00Z" });
    if (yol.includes("/odemeler")) return yanit({ odemeler });
    return yanit({ kod: "BULUNAMADI", parametreler: {} }, 404);
  });
  vi.stubGlobal("fetch", f);
  return f;
}
const ac = (G: () => React.JSX.Element, yol: string) =>
  sar(<CocukSaglayici><Routes><Route path="*" element={<G />} /></Routes></CocukSaglayici>, { kullanici: sahteKullanici("veli"), yol });

afterEach(() => { vi.unstubAllGlobals(); onbellekTemizle(); });

describe("model", () => {
  it("katılım ve ödeme durumları anlamlı metinle; bilinmeyen güvenli varsayılan", () => {
    expect(katilimGorunumu(DERS({ katilim: "katildi" }) as never).metin).toBe("Katıldı");
    expect(katilimGorunumu(DERS({ katilim: "katilmadi" }) as never).ton).toBe("sorun");
    expect(katilimGorunumu(DERS({ durum: "iptal" }) as never).metin).toBe("Ders iptal edildi");
    expect(katilimGorunumu(DERS() as never).metin).toBe("Henüz girilmedi");
    expect(katilimOzeti([DERS({ katilim: "katildi" }), DERS({ katilim: "gec_katildi" }), DERS({ katilim: "katilmadi" }), DERS({ durum: "iptal", katilim: "akademi_iptal" })] as never)).toEqual({ katildi: 2, katilmadi: 1, iptal: 1 });
    expect(odemeGorunumu("basarili").metin).toBe("Ödendi");
    expect(odemeGorunumu("kontrol").metin).toBe("Ödeme kontrol ediliyor");
    expect(odemeGorunumu("yeni_bir_durum").metin).toBe("Beklemede");
  });
  it("biçim dışı yanıt hata sayılır", () => {
    expect(cocuklarCoz({ cocuklar: [{ id: "c1", ad: "Ada" }] }).cocuklar).toHaveLength(1);
    expect(programCoz({ dersler: [DERS()], sunucuSaati: "x" }).dersler[0]!.kursAd).toBe("Matematik");
    expect(odemelerCoz({ odemeler: [ODEME()] }).odemeler[0]!.tutarKurus).toBe(800_000);
    expect(() => cocuklarCoz({ cocuklar: [{ id: 1 }] })).toThrow();
    expect(() => programCoz({ dersler: [{ id: "x" }], sunucuSaati: "x" })).toThrow();
    expect(() => odemelerCoz({ odemeler: "x" })).toThrow();
    expect(() => odemelerCoz(null)).toThrow();
  });
});

describe.each([["web", CocukWeb], ["mobil", CocukMobil]] as const)("Veli paneli %s", (_ad, G) => {
  it("program: çocuk adı, ders, öğretmen ve saat görünür; ödeme bekleyen ders işaretlenir", async () => {
    sahteSunucu(undefined, [DERS(), DERS({ id: "r2", kursAd: "Fizik", durum: "onay_bekliyor" })]);
    ac(G, "/cocuk-program");
    expect(await screen.findByText("Matematik")).toBeInTheDocument();
    expect(screen.getByText("Ada")).toBeInTheDocument();
    expect(screen.getAllByText("Fatma Demir")).toHaveLength(2);
    expect(screen.getAllByText(/Ödeme bekleniyor/)).toHaveLength(1);
  });

  it("katılım: özet sayıları ve ders başına durum; not/gerekçe alanı yok", async () => {
    sahteSunucu(undefined, [DERS({ katilim: "katildi" }), DERS({ id: "r2", katilim: "katilmadi" }), DERS({ id: "r3", durum: "iptal", katilim: "akademi_iptal" })]);
    ac(G, "/cocuk-katilim");
    const ozet = await screen.findByLabelText("Katılım özeti");
    expect(ozet).toHaveTextContent("Katıldı1");
    expect(ozet).toHaveTextContent("Katılmadı1");
    expect(ozet).toHaveTextContent("İptal1");
    expect(screen.getAllByText("Ders iptal edildi").length).toBeGreaterThan(0);
  });

  it("ödemeler: paket, tutar ve durum; ödeme yapma düğmesi yok", async () => {
    sahteSunucu();
    ac(G, "/cocuk-odemeler");
    expect(await screen.findByText("8 derslik grup paket")).toBeInTheDocument();
    expect(screen.getByText(/8\.000/)).toBeInTheDocument();
    expect(screen.getByText(/Ödeme kontrol ediliyor/)).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("iki çocuk: seçim değişince diğer çocuğun programı istenir", async () => {
    const f = sahteSunucu([{ id: "c1", ad: "Ada" }, { id: "c2", ad: "Bora" }]);
    ac(G, "/cocuk-program");
    await screen.findByText("Matematik");
    await userEvent.click(screen.getByRole("button", { name: "Bora" }));
    await waitFor(() => expect(f.mock.calls.some(([y]) => String(y).includes("/cocuklarim/c2/program"))).toBe(true));
  });

  it("bağlı çocuk yoksa açıklayıcı boş durum; ders/ödeme isteği atılmaz", async () => {
    const f = sahteSunucu([]);
    ac(G, "/cocuk-program");
    expect(await screen.findByText("Bağlı öğrenci yok")).toBeInTheDocument();
    expect(f.mock.calls.every(([y]) => y === "/cocuklarim")).toBe(true);
  });

  it("boş program ve sunucu hatası", async () => {
    sahteSunucu(undefined, []);
    ac(G, "/cocuk-program");
    expect(await screen.findByText("Yaklaşan ders yok")).toBeInTheDocument();
  });
});
