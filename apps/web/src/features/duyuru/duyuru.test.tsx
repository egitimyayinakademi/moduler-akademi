import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Uygulama } from "../../app/Uygulama";
import "../../app/ekranlar";
import { onbellekTemizle } from "../../shared/sorgu";
import { genisligiAyarla, sahteKullanici, sar } from "../../test/yardimci";
import { duyuruDenetle } from "./hooks";

const yanit = (g: unknown, status = 200) => new Response(JSON.stringify(g), { status });
const D = { id: "d1", baslik: "Tatil", metin: "Pazartesi kapalıyız.", hedef: "herkes", kursAd: null, aliciSayisi: 12, gonderenAd: "Deniz Yılmaz", olusmaAt: "2031-03-04T10:00:00Z" };
function sunucu(sayi: number) {
  const y: { yol: string; g: unknown; anahtar: string | null }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (yol: string, s: RequestInit = {}) => {
    if ((s.method ?? "GET") !== "GET") {
      y.push({ yol, g: JSON.parse(String(s.body)), anahtar: new Headers(s.headers).get("Idempotency-Key") });
      return yol.endsWith("/alici-sayisi") ? yanit({ aliciSayisi: sayi }) : yanit({ duyuru: D }, 201);
    }
    return yol === "/duyurular" ? yanit({ duyurular: [D] }) : yanit({ kod: "BULUNAMADI", parametreler: {} }, 404);
  }));
  return y;
}
const gonderen = () => sahteKullanici("yonetici", { izinler: ["bildirim.goruntule", "bildirim.duzenle"] });
beforeEach(() => { genisligiAyarla(1280); onbellekTemizle(); });
afterEach(() => vi.unstubAllGlobals());

describe("Duyurular", () => {
  it("form denetimi: kurs seçilmeden ve kısa metinle geçilmez", () => {
    expect(Object.keys(duyuruDenetle({ hedef: "kurs", kursId: "", baslik: "ab", metin: " " }))).toEqual(["kursId", "baslik", "metin"]);
  });
  for (const g of [390, 1280]) {
    it(`önce alıcı sayısı, sonra onayla gönderim (${g}px)`, async () => {
      genisligiAyarla(g);
      const y = sunucu(12);
      sar(<Uygulama />, { kullanici: gonderen(), yol: "/duyurular" });
      expect(await screen.findByText(/Herkes, 12 kişi/)).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Yeni duyuru" }));
      await userEvent.type(screen.getByLabelText("Başlık"), "Tatil");
      await userEvent.type(screen.getByLabelText("Duyuru"), "Pazartesi kapalıyız.");
      await userEvent.click(screen.getByRole("button", { name: "Devam et" }));
      const p = await screen.findByRole("dialog", { name: "Duyuruyu gönder" });
      expect(y).toHaveLength(1);
      await userEvent.click(within(p).getByRole("button", { name: "12 kişiye gönder" }));
      expect(await screen.findByText("Duyuru 12 kişiye gönderildi.")).toBeInTheDocument();
      expect(y[1]).toMatchObject({ yol: "/duyurular", g: { baslik: "Tatil", metin: "Pazartesi kapalıyız.", hedef: "herkes", kursId: null } });
      expect(y[1]!.anahtar).toBeTruthy();
    });
  }
  it("alıcı yoksa onay açılmaz", async () => {
    const y = sunucu(0);
    sar(<Uygulama />, { kullanici: gonderen(), yol: "/duyurular" });
    await userEvent.click(await screen.findByRole("button", { name: "Yeni duyuru" }));
    await userEvent.type(screen.getByLabelText("Başlık"), "Tatil");
    await userEvent.type(screen.getByLabelText("Duyuru"), "Kapalıyız.");
    await userEvent.click(screen.getByRole("button", { name: "Devam et" }));
    expect(await screen.findByText(/alacak kimse yok/)).toBeInTheDocument();
    await waitFor(() => expect(y).toHaveLength(1));
  });
  it("yalnız görüntüleyen gönderemez", async () => {
    sunucu(1);
    sar(<Uygulama />, { kullanici: sahteKullanici("yonetici", { izinler: ["bildirim.goruntule"] }), yol: "/duyurular" });
    await screen.findByText("Tatil");
    expect(screen.queryByRole("button", { name: "Yeni duyuru" })).toBeNull();
  });
});
