import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { onbellekTemizle } from "../../shared/sorgu";
import { sahteKullanici, sar } from "../../test/yardimci";
import { cihaziTazele } from "./cihaz";
import { BildirimKanallari } from "./Kanallar";

const ANAHTAR = btoa(String.fromCharCode(4, ...Array.from({ length: 64 }, (_, i) => i))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
const yanit = (govde: unknown) => new Response(JSON.stringify(govde), { status: 200 });
const ben = sahteKullanici("ogrenci", { id: "u1" });
const ac = (k = ben) => sar(<BildirimKanallari />, { kullanici: k });

function sunucu(ayar: Record<string, unknown>) {
  const yazmalar: { yol: string; g: unknown }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (yol: string, s: RequestInit = {}) => {
    if ((s.method ?? "GET") === "GET") return yanit(ayar);
    const g = JSON.parse(String(s.body)); yazmalar.push({ yol, g });
    if (yol.endsWith("/tercih")) Object.assign(ayar, g);
    return yanit(yol.endsWith("/tercih") ? ayar : { tamam: true });
  }));
  return yazmalar;
}

/** Tarayıcının bildirim yüzeyi. */
function tarayici(o: { izin?: NotificationPermission; cevap?: NotificationPermission } = {}) {
  let abonelik: { endpoint: string; options: object; toJSON: () => object; unsubscribe: () => Promise<boolean> } | null = null;
  const pushManager = {
    getSubscription: vi.fn(async () => abonelik),
    subscribe: vi.fn(async (s: { applicationServerKey: Uint8Array }) => (abonelik = {
      endpoint: "https://fcm.googleapis.com/x", options: { applicationServerKey: s.applicationServerKey.buffer }, toJSON: () => ({ keys: { p256dh: "P", auth: "A" } }), unsubscribe: async () => { abonelik = null; return true; },
    })),
  };
  const bildirim = { permission: o.izin ?? "default", requestPermission: vi.fn(async () => { bildirim.permission = o.cevap ?? "granted"; return bildirim.permission; }) };
  const kayit = { pushManager };
  vi.stubGlobal("PushManager", class {}); vi.stubGlobal("Notification", bildirim);
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { getRegistration: async () => kayit, ready: Promise.resolve(kayit), addEventListener: () => {}, removeEventListener: () => {} } });
  return { bildirim, pushManager };
}

beforeEach(() => localStorage.clear());
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); onbellekTemizle(); Reflect.deleteProperty(navigator, "serviceWorker"); });

describe("bildirim kanalları", () => {
  it("sunucuda iki kanal da kapalıysa hiçbir şey çizilmez, izin istenmez", async () => {
    const t = tarayici(); sunucu({ cihazAnahtari: null, epostaKanali: false, eposta: true });
    ac();
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(screen.queryByRole("region", { name: "Bildirim ayarları" })).toBeNull();
    expect(t.bildirim.requestPermission).not.toHaveBeenCalled();
  });
  it("izin yalnız düğmeyle istenir; açılınca sunucuya abone olunur, kapatınca bırakılır", async () => {
    const t = tarayici(); const y = sunucu({ cihazAnahtari: ANAHTAR, epostaKanali: false, eposta: true });
    ac();
    const d = await screen.findByRole("button", { name: "Bu cihazda bildirimleri aç" });
    expect(t.bildirim.requestPermission).not.toHaveBeenCalled();
    await userEvent.click(d);
    const kapat = await screen.findByRole("button", { name: "Bu cihazda kapat" });
    expect(y).toEqual([{ yol: "/bildirimlerim/abonelik", g: { adres: "https://fcm.googleapis.com/x", acikAnahtar: "P", gizli: "A" } }]);
    await userEvent.click(kapat);
    await screen.findByRole("button", { name: "Bu cihazda bildirimleri aç" });
    expect(y[1]).toEqual({ yol: "/bildirimlerim/abonelik/birak", g: { adres: "https://fcm.googleapis.com/x" } });
  });
  it("izin verilmezse abone olunmaz ve nasıl açılacağı yazar", async () => {
    tarayici({ cevap: "denied" }); const y = sunucu({ cihazAnahtari: ANAHTAR, epostaKanali: false, eposta: true });
    ac();
    await userEvent.click(await screen.findByRole("button", { name: "Bu cihazda bildirimleri aç" }));
    expect(await screen.findByText(/tarayıcıda engellenmiş/)).toBeInTheDocument();
    expect(y).toHaveLength(0);
  });
  it("aynı tarayıcıda başka hesap: kendiliğinden abone olunmaz; aynı hesap yeniden girince tazelenir", async () => {
    tarayici(); const y = sunucu({ cihazAnahtari: ANAHTAR, epostaKanali: false, eposta: true });
    ac();
    await userEvent.click(await screen.findByRole("button", { name: "Bu cihazda bildirimleri aç" }));
    await screen.findByRole("button", { name: "Bu cihazda kapat" });
    await cihaziTazele("baska");
    expect(y).toHaveLength(1);
    await cihaziTazele("u1");
    expect(y).toHaveLength(2);
  });
  it("iPhone'da kurulmamış uygulama: ana ekrana ekleme anlatılır", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)");
    sunucu({ cihazAnahtari: ANAHTAR, epostaKanali: false, eposta: true });
    ac();
    expect(await screen.findByText(/ana ekrana ekleyin/)).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });
  it("e-posta seçeneği yalnız kanal açıksa görünür ve kapatılabilir", async () => {
    const y = sunucu({ cihazAnahtari: null, epostaKanali: true, eposta: true });
    ac();
    const k = await screen.findByRole("checkbox", { name: /e-postama/ });
    expect(k).toBeChecked();
    await userEvent.click(k);
    await waitFor(() => expect(k).not.toBeChecked());
    expect(y).toEqual([{ yol: "/bildirimlerim/tercih", g: { eposta: false } }]);
  });
});
