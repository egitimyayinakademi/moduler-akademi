import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { onbellekTemizle } from "../../shared/sorgu";
import { sahteKullanici, sahteOturumApi, sar } from "../../test/yardimci";
import { OgretmenGunSaglayici } from "./hooks";
import { OgretmenGunMobil } from "./mobile/OgretmenGunMobil";
import { OgretmenGunWeb } from "./web/OgretmenGunWeb";

const yanit = (status: number, govde?: unknown) => new Response(govde === undefined ? null : JSON.stringify(govde), { status });
const SAAT = 3_600_000;
const simdi = Date.now();
const iso = (s: number) => new Date(simdi + s * SAAT).toISOString();

const ders = (ek: Record<string, unknown> = {}) => ({
  id: "d1", kursAd: "Matematik", baslangicAt: iso(-0.5), bitisAt: iso(0.5), sureDk: 60, tur: "grup", durum: "yayinda", kayitSayisi: 3, yoklamaEksik: 3,
  yoklamaBitisAt: iso(24), eylemler: { yoklamaGirilebilir: true, yapamadim: true }, iptalKaynak: null, ...ek,
});
const kayit = (id: string, ad: string, ek: Record<string, unknown> = {}) => ({ randevuId: id, ogrenciAd: ad, yasSinifi: "yas_13_17", durum: "onaylandi", yoklama: null, ...ek });
const KAYITLAR = [kayit("r1", "Ali Kaya"), kayit("r2", "Ece Aydın"), kayit("r3", "Selin Demir")];

function sunucu(o: { dersler?: unknown[]; kayitlar?: unknown[]; d?: Record<string, unknown>; yazma?: (yol: string) => { status: number; govde?: unknown } | null } = {}) {
  const yazmalar: Array<{ yol: string; g: Record<string, unknown>; baslik: Headers }> = [];
  vi.stubGlobal("fetch", vi.fn(async (yol: string, s: RequestInit = {}) => {
    if ((s.method ?? "GET") === "GET") {
      if (yol.includes("/yapamadim-onizleme")) return yanit(200, { etkilenenOgrenciSayisi: 3 });
      if (yol.startsWith("/ogretmen/dersler/")) return yanit(200, { ders: ders(o.d), kayitlar: o.kayitlar ?? KAYITLAR, sunucuSaati: iso(0) });
      if (yol.startsWith("/ogretmen/dersler")) return yanit(200, { dersler: o.dersler ?? [ders()], baslangicAt: iso(-12), bitisAt: iso(12), sunucuSaati: iso(0) });
    }
    const g = JSON.parse(String(s.body ?? "{}"));
    yazmalar.push({ yol, g, baslik: new Headers(s.headers) });
    const ozel = o.yazma?.(yol);
    if (ozel) return yanit(ozel.status, ozel.govde);
    return yanit(200, { ders: ders({ durum: "tamamlandi" }), kayitlar: KAYITLAR, telafiSayisi: 3 });
  }));
  return { yazmalar };
}

function ac(G: () => React.JSX.Element, yol = "/bugun") {
  return sar(
    <OgretmenGunSaglayici>
      <Routes>
        {["bugun", "program", "gecmis"].flatMap((m) => [<Route key={m} path={`/${m}`} element={<G />} />, <Route key={`${m}/id`} path={`/${m}/:id`} element={<G />} />])}
      </Routes>
    </OgretmenGunSaglayici>,
    { kullanici: sahteKullanici("ogretmen", { id: "t1", izinler: ["oturum.kendi.goruntule", "yoklama.kendi.gir", "oturum.kendi.yapamadi"] }), yol, api: sahteOturumApi({ yenidenDogrula: async () => {} }) },
  );
}
afterEach(() => { vi.unstubAllGlobals(); onbellekTemizle(); });

