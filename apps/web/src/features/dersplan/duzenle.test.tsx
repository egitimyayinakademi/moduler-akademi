import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { onbellekTemizle } from "../../shared/sorgu";
import { sahteKullanici, sahteOturumApi, sar } from "../../test/yardimci";
import { DerslerSaglayici } from "../ders/saglayici";
import { DerslerMobil } from "../ders/mobile/DerslerMobil";
import { DerslerWeb } from "../ders/web/DerslerWeb";
import { duzenlenebilirMi } from "./duzenle";

const yanit = (status: number, govde?: unknown) => new Response(govde === undefined ? null : JSON.stringify(govde), { status });
const SAAT = 3_600_000;
const iso = (s: number) => new Date(Date.now() + s * SAAT).toISOString();
const oturum = (ek: Record<string, unknown> = {}) => ({
  id: "o1", kursId: "k1", kursAd: "Fizik 9", bransId: "b1", ogretmenId: "t1", ogretmenAd: "Ayşe Hoca", seriId: null, seriSira: null, seridenAyrildi: false,
  baslangicAt: iso(72), bitisAt: iso(73), sureDk: 60, tur: "grup", min: 2, max: 5, rezervasyonKapanisAt: iso(70), durum: "yayinda", planDegistiAt: null,
  linkModu: "ogretmen_sabit", baglantiVar: true, surum: 3, randevuSayisi: 2, ...ek,
});
const ogretmen = (id: string, ad: string) => ({ id, kullaniciId: `u${id}`, adSoyad: ad, durum: "aktif", hesapDurumu: "aktif", branslar: [{ id: "b1", ad: "Fizik" }], baglantiVar: true, surum: 1 });

function onizlemeYaniti(ek: Record<string, unknown> = {}) {
  return {
    once: { baslangicAt: iso(72), bitisAt: iso(73), ogretmenId: "t1", ogretmenAd: "Ayşe Hoca" },
    sonra: { baslangicAt: iso(96), bitisAt: iso(97), ogretmenId: "t1", ogretmenAd: "Ayşe Hoca" },
    gerekceGerekli: false, etkilenenOgrenciSayisi: 2, cakisanOgrenciSayisi: 1,
    ogrenciler: [{ randevuId: "r1", ogrenciAd: "Deniz Kaya", yasSinifi: "yas_13_17", cakisiyor: true }, { randevuId: "r2", ogrenciAd: "Ece Yıldız", yasSinifi: "yas_18_ustu", cakisiyor: false }],
    telafiyeAlinacak: ["r1"], ...ek,
  };
}

function sunucu(o: { oturum?: Record<string, unknown>; onizleme?: Record<string, unknown>; putYaniti?: Array<{ status: number; govde?: unknown }> } = {}) {
  const yazmalar: Array<{ yontem: string; yol: string; g: Record<string, unknown> }> = [];
  const putlar = [...(o.putYaniti ?? [])];
  vi.stubGlobal("fetch", vi.fn(async (yol: string, s: RequestInit = {}) => {
    const yontem = s.method ?? "GET";
    if (yontem === "GET") {
      if (yol.endsWith("/etkilenenler")) return yanit(200, { oturumId: "o1", kursAd: "Fizik 9", baslangicAt: iso(96), durum: "yayinda", iptalKaynak: null, planDegistiAt: iso(0), ogrenciler: [{ randevuId: "r1", ogrenciAd: "Deniz Kaya", yasSinifi: "yas_13_17", durum: "telafi_bekliyor", kaynak: null }] });
      if (yol.startsWith("/ogretmenler")) return yanit(200, { ogretmenler: [ogretmen("t1", "Ayşe Hoca"), ogretmen("t2", "Murat Kara")] });
      if (yol.startsWith("/ders-oturumlari")) return yanit(200, { oturumlar: [oturum(o.oturum)], baslangicAt: iso(0), bitisAt: iso(672), kesildi: false });
      if (yol.startsWith("/randevular")) return yanit(200, { randevular: [], sunucuSaati: iso(0) });
      return yanit(404, { kod: "BULUNAMADI", parametreler: {} });
    }
    const g = JSON.parse(String(s.body ?? "{}")) as Record<string, unknown>;
    yazmalar.push({ yontem, yol, g });
    if (yol.endsWith("/degisiklik-onizleme")) return yanit(200, onizlemeYaniti(o.onizleme));
    const y = putlar.shift();
    if (y) return yanit(y.status, y.govde);
    return yanit(200, { oturum: oturum() });
  }));
  return yazmalar;
}

