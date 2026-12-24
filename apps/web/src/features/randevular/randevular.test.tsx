import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { onbellekTemizle } from "../../shared/sorgu";
import { sahteKullanici, sahteOturumApi, sar } from "../../test/yardimci";
import { DerslerMobil } from "../ders/mobile/DerslerMobil";
import { DerslerSaglayici } from "../ders/saglayici";
import { DerslerWeb } from "../ders/web/DerslerWeb";

const yanit = (status: number, govde?: unknown) => new Response(govde === undefined ? null : JSON.stringify(govde), { status });
const iso = (s: number) => new Date(Date.now() + s * 3_600_000).toISOString();
const r = (ek: Record<string, unknown> = {}) => ({ id: "r1", oturumId: "o1", kursAd: "Matematik", ogretmenAd: "Mert Aydın", baslangicAt: iso(40), bitisAt: iso(41), sureDk: 60, tur: "grup", durum: "onaylandi", katilim: null, iptalSonuAt: iso(10), iptalEdilebilir: true, telafi: null, olusmaAt: iso(-1), planItirazEdilebilir: false, ogrenciId: "s1", ogrenciAd: "Deniz Kaya", yasSinifi: "yas_13_17", ...ek });

function sunucu(randevular: unknown[] = [r()]) {
  const yazmalar: Array<{ yol: string; baslik: Headers }> = [];
  vi.stubGlobal("fetch", vi.fn(async (yol: string, s: RequestInit = {}) => {
    if ((s.method ?? "GET") === "GET") {
      if (yol.startsWith("/ogrenciler")) return yanit(200, { ogrenciler: [{ id: "s1", adSoyad: "Deniz Kaya", yasSinifi: "yas_13_17", hesapDurumu: "aktif", yaklasanDers: null }] });
      if (yol.startsWith("/ders-oturumlari")) return yanit(200, { oturumlar: [], sunucuSaati: iso(0), kesildi: false });
      if (yol.startsWith("/randevular")) return yanit(200, { randevular, sunucuSaati: iso(0) });
    }
    yazmalar.push({ yol, baslik: new Headers(s.headers) });
    return yanit(200, { randevu: r({ durum: "iptal" }) });
  }));
  return { yazmalar };
}
const ac = (G: () => React.JSX.Element, izinler = ["randevu.goruntule", "randevu.duzenle", "ogrenci.goruntule"]) =>
  sar(<DerslerSaglayici><Routes><Route path="/dersler" element={<G />} /></Routes></DerslerSaglayici>, { kullanici: sahteKullanici("yonetici", { id: "ben", izinler }), yol: "/dersler", api: sahteOturumApi() });
afterEach(() => { vi.unstubAllGlobals(); onbellekTemizle(); });

describe("Randevular (yönetim)", () => {
  it("web: öğrenci ara, seç, tablo; süre içi randevu iptal edilir (idempotent)", async () => {
    const s = sunucu();
    ac(DerslerWeb);
    await userEvent.type(screen.getByLabelText("Öğrenciye göre bul"), "Den");
    await userEvent.click(await screen.findByRole("button", { name: /Deniz Kaya/ }));
    const tablo = await screen.findByRole("table");
    expect(tablo).toHaveTextContent("Matematik");
    expect(tablo.textContent).not.toMatch(/@|\+90/);
    await userEvent.click(within(tablo).getByRole("button", { name: "Randevuyu iptal et" }));
    await waitFor(() => expect(s.yazmalar.some((y) => y.yol === "/randevular/r1/iptal")).toBe(true));
    expect(s.yazmalar[0]!.baslik.get("Idempotency-Key")).toBeTruthy();
  });

  it("yazma izni olmayan iptal görmez; ders listesine geri dönülür", async () => {
    sunucu();
    ac(DerslerWeb, ["randevu.goruntule", "ogrenci.goruntule"]);
    await userEvent.type(screen.getByLabelText("Öğrenciye göre bul"), "Den");
    await userEvent.click(await screen.findByRole("button", { name: /Deniz Kaya/ }));
    await screen.findByRole("table");
    expect(screen.queryByRole("button", { name: "Randevuyu iptal et" })).toBeNull();
    expect(screen.queryByRole("group", { name: "Ders listesi" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Bütün derslere dön" }));
    expect(screen.getByRole("group", { name: "Ders listesi" })).toBeInTheDocument();
    expect(screen.getByLabelText("Öğrenciye göre bul")).toBeInTheDocument();
  });

  it("boş liste metni", async () => {
    sunucu([]);
    ac(DerslerWeb);
    await userEvent.type(screen.getByLabelText("Öğrenciye göre bul"), "Den");
    await userEvent.click(await screen.findByRole("button", { name: /Deniz Kaya/ }));
    expect(await screen.findByText("Bu görünümde randevu yok.")).toBeInTheDocument();
  });

  it("mobil: arama öne, satır alt sayfa açar", async () => {
    sunucu();
    ac(DerslerMobil);
    await userEvent.type(screen.getByLabelText("Öğrenciye göre bul"), "Den");
    await userEvent.click(await screen.findByRole("button", { name: /Deniz Kaya/ }));
    await userEvent.click(await screen.findByRole("button", { name: /Matematik/ }));
    expect(await screen.findByRole("dialog")).toHaveTextContent("Randevuyu iptal et");
  });
});
