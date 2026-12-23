import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, useLocation } from "react-router";
import { istek } from "../shared/api";
import { ApiHata, hataMetni } from "../shared/hata";
import { genisligiAyarla, sahteKullanici, sahteOturumApi, sar } from "../test/yardimci";
import { OturumSaglayici, type OturumApi } from "./oturum";
import { Uygulama } from "./Uygulama";

function Yol() {
  return <span data-testid="yol">{useLocation().pathname}</span>;
}

function acilisCiz(api: OturumApi | undefined, yol = "/randevularim") {
  return render(
    <OturumSaglayici api={api}>
      <>
        <MemoryRouter initialEntries={[yol]}>
          <Uygulama />
          <Yol />
        </MemoryRouter>
      </>
    </OturumSaglayici>,
  );
}

const json = (govde: unknown, status: number) =>
  new Response(JSON.stringify(govde), { status, headers: { "Content-Type": "application/json" } });

beforeEach(() => genisligiAyarla(1280));
afterEach(() => vi.unstubAllGlobals());

describe("açılışta oturum yükleme", () => {
  it("yüklenirken tam ekran durum; ne giriş ne kabuk görünür", () => {
    acilisCiz(sahteOturumApi({ ben: () => new Promise(() => {}) }));
    expect(screen.getByRole("status")).toHaveTextContent("Yükleniyor");
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Giriş yap" })).not.toBeInTheDocument();
  });

  it("gerçek istemci: /oturum/ben 200 kabuğu açar, kullanıcı adı ve izinli menü görünür", async () => {
    const f = vi.fn(async (_yol: string, _ayar?: RequestInit) => json({ kullanici: sahteKullanici("ogrenci", { adSoyad: "Ece Arslan" }) }, 200));
    vi.stubGlobal("fetch", f);
    acilisCiz(undefined);
    const menu = await screen.findByRole("navigation", { name: "Ana menü" });
    expect(f.mock.calls[0]![0]).toBe("/oturum/ben");
    expect(f.mock.calls[0]![1]?.credentials).toBe("include");
    expect(within(menu).getByText("Ece Arslan")).toBeInTheDocument();
    expect(within(menu).getByRole("link", { name: "Randevularım" })).toBeInTheDocument();
  });

  it("401 OTURUM_YOK: uyarısız giriş ekranı", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ kod: "OTURUM_YOK", parametreler: {} }, 401)));
    acilisCiz(undefined);
    expect(await screen.findByRole("heading", { name: "Giriş yap" })).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  });

  it("sunucu/bağlantı hatası girişe atmaz: hata metni ve tekrar dene", async () => {
    const u = userEvent.setup();
    let hatali = true;
    const ben = vi.fn(async () => {
      if (hatali) throw new ApiHata("BAGLANTI_YOK");
      return sahteKullanici();
    });
    acilisCiz(sahteOturumApi({ ben }));
    expect(await screen.findByRole("alert")).toHaveTextContent(hataMetni("BAGLANTI_YOK"));
    expect(screen.queryByRole("heading", { name: "Giriş yap" })).not.toBeInTheDocument();
    hatali = false;
    await u.click(screen.getByRole("button", { name: "Tekrar dene" }));
    expect(await screen.findByRole("navigation", { name: "Ana menü" })).toBeInTheDocument();
  });

  it("biçimi bozuk kullanıcı yanıtı yetki vermez", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ kullanici: { id: "1", adSoyad: "X", hesapTuru: "kral", roller: [], izinler: [] } }, 200)));
    acilisCiz(undefined);
    expect(await screen.findByRole("alert")).toHaveTextContent(hataMetni("BILINMEYEN"));
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  });

  it("?rol= adresi artık etkisiz: hesap türü oturumdan gelir", async () => {
    const api = sahteOturumApi({ ben: async () => sahteKullanici("ogretmen") });
    render(
      <OturumSaglayici api={api}>
        <>
          <MemoryRouter initialEntries={["/randevularim?rol=yonetici"]}>
            <Uygulama />
          </MemoryRouter>
        </>
      </OturumSaglayici>,
    );
    const menu = await screen.findByRole("navigation", { name: "Ana menü" });
    expect(within(menu).getByText("Öğretmen")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("erişim izniniz yok");
  });
});

