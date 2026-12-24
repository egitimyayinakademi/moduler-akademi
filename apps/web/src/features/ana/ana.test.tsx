import { screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Uygulama } from "../../app/Uygulama";
import { onbellekTemizle } from "../../shared/sorgu";
import { genisligiAyarla, sar } from "../../test/yardimci";
import { hakOzeti, siradakiRandevu } from "./model";

const once = (dk: number) => new Date(Date.now() + dk * 60_000).toISOString();
const yanit = (govde: unknown, status = 200) => new Response(JSON.stringify(govde), { status });
const RANDEVU = (ek = {}) => ({ id: "r1", oturumId: "s1", kursAd: "Matematik", ogretmenAd: "Fatma Demir", dersTuru: "grup", baslangicAt: once(20), bitisAt: once(80), durum: "onaylandi", iptalEdilebilir: false, baglantiAcilisAt: once(-10), ...ek });
const PAKET = (ek = {}) => ({ id: "p1", dersTuru: "grup", dersSayisi: 8, bakiye: 6, baslangicAt: once(-9000), bitisAt: once(90_000), durum: "aktif", telafi: false, ...ek });

function sahteSunucu(o: { randevular?: unknown[]; paketler?: unknown[]; odemeHata?: boolean } = {}) {
  vi.stubGlobal("fetch", vi.fn(async (yol: string) => {
    if (yol.startsWith("/randevularim")) return yanit({ randevular: o.randevular ?? [RANDEVU()], sunucuSaati: new Date().toISOString() });
    if (yol === "/paketlerim") return yanit({ paketler: o.paketler ?? [PAKET()] });
    if (yol === "/odemelerim" && !o.odemeHata) return yanit({ odemeler: [], banka: null });
    return yanit({ kod: "SUNUCU_HATASI", parametreler: {} }, 500);
  }));
}
afterEach(() => { vi.unstubAllGlobals(); onbellekTemizle(); });

describe("ana sayfa modeli", () => {
  it("onay bekleyen ve biten ders sıradaki değildir", () => {
    const l = [RANDEVU({ id: "b", bitisAt: once(-1) }), RANDEVU({ id: "o", durum: "onay_bekliyor" }), RANDEVU({ id: "x" })];
    expect(siradakiRandevu(l as never, Date.now())?.id).toBe("x");
  });
  it("haklar: yalnız etkin paketler, telafi ayrı", () => {
    expect(hakOzeti([PAKET(), PAKET({ bakiye: 2, telafi: true, bitisAt: once(10) }), PAKET({ bakiye: 9, durum: "suresi_doldu" })] as never)).toMatchObject({ ders: 6, telafi: 2, biten: 2 });
    expect(hakOzeti([])).toEqual({ ders: 0, telafi: 0, enYakinBitis: null, biten: 0, haklar: [] });
    expect(hakOzeti([PAKET({ bransAd: "Fizik", dersTuru: "grup", bakiye: 2 }), PAKET({ bransAd: "Fizik", dersTuru: "grup", bakiye: 1, telafi: true }), PAKET({ bransAd: null, dersTuru: "bireysel", bakiye: 3 })] as never).haklar.map((h) => [h.bransAd, h.dersTuru, h.adet])).toEqual([["Fizik", "grup", 3], [null, "bireysel", 3]]);
  });
});

describe.each([["web", 1280], ["mobil", 390]] as const)("Öğrenci açılışı %s", (_ad, px) => {
  beforeEach(() => genisligiAyarla(px));

  it("girişten sonra sıradaki ders, derse katılma ve kalan hak görünür", async () => {
    sahteSunucu();
    sar(<Uygulama />, { yol: "/giris" });
    expect(await screen.findByText("Matematik")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Derse katıl" })).toBeInTheDocument();
    const sayac = await screen.findByRole("region", { name: "Kalan ders hakkı" });
    expect(sayac).toHaveTextContent("6 ders hakkı");
    expect(within(sayac).queryByRole("button", { name: "Yeni paket iste" })).toBeNull();
  });

  it("ders ve paket yoksa boş durum; ödeme yüklenemese de sayfa durur", async () => {
    sahteSunucu({ randevular: [], paketler: [], odemeHata: true });
    sar(<Uygulama />, { yol: "/ana" });
    expect(await screen.findByText(/Yaklaşan onaylı dersiniz yok/)).toBeInTheDocument();
    expect(await screen.findByText(/Kullanılabilir ders hakkı yok/)).toBeInTheDocument();
  });
});

describe.each([["web", 1280], ["mobil", 390]] as const)("Veli ve öğretmen açılışı %s", (_ad, px) => {
  beforeEach(() => genisligiAyarla(px));

  it.each(["/", "/genel", "/ana"])("veli %s adresinden çocuk özetine gelir; çocuk başına sıradaki ders ve bekleyen ödeme", async (yol) => {
    vi.stubGlobal("fetch", vi.fn(async (y: string) => {
      if (y === "/cocuklarim") return yanit({ cocuklar: [{ id: "c1", ad: "Ada", kalanHak: 4, hakBitisAt: null, bitenHak: 0 }, { id: "c2", ad: "Can", kalanHak: 4, hakBitisAt: null, bitenHak: 0 }] });
      if (y.includes("/program")) return yanit({ sunucuSaati: new Date().toISOString(), dersler: y.includes("c1") ? [{ id: "r1", kursAd: "Matematik", ogretmenAd: "Fatma Demir", baslangicAt: once(20), bitisAt: once(80), sureDk: 60, tur: "grup", durum: "onaylandi", katilim: null, baglantiAcilisAt: once(-10) }] : [] });
      if (y.includes("/odemeler")) return yanit({ odemeler: y.includes("c2") ? [{ id: "o1", dersSayisi: 8, dersTuru: "grup", tutarKurus: 800_000, yontem: "havale", durum: "kontrol", olusmaAt: once(-900) }] : [] });
      return yanit({ kod: "BULUNAMADI", parametreler: {} }, 404);
    }));
    sar(<Uygulama />, { rol: "veli", yol });
    const ada = await screen.findByRole("region", { name: "Ada" });
    expect(await within(ada).findByRole("button", { name: "Derse katıl" })).toBeInTheDocument();
    const can = screen.getByRole("region", { name: "Can" });
    expect(await within(can).findByText("Yaklaşan ders yok.")).toBeInTheDocument();
    expect(await within(can).findByText(/kontrol ediliyor/)).toBeInTheDocument();
  });

  it("öğretmen eski /ana adresinden bugünkü derslerine gelir", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => yanit({ kod: "SUNUCU_HATASI", parametreler: {} }, 500)));
    sar(<Uygulama />, { rol: "ogretmen", yol: "/ana" });
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent(/Bugün/);
    expect(screen.queryByText(/erişim izniniz yok/)).not.toBeInTheDocument();
  });
});
