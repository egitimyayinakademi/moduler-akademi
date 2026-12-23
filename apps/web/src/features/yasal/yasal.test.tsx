import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Uygulama } from "../../app/Uygulama";
import { DersKaydi, izinMetni, kayitDurumuCoz } from "../kayit";
import { onbellekTemizle } from "../../shared/sorgu";
import { genisligiAyarla, sahteKullanici, sahteOturumApi, sar } from "../../test/yardimci";
import { durumCoz } from "./api";
import { KayitIzinleri } from "./ortak";
import { YasalMetinlerMobil } from "./mobile/YasalMetinlerMobil";
import { YasalMetinlerWeb } from "./web/YasalMetinlerWeb";

const yanit = (govde: unknown, status = 200) => new Response(JSON.stringify(govde), { status });
const METIN = (ek = {}) => ({ surum: 2, metin: "Veri sorumlusu: Örnek Akademi.\n<b>Haklarınız</b>", guncellemeAt: "2031-01-02T10:00:00Z", ...ek });

interface Ayar { aydinlatma?: unknown; durum?: unknown; yonetim?: unknown; kayit?: unknown; yazma?: (yol: string, g: Record<string, unknown>) => Response | undefined }
function sunucu(a: Ayar = {}) {
  const yazmalar: { yol: string; yontem: string; g: Record<string, unknown> }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (yol: string, s: RequestInit = {}) => {
    const yontem = s.method ?? "GET";
    if (yontem !== "GET") {
      const g = JSON.parse(String(s.body ?? "{}")) as Record<string, unknown>;
      yazmalar.push({ yol, yontem, g });
      return a.yazma?.(yol, g) ?? yanit({});
    }
    if (yol === "/yasal-metinler/aydinlatma") return yanit({ metin: a.aydinlatma ?? null });
    if (yol === "/yasal-metinler/durumum") return yanit(a.durum ?? { aydinlatmaBekliyor: false, kayitIzni: null });
    if (yol === "/yasal-metinler/yonetim") return yanit({ metinler: a.yonetim ?? { aydinlatma: null, ders_kaydi_rizasi: null } });
    if (yol.endsWith("/kayit")) return yanit(a.kayit);
    if (yol === "/cocuklarim") return yanit({ cocuklar: [] });
    return yanit({ kod: "BULUNAMADI", parametreler: {} }, 404);
  }));
  return yazmalar;
}
afterEach(() => { vi.unstubAllGlobals(); onbellekTemizle(); });

it("biçim dışı durum yanıtı hata sayılır", () => {
  for (const y of [null, {}, { aydinlatmaBekliyor: true, kayitIzni: {} }, { aydinlatmaBekliyor: true, kayitIzni: { metin: METIN(), kisiler: [{ ad: "A" }] } }]) expect(() => durumCoz(y)).toThrow();
  expect(() => kayitDurumuCoz({ acik: true })).toThrow();
});

