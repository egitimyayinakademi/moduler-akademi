import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useOturumBaglami } from "../../app/oturum";
import { Uygulama } from "../../app/Uygulama";
import { ApiHata, hataMetni } from "../../shared/hata";
import { genisligiAyarla, sahteKullanici, sahteOturumApi, sar } from "../../test/yardimci";
import { GirisMobil } from "./mobile/GirisMobil";
import { GirisWeb } from "./web/GirisWeb";

const EPOSTA = "deniz@ornek.test";
const PAROLA = "gizli-sifre-77";
const KOD = "482913";

/** Giriş tamamlanınca oturum durumunu gösterir. */
function Durum() {
  const { durum } = useOturumBaglami();
  return <span data-testid="durum">{durum.durum}</span>;
}

async function kimlikDoldur(u: ReturnType<typeof userEvent.setup>) {
  await u.type(screen.getByLabelText("E-posta"), EPOSTA);
  await u.type(screen.getByLabelText("Şifre"), PAROLA);
  await u.click(screen.getByRole("button", { name: "Devam et" }));
}

afterEach(() => vi.restoreAllMocks());

const YERLESIMLER = [
  { ad: "WEB", px: 1280, Gorunum: GirisWeb },
  { ad: "MOBİL", px: 390, Gorunum: GirisMobil },
] as const;

