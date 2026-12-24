import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { hakTonu } from "../../shared/hak";
import { onbellekTemizle } from "../../shared/sorgu";
import { sahteKullanici, sar } from "../../test/yardimci";
import { useAranacaklar } from "./hooks";
import { AranacaklarMobil } from "./mobile/Aranacaklar";
import { mesajMetni, nedenMetni, uluslararasi, whatsappBagi } from "./model";
import { PaketIste } from "./ortak";
import { AranacaklarWeb } from "./web/Aranacaklar";

const GUN = 86_400_000;
const simdi = new Date("2026-12-24T09:00:00Z");
const gun = (n: number) => new Date(simdi.getTime() + n * GUN).toISOString();
const yanit = (g: unknown, status = 200) => new Response(JSON.stringify(g), { status });
const A = (ek = {}) => ({ ogrenciId: "s1", ad: "Ece Tunalı", neden: "sure_doluyor" as const, hak: 10, bitisAt: gun(5), sonDersAt: null, sonAramaAt: null, sonAramaSonucu: null, ...ek });

afterEach(() => { vi.unstubAllGlobals(); onbellekTemizle(); });

describe("aranacaklar modeli", () => {
  it("neden metni", () => {
    expect(nedenMetni(A(), simdi)).toBe("10 ders hakkı 5 gün sonra bitiyor");
    expect(nedenMetni(A({ bitisAt: gun(0) }), simdi)).toBe("10 ders hakkı bugün bitiyor");
    expect(nedenMetni(A({ neden: "derse_gelmiyor", hak: 4, sonDersAt: gun(-20) }), simdi)).toBe("20 gündür ders yok, 4 hakkı duruyor");
    expect(nedenMetni(A({ sonAramaSonucu: "ulasilamadi" }), simdi)).toMatch(/Son aramada ulaşılamadı$/);
    expect(nedenMetni(A({ neden: "hak_bitti", hak: 0 }), simdi)).toBe("Hakkı bitti");
  });
  it("numara biçimleri tek numaraya çıkar; mesaj veliye çocuğun adını, yetişkine yalnız kendisini yazar", () => {
    for (const t of ["+90 555 111 22 77", "05551112277", "5551112277"]) expect(uluslararasi(t)).toBe("905551112277");
    expect(whatsappBagi("+905551112277", "a b")).toBe("https://wa.me/905551112277?text=a%20b");
    expect(mesajMetni(A(), { kime: "Gül Tunalı", velinin: true, telefon: "1" })).toMatch(/^Merhaba Gül Tunalı, Ece Tunalı için 10 ders/);
    expect(mesajMetni(A(), { kime: "Ece Tunalı", velinin: false, telefon: "1" })).toMatch(/^Merhaba Ece Tunalı, 10 ders/);
  });
  it("hak tonu: yok, az, yakın, yeterli", () => {
    expect(hakTonu(0, null, simdi)).toBe("sorun");
    expect(hakTonu(2, gun(90), simdi)).toBe("uyari");
    expect(hakTonu(20, gun(10), simdi)).toBe("uyari");
    expect(hakTonu(20, gun(11), simdi)).toBe("ok");
  });
});

function sunucu() {
  let arandi = false;
  const okunan: string[] = [];
  const yazilan: Array<{ yol: string; g: unknown }> = [];
  vi.stubGlobal("fetch", vi.fn(async (yol: string, s?: RequestInit) => {
    if (s?.method === "PUT") { const g = JSON.parse(String(s.body)); yazilan.push({ yol, g }); arandi = g.sonuc !== null; return new Response(null, { status: 204 }); }
    okunan.push(yol);
    if (yol === "/ogrenciler/aranacaklar") return yanit({ aranacaklar: arandi ? [] : [A()] });
    if (yol === "/ogrenciler/s1") return yanit({ ogrenci: { id: "s1", adSoyad: "Ece Tunalı", yasSinifi: "yas_13_17", hesapDurumu: "aktif", telefon: null, randevular: [], veliler: [{ veliId: "v2", adSoyad: "Ali", birincil: false }, { veliId: "v1", adSoyad: "Gül Tunalı", birincil: true }] } });
    if (yol === "/veliler/v1/iletisim") return yanit({ iletisim: { telefon: "+905551112277", eposta: null } });
    return yanit({ kod: "BULUNAMADI", parametreler: {} }, 404);
  }));
  return { okunan, yazilan };
}