describe.each([["web", 1280], ["mobil", 390]] as const)("Aydınlatma metni %s", (_ad, px) => {
  beforeEach(() => genisligiAyarla(px));

  it("girişsiz açılır, HTML yorumlanmaz; giriş ekranında bağlantısı vardır", async () => {
    sunucu({ aydinlatma: METIN() });
    const { unmount } = sar(<Uygulama />, { kullanici: null, yol: "/aydinlatma" });
    expect(await screen.findByText(/<b>Haklarınız<\/b>/)).toBeInTheDocument();
    unmount();
    sar(<Uygulama />, { kullanici: null, yol: "/giris" });
    expect(await screen.findByRole("link", { name: "Kişisel verilerin korunması" })).toHaveAttribute("href", "/aydinlatma");
  });

  it("metin girilmemişse girişte bağlantı ve kabukta bildirim yok", async () => {
    sunucu();
    const { unmount } = sar(<Uygulama />, { kullanici: null, yol: "/giris" });
    await screen.findByRole("heading", { name: "Giriş yap" });
    expect(screen.queryByRole("link", { name: "Kişisel verilerin korunması" })).toBeNull();
    unmount();
    sar(<Uygulama />, { rol: "veli", yol: "/cocuk-genel" });
    await screen.findByRole("heading", { level: 1 });
    expect(screen.queryByRole("button", { name: "Metni oku" })).toBeNull();
  });

  it("veli metni okur ve Okudum der: okunan sürüm gider", async () => {
    const y = sunucu({ aydinlatma: METIN(), durum: { aydinlatmaBekliyor: true, kayitIzni: null } });
    sar(<Uygulama />, { rol: "veli", yol: "/cocuk-genel" });
    await userEvent.click(await screen.findByRole("button", { name: "Metni oku" }));
    const p = screen.getByRole("dialog");
    await within(p).findByText(/Örnek Akademi/);
    await userEvent.click(within(p).getByRole("button", { name: "Okudum" }));
    await waitFor(() => expect(y).toEqual([{ yol: "/yasal-metinler/okudum", yontem: "POST", g: { surum: 2 } }]));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("öğretmene bildirim sorulmaz", async () => {
    sunucu({ durum: { aydinlatmaBekliyor: true, kayitIzni: null } });
    sar(<Uygulama />, { rol: "ogretmen", yol: "/profil" });
    await screen.findByRole("heading", { level: 1 });
    expect(vi.mocked(fetch).mock.calls.some(([u]) => u === "/yasal-metinler/durumum")).toBe(false);
  });
});

describe.each([["web", false], ["mobil", true]] as const)("Ders kaydı izni %s", (_ad, tam) => {
  const durum = (izin: boolean) => ({ aydinlatmaBekliyor: false, kayitIzni: { metin: METIN({ surum: 5 }), kisiler: [{ ogrenciId: "c1", ad: "Ada", kendisi: false, izin }] } });

  it("izin ancak metin gösterilerek verilir", async () => {
    const y = sunucu({ durum: durum(false) });
    sar(<KayitIzinleri tam={tam} />, { rol: "veli" });
    await userEvent.click(await screen.findByRole("button", { name: "Metni oku ve izin ver: Ada" }));
    expect(y).toHaveLength(0);
    expect(screen.getByRole("dialog")).toHaveTextContent("Örnek Akademi");
    await userEvent.click(screen.getByRole("button", { name: "İzin veriyorum" }));
    await waitFor(() => expect(y[0]?.g).toEqual({ ogrenciId: "c1", izin: true, surum: 5 }));
  });
  it("geri alma tek dokunuş; metin değiştiyse söylenir", async () => {
    const y = sunucu({ durum: durum(true), yazma: () => yanit({ kod: "CAKISMA", parametreler: { kural: "METIN_DEGISTI" } }, 409) });
    sar(<KayitIzinleri tam={tam} />, { rol: "veli" });
    await userEvent.click(await screen.findByRole("button", { name: "İzni geri al: Ada" }));
    expect(await screen.findByText(/Metin bu arada güncellendi/)).toBeInTheDocument();
    expect(y[0]?.g).toMatchObject({ izin: false });
  });
});

describe.each([["web", YasalMetinlerWeb, "KVKK aydınlatma metni: metni gir"], ["mobil", YasalMetinlerMobil, /KVKK aydınlatma metni/]] as const)("Yasal metin düzenleme %s", (_ad, G, dugme) => {
  const kullanici = () => sahteKullanici("yonetici", { izinler: ["ayar.goruntule", "ayar.duzenle"] });

  it("boş başlar; kısa metin gönderilmez; özet, gerekçe ve sürümle kaydedilir", async () => {
    const y = sunucu();
    sar(<G />, { kullanici: kullanici(), api: sahteOturumApi() });
    const ac = await screen.findByRole("button", { name: dugme });
    await waitFor(() => expect(ac).toBeEnabled());
    await userEvent.click(ac);
    const alan = screen.getByLabelText("Metin");
    expect(alan).toHaveValue("");
    await userEvent.type(alan, "kısa");
    await userEvent.click(screen.getByRole("button", { name: "Devam et" }));
    expect(screen.getByText("Metnin tamamını yapıştırın.")).toBeInTheDocument();
    await userEvent.clear(alan);
    await userEvent.type(alan, "Bu bir deneme aydınlatma metnidir.");
    await userEvent.click(screen.getByRole("button", { name: "Devam et" }));
    await userEvent.type(await screen.findByLabelText(/Gerekçe|Neden/i), "İlk metin");
    await userEvent.click(screen.getByRole("button", { name: "Metni kaydet" }));
    await waitFor(() => expect(y).toEqual([{ yol: "/yasal-metinler/yonetim/aydinlatma", yontem: "PUT", g: { metin: "Bu bir deneme aydınlatma metnidir.", surum: 0, gerekce: "İlk metin" } }]));
    expect(await screen.findByText("Metin kaydedildi.")).toBeInTheDocument();
  });
});

describe("Ders kaydı bölümü", () => {
  const D = (ek = {}) => ({ acik: true, katilimci: 3, izinEksik: 0, kayitVar: false, eklenebilir: true, bitisAt: "2031-03-04T10:00:00Z", ...ek });

  it("izin eksikse yalnız sayı ve uyarı; ekleme yok", async () => {
    expect(izinMetni(D({ izinEksik: 2 }))).toBe("Bu dersi kaydetmeyin: 2 katılımcının kayıt izni yok.");
    sunucu({ kayit: D({ izinEksik: 2, eklenebilir: false }) });
    sar(<DersKaydi sahip="ogretmen" dersId="d1" yazabilir />, { rol: "ogretmen" });
    expect(await screen.findByText(/kaydetmeyin/)).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });
  it("yalnız Zoom ve Drive bağlantısı gönderilir", async () => {
    const y = sunucu({ kayit: D() });
    sar(<DersKaydi sahip="ogretmen" dersId="d1" yazabilir tam />, { rol: "ogretmen" });
    await userEvent.click(await screen.findByRole("button", { name: "Kayıt bağlantısı ekle" }));
    const alan = screen.getByLabelText("Kayıt bağlantısı");
    await userEvent.type(alan, "https://ornek.test/x");
    await userEvent.click(screen.getByRole("button", { name: "Kaydet" }));
    expect(screen.getByText(/Zoom ya da Google Drive paylaşım bağlantısını yapıştırın/)).toBeInTheDocument();
    expect(y).toHaveLength(0);
    await userEvent.clear(alan);
    await userEvent.type(alan, "https://drive.google.com/file/d/abc/view");
    await userEvent.click(screen.getByRole("button", { name: "Kaydet" }));
    await waitFor(() => expect(y).toEqual([{ yol: "/ogretmen/dersler/d1/kayit", yontem: "PUT", g: { baglanti: "https://drive.google.com/file/d/abc/view" } }]));
  });
  it("özellik kapalıyken öğretmende bölüm yok, yönetim nereden açılacağını görür", async () => {
    sunucu({ kayit: D({ acik: false, eklenebilir: false }) });
    const { container, unmount } = sar(<DersKaydi sahip="ogretmen" dersId="d1" yazabilir />, { rol: "ogretmen" });
    await waitFor(() => expect(container).toBeEmptyDOMElement());
    unmount();
    sar(<DersKaydi sahip="yonetim" dersId="d1" yazabilir />, { rol: "yonetici" });
    expect(await screen.findByText(/Ayarlar ekranında ders kaydı izin metnini girin/)).toBeInTheDocument();
  });
  it("yalnız görüntüleyen yönetici kaydı kaldıramaz", async () => {
    sunucu({ kayit: D({ kayitVar: true }) });
    sar(<DersKaydi sahip="yonetim" dersId="d1" yazabilir={false} />, { rol: "yonetici" });
    expect(await screen.findByText(/Kayıt eklendi/)).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