for (const { ad, px, Gorunum } of YERLESIMLER) {
  describe(`Giriş - ${ad}`, () => {
    const ciz = (api = sahteOturumApi()) => {
      genisligiAyarla(px);
      return sar(<><Gorunum /><Durum /></>, { kullanici: null, api });
    };

    it("iki adım: e-posta + şifre, sonra 6 haneli kod; sunucuya doğru değerler gider", async () => {
      const u = userEvent.setup();
      const giris = vi.fn(async () => ({ girisBileti: "bilet-9" }));
      const kod = vi.fn(async () => sahteKullanici());
      ciz(sahteOturumApi({ giris, kod }));
      await kimlikDoldur(u);
      expect(giris).toHaveBeenCalledWith(EPOSTA, PAROLA);
      expect(await screen.findByRole("heading", { name: "Kodu girin" })).toBeInTheDocument();
      expect(screen.queryByLabelText("Şifre")).not.toBeInTheDocument();
      await u.type(screen.getByLabelText("Doğrulama kodu"), KOD);
      await u.click(screen.getByRole("button", { name: "Giriş yap" }));
      expect(kod).toHaveBeenCalledWith("bilet-9", KOD);
      expect(screen.getByTestId("durum")).toHaveTextContent("var");
    });

    it("giriş kodu sunucuda geçici kapalıysa: şifreden sonra oturum doğrudan açılır, kod adımı çıkmaz", async () => {
      const u = userEvent.setup();
      const kod = vi.fn(async () => sahteKullanici());
      ciz(sahteOturumApi({ giris: async () => ({ kullanici: sahteKullanici() }), kod }));
      await kimlikDoldur(u);
      expect(await screen.findByTestId("durum")).toHaveTextContent("var");
      expect(screen.queryByRole("heading", { name: "Kodu girin" })).not.toBeInTheDocument();
      expect(kod).not.toHaveBeenCalled();
    });

    it("kod alanı sayısal klavye ve tek kullanımlık kod önerisi kullanır; rakam dışını ve fazlasını atar", async () => {
      const u = userEvent.setup();
      ciz();
      await kimlikDoldur(u);
      const alan = await screen.findByLabelText("Doğrulama kodu");
      expect(alan).toHaveAttribute("inputmode", "numeric");
      expect(alan).toHaveAttribute("autocomplete", "one-time-code");
      expect(alan).toHaveFocus(); // adım değişince imleç koda geçer, e-posta alanı yeniden kullanılmaz
      await u.click(alan);
      await u.paste("48 29-13 77");
      expect(alan).toHaveValue(KOD);
    });

    it("boş alanlar sunucuya gitmez, alan başına metin çıkar", async () => {
      const u = userEvent.setup();
      const giris = vi.fn(async () => ({ girisBileti: "b" }));
      ciz(sahteOturumApi({ giris }));
      await u.click(screen.getByRole("button", { name: "Devam et" }));
      expect(screen.getByText("E-posta adresinizi girin.")).toBeInTheDocument();
      expect(screen.getByText("Şifrenizi girin.")).toBeInTheDocument();
      expect(screen.getByLabelText("E-posta")).toHaveAttribute("aria-invalid", "true");
      expect(screen.getByLabelText("E-posta")).toHaveFocus();
      expect(giris).not.toHaveBeenCalled();
    });

    it("kısa kod sunucuya gitmez", async () => {
      const u = userEvent.setup();
      const kod = vi.fn(async () => sahteKullanici());
      ciz(sahteOturumApi({ kod }));
      await kimlikDoldur(u);
      await u.type(await screen.findByLabelText("Doğrulama kodu"), "123");
      await u.click(screen.getByRole("button", { name: "Giriş yap" }));
      expect(screen.getByText("Kod 6 haneli olmalı.")).toBeInTheDocument();
      expect(kod).not.toHaveBeenCalled();
    });

    it("şifre göster/gizle", async () => {
      const u = userEvent.setup();
      ciz();
      const alan = screen.getByLabelText("Şifre");
      expect(alan).toHaveAttribute("type", "password");
      await u.click(screen.getByRole("button", { name: "Şifreyi göster" }));
      expect(alan).toHaveAttribute("type", "text");
      await u.click(screen.getByRole("button", { name: "Şifreyi gizle" }));
      expect(alan).toHaveAttribute("type", "password");
    });

    it("şifre yazılırken ve görünür yapılınca DOM value özniteliğine ve HTML'e yansımaz; gönderimde değer gider", async () => {
      const u = userEvent.setup();
      const giris = vi.fn(async () => ({ girisBileti: "b" }));
      const { container } = ciz(sahteOturumApi({ giris }));
      await u.type(screen.getByLabelText("E-posta"), EPOSTA);
      const alan = screen.getByLabelText("Şifre");
      await u.type(alan, PAROLA);
      expect(alan).not.toHaveAttribute("value");
      expect(container.innerHTML).not.toContain(PAROLA);
      await u.click(screen.getByRole("button", { name: "Şifreyi göster" }));
      expect(alan).not.toHaveAttribute("value");
      expect(alan).toHaveValue(PAROLA);
      await u.click(screen.getByRole("button", { name: "Devam et" }));
      expect(giris).toHaveBeenCalledWith(EPOSTA, PAROLA);
      expect(await screen.findByRole("heading", { name: "Kodu girin" })).toBeInTheDocument();
      expect(container.innerHTML).not.toContain(PAROLA);
    });

    it("GIRIS_BASARISIZ: hesabı ele vermeyen metin, şifre silinir, e-posta kalır", async () => {
      const u = userEvent.setup();
      ciz(sahteOturumApi({ giris: async () => { throw new ApiHata("GIRIS_BASARISIZ"); } }));
      await kimlikDoldur(u);
      const uyari = await screen.findByRole("alert");
      expect(uyari).toHaveTextContent(hataMetni("GIRIS_BASARISIZ"));
      expect(uyari).not.toHaveTextContent(/bulunamadı|kayıtlı|hesap/i);
      expect(screen.getByLabelText("E-posta")).toHaveValue(EPOSTA);
      expect(screen.getByLabelText("Şifre")).toHaveValue("");
    });

    it("KOD_GECERSIZ metni, kod temizlenir ve adımda kalınır", async () => {
      const u = userEvent.setup();
      ciz(sahteOturumApi({ kod: async () => { throw new ApiHata("KOD_GECERSIZ"); } }));
      await kimlikDoldur(u);
      await u.type(await screen.findByLabelText("Doğrulama kodu"), KOD);
      await u.click(screen.getByRole("button", { name: "Giriş yap" }));
      expect(await screen.findByRole("alert")).toHaveTextContent(hataMetni("KOD_GECERSIZ"));
      expect(screen.getByLabelText("Doğrulama kodu")).toHaveValue("");
      expect(screen.getByTestId("durum")).toHaveTextContent("yok");
    });

    it("COK_FAZLA_DENEME metni gösterilir; bağlantı hatasında şifre silinmez", async () => {
      const u = userEvent.setup();
      let hata = new ApiHata("COK_FAZLA_DENEME", { saniye: 60 });
      ciz(sahteOturumApi({ giris: async () => { throw hata; } }));
      await kimlikDoldur(u);
      expect(await screen.findByRole("alert")).toHaveTextContent(hataMetni("COK_FAZLA_DENEME"));
      hata = new ApiHata("BAGLANTI_YOK");
      await u.click(screen.getByRole("button", { name: "Devam et" }));
      expect(await screen.findByRole("alert")).toHaveTextContent(hataMetni("BAGLANTI_YOK"));
      expect(screen.getByLabelText("Şifre")).toHaveValue(PAROLA);
    });

    it("geri dönüş: kod ve şifre silinir, e-posta kalır, yeni bilet alınır", async () => {
      const u = userEvent.setup();
      const giris = vi.fn(async () => ({ girisBileti: `bilet-${giris.mock.calls.length}` }));
      const kod = vi.fn(async () => sahteKullanici());
      ciz(sahteOturumApi({ giris, kod }));
      await kimlikDoldur(u);
      await u.type(await screen.findByLabelText("Doğrulama kodu"), "111");
      await u.click(screen.getByRole("button", { name: /Geri dön/ }));
      expect(screen.getByLabelText("E-posta")).toHaveValue(EPOSTA);
      expect(screen.getByLabelText("Şifre")).toHaveValue("");
      await u.type(screen.getByLabelText("Şifre"), PAROLA);
      await u.click(screen.getByRole("button", { name: "Devam et" }));
      const alan = await screen.findByLabelText("Doğrulama kodu");
      expect(alan).toHaveValue("");
      await u.type(alan, KOD);
      await u.click(screen.getByRole("button", { name: "Giriş yap" }));
      expect(kod).toHaveBeenCalledWith("bilet-2", KOD);
    });

    it("yüklenirken ana düğme kapalı ve durum metni görünür; çift gönderim olmaz", async () => {
      const u = userEvent.setup();
      let bitir: (d: { girisBileti: string }) => void = () => {};
      const giris = vi.fn(() => new Promise<{ girisBileti: string }>((r) => { bitir = r; }));
      ciz(sahteOturumApi({ giris }));
      await kimlikDoldur(u);
      const dugme = screen.getByRole("button", { name: "Kontrol ediliyor…" });
      expect(dugme).toBeDisabled();
      await u.type(screen.getByLabelText("Şifre"), "{Enter}");
      expect(giris).toHaveBeenCalledTimes(1);
      bitir({ girisBileti: "b" });
      expect(await screen.findByRole("heading", { name: "Kodu girin" })).toBeInTheDocument();
    });

    it("şifre ve kod depolamaya, konsola ve adrese yazılmaz", async () => {
      const u = userEvent.setup();
      const depo = vi.spyOn(Storage.prototype, "setItem");
      const konsol = (["log", "info", "warn", "error", "debug"] as const).map((k) => vi.spyOn(console, k));
      ciz(sahteOturumApi({ kod: async () => { throw new ApiHata("KOD_GECERSIZ"); } }));
      await kimlikDoldur(u);
      await u.type(await screen.findByLabelText("Doğrulama kodu"), KOD);
      await u.click(screen.getByRole("button", { name: "Giriş yap" }));
      await screen.findByRole("alert");
      const izler = JSON.stringify([depo.mock.calls, ...konsol.map((k) => k.mock.calls), window.location.href]);
      expect(izler).not.toContain(PAROLA);
      expect(izler).not.toContain(KOD);
      expect(izler).not.toContain("bilet-1");
    });
  });
}

