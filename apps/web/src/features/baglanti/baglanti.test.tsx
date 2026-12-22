import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sar } from "../../test/yardimci";
import { DerseKatil } from "./index";

const once = (dk: number) => new Date(Date.now() + dk * 60_000).toISOString();
const yanit = (status: number, govde: unknown) => new Response(JSON.stringify(govde), { status });
function pencere() {
  const p = { opener: {} as unknown, close: vi.fn(), location: { replace: vi.fn() } };
  vi.stubGlobal("open", vi.fn(() => p));
  return p;
}
afterEach(() => vi.unstubAllGlobals());

describe("DerseKatil", () => {
  it("açılmadan önce düğme yok, ne zaman açılacağı yazar; liste satırında sessizdir", () => {
    const g = sar(<DerseKatil yol="/x" acilisAt={once(60)} bitisAt={once(150)} />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getByText(/itibarıyla burada açılır/)).toBeInTheDocument();
    g.unmount();
    expect(sar(<DerseKatil yol="/x" acilisAt={once(60)} bitisAt={once(150)} yalnizAcikken />).container).toBeEmptyDOMElement();
  });

  it("ders bitince hiçbir şey çizmez", () => {
    expect(sar(<DerseKatil yol="/x" acilisAt={once(-90)} bitisAt={once(-1)} />).container).toBeEmptyDOMElement();
  });

  it("öğretmen için açılış beklenmez; adres yalnız tıklayınca istenir, yeni sekme bu uygulamaya erişemez", async () => {
    const p = pencere();
    const f = vi.fn(async (_y: string, _s?: RequestInit) => yanit(200, { baglanti: "https://meet.google.com/abc-defg-hij" }));
    vi.stubGlobal("fetch", f);
    sar(<DerseKatil yol="/ogretmen/dersler/1/baglanti" acilisAt={null} bitisAt={once(600)} metin="Derse gir" />);
    expect(f).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Derse gir" }));
    await waitFor(() => expect(p.location.replace).toHaveBeenCalledWith("https://meet.google.com/abc-defg-hij"));
    expect(p.opener).toBeNull();
    expect(f.mock.calls[0]![0]).toBe("/ogretmen/dersler/1/baglanti");
    expect(screen.getByRole("link", { name: "buradan girin" })).toHaveAttribute("rel", "noopener noreferrer");
  });

  it.each([
    ["sunucu reddi", () => yanit(400, { kod: "DOGRULAMA_HATASI", parametreler: { kural: "BAGLANTI_EKLENMEMIS" } }), /henüz bağlantı eklenmemiş/],
    ["https olmayan adres", () => yanit(200, { baglanti: "javascript:alert(1)" }), /Beklenmeyen/],
  ])("%s: açılan pencere kapanır, neden yazar", async (_ad, y, metin) => {
    const p = pencere();
    vi.stubGlobal("fetch", vi.fn(async () => y()));
    sar(<DerseKatil yol="/x" acilisAt={once(-5)} bitisAt={once(50)} />);
    await userEvent.click(screen.getByRole("button", { name: "Derse katıl" }));
    expect(await screen.findByText(metin)).toBeInTheDocument();
    expect(p.close).toHaveBeenCalled();
    expect(p.location.replace).not.toHaveBeenCalled();
  });
});
