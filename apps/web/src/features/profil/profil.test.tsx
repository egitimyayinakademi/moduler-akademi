import { screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { HesapTuru } from "../../app/oturum";
import { WEB_MENU } from "../../app/navigasyon";
import { onbellekTemizle } from "../../shared/sorgu";
import { sahteKullanici, sar } from "../../test/yardimci";
import userEvent from "@testing-library/user-event";
import { oturumlarCoz, profilCoz } from "./api";
import { cihazAdi } from "./oturumlar";
import { profilEkrani } from "./index";
import { telefonYaz } from "./ortak";
import { ProfilMobil } from "./mobile/ProfilMobil";
import { ProfilWeb } from "./web/ProfilWeb";

const yanit = (govde: unknown, status = 200) => new Response(JSON.stringify(govde), { status });
const PROFIL = { adSoyad: "Selin Aydın", eposta: "selin@ornek.test", telefon: "+905332220001" };

function sahteSunucu(profil: unknown = PROFIL, cocuklar: unknown = [{ id: "c1", ad: "Ada", kalanHak: 4, hakBitisAt: null, bitenHak: 0 }, { id: "c2", ad: "Bora", kalanHak: 4, hakBitisAt: null, bitenHak: 0 }]) {
  const f = vi.fn(async (yol: string) => {
    if (yol === "/oturum/profil") return profil ? yanit({ profil }) : yanit({ kod: "SUNUCU_HATASI", parametreler: {} }, 500);
    if (yol === "/cocuklarim") return yanit({ cocuklar });
    return yanit({ kod: "BULUNAMADI", parametreler: {} }, 404);
  });
  vi.stubGlobal("fetch", f);
  return f;
}
const ac = (G: () => React.JSX.Element, tur: HesapTuru) => sar(<G />, { kullanici: sahteKullanici(tur), yol: "/profil" });

afterEach(() => { vi.unstubAllGlobals(); onbellekTemizle(); });

describe("model", () => {
  it("telefon okunur biçimde; tanınmayan biçim bozulmaz; biçim dışı yanıt hata", () => {
    expect(telefonYaz("+905332220001")).toBe("0533 222 00 01");
    expect(telefonYaz("+4915112345678")).toBe("+4915112345678");
    expect(profilCoz({ profil: { ...PROFIL, telefon: null } }).telefon).toBeNull();
    for (const y of [null, {}, { profil: { adSoyad: "A" } }, { profil: { ...PROFIL, telefon: 5 } }]) expect(() => profilCoz(y)).toThrow();
  });
  it("menüde Profilim olan her hesap türünün yolu kayıtlı ekrana gider", () => {
    for (const tur of ["veli", "ogrenci", "ogretmen"] as const) {
      expect(WEB_MENU[tur].flatMap((g) => g.ogeler).find((o) => o.id === "profil")).toMatchObject({ yol: profilEkrani.yol, baslik: "Profilim", izin: null });
    }
  });
});

describe.each([["web", ProfilWeb], ["mobil", ProfilMobil]] as const)("Profilim %s", (_ad, G) => {
  it("veli: kendi bilgisi ve bağlı öğrenciler", async () => {
    sahteSunucu();
    ac(G, "veli");
    expect(await screen.findByText("Selin Aydın")).toBeInTheDocument();
    expect(screen.getByText("0533 222 00 01")).toBeInTheDocument();
    expect(screen.getByText("selin@ornek.test")).toBeInTheDocument();
    const bolum = screen.getByRole("region", { name: "Bağlı öğrenciler" });
    expect(await within(bolum).findByText("Ada")).toBeInTheDocument();
    expect(within(bolum).getByText("Bora")).toBeInTheDocument();
  });

  it("öğrenci ve öğretmen: bağlı öğrenciler bölümü yok, uç çağrılmaz; eksik bilgi açıkça yazılır", async () => {
    for (const tur of ["ogrenci", "ogretmen"] as const) {
      const f = sahteSunucu({ ...PROFIL, telefon: null });
      const { unmount } = ac(G, tur);
      expect(await screen.findByText("Kayıtlı değil")).toBeInTheDocument();
      expect(screen.queryByRole("region", { name: "Bağlı öğrenciler" })).toBeNull();
      expect(f.mock.calls.some(([y]) => y === "/cocuklarim")).toBe(false);
      unmount(); onbellekTemizle();
    }
  });

  it("veli, bağlı öğrenci yok: boş durum metni", async () => {
    sahteSunucu(PROFIL, []);
    ac(G, "veli");
    expect(await screen.findByText(/bağlı 18 yaş altı bir öğrenci görünmüyor/)).toBeInTheDocument();
  });

  it("sunucu hatasında hata ve tekrar dene", async () => {
    sahteSunucu(null);
    ac(G, "veli");
    expect(await screen.findByRole("alert")).toHaveTextContent("Bilgileriniz yüklenemedi");
  });
});

describe.each([["web", ProfilWeb], ["mobil", ProfilMobil]] as const)("Açık oturumlar %s", (_ad, G) => {
  const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
  it("cihazlar okunur adla; diğerleri kapatılınca liste yenilenir ve düğme kalkar", async () => {
    let digerVar = true;
    const o = (id: string, buOturum: boolean, cihaz: string | null) => ({ id, istemci: "web", cihaz, olusmaAt: "2031-03-01T10:00:00Z", sonKullanimAt: "2031-03-04T10:00:00Z", buOturum });
    vi.stubGlobal("fetch", vi.fn(async (yol: string, s: RequestInit = {}) => {
      if (s.method === "POST") { expect(yol).toBe("/oturum/oturumlar/digerlerini-kapat"); digerVar = false; return yanit({ kapatilan: 1 }); }
      if (yol === "/oturum/oturumlar") return yanit({ oturumlar: [o("1", true, null), ...(digerVar ? [o("2", false, IPHONE)] : [])] });
      return yol === "/oturum/profil" ? yanit({ profil: PROFIL }) : yanit({ kod: "BULUNAMADI", parametreler: {} }, 404);
    }));
    ac(G, "ogretmen");
    expect(await screen.findByText("iPhone, Safari")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Diğer oturumları kapat" }));
    expect(await screen.findByText(/Diğer oturumlar kapatıldı/)).toBeInTheDocument();
    await vi.waitFor(() => expect(screen.queryByText("iPhone, Safari")).toBeNull());
    expect(screen.queryByRole("button", { name: "Diğer oturumları kapat" })).toBeNull();
    expect(screen.getByText("Bu cihaz")).toBeInTheDocument();
  });
  it("Edge, Chrome sanılmaz; biçim dışı yanıt hata", () => {
    expect(cihazAdi("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36 Edg/140.0")).toBe("Windows, Edge");
    expect(cihazAdi("curl/8")).toBe("Bilinmeyen cihaz");
    expect(() => oturumlarCoz({ oturumlar: [{ id: "1" }] })).toThrow();
  });
});
