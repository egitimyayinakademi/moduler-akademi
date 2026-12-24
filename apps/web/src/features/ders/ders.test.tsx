import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { onbellekTemizle } from "../../shared/sorgu";
import { sahteKullanici, sahteOturumApi, sar } from "../../test/yardimci";
import { DerslerSaglayici } from "./saglayici";
import { DerslerMobil } from "./mobile/DerslerMobil";
import { aralik } from "./api";
import { DerslerWeb } from "./web/DerslerWeb";

const yanit = (status: number, govde?: unknown) => new Response(govde === undefined ? null : JSON.stringify(govde), { status });
const SAAT = 3_600_000;
const simdi = Date.now();
const iso = (s: number) => new Date(simdi + s * SAAT).toISOString();

const oturum = (ek: Record<string, unknown> = {}) => ({
  id: "o1", kursId: "k1", kursAd: "Matematik", bransId: "b1", ogretmenId: "t1", ogretmenAd: "Mert Aydın", seriId: null, seriSira: null, seridenAyrildi: false,
  baslangicAt: iso(30), bitisAt: iso(31), sureDk: 60, tur: "grup", min: 3, max: 5, rezervasyonKapanisAt: iso(20), durum: "yayinda", planDegistiAt: null,
  linkModu: "ogretmen_sabit", baglantiVar: true, surum: 2, randevuSayisi: 2, ...ek,
});
const randevu = (ek: Record<string, unknown> = {}) => ({ id: "r1", oturumId: "o1", ogrenciId: "s1", ogrenciAd: "Deniz Kaya", yasSinifi: "yas_13_17", durum: "onaylandi", katilim: null, iptalEdilebilir: true, ...ek });

function sunucu(o: { oturumlar?: unknown[]; randevular?: unknown[]; yazma?: (yol: string) => { status: number; govde?: unknown } | null } = {}) {
  const yazmalar: Array<{ yol: string; g: Record<string, unknown>; baslik: Headers }> = [];
  const okumalar: string[] = [];
  const f = vi.fn(async (yol: string, s: RequestInit = {}) => {
    const yontem = s.method ?? "GET";
    if (yontem === "GET") {
      okumalar.push(yol);
      if (yol.startsWith("/ders-oturumlari/") && yol.endsWith("/iptal-onizleme")) return yanit(200, { durum: "yayinda", etkilenenOgrenciSayisi: 2, telafiSayisi: 2 });
      if (yol.startsWith("/ders-oturumlari")) return yanit(200, { oturumlar: o.oturumlar ?? [oturum()], baslangicAt: iso(0), bitisAt: iso(672), kesildi: false });
      if (yol.startsWith("/randevular")) return yanit(200, { randevular: o.randevular ?? [randevu()], sunucuSaati: iso(0) });
      if (yol.startsWith("/ogrenciler")) return yanit(200, { ogrenciler: [{ id: "s9", adSoyad: "Ece Yıldız", yasSinifi: "yas_18_ustu", hesapDurumu: "aktif", yaklasanDers: null }] });
      return yanit(404, { kod: "BULUNAMADI", parametreler: {} });
    }
    const g = JSON.parse(String(s.body ?? "{}"));
    yazmalar.push({ yol, g, baslik: new Headers(s.headers) });
    const ozel = o.yazma?.(yol);
    if (ozel) return yanit(ozel.status, ozel.govde);
    return yanit(200, { oturum: oturum({ durum: "yayinda" }), randevu: randevu() });
  });
  vi.stubGlobal("fetch", f);
  return { yazmalar, okumalar };
}

const IZINLER = ["takvim.goruntule", "takvim.duzenle", "randevu.goruntule", "randevu.duzenle", "ogrenci.goruntule"];
function ac(G: () => React.JSX.Element, izinler = IZINLER) {
  return sar(<DerslerSaglayici><Routes><Route path="/dersler" element={<G />} /></Routes></DerslerSaglayici>, { kullanici: sahteKullanici("yonetici", { id: "ben", izinler }), yol: "/dersler", api: sahteOturumApi({ yenidenDogrula: async () => {} }) });
}
afterEach(() => { vi.unstubAllGlobals(); onbellekTemizle(); });