const IZ = ["takvim.goruntule", "takvim.duzenle", "randevu.goruntule"];
const ac = (G: () => React.JSX.Element) => sar(<DerslerSaglayici><Routes><Route path="/dersler" element={<G />} /></Routes></DerslerSaglayici>, { kullanici: sahteKullanici("yonetici", { id: "ben", izinler: IZ }), yol: "/dersler", api: sahteOturumApi() });
afterEach(() => { vi.unstubAllGlobals(); onbellekTemizle(); });

async function duzenleAc(k: ReturnType<typeof userEvent.setup>, ad = /Fizik 9/) {
  await k.click(await screen.findByRole("button", { name: ad }));
  await k.click(await screen.findByRole("button", { name: "Düzenle" }));
  return screen.findByRole("dialog", { name: "Dersi düzenle" });
}

describe("Ders düzenleme model", () => {
  it("yalnız taslak ve yayında, başlamamış ders düzenlenir", () => {
    expect(duzenlenebilirMi(oturum() as never)).toBe(true);
    expect(duzenlenebilirMi(oturum({ baslangicAt: iso(-1) }) as never)).toBe(false);
    expect(duzenlenebilirMi(oturum({ durum: "iptal" }) as never)).toBe(false);
    expect(duzenlenebilirMi(oturum({ durum: "tamamlandi" }) as never)).toBe(false);
  });
});

