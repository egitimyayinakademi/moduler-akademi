import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Uygulama } from "../../app/Uygulama";
import "../../app/ekranlar";
import { onbellekTemizle } from "../../shared/sorgu";
import { genisligiAyarla, sahteKullanici, sahteOturumApi, sar } from "../../test/yardimci";
import { sureYaz, ucretOzeti } from "./index";
import { hakedisCoz } from "./api";

const yanit = (g: unknown, status = 200) => new Response(JSON.stringify(g), { status });
const RAPOR = {
  bas: "2031-03-01", bit: "2031-03-07",
  ogretmenler: [{ ogretmenId: "g1", ad: "Ayşe Kaya", dersSayisi: 3, dakika: 150, kurus: 125_000, ucretsizDers: 1, ucret: { bireysel: { saatKurus: 75_000, gecerliBas: "2031-01-01" }, grup: null } }],
  toplam: { dersSayisi: 3, dakika: 150, kurus: 125_000, ucretsizDers: 1 },
};
function sunucu(yaz: () => Response = () => yanit({ tamam: true })) {
  const y: { yol: string; g: Record<string, unknown>; anahtar: string | null }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (yol: string, s: RequestInit = {}) => {
    if ((s.method ?? "GET") !== "GET") { y.push({ yol, g: JSON.parse(String(s.body)) as Record<string, unknown>, anahtar: new Headers(s.headers).get("Idempotency-Key") }); return yaz(); }
    return yol.startsWith("/rapor/hakedis") ? yanit(RAPOR) : yanit({ kod: "BULUNAMADI", parametreler: {} }, 404);
  }));
  return y;
}
const ac = async (izinler: string[], api = sahteOturumApi()) => {
  sar(<Uygulama />, { kullanici: sahteKullanici("yonetici", { izinler }), api, yol: "/raporlar" });
  await userEvent.click(await screen.findByRole("button", { name: "Hakediş" }).catch(() => screen.findByRole("radio", { name: "Hakediş" })));
  await screen.findByText("Ayşe Kaya");
};
beforeEach(() => { genisligiAyarla(1280); onbellekTemizle(); });
afterEach(() => vi.unstubAllGlobals());

describe("Hakediş raporu", () => {
  it("süre metni ve biçim denetimi", () => {
    expect([sureYaz(0), sureYaz(45), sureYaz(120), sureYaz(150)]).toEqual(["0 saat", "45 dk", "2 saat", "2 saat 30 dk"]);
    expect(() => hakedisCoz({ ...RAPOR, toplam: { ...RAPOR.toplam, kurus: 1.5 } })).toThrow();
  });
  it("geçmiş tarihli ücrette yeniden hesap uyarısı yazılır", () => {
    const i = { ad: "Ayşe", ogretmenId: "g1", tur: "grup" as const, saatKurus: 50_000 };
    expect(ucretOzeti({ ...i, gecerliBas: "2021-01-01" }).satirlar[1]).toContain("yeniden hesaplanır");
    expect(ucretOzeti({ ...i, gecerliBas: "2099-01-01" }).satirlar[1]).toContain("Önceki dersler değişmez");
  });
  it("finans.duzenle yoksa ücret düzenlenmez; eksik ücret uyarısı görünür", async () => {
    sunucu();
    await ac(["rapor.finans.goruntule"]);
    expect(screen.getByText(/1 dersin ücreti girilmediği için/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Ücreti düzenle/ })).toBeNull();
  });
  it("ücret kaydı özet ve şifre onayından geçer, aynı anahtarla yinelenir", async () => {
    let ilk = true;
    const y = sunucu(() => { if (ilk) { ilk = false; return yanit({ kod: "YENIDEN_DOGRULAMA_GEREKLI", parametreler: {} }, 403); } return yanit({ tamam: true }); });
    const yenidenDogrula = vi.fn(async () => {});
    await ac(["rapor.finans.goruntule", "finans.duzenle"], sahteOturumApi({ yenidenDogrula }));
    await userEvent.click(screen.getByRole("button", { name: "Ücreti düzenle: Ayşe Kaya" }));
    const tutar = screen.getByLabelText("Saat ücreti (TL)");
    expect(tutar).toHaveValue("750");
    await userEvent.clear(tutar);
    await userEvent.click(screen.getByRole("button", { name: "Devam et" }));
    expect(screen.getByText(/Geçerli bir tutar yazın/)).toBeInTheDocument();
    await userEvent.type(tutar, "800,50");
    await userEvent.click(screen.getByRole("button", { name: "Devam et" }));
    expect(y).toHaveLength(0);
    await userEvent.click(within(await screen.findByRole("dialog", { name: "Saat ücretini kaydet" })).getByRole("button", { name: "Ücreti kaydet" }));
    const g = await screen.findByRole("dialog", { name: "Güvenlik onayı" });
    await userEvent.type(within(g).getByLabelText(/ifre/, { selector: "input" }), "x");
    await userEvent.click(within(g).getAllByRole("button").find((b) => b.getAttribute("type") === "submit")!);
    await waitFor(() => expect(y).toHaveLength(2));
    expect(yenidenDogrula).toHaveBeenCalledOnce();
    expect(y[1]!.g).toMatchObject({ ogretmenId: "g1", tur: "bireysel", saatKurus: 80_050 });
    expect(y[1]!.g).not.toHaveProperty("ad");
    expect(y[1]!.anahtar).toBe(y[0]!.anahtar);
    expect(await screen.findByText(/ders ücreti kaydedildi/)).toBeInTheDocument();
  });
});
