import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BrowserRouter, MemoryRouter, useLocation } from "react-router";
import { OturumSaglayici } from "../../app/oturum";
import { Uygulama } from "../../app/Uygulama";
import { genisligiAyarla, sahteOturumApi } from "../../test/yardimci";
import { hataMetni } from "../../shared/hata";

const SIFRE = "gizli-yeni-sifre-77";
const BELIRTEC = "belirtec-abc-123";

function Yol() {
  const k = useLocation();
  return <span data-testid="yol">{k.pathname}{k.hash}</span>;
}

function ciz(yol = `/davet#${BELIRTEC}`) {
  return render(
    <OturumSaglayici oturum={null} api={sahteOturumApi()}>
      <>
        <MemoryRouter initialEntries={[yol]}>
          <Uygulama />
          <Yol />
        </MemoryRouter>
      </>
    </OturumSaglayici>,
  );
}

function sahteSunucu(status = 204, govde?: unknown) {
  const f = vi.fn(async (_yol: string, _s?: RequestInit) => new Response(govde === undefined ? null : JSON.stringify(govde), { status }));
  // Sayfadaki aydınlatma bağlantısının girişsiz okuması sayılmaz: belirteç taşımaz.
  vi.stubGlobal("fetch", (yol: string, x?: RequestInit) => (yol === "/yasal-metinler/aydinlatma" ? Promise.resolve(new Response('{"metin":null}')) : f(yol, x)));
  return f;
}

async function sifreYaz(u: ReturnType<typeof userEvent.setup>, s = SIFRE, t = s) {
  await u.type(screen.getByLabelText("Yeni şifre"), s);
  await u.type(screen.getByLabelText("Yeni şifre (tekrar)"), t);
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  window.history.replaceState(null, "", "/");
});