describe.each([["web", AranacaklarWeb], ["mobil", AranacaklarMobil]] as const)("Aranacaklar %s", (_ad, G) => {
  const Sar = () => <G o={useAranacaklar()} />;
  it("numara yalnız Ara'ya basınca okunur, birincil velinindir; sonuç işareti listeden düşürür, geri alınır", async () => {
    const s = sunucu();
    sar(<Sar />, { kullanici: sahteKullanici("yonetici", { izinler: ["ogrenci.duzenle"] }), yol: "/genel" });
    await screen.findByText("Ece Tunalı");
    expect(s.okunan).toEqual(["/ogrenciler/aranacaklar"]);
    await userEvent.click(screen.getByRole("button", { name: /Ara(: Ece|$)/ }));
    const p = await screen.findByRole("dialog");
    expect(await within(p).findByRole("link", { name: "Telefonla ara" })).toHaveAttribute("href", "tel:+905551112277");
    expect(within(p).getByRole("link", { name: "WhatsApp'ta yaz" }).getAttribute("href")).toContain("https://wa.me/905551112277?text=");
    await userEvent.click(within(p).getByRole("button", { name: "Ulaşamadım, yarın hatırlat" }));
    expect(await screen.findByText(/aranması gereken kimse yok/)).toBeInTheDocument();
    expect(screen.getByText(/yarın yeniden listelenir/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Geri al" }));
    await waitFor(() => expect(screen.queryByText(/aranması gereken kimse yok/)).toBeNull());
    expect(s.yazilan).toEqual([{ yol: "/ogrenciler/s1/arandi", g: { sonuc: "ulasilamadi" } }, { yol: "/ogrenciler/s1/arandi", g: { sonuc: null } }]);
  });
  it("izni olmayana ne istek ne bölüm", () => {
    const s = sunucu();
    sar(<Sar />, { kullanici: sahteKullanici("yonetici", { izinler: [] }), yol: "/genel" });
    expect(screen.queryByRole("region")).toBeNull();
    expect(s.okunan).toEqual([]);
  });
});

describe("Paket iste", () => {
  it("veli çocuğu adına ister; istek sonrası düğme yerine durum", async () => {
    let at: string | null = null;
    const f = vi.fn(async (_y: string, s?: RequestInit) => { if (s?.method === "PUT") at = gun(0); return yanit({ istekAt: at }); });
    vi.stubGlobal("fetch", f);
    sar(<PaketIste cocukId="c1" />, { rol: "veli", yol: "/cocuk-genel" });
    const d = await screen.findByRole("button", { name: "Yeni paket iste" });
    await waitFor(() => expect(d).toBeEnabled());
    await userEvent.click(d);
    expect(await screen.findByText(/akademiye iletildi/)).toBeInTheDocument();
    expect(f.mock.calls.every(([y]) => y === "/cocuklarim/c1/paket-istegi")).toBe(true);
  });
  it("açık ödeme varsa neden yazılır", async () => {
    vi.stubGlobal("fetch", vi.fn(async (_y: string, s?: RequestInit) => (s?.method === "PUT" ? yanit({ kod: "CAKISMA", parametreler: { kural: "PAKET_ISTEGI_ODEME_VAR" } }, 409) : yanit({ istekAt: null }))));
    sar(<PaketIste />, { rol: "ogrenci", yol: "/ana" });
    const d = await screen.findByRole("button", { name: "Yeni paket iste" });
    await waitFor(() => expect(d).toBeEnabled());
    await userEvent.click(d);
    expect(await screen.findByText(/Bekleyen bir ödeme var/)).toBeInTheDocument();
  });
});