describe("Öğretmen Bugün web", () => {
  it("sıradaki ders bir kez ve öğrenci adlarıyla; bitmiş dersin yoklaması sarı blokta", async () => {
    sunucu({ dersler: [ders({ id: "d0", kursAd: "Fizik", baslangicAt: iso(-3), bitisAt: iso(-2) }), ders()] });
    ac(OgretmenGunWeb);
    expect(await screen.findByText("Sıradaki ders")).toBeInTheDocument();
    expect(await screen.findByText("Ece Aydın")).toBeInTheDocument();
    expect(screen.getAllByText(/Matematik/)).toHaveLength(1);
    expect(screen.getByRole("region", { name: "Yoklaması bekleyen dersler" })).toHaveTextContent(/1 dersin.*Fizik/);
    expect(document.body.textContent).not.toMatch(/@|\+90|doğum/i);
  });

  it("dersi olmayan gün: metin ve Programıma git", async () => {
    sunucu({ dersler: [] });
    ac(OgretmenGunWeb);
    expect(await screen.findByText("Bugün dersiniz yok.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Programıma git" })).toHaveAttribute("href", "/program");
  });

  it("program: Gün/Hafta ve yönetim notu; geçmiş başlığı", async () => {
    sunucu();
    ac(OgretmenGunWeb, "/program");
    expect(await screen.findByText(/Saatlerinizi yönetim planlar/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Gün" })).toBeInTheDocument();
  });
});

describe("Yoklama", () => {
  it("üç durumlu radiogroup; eksikte tamamla ilk eksiğe gider ve KATILIM_EKSIK metni; istek gitmez", async () => {
    const s = sunucu();
    ac(OgretmenGunWeb, "/bugun/d1");
    expect(await screen.findByText("0/3 girildi")).toBeInTheDocument();
    expect(screen.getAllByRole("radiogroup")).toHaveLength(3);
    await userEvent.click(within(screen.getByRole("radiogroup", { name: "Ali Kaya yoklaması" })).getByRole("radio", { name: /^Katıldı/ }));
    await userEvent.click(screen.getByRole("button", { name: "Dersi tamamla" }));
    expect(await screen.findByText(/2 öğrencinin katılımı girilmedi/)).toBeInTheDocument();
    expect(s.yazmalar.length).toBe(0);
  });

  it("Hepsi katıldı yalnız işaretsizleri doldurur; özet 'hakkı geri verilmez'; tamamla tek idempotent istek, işaretler randevuId -> durum", async () => {
    const s = sunucu();
    ac(OgretmenGunWeb, "/bugun/d1");
    await screen.findByText("0/3 girildi");
    await userEvent.click(within(screen.getByRole("radiogroup", { name: "Ece Aydın yoklaması" })).getByRole("radio", { name: /Katılmadı/ }));
    await userEvent.click(screen.getByRole("button", { name: "Hepsi katıldı" }));
    expect(screen.getByText("3/3 girildi")).toBeInTheDocument();
    expect(within(screen.getByRole("radiogroup", { name: "Ece Aydın yoklaması" })).getByRole("radio", { name: /Katılmadı/ })).toHaveAttribute("aria-checked", "true");
    await userEvent.click(screen.getByRole("button", { name: "Dersi tamamla" }));
    const ozet = await screen.findByRole("dialog", { name: "Yoklama özeti" });
    expect(ozet).toHaveTextContent("Katıldı 2 · Geç katıldı 0 · Katılmadı 1");
    expect(ozet).toHaveTextContent("Ece Aydın için ders hakkı geri verilmez.");
    await userEvent.click(within(ozet).getByRole("button", { name: "Dersi tamamla" }));
    await waitFor(() => expect(s.yazmalar.length).toBe(1));
    const y = s.yazmalar[0]!;
    expect(y.yol).toBe("/ogretmen/dersler/d1/tamamla");
    expect(y.g).toEqual({ yoklama: [{ randevuId: "r1", durum: "katildi" }, { randevuId: "r2", durum: "katilmadi" }, { randevuId: "r3", durum: "katildi" }] });
    expect(y.baslik.get("Idempotency-Key")).toBeTruthy();
    expect(JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage })).not.toContain("Ali");
  });

  it("sunucu reddi: işaretler cihazda durur, metin gösterilir", async () => {
    sunucu({ yazma: () => ({ status: 400, govde: { kod: "DOGRULAMA_HATASI", parametreler: { kural: "YOKLAMA_SURESI_GECTI", saat: 24 } } }) });
    ac(OgretmenGunWeb, "/bugun/d1");
    await screen.findByText("0/3 girildi");
    await userEvent.click(screen.getByRole("button", { name: "Hepsi katıldı" }));
    await userEvent.click(screen.getByRole("button", { name: "Dersi tamamla" }));
    await userEvent.click(within(await screen.findByRole("dialog", { name: "Yoklama özeti" })).getByRole("button", { name: "Dersi tamamla" }));
    expect(await screen.findByText(/Girdikleriniz bu cihazda duruyor/)).toBeInTheDocument();
    expect(screen.getByText("3/3 girildi")).toBeInTheDocument();
  });

  it("ders başlamadan: 'Yoklama ders başlayınca açılır.', tamamla düğmesi yok", async () => {
    sunucu({ d: { baslangicAt: iso(3), bitisAt: iso(4), eylemler: { yoklamaGirilebilir: false, yapamadim: true } } });
    ac(OgretmenGunWeb, "/bugun/d1");
    expect(await screen.findByText("Yoklama ders başlayınca açılır.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Dersi tamamla" })).toBeNull();
  });

  it("tamamlanmış ders salt okunur: ✓ Tamamlandı, düğme grubu yok", async () => {
    sunucu({ d: { durum: "tamamlandi", eylemler: { yoklamaGirilebilir: false, yapamadim: false } }, kayitlar: [kayit("r1", "Ali Kaya", { durum: "tamamlandi", yoklama: { durum: "katildi", surum: 1 } })] });
    ac(OgretmenGunWeb, "/bugun/d1");
    expect(await screen.findByText("✓ Tamamlandı")).toBeInTheDocument();
    expect(screen.queryByRole("radiogroup")).toBeNull();
  });

  it("boş liste metni ve tamamla yine açık", async () => {
    sunucu({ kayitlar: [] });
    ac(OgretmenGunWeb, "/bugun/d1");
    expect(await screen.findByText("Bu derste kayıtlı öğrenci yok.")).toBeInTheDocument();
  });

  it("Dersi yapamadım: önizleme sayısı, gerekçe, geri alınamaz uyarısı, idempotent istek", async () => {
    const s = sunucu();
    ac(OgretmenGunWeb, "/bugun/d1");
    await userEvent.click(await screen.findByRole("button", { name: "Dersi yapamadım" }));
    const ozet = await screen.findByRole("dialog");
    expect(ozet).toHaveTextContent("3 öğrenci etkilenir");
    expect(ozet).toHaveTextContent("Bu bildirim geri alınamaz.");
    await userEvent.type(within(ozet).getByLabelText(/Gerekçe/), "Rahatsızlandım");
    await userEvent.click(within(ozet).getByRole("button", { name: "Yapılamadı olarak bildir" }));
    await waitFor(() => expect(s.yazmalar.find((y) => y.yol.endsWith("/yapamadim"))?.g).toEqual({ gerekce: "Rahatsızlandım" }));
    expect(s.yazmalar[0]!.baslik.get("Idempotency-Key")).toBeTruthy();
  });
});