describe("Giriş - iki ayrı tasarım", () => {
  it("web marka alanı ve sağ formu çizer; mobilde marka alanı yok, ana düğme alt alanda", () => {
    genisligiAyarla(1280);
    const web = sar(<GirisWeb />, { kullanici: null });
    expect(web.container.querySelector(".gw-marka")).toBeInTheDocument();
    expect(web.container.querySelector(".gm-eylem")).not.toBeInTheDocument();
    web.unmount();
    genisligiAyarla(390);
    const mobil = sar(<GirisMobil />, { kullanici: null });
    expect(mobil.container.querySelector(".gw-marka")).not.toBeInTheDocument();
    const eylem = mobil.container.querySelector<HTMLElement>(".gm-eylem")!;
    expect(within(eylem).getByRole("button", { name: "Devam et" })).toHaveClass("dugme-tam");
  });

  for (const [ad, px, gezinme] of [["web", 1280, "Ana menü"], ["mobil", 390, "Alt gezinme"]] as const) {
    it(`${ad}: Uygulama doğru görünümü seçer, girişten önce kabuk görünmez; giriş sonrası kabuk gelir`, async () => {
      const u = userEvent.setup();
      genisligiAyarla(px);
      sar(<Uygulama />, { kullanici: null });
      expect(screen.getByRole("heading", { name: "Giriş yap" })).toBeInTheDocument();
      expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
      await kimlikDoldur(u);
      await u.type(await screen.findByLabelText("Doğrulama kodu"), KOD);
      await u.click(screen.getByRole("button", { name: "Giriş yap" }));
      expect(await screen.findByRole("navigation", { name: gezinme })).toBeInTheDocument();
    });
  }
});
