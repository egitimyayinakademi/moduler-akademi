import { screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { HesapTuru } from "../../app/oturum";
import { WEB_MENU } from "../../app/navigasyon";
import { onbellekTemizle } from "../../shared/sorgu";
import { sahteKullanici, sar } from "../../test/yardimci";
import { profilCoz } from "./api";
import { profilEkrani } from "./index";
import { telefonYaz } from "./ortak";
import { ProfilMobil } from "./mobile/ProfilMobil";
import { ProfilWeb } from "./web/ProfilWeb";

const yanit = (govde: unknown, status = 200) => new Response(JSON.stringify(govde), { status });
const PROFIL = { adSoyad: "Selin Aydın", eposta: "selin@ornek.test", telefon: "+905332220001" };

function sahteSunucu(profil: unknown = PROFIL, cocuklar: unknown = [{ id: "c1", ad: "Ada" }, { id: "c2", ad: "Bora" }]) {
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
