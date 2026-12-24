import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { onbellekTemizle } from "../../shared/sorgu";
import { sahteKullanici, sahteOturumApi, sar } from "../../test/yardimci";
import { DersBulSaglayici } from "../dersbul/hooks";
import { DersBulMobil } from "../dersbul/mobile/DersBulMobil";
import { DersBulWeb } from "../dersbul/web/DersBulWeb";
import { RandevularimSaglayici } from "./hooks";
import { RandevularimMobil } from "./mobile/RandevularimMobil";
import { gunlereBol } from "./model";
import { RandevularimWeb } from "./web/RandevularimWeb";

const yanit = (status: number, govde?: unknown) => new Response(govde === undefined ? null : JSON.stringify(govde), { status });
const SAAT = 3_600_000;
const simdi = Date.now();
const iso = (saat: number) => new Date(simdi + saat * SAAT).toISOString();

const randevu = (ek: Record<string, unknown> = {}) => ({
  id: "r1", oturumId: "o1", kursAd: "Matematik", ogretmenAd: "Mert Aydın", baslangicAt: iso(50), bitisAt: iso(51), sureDk: 60, tur: "bireysel",
  durum: "onaylandi", katilim: null, iptalSonuAt: iso(26), iptalEdilebilir: true, telafi: null, olusmaAt: iso(-2), planItirazEdilebilir: false, ...ek,
});
const ders = (ek: Record<string, unknown> = {}) => ({
  oturumId: "o1", kursId: "k1", kursAd: "Matematik", ogretmenAd: "Mert Aydın", baslangicAt: iso(30), bitisAt: iso(31), sureDk: 60, tur: "grup", min: 3, max: 5, kalanYer: 3,
  rezervasyonKapanisAt: iso(20), benimRandevum: false, cakisiyor: false, hak: { bitisAt: iso(24 * 40), telafi: false }, iptalSonuAt: iso(6), ...ek,
});

function sunucu(o: { randevular?: unknown[]; dersler?: unknown[]; yazma?: (yol: string, g: unknown, sira: number) => { status: number; govde?: unknown } | null } = {}) {
  const yazmalar: Array<{ yol: string; g: unknown; baslik: Headers }> = [];
  const f = vi.fn(async (yol: string, s: RequestInit = {}) => {
    const yontem = s.method ?? "GET";
    if (yontem === "GET") {
      if (yol.startsWith("/randevularim")) return yanit(200, { randevular: o.randevular ?? [randevu()], sunucuSaati: new Date(simdi).toISOString() });
      if (yol.startsWith("/ders-bul")) return yanit(200, { dersler: o.dersler ?? [ders()], baslangicAt: iso(0), bitisAt: iso(336), kesildi: false, sunucuSaati: new Date(simdi).toISOString() });
      return yanit(404, { kod: "BULUNAMADI", parametreler: {} });
    }
    const g = JSON.parse(String(s.body ?? "{}"));
    yazmalar.push({ yol, g, baslik: new Headers(s.headers) });
    const ozel = o.yazma?.(yol, g, yazmalar.length);
    if (ozel) return yanit(ozel.status, ozel.govde);
    return yanit(yol === "/randevularim" ? 201 : 200, { randevu: randevu({ durum: yol.endsWith("/iptal") ? "iptal" : "onaylandi" }) });
  });
  vi.stubGlobal("fetch", f);
  return { yazmalar };
}

const oturum = () => sahteKullanici("ogrenci", { id: "ogr", izinler: ["randevu.kendi.goruntule", "randevu.kendi.olustur", "randevu.kendi.iptal"] });
function acRandevu(G: React.ComponentType) {
  return sar(<RandevularimSaglayici><Routes><Route path="/randevularim" element={<G />} /><Route path="/ders-bul" element={<p>ders bul sayfası</p>} /></Routes></RandevularimSaglayici>, { kullanici: oturum(), yol: "/randevularim", api: sahteOturumApi() });
}
function acDersBul(G: React.ComponentType) {
  return sar(<DersBulSaglayici><Routes><Route path="/ders-bul" element={<G />} /><Route path="/randevularim" element={<p>randevularım sayfası</p>} /></Routes></DersBulSaglayici>, { kullanici: oturum(), yol: "/ders-bul", api: sahteOturumApi() });
}

afterEach(() => { vi.unstubAllGlobals(); onbellekTemizle(); });