for (const [ad, px] of [["WEB", 1280], ["MOBİL", 390]] as const) {
  describe(`Davet - ${ad} görünümü`, () => {
    beforeEach(() => genisligiAyarla(px));

    it("kendi yerleşimiyle çizilir, kabuk yok, politika ipucu görünür", () => {
      ciz();
      expect(document.querySelector("[data-yerlesim]")?.getAttribute("data-yerlesim")).toBe(px > 700 ? "web" : "mobile");
      expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "Şifrenizi belirleyin" })).toBeInTheDocument();
      expect(screen.getByLabelText("Yeni şifre")).toHaveAccessibleDescription(/En az 10 karakter.*e-postanızı içermemeli/);
    });

    it("belirteç adresten hemen silinir, parçasız yolda kalınır", async () => {
      ciz();
      await waitFor(() => expect(screen.getByTestId("yol")).toHaveTextContent(/^\/davet$/));
      expect(document.body.innerHTML).not.toContain(BELIRTEC);
    });

    it("şifre DOM'a ve value özniteliğine geçmez", async () => {
      const u = userEvent.setup();
      ciz();
      await sifreYaz(u);
      expect(screen.getByLabelText("Yeni şifre")).toHaveValue(SIFRE);
      expect(screen.getByLabelText("Yeni şifre").getAttribute("value")).toBeNull();
      expect(screen.getByLabelText("Yeni şifre (tekrar)").getAttribute("value")).toBeNull();
      expect(document.documentElement.outerHTML).not.toContain(SIFRE);
    });

    it("kısa şifre ve eşleşmeyen tekrar gönderilmez", async () => {
      const f = sahteSunucu();
      const u = userEvent.setup();
      ciz();
      await sifreYaz(u, "kisa");
      await u.click(screen.getByRole("button", { name: "Şifreyi kaydet" }));
      expect(screen.getByText("Şifre en az 10 karakter olmalı.")).toBeInTheDocument();
      expect(screen.getByLabelText("Yeni şifre")).toHaveFocus();
      await u.clear(screen.getByLabelText("Yeni şifre"));
      await u.clear(screen.getByLabelText("Yeni şifre (tekrar)"));
      await sifreYaz(u, SIFRE, `${SIFRE}x`);
      await u.click(screen.getByRole("button", { name: "Şifreyi kaydet" }));
      expect(screen.getByText(/Şifreler aynı değil/)).toBeInTheDocument();
      expect(f).not.toHaveBeenCalled();
    });

    it("başarıda belirteç gövdede gider, girişe yönlenir, depoda iz kalmaz", async () => {
      const f = sahteSunucu();
      const u = userEvent.setup();
      ciz();
      await sifreYaz(u);
      await u.click(screen.getByRole("button", { name: "Şifreyi kaydet" }));
      expect(await screen.findByRole("heading", { name: "Giriş yap" })).toBeInTheDocument();
      expect(screen.getByRole("status")).toHaveTextContent("Şifreniz oluşturuldu");
      expect(screen.getByTestId("yol")).toHaveTextContent(/^\/giris$/);
      expect(f.mock.calls[0]![0]).toBe("/oturum/davet-kabul");
      expect(JSON.parse(String(f.mock.calls[0]![1]!.body))).toEqual({ belirtec: BELIRTEC, parola: SIFRE });
      expect(JSON.stringify({ ...localStorage })).not.toContain(BELIRTEC);
      expect(JSON.stringify({ ...sessionStorage })).not.toContain(BELIRTEC);
      expect(document.documentElement.outerHTML).not.toContain(SIFRE);
    });

    it("DAVET_GECERSIZ: nedeni belli etmeyen metin, form kalkar, girişe dönüş var", async () => {
      sahteSunucu(401, { kod: "DAVET_GECERSIZ", parametreler: {} });
      const u = userEvent.setup();
      ciz();
      await sifreYaz(u);
      await u.click(screen.getByRole("button", { name: "Şifreyi kaydet" }));
      expect(await screen.findByRole("alert")).toHaveTextContent(hataMetni("DAVET_GECERSIZ"));
      expect(screen.queryByLabelText("Yeni şifre")).not.toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Giriş ekranına dön" })).toHaveAttribute("href", "/giris");
    });

    it("parçasız adres aynı metne düşer, istek yok", () => {
      const f = sahteSunucu();
      ciz("/davet");
      expect(screen.getByRole("alert")).toHaveTextContent(hataMetni("DAVET_GECERSIZ"));
      expect(f).not.toHaveBeenCalled();
    });

    it("DOGRULAMA_HATASI: politika metni, form kalır, alanlar boş", async () => {
      sahteSunucu(400, { kod: "DOGRULAMA_HATASI", parametreler: { kural: "PAROLA_EPOSTA_ICERIYOR" } });
      const u = userEvent.setup();
      ciz();
      await sifreYaz(u);
      await u.click(screen.getByRole("button", { name: "Şifreyi kaydet" }));
      expect(await screen.findByText("Şifre e-postanızı içeremez.")).toBeInTheDocument();
      await waitFor(() => expect(screen.getByLabelText("Yeni şifre")).toHaveValue(""));
    });
  });
}

describe("Davet - gerçek adres çubuğu", () => {
  it("BrowserRouter ile window.location'dan da silinir, geçmişe belirteç kalmaz", () => {
    genisligiAyarla(1280);
    window.history.pushState(null, "", `/davet#${BELIRTEC}`);
    render(
      <OturumSaglayici oturum={null} api={sahteOturumApi()}>
        <>
          <BrowserRouter>
            <Uygulama />
          </BrowserRouter>
        </>
      </OturumSaglayici>,
    );
    expect(window.location.hash).toBe("");
    expect(window.location.pathname).toBe("/davet");
    expect(window.location.href).not.toContain(BELIRTEC);
    expect(JSON.stringify(window.history.state)).not.toContain(BELIRTEC);
    act(() => {});
    expect(screen.getByRole("heading", { name: "Şifrenizi belirleyin" })).toBeInTheDocument();
  });

  it("oturum yanıtını beklemez: /oturum/ben asılı iken form ve temizlik gelir", async () => {
    genisligiAyarla(1280);
    render(
      <OturumSaglayici api={sahteOturumApi({ ben: () => new Promise(() => {}) })}>
        <>
          <MemoryRouter initialEntries={[`/davet#${BELIRTEC}`]}>
            <Uygulama />
            <Yol />
          </MemoryRouter>
        </>
      </OturumSaglayici>,
    );
    expect(screen.getByRole("heading", { name: "Şifrenizi belirleyin" })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("yol")).toHaveTextContent(/^\/davet$/));
  });
});