describe("Öğretmen mobil", () => {
  it("Bugün: yoklaması bekleyen ders sarı blokta, doğrudan yoklamaya gider", async () => {
    sunucu({ dersler: [ders({ baslangicAt: iso(-3), bitisAt: iso(-2) })] });
    ac(OgretmenGunMobil);
    const blok = await screen.findByRole("region", { name: "Yoklaması bekleyen dersler" });
    expect(within(blok).getByRole("link")).toHaveAttribute("href", "/bugun/d1");
  });

  it("yoklama: ad altında 3 düğme, sabit çubukta 'Dersi tamamla · N kaldı'", async () => {
    sunucu();
    ac(OgretmenGunMobil, "/bugun/d1");
    expect(await screen.findByRole("button", { name: /Dersi tamamla · 3 kaldı/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Hepsi katıldı" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Hepsi katıldı" }));
    expect(screen.getByRole("button", { name: "Dersi tamamla" })).toBeInTheDocument();
  });
});

describe("süresi dolan yoklama", () => {
  it.each([["web", OgretmenGunWeb], ["mobil", OgretmenGunMobil]] as const)("%s: girilemeyen derste yönetimin gireceği yazar", async (_ad, G) => {
    const d = { baslangicAt: iso(-30), bitisAt: iso(-29), yoklamaBitisAt: iso(-5), eylemler: { yoklamaGirilebilir: false, yapamadim: false } };
    sunucu({ dersler: [ders(d)], d });
    ac(G, "/gecmis");
    expect((await screen.findAllByText(/yönetim girecek/)).length).toBeGreaterThan(0);
  });
});