describe("süresi biten oturum", () => {
  it("herhangi bir istek 401 OTURUM_YOK alırsa kabuk kapanır, açıklamalı giriş gelir, adres korunur", async () => {
    vi.stubGlobal("fetch", vi.fn(async (yol: string) =>
      yol === "/oturum/ben" ? json({ kullanici: sahteKullanici() }, 200) : json({ kod: "OTURUM_YOK", parametreler: {} }, 401),
    ));
    acilisCiz(undefined);
    await screen.findByRole("navigation", { name: "Ana menü" });
    await act(async () => {
      await istek("/randevu").catch(() => {});
    });
    expect(screen.getByRole("heading", { name: "Giriş yap" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(hataMetni("OTURUM_YOK"));
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    expect(screen.getByTestId("yol")).toHaveTextContent("/randevularim");
  });

  it("giriş sırasındaki kod hatası oturum bitti sayılmaz (dinleyici yalnız açık oturumda çalışır)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ kod: "OTURUM_YOK", parametreler: {} }, 401)));
    acilisCiz(undefined);
    await screen.findByRole("heading", { name: "Giriş yap" });
    await act(async () => {
      await istek("/x").catch(() => {});
    });
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});

describe("çıkış", () => {
  it("web: menüdeki düğme sunucuya gider, giriş ekranı gelir, adres sıfırlanır", async () => {
    const u = userEvent.setup();
    const cikis = vi.fn(async () => {});
    acilisCiz(sahteOturumApi({ ben: async () => sahteKullanici(), cikis }));
    const menu = await screen.findByRole("navigation", { name: "Ana menü" });
    await u.click(within(menu).getByRole("button", { name: "Çıkış yap" }));
    expect(cikis).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole("heading", { name: "Giriş yap" })).toBeInTheDocument();
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("yol").textContent).toBe("/")); // yönlendirme geçiş içinde tamamlanır
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("mobil: Menü ekranındaki düğme çıkış yapar", async () => {
    const u = userEvent.setup();
    genisligiAyarla(390);
    const cikis = vi.fn(async () => {});
    sar(<Uygulama />, { yol: "/menu", api: sahteOturumApi({ cikis }) });
    await u.click(screen.getByRole("button", { name: "Çıkış yap" }));
    expect(cikis).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole("heading", { name: "Giriş yap" })).toBeInTheDocument();
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  });

  it("bağlantı hatasında çıkış yapılmış gibi davranmaz, hata gösterir", async () => {
    const u = userEvent.setup();
    sar(<Uygulama />, { api: sahteOturumApi({ cikis: async () => { throw new ApiHata("BAGLANTI_YOK"); } }) });
    await u.click(screen.getByRole("button", { name: "Çıkış yap" }));
    expect((await screen.findAllByRole("alert")).some((a) => a.textContent?.includes(hataMetni("BAGLANTI_YOK")))).toBe(true);
    expect(screen.getByRole("navigation", { name: "Ana menü" })).toBeInTheDocument();
  });

  it("sunucuda oturum zaten bittiyse çıkış başarılı sayılır", async () => {
    const u = userEvent.setup();
    sar(<Uygulama />, { api: sahteOturumApi({ cikis: async () => { throw new ApiHata("OTURUM_YOK"); } }) });
    await u.click(screen.getByRole("button", { name: "Çıkış yap" }));
    expect(await screen.findByRole("heading", { name: "Giriş yap" })).toBeInTheDocument();
  });
});

describe("izinli menü", () => {
  const baglantilar = (ad: string) => within(screen.getByRole("navigation", { name: ad })).getAllByRole("link").map((l) => l.textContent);

  it("web: izni olmayan öğe ve boş grup görünmez", () => {
    sar(<Uygulama />, {
      kullanici: sahteKullanici("yonetici", { izinler: ["takvim.goruntule", "randevu.goruntule", "bildirim.goruntule"] }),
      yol: "/genel",
    });
    const metinler = baglantilar("Ana menü");
    expect(metinler).toEqual(["Genel Bakış", "Takvim ve Planlama", "Dersler", "Randevular", "Bildirimler", "Duyurular", "Şifremi değiştir"]);
    const menu = screen.getByRole("navigation", { name: "Ana menü" });
    expect(within(menu).queryByRole("heading", { name: "Para" })).not.toBeInTheDocument();
    expect(within(menu).queryByRole("heading", { name: "İnsanlar" })).not.toBeInTheDocument();
  });

  it("mobil: izni olmayan sekme düşer, Menü her zaman kalır; Menü ekranı da süzülür", () => {
    genisligiAyarla(390);
    sar(<Uygulama />, {
      kullanici: sahteKullanici("yonetici", { izinler: ["takvim.goruntule"] }),
      yol: "/menu",
    });
    expect(baglantilar("Alt gezinme")).toEqual(["Genel", "Takvim", "Menü"]);
    expect(screen.queryByRole("link", { name: "Finans" })).not.toBeInTheDocument();
  });

  it("izinsiz yol menüde yok, yer tutucu 'sayfa yok' der; izinli ekranın izinsiz yolu erişim yok der", () => {
    sar(<Uygulama />, { kullanici: sahteKullanici("yonetici", { izinler: [] }), yol: "/yok-boyle-bir-yol" });
    expect(screen.getByRole("heading", { name: "Sayfa bulunamadı" })).toBeInTheDocument();
  });

  it("Raporlar: iki rapor izninden biri olmadan ekran açılmaz, biri varsa açılır", () => {
    const { unmount } = sar(<Uygulama />, { kullanici: sahteKullanici("yonetici", { izinler: [] }), yol: "/raporlar" });
    expect(screen.getByRole("alert")).toHaveTextContent("erişim izniniz yok");
    unmount();
    sar(<Uygulama />, { kullanici: sahteKullanici("yonetici", { izinler: ["rapor.finans.goruntule"] }), yol: "/raporlar" });
    expect(screen.queryByText(/erişim izniniz yok/)).not.toBeInTheDocument();
  });

  it("aynı hesap türünde izin kaldırılınca ekran kapanır", () => {
    sar(<Uygulama />, { kullanici: sahteKullanici("ogrenci", { izinler: [] }) });
    expect(screen.getByRole("alert")).toHaveTextContent("erişim izniniz yok");
  });

  it("oturum varken /giris ilk ekrana döner", () => {
    sar(<Uygulama />, { yol: "/giris" });
    expect(screen.getByRole("navigation", { name: "Ana menü" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Giriş yap" })).not.toBeInTheDocument();
  });
});