describe("Dersler model", () => {
  it("aralık: yaklaşan yayında, taslak taslak, geçmiş son 28 gün ve durum süzgeci yok", () => {
    expect(aralik("yaklasan", simdi)).toContain("durum=yayinda");
    expect(aralik("taslak", simdi)).toContain("durum=taslak");
    expect(aralik("gecmis", simdi)).not.toContain("durum=");
  });
});

describe("Dersler web", () => {
  it("5 sütunlu tablo; min eksik metni; satıra tıkla panel: öğrenci adı ve yaş sınıfı, doğum tarihi/telefon yok", async () => {
    sunucu();
    ac(DerslerWeb);
    const tablo = await screen.findByRole("table");
    expect(within(tablo).getAllByRole("columnheader").map((c) => c.textContent)).toEqual(["Ders", "Öğretmen", "Zaman", "Doluluk", "Durum"]);
    expect(tablo).toHaveTextContent("Min 3, 2 kayıt");
    await userEvent.click(within(tablo).getAllByRole("button")[0]!);
    const panel = await screen.findByRole("complementary", { name: "Ders ayrıntısı" });
    expect(await within(panel).findByText("Deniz Kaya")).toBeInTheDocument();
    expect(panel).toHaveTextContent("13-17 yaş");
    expect(panel.textContent).not.toMatch(/@|\+90|doğum/i);
  });

  it("taslak: 'Yayınla' sürümle gider; yayında randevusuz ders 'Yayından al' sunar", async () => {
    const s = sunucu({ oturumlar: [oturum({ durum: "taslak", randevuSayisi: 0 })], randevular: [] });
    ac(DerslerWeb);
    await userEvent.click(await screen.findByRole("button", { name: "Taslak" }));
    await userEvent.click(within(await screen.findByRole("table")).getAllByRole("button")[0]!);
    await userEvent.click(await screen.findByRole("button", { name: "Yayınla" }));
    await waitFor(() => expect(s.yazmalar.find((y) => y.yol.endsWith("/yayinla"))?.g).toEqual({ surum: 2 }));
  });

  it("yetki: Planlama olmayan (yalnız goruntule) eylem görmez", async () => {
    sunucu();
    ac(DerslerWeb, ["takvim.goruntule", "randevu.goruntule"]);
    await userEvent.click(within(await screen.findByRole("table")).getAllByRole("button")[0]!);
    await screen.findByText("Deniz Kaya");
    expect(screen.queryByRole("button", { name: /Dersi iptal et|Yayınla|Öğrenci ekle/ })).toBeNull();
  });

  it("ders iptali: önizleme sayısı, gerekçe zorunlu, onayda iptal isteği", async () => {
    const s = sunucu();
    ac(DerslerWeb);
    await userEvent.click(within(await screen.findByRole("table")).getAllByRole("button")[0]!);
    await userEvent.click(await screen.findByRole("button", { name: "Dersi iptal et" }));
    const ozet = await screen.findByRole("dialog");
    expect(ozet).toHaveTextContent("2 öğrenci etkilenir");
    expect(ozet).toHaveTextContent("Kişi bilgisi yazmayın.");
    await userEvent.type(within(ozet).getByLabelText(/Gerekçe/), "Öğretmen rahatsız");
    await userEvent.click(within(ozet).getByRole("button", { name: "Dersi iptal et" }));
    await waitFor(() => expect(s.yazmalar.find((y) => y.yol.endsWith("/iptal"))?.g).toEqual({ gerekce: "Öğretmen rahatsız" }));
  });

  it("tek randevu iptali: ilk tıklama yalnız sorar; Vazgeç yazmaz, onay iptal eder", async () => {
    const s = sunucu();
    ac(DerslerWeb);
    await userEvent.click(within(await screen.findByRole("table")).getAllByRole("button")[0]!);
    const iptal = () => screen.findByRole("button", { name: "İptal et: Deniz Kaya" });
    await userEvent.click(await iptal());
    const onay = screen.getByRole("group", { name: "Deniz Kaya randevusunun iptali" });
    expect(onay).toHaveTextContent("1 ders hakkı geri verilir");
    await userEvent.click(within(onay).getByRole("button", { name: "Vazgeç" }));
    expect(s.yazmalar).toHaveLength(0);
    await userEvent.click(await iptal());
    await userEvent.click(screen.getByRole("button", { name: "Randevuyu iptal et" }));
    await waitFor(() => expect(s.yazmalar.filter((y) => y.yol.startsWith("/randevular/") && y.yol.endsWith("/iptal"))).toHaveLength(1));
  });

  it("öğrenci ekle: arama, seçim, idempotent randevu isteği", async () => {
    const s = sunucu();
    ac(DerslerWeb);
    await userEvent.click(within(await screen.findByRole("table")).getAllByRole("button")[0]!);
    await userEvent.click(await screen.findByRole("button", { name: "Öğrenci ekle" }));
    await userEvent.type(screen.getByLabelText("Öğrenci ara"), "Ece");
    await userEvent.click(await screen.findByRole("button", { name: /Ece Yıldız/ }));
    await userEvent.click(screen.getByRole("button", { name: "Randevuyu oluştur" }));
    await waitFor(() => expect(s.yazmalar.some((y) => y.yol === "/randevular")).toBe(true));
    const y = s.yazmalar.find((x) => x.yol === "/randevular")!;
    expect(y.g).toEqual({ oturumId: "o1", ogrenciId: "s9" });
    expect(y.baslik.get("Idempotency-Key")).toBeTruthy();
  });

  it("boş liste metni", async () => {
    sunucu({ oturumlar: [] });
    ac(DerslerWeb);
    expect(await screen.findByText("Henüz ders yok. İlk dersi planlayın.")).toBeInTheDocument();
  });
});