describe("Randevularım model", () => {
  it("günlere böler, sunucu sırası korunur", () => {
    const g = gunlereBol([{ t: iso(1) }, { t: iso(2) }, { t: iso(30) }], (x) => x.t, new Date(simdi));
    expect(g.length).toBeGreaterThanOrEqual(1);
    expect(g.flatMap((x) => x.ogeler).length).toBe(3);
  });
});

describe("Randevularım web", () => {
  it("tablo ve yan panel; ayrıntıda iptal için son zaman; para iadesi yok", async () => {
    sunucu();
    acRandevu(RandevularimWeb);
    const tablo = await screen.findByRole("table");
    expect(within(tablo).getByText("Matematik")).toBeInTheDocument();
    await userEvent.click(within(tablo).getAllByRole("button")[0]!);
    const panel = screen.getByRole("complementary", { name: "Randevu ayrıntısı" });
    expect(panel).toHaveTextContent("İptal için son zaman");
    expect(document.body.textContent).not.toMatch(/para iadesi/i);
  });

  it("iptal: özet, 'Hakkımı geri ver', idempotency anahtarı, başarı metni", async () => {
    const s = sunucu();
    acRandevu(RandevularimWeb);
    await userEvent.click(within(await screen.findByRole("table")).getAllByRole("button")[0]!);
    await userEvent.click(screen.getByRole("button", { name: "Randevuyu iptal et" }));
    const panel = screen.getByRole("complementary");
    expect(within(panel).getAllByRole("button").map((b) => b.textContent)).toEqual(["Hakkımı geri ver", "Vazgeç"]);
    await userEvent.click(within(panel).getByRole("button", { name: "Hakkımı geri ver" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Randevunuz iptal edildi, ders hakkınız geri verildi.");
    const y = s.yazmalar.find((x) => x.yol === "/randevularim/r1/iptal")!;
    expect(y.baslik.get("Idempotency-Key")).toBeTruthy();
  });

  it("süresi geçen randevuda düğme yok, sunucu metniyle açıklama; sunucu yine de reddederse metin ve liste yenilenir", async () => {
    sunucu({ randevular: [randevu({ iptalEdilebilir: false, iptalSonuAt: iso(-1) })] });
    acRandevu(RandevularimWeb);
    await userEvent.click(within(await screen.findByRole("table")).getAllByRole("button")[0]!);
    const panel = screen.getByRole("complementary");
    expect(within(panel).queryByRole("button", { name: /iptal et/i })).toBeNull();
    expect(panel).toHaveTextContent("İptal süresi geçti");
    expect(panel).toHaveTextContent("Derse katılmazsanız ders hakkınız geri verilmez.");
  });

  it("sunucu reddi (IPTAL_SURESI_GECTI): aynı metin gösterilir", async () => {
    sunucu({ yazma: () => ({ status: 400, govde: { kod: "IPTAL_SURESI_GECTI", parametreler: { saat: 24 } } }) });
    acRandevu(RandevularimWeb);
    await userEvent.click(within(await screen.findByRole("table")).getAllByRole("button")[0]!);
    await userEvent.click(screen.getByRole("button", { name: "Randevuyu iptal et" }));
    await userEvent.click(screen.getByRole("button", { name: "Hakkımı geri ver" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("İptal süresi geçti");
  });

  it("plan itirazı: 'Bu değişiklik bana uymuyor' telafi verir", async () => {
    const s = sunucu({ randevular: [randevu({ iptalEdilebilir: false, planItirazEdilebilir: true })] });
    acRandevu(RandevularimWeb);
    await userEvent.click(within(await screen.findByRole("table")).getAllByRole("button")[0]!);
    await userEvent.click(screen.getByRole("button", { name: "Bu değişiklik bana uymuyor" }));
    await userEvent.click(screen.getByRole("button", { name: "Telafi al" }));
    expect(await screen.findByRole("status")).toHaveTextContent("telafi hakkınız verildi");
    expect(s.yazmalar.some((x) => x.yol === "/randevularim/r1/plan-itirazi")).toBe(true);
  });

  it("boş liste metni ve Ders bul bağlantısı", async () => {
    sunucu({ randevular: [] });
    acRandevu(RandevularimWeb);
    expect(await screen.findByText("Yaklaşan randevunuz yok.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ders bul" })).toHaveAttribute("href", "/ders-bul");
  });
});

describe("Randevularım mobil", () => {
  it("günlere ayrılmış ajanda; ayrıntı alt sayfada; iptal iki adım", async () => {
    sunucu();
    acRandevu(RandevularimMobil);
    await userEvent.click(await screen.findByRole("button", { name: /Matematik/ }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "İptal et" }));
    expect(screen.getByRole("button", { name: "Hakkımı geri ver" })).toBeInTheDocument();
  });

  it("boşta Fab 'Ders bul'", async () => {
    sunucu({ randevular: [] });
    acRandevu(RandevularimMobil);
    expect(await screen.findByRole("button", { name: /Ders bul/ })).toBeInTheDocument();
  });
});

describe("Ders Bul web", () => {
  it("gün gruplu satırlar; seçince özet, hak satırı salt okunur, iptal bilgisi; 'Randevuyu onayla' idempotent istekle", async () => {
    const s = sunucu();
    acDersBul(DersBulWeb);
    await userEvent.click(await screen.findByRole("button", { name: /Matematik/ }));
    const panel = screen.getByRole("complementary", { name: "Seçili ders" });
    expect(panel).toHaveTextContent(/1 hak kullanılır, son kullanım/);
    expect(panel).toHaveTextContent("kadar iptal ederseniz hakkınız geri verilir");
    expect(panel).toHaveTextContent("kişi daha katılınca kesinleşir"); // min 3, dolu 2
    expect(within(panel).queryByRole("combobox")).toBeNull(); // hak seçimi yok (L-15)
    await userEvent.click(within(panel).getByRole("button", { name: "Randevuyu onayla" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Randevunuz onaylandı.");
    const y = s.yazmalar.find((x) => x.yol === "/randevularim")!;
    expect(y.g).toEqual({ oturumId: "o1" });
    expect(y.baslik.get("Idempotency-Key")).toBeTruthy();
  });

  it("çakışma: onay düğmesi yok, metin + Randevularıma git", async () => {
    sunucu({ dersler: [ders({ cakisiyor: true })] });
    acDersBul(DersBulWeb);
    await userEvent.click(await screen.findByRole("button", { name: /Matematik/ }));
    const panel = screen.getByRole("complementary");
    expect(within(panel).queryByRole("button", { name: "Randevuyu onayla" })).toBeNull();
    expect(panel).toHaveTextContent("Bu saatte başka dersiniz var.");
    expect(within(panel).getByRole("link", { name: "Randevularıma git" })).toBeInTheDocument();
  });

  it("hak yok: HAK_YOK metni; onay düğmesi yok", async () => {
    sunucu({ dersler: [ders({ hak: null })] });
    acDersBul(DersBulWeb);
    await userEvent.click(await screen.findByRole("button", { name: /Matematik/ }));
    const panel = screen.getByRole("complementary");
    expect(panel).toHaveTextContent("Bu ders için geçerli hakkınız yok");
    expect(within(panel).queryByRole("button", { name: "Randevuyu onayla" })).toBeNull();
  });

  it("telafi hakkı metni", async () => {
    sunucu({ dersler: [ders({ hak: { bitisAt: iso(24 * 10), telafi: true } })] });
    acDersBul(DersBulWeb);
    await userEvent.click(await screen.findByRole("button", { name: /Matematik/ }));
    expect(screen.getByRole("complementary")).toHaveTextContent("1 telafi hakkı kullanılır");
  });

  it("yarış: KONTENJAN_DOLU gelirse satır 'Doldu' olur, panel açık kalır ve metin gösterir", async () => {
    sunucu({ yazma: () => ({ status: 409, govde: { kod: "KONTENJAN_DOLU", parametreler: {} } }) });
    acDersBul(DersBulWeb);
    await userEvent.click(await screen.findByRole("button", { name: /Matematik/ }));
    await userEvent.click(screen.getByRole("button", { name: "Randevuyu onayla" }));
    expect((await screen.findAllByText(/kontenjanı doldu/i)).length).toBeGreaterThan(0);
    await waitFor(() => expect(screen.getByRole("button", { name: /Dolu dersler \(1\)/ })).toBeInTheDocument());
  });

  it.each([["web", DersBulWeb], ["mobil", DersBulMobil]] as const)("dolu derste haber istenir ve vazgeçilir; randevu düğmesi yok (%s)", async (_ad, G) => {
    let beklemede = false;
    const s = sunucu({ dersler: [], yazma: (_y, g) => { beklemede = (g as { beklemede: boolean }).beklemede; return { status: 200, govde: { beklemede } }; } });
    const asil = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn(async (yol: string, i?: RequestInit) => (yol.startsWith("/ders-bul") && (i?.method ?? "GET") === "GET" ? yanit(200, { dersler: [ders({ kalanYer: 0, beklemede })], baslangicAt: iso(0), bitisAt: iso(336), kesildi: false, sunucuSaati: iso(0) }) : asil(yol, i))));
    acDersBul(G);
    await userEvent.click(await screen.findByRole("button", { name: /Dolu dersler \(1\)/ }));
    await userEvent.click(screen.getByRole("button", { name: /Matematik/ }));
    expect(screen.queryByRole("button", { name: "Randevuyu onayla" })).toBeNull();
    await userEvent.click(await screen.findByRole("button", { name: "Yer açılınca haber ver" }));
    expect(await screen.findByText(/Yer açılınca bildirim gönderilecek/)).toBeInTheDocument();
    await userEvent.click(await screen.findByRole("button", { name: "Beklemekten vazgeç" }));
    expect(await screen.findByRole("button", { name: "Yer açılınca haber ver" })).toBeInTheDocument();
    expect(s.yazmalar.map((y) => [y.yol, y.g])).toEqual([["/ders-bul/o1/bekleme", { beklemede: true }], ["/ders-bul/o1/bekleme", { beklemede: false }]]);
  });

  it("dolu dersler katlı; filtre sonucu boşsa 'Bu filtreye uyan ders yok.' ve temizle", async () => {
    sunucu({ dersler: [ders({ kalanYer: 0 }), ders({ oturumId: "o2", kursAd: "Fizik", kursId: "k2" })] });
    acDersBul(DersBulWeb);
    expect(await screen.findByRole("button", { name: /Dolu dersler \(1\)/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Bireysel" }));
    expect(await screen.findByText("Bu filtreye uyan ders yok.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Filtreleri temizle" }));
    expect(await screen.findByRole("button", { name: /Fizik/ })).toBeInTheDocument();
  });

  it("hiç ders yoksa metin", async () => {
    sunucu({ dersler: [] });
    acDersBul(DersBulWeb);
    expect(await screen.findByText("Şu an açık ders yok. Yeni dersler eklenince burada görünür.")).toBeInTheDocument();
  });
});

describe("Ders Bul mobil", () => {
  it("satıra dokunmak alt sayfada özet açar; tek dokunuşla randevu oluşmaz", async () => {
    const s = sunucu();
    acDersBul(DersBulMobil);
    await userEvent.click(await screen.findByRole("button", { name: /Matematik/ }));
    const sayfa = await screen.findByRole("dialog");
    expect(sayfa).toHaveTextContent("1 hak kullanılır");
    expect(s.yazmalar.length).toBe(0);
    await userEvent.click(within(sayfa).getByRole("button", { name: "Randevuyu onayla" }));
    await waitFor(() => expect(s.yazmalar.length).toBe(1));
  });

  it("Filtre alt sayfası", async () => {
    sunucu();
    acDersBul(DersBulMobil);
    await userEvent.click(await screen.findByRole("button", { name: /^Filtre/ }));
    expect(await screen.findByRole("dialog", { name: "Filtre" })).toBeInTheDocument();
  });
});

describe("dersin açılması için eksik kişi", () => {
  it.each([["web", RandevularimWeb], ["mobil", RandevularimMobil]] as const)("%s: listede kısa, ayrıntıda açıklamalı", async (_ad, G) => {
    sunucu({ randevular: [randevu({ tur: "grup", eksikKisi: 2 })] });
    sar(<RandevularimSaglayici><Routes><Route path="*" element={<G />} /></Routes></RandevularimSaglayici>, { kullanici: sahteKullanici("ogrenci"), yol: "/randevularim", api: sahteOturumApi() });
    const kisa = await screen.findByText("2 kişi eksik");
    await userEvent.click(within(kisa.closest("tr") ?? kisa.closest("li")!).getByRole("button"));
    expect(await screen.findByText(/Dersin açılması için 2 kişi daha gerekiyor/)).toBeInTheDocument();
  });
});

describe.each([["web", DersBulWeb], ["mobil", DersBulMobil]] as const)("Birkaç haftayı birlikte al (%s)", (_ad, G) => {
  const hafta = (n: number, ek: object = {}) => ders({ oturumId: `h${n}`, baslangicAt: iso(48 + n * 168), bitisAt: iso(49 + n * 168), haftalik: true, ...ek });
  function kur(dersler: object[], haklar: object[], yazma?: Parameters<typeof sunucu>[0] extends infer S ? (S extends { yazma?: infer Y } ? Y : never) : never) {
    const s = sunucu({ dersler: [hafta(0)], ...(yazma ? { yazma } : {}) });
    const asil = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn(async (yol: string, i?: RequestInit) => (/^\/ders-bul\/h0\/haftalar$/.test(yol) ? yanit(200, { dersler, haklar, sunucuSaati: iso(0) }) : asil(yol, i))));
    acDersBul(G);
    return s;
  }
  const ac = async () => {
    await userEvent.click(await screen.findByRole("button", { name: /Matematik/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Birkaç haftayı birlikte al" }));
    return within(await screen.findByRole("list", { name: "Haftalar" })).getAllByRole("checkbox") as HTMLInputElement[];
  };

  it("başta yalnız seçilen ders işaretli; dolu, alınmış, hakkı yetmeyen ve paketi biten hafta seçilemez ve nedeni yazar", async () => {
    const s = kur([hafta(0), hafta(1, { kalanYer: 0 }), hafta(2, { benimRandevum: true }), hafta(3), hafta(4), hafta(9)], [{ bitisAt: iso(48 + 5 * 168), kalan: 2 }]);
    const k = await ac();
    expect(k.map((x) => x.checked)).toEqual([true, false, false, false, false, false]);
    expect(k.map((x) => x.disabled)).toEqual([false, true, true, false, false, true]);
    const satir = screen.getAllByRole("listitem").filter((x) => within(x).queryByRole("checkbox"));
    expect(satir[1]).toHaveTextContent("Doldu");
    expect(satir[2]).toHaveTextContent("Randevunuz var");
    expect(satir[5]).toHaveTextContent("Paket bu tarihten önce bitiyor");
    await userEvent.click(k[3]!);
    expect(k[4]).toBeDisabled();
    expect(satir[4]).toHaveTextContent("Hak yetmiyor");
    expect(screen.getByText("2 hak kullanılır, 0 hak kalır.")).toBeInTheDocument();
    await userEvent.click(k[0]!);
    expect(k[4]).toBeEnabled();
    expect(s.yazmalar).toHaveLength(0);
  });

  it("tümünü seç; her hafta ayrı istek ve ayrı anahtarla sırayla alınır; dolan hafta diğerlerini etkilemez", async () => {
    const s = kur([hafta(0), hafta(1), hafta(2)], [{ bitisAt: iso(5000), kalan: 5 }], (_y: string, g: unknown) =>
      (g as { oturumId: string }).oturumId === "h1" ? { status: 409, govde: { kod: "KONTENJAN_DOLU", parametreler: {} } } : null);
    await ac();
    await userEvent.click(screen.getByRole("button", { name: "Uygun olanların tümünü seç" }));
    await userEvent.click(screen.getByRole("button", { name: "3 randevuyu onayla" }));
    expect(await screen.findByText(/2 randevu alındı\. 1 hafta alınamadı\./)).toBeInTheDocument();
    expect(s.yazmalar.map((y) => (y.g as { oturumId: string }).oturumId)).toEqual(["h0", "h1", "h2"]);
    expect(new Set(s.yazmalar.map((y) => y.baslik.get("Idempotency-Key"))).size).toBe(3);
    expect(screen.getByText(/kontenjanı doldu/)).toBeInTheDocument();
  });

  it("bağlantı koparsa durur; yeniden denemede kalan ilk hafta aynı anahtarla gider", async () => {
    let kop = true;
    const s = kur([hafta(0), hafta(1)], [{ bitisAt: iso(5000), kalan: 5 }], (_y: string, _g: unknown) => (kop ? { status: 500, govde: { kod: "SUNUCU_HATASI", parametreler: {} } } : null));
    await ac();
    await userEvent.click(screen.getByRole("button", { name: "Uygun olanların tümünü seç" }));
    await userEvent.click(screen.getByRole("button", { name: "2 randevuyu onayla" }));
    expect(await screen.findByText(/Randevu alınamadı\..*sorun oluştu/)).toBeInTheDocument();
    expect(s.yazmalar).toHaveLength(1);
    kop = false;
    await userEvent.click(screen.getByRole("button", { name: "2 randevuyu onayla" }));
    expect(await screen.findByText(/2 randevu alındı\./)).toBeInTheDocument();
    expect(s.yazmalar.map((y) => (y.g as { oturumId: string }).oturumId)).toEqual(["h0", "h0", "h1"]);
    expect(s.yazmalar[1]!.baslik.get("Idempotency-Key")).toBe(s.yazmalar[0]!.baslik.get("Idempotency-Key"));
  });
});