describe("Ders düzenleme web", () => {
  it("yalnız max değişince önizleme yok, doğrudan PUT {surum, max}", async () => {
    const y = sunucu();
    ac(DerslerWeb);
    const k = userEvent.setup();
    const p = await duzenleAc(k);
    await k.click(within(p).getByRole("button", { name: "Kaydet" }));
    expect(await within(p).findByText("Değişiklik yok.")).toBeInTheDocument();
    const max = within(p).getByLabelText("En çok (max)");
    await k.clear(max);
    await k.type(max, "8");
    await k.click(within(p).getByRole("button", { name: "Kaydet" }));
    await waitFor(() => expect(y.filter((x) => x.yontem === "PUT")).toHaveLength(1));
    expect(y.some((x) => x.yol.endsWith("/degisiklik-onizleme"))).toBe(false);
    expect(y.find((x) => x.yontem === "PUT")!.g).toEqual({ surum: 3, max: 8 });
    expect(await screen.findByText("Ders güncellendi.")).toBeInTheDocument();
  });

  it("öğretmen listesi yalnız dersin branşındaki aktif öğretmenler; saat değişince önce/sonra, çakışan öğrenci, telafi listesi PUT'a gider; sonra Etkilenenler açılır", async () => {
    const y = sunucu();
    ac(DerslerWeb);
    const k = userEvent.setup();
    const p = await duzenleAc(k);
    await waitFor(() => expect(within(within(p).getByLabelText("Öğretmen")).getByText("Murat Kara")).toBeInTheDocument());
    const gun = within(p).getByLabelText("Tarih");
    await k.clear(gun);
    await k.type(gun, "2031-05-06");
    await k.click(within(p).getByRole("button", { name: "Değişiklikleri gözden geçir" }));
    expect(await within(p).findByText("Saat değişti")).toBeInTheDocument();
    expect(within(p).getByText("Şu öğrenciler derse gelemeyecek, telafi tanımlanır:")).toBeInTheDocument();
    expect(within(p).getByRole("alert")).toHaveTextContent("Deniz Kaya");
    expect(within(p).getByRole("alert")).not.toHaveTextContent("Ece Yıldız");
    expect(y.find((x) => x.yol.endsWith("/degisiklik-onizleme"))!.g).toMatchObject({ baslangicAt: expect.any(String) });
    await k.click(within(p).getByRole("button", { name: "Değişikliği kaydet" }));
    await waitFor(() => expect(y.filter((x) => x.yontem === "PUT")).toHaveLength(1));
    expect(y.find((x) => x.yontem === "PUT")!.g).toMatchObject({ surum: 3, telafiyeAlinacak: ["r1"] });
    expect(await screen.findByText("Ders güncellendi. 1 öğrenciye telafi tanımlandı.")).toBeInTheDocument();
    const e = await screen.findByRole("dialog", { name: "Etkilenenler" });
    expect(await within(e).findByText("Deniz Kaya")).toBeInTheDocument();
  });

  it("24 saatten az kala gerekçe zorunlu: boşken istek atılmaz, metin görünür; gerekçeyle PUT'a eklenir", async () => {
    const y = sunucu({ onizleme: { gerekceGerekli: true, ogrenciler: [], etkilenenOgrenciSayisi: 0, cakisanOgrenciSayisi: 0, telafiyeAlinacak: [] } });
    ac(DerslerWeb);
    const k = userEvent.setup();
    const p = await duzenleAc(k);
    const saat = within(p).getByLabelText("Saat");
    await k.clear(saat);
    await k.type(saat, "08:30");
    await k.click(within(p).getByRole("button", { name: "Değişiklikleri gözden geçir" }));
    expect(await within(p).findByText("Derse 24 saatten az kaldı; bu değişiklik istisna olarak kaydedilir.")).toBeInTheDocument();
    await k.click(within(p).getByRole("button", { name: "Değişikliği kaydet" }));
    expect(await within(p).findByText("Gerekçe yazın. Kişi bilgisi yazmayın.")).toBeInTheDocument();
    expect(y.filter((x) => x.yontem === "PUT")).toHaveLength(0);
    await k.type(within(p).getByLabelText("Gerekçe"), "Öğretmen sağlık nedeniyle");
    await k.click(within(p).getByRole("button", { name: "Değişikliği kaydet" }));
    await waitFor(() => expect(y.filter((x) => x.yontem === "PUT")).toHaveLength(1));
    expect(y.find((x) => x.yontem === "PUT")!.g).toMatchObject({ gerekce: "Öğretmen sağlık nedeniyle" });
  });

  it("PLAN_ONIZLEME_ESKI: mesaj gösterilir, liste yeniden çekilir, form açık kalır", async () => {
    const y = sunucu({ putYaniti: [{ status: 409, govde: { kod: "PLAN_ONIZLEME_ESKI", parametreler: {} } }] });
    ac(DerslerWeb);
    const k = userEvent.setup();
    const p = await duzenleAc(k);
    const gun = within(p).getByLabelText("Tarih");
    await k.clear(gun);
    await k.type(gun, "2031-05-06");
    await k.click(within(p).getByRole("button", { name: "Değişiklikleri gözden geçir" }));
    await k.click(await within(p).findByRole("button", { name: "Değişikliği kaydet" }));
    expect(await within(p).findByText(/Etkilenen öğrenciler değişti/)).toBeInTheDocument();
    await waitFor(() => expect(y.filter((x) => x.yol.endsWith("/degisiklik-onizleme"))).toHaveLength(2));
    expect(within(p).getByRole("button", { name: "Değişikliği kaydet" })).toBeInTheDocument();
  });

  it("başlamış derste Düzenle yok", async () => {
    sunucu({ oturum: { baslangicAt: iso(-2), bitisAt: iso(-1) } });
    ac(DerslerWeb);
    const k = userEvent.setup();
    await k.click(await screen.findByRole("button", { name: /Fizik 9/ }));
    await screen.findByRole("complementary", { name: "Ders ayrıntısı" });
    expect(screen.queryByRole("button", { name: "Düzenle" })).toBeNull();
  });
});

describe("Ders düzenleme mobil", () => {
  it("AltSayfa: saat değişimi → önce/sonra ikinci adım aynı sayfada → kaydet", async () => {
    const y = sunucu();
    ac(DerslerMobil);
    const k = userEvent.setup();
    await k.click(await screen.findByRole("button", { name: /Fizik 9/ }));
    await k.click(await screen.findByRole("button", { name: "Düzenle" }));
    const p = await screen.findByRole("dialog", { name: "Dersi düzenle" });
    const gun = within(p).getByLabelText("Tarih");
    await k.clear(gun);
    await k.type(gun, "2031-05-06");
    await k.click(within(p).getByRole("button", { name: "Değişiklikleri gözden geçir" }));
    expect(await within(p).findByText("Saat değişti")).toBeInTheDocument();
    await k.click(within(p).getByRole("button", { name: "Değişikliği kaydet" }));
    await waitFor(() => expect(y.filter((x) => x.yontem === "PUT")).toHaveLength(1));
    expect(await screen.findByText("Ders güncellendi. 1 öğrenciye telafi tanımlandı.")).toBeInTheDocument();
  });
});