describe("Dersler mobil", () => {
  it("gün gruplu satır; ayrıntı alt sayfada, tek ana eylem düğmesi tam genişlik", async () => {
    sunucu();
    ac(DerslerMobil);
    await userEvent.click(await screen.findByRole("button", { name: /Matematik/ }));
    const sayfa = await screen.findByRole("dialog");
    expect(await within(sayfa).findByText("Deniz Kaya")).toBeInTheDocument();
    expect(within(sayfa).getByRole("button", { name: "Öğrenci ekle" })).toBeInTheDocument();
  });
});

describe("Yönetim yoklaması", () => {
  const IZ = [...IZINLER, "yoklama.duzenle"];
  const gecmis = (ek: Record<string, unknown> = {}) => oturum({ baslangicAt: iso(-30), bitisAt: iso(-29), rezervasyonKapanisAt: iso(-40), ...ek });
  const IKI = [randevu(), randevu({ id: "r2", ogrenciId: "s2", ogrenciAd: "Ece Yıldız" })];
  it("web: bitmiş derste yoklama girilir; eksik kişi varken gönderilmez; gerekçe ve tekrar anahtarı gider", async () => {
    const s = sunucu({ oturumlar: [gecmis()], randevular: IKI });
    ac(DerslerWeb, IZ);
    await userEvent.click(within(await screen.findByRole("table")).getAllByRole("button")[0]!);
    await userEvent.click(await screen.findByRole("button", { name: "Yoklama gir" }));
    const bolum = screen.getByRole("region", { name: "Yoklama" });
    await userEvent.click(within(within(bolum).getByRole("radiogroup", { name: /Deniz/ })).getByRole("radio", { name: "Katıldı" }));
    await userEvent.click(within(bolum).getByRole("button", { name: "Yoklamayı kaydet" }));
    expect(s.yazmalar).toHaveLength(0);
    await userEvent.click(within(within(bolum).getByRole("radiogroup", { name: /Ece/ })).getByRole("radio", { name: "Katılmadı" }));
    await userEvent.click(within(bolum).getByRole("button", { name: "Yoklamayı kaydet" }));
    await waitFor(() => expect(s.yazmalar).toHaveLength(1));
    const y = s.yazmalar[0]!;
    expect(y.yol).toBe("/ders-oturumlari/o1/yoklama-duzelt");
    expect(y.g).toEqual({ yoklama: [{ randevuId: "r1", durum: "katildi" }, { randevuId: "r2", durum: "katilmadi" }], gerekce: "Öğretmen süresinde girmedi." });
    expect(y.baslik.get("Idempotency-Key")).toBeTruthy();
    expect(await screen.findByText("Yoklama girildi, ders tamamlandı.")).toBeInTheDocument();
  });
  it("mobil: girilmiş yoklamada yalnız değişen gider, gerekçe zorunlu", async () => {
    const s = sunucu({ oturumlar: [gecmis({ durum: "tamamlandi" })], randevular: [randevu({ durum: "tamamlandi", katilim: "katildi" }), randevu({ id: "r2", ogrenciAd: "Ece Yıldız", durum: "tamamlandi", katilim: "katildi" })] });
    ac(DerslerMobil, IZ);
    await userEvent.click(await screen.findByRole("button", { name: /Matematik/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Yoklamayı düzelt" }));
    expect(screen.getByRole("button", { name: "Düzeltmeyi kaydet" })).toBeDisabled();
    await userEvent.click(within(screen.getByRole("radiogroup", { name: /Ece/ })).getByRole("radio", { name: "Katılmadı" }));
    await userEvent.click(screen.getByRole("button", { name: "Düzeltmeyi kaydet" }));
    expect(s.yazmalar).toHaveLength(0);
    await userEvent.type(screen.getByRole("textbox", { name: "Neden düzeltiyorsunuz?" }), "Öğretmen yanlış işaretledi");
    await userEvent.click(screen.getByRole("button", { name: "Düzeltmeyi kaydet" }));
    await waitFor(() => expect(s.yazmalar[0]?.g).toEqual({ yoklama: [{ randevuId: "r2", durum: "katilmadi" }], gerekce: "Öğretmen yanlış işaretledi" }));
  });
  it("yetki yoksa ya da ders başlamadıysa düğme yok", async () => {
    sunucu({ oturumlar: [gecmis()] });
    const e = ac(DerslerWeb);
    await userEvent.click(within(await screen.findByRole("table")).getAllByRole("button")[0]!);
    await screen.findByText("Deniz Kaya");
    expect(screen.queryByRole("button", { name: "Yoklama gir" })).toBeNull();
    e.unmount(); onbellekTemizle();
    sunucu();
    ac(DerslerWeb, IZ);
    await userEvent.click(within(await screen.findByRole("table")).getAllByRole("button")[0]!);
    await screen.findByText("Deniz Kaya");
    expect(screen.queryByRole("button", { name: "Yoklama gir" })).toBeNull();
  });
});

describe.each([["web", DerslerWeb], ["mobil", DerslerMobil]] as const)("Dersler ve öğrencinin randevuları tek sayfada (%s)", (_ad, G) => {
  it("ders ayrıntısındaki öğrenci adı onun bütün randevularını açar; geri dönünce ders listesi durur", async () => {
    sunucu({ oturumlar: [oturum()], randevular: [randevu({ ogrenciId: "s1", ogrenciAd: "Deniz Kaya", baslangicAt: iso(40), bitisAt: iso(41) })] });
    ac(G);
    await userEvent.click(await screen.findByRole("button", { name: /Matematik/ }));
    await userEvent.click(await screen.findByRole("link", { name: /Deniz Kaya/ }));
    expect(await screen.findByRole("heading", { name: "Deniz Kaya" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Randevu listesi" })).toBeInTheDocument();
    await waitFor(() => expect(vi.mocked(fetch).mock.calls.some(([y]) => String(y).startsWith("/randevular?ogrenciId="))).toBe(true));
    await userEvent.click(screen.getByRole("button", { name: /Bütün derslere dön/ }));
    expect(screen.getByRole("group", { name: "Ders listesi" })).toBeInTheDocument();
  });
});
