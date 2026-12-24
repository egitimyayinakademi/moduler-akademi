import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { onbellekTemizle } from "../../shared/sorgu";
import { sahteKullanici, sahteOturumApi, sar } from "../../test/yardimci";
import { GenelSaglayici } from "../genel/hooks";
import { GenelMobil } from "../genel/mobile/GenelMobil";
import { GenelWeb } from "../genel/web/GenelWeb";
import { TakvimSaglayici } from "./hooks";
import { TakvimMobil } from "./mobile/TakvimMobil";
import { ayGunleri, ayKaydir, gelecekMi, haftaGunleri, saatBul, sutunYerlesimi } from "./model";
import { TakvimWeb } from "./web/TakvimWeb";

const yanit = (status: number, govde?: unknown) => new Response(govde === undefined ? null : JSON.stringify(govde), { status });
const SAAT = 3_600_000;
const iso = (s: number) => new Date(Date.now() + s * SAAT).toISOString();
// Türkiye gününün öğlesi: gün sınırı kaymasın.
const bugunOglen = () => { const g = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Istanbul" }).format(new Date()); return Date.parse(`${g}T10:00:00+03:00`); };
const at = (dk: number, sure = 60) => ({ baslangicAt: new Date(bugunOglen() + dk * 60_000).toISOString(), bitisAt: new Date(bugunOglen() + (dk + sure) * 60_000).toISOString() });

const oturum = (id: string, ek: Record<string, unknown> = {}) => ({
  id, kursId: "k1", kursAd: `Ders ${id}`, bransId: "b1", ogretmenId: "t1", ogretmenAd: "Mert Aydın", seriId: null, seriSira: null, seridenAyrildi: false,
  ...at(0), sureDk: 60, tur: "grup", min: 2, max: 5, rezervasyonKapanisAt: iso(-1), durum: "yayinda", planDegistiAt: null, linkModu: "ogretmen_sabit", baglantiVar: true, surum: 1, randevuSayisi: 3, ...ek,
});

const kurs = (id: string, ad: string, bransId: string) => ({ id, bransId, ad, varsayilanTur: "grup", varsayilanSureDk: 60, varsayilanMin: 2, varsayilanMax: 6, aktif: true, surum: 1 });
const ogretmen = (id: string, adSoyad: string, bransId: string) => ({ id, kullaniciId: `u${id}`, adSoyad, durum: "aktif", hesapDurumu: "aktif", branslar: [{ id: bransId, ad: bransId === "b1" ? "Fizik" : "Kimya" }], baglantiVar: true, surum: 1 });
const kadro: unknown[] = [];
function sunucu(o: { oturumlar?: unknown[]; isler?: unknown[]; hesaplar?: unknown[] } = {}) {
  kadro.splice(0, kadro.length, ogretmen("t1", "Mert Aydın", "b1"), ogretmen("t2", "Selin Demir", "b2"));
  const yazmalar: Array<{ yol: string; g: Record<string, unknown> }> = [];
  vi.stubGlobal("fetch", vi.fn(async (yol: string, secenek: RequestInit = {}) => {
    if ((secenek.method ?? "GET") !== "GET") {
      const g = JSON.parse(String(secenek.body ?? "{}")) as Record<string, unknown>;
      yazmalar.push({ yol, g });
      if (yol === "/ogretmenler") {
        const yeni = ogretmen("t9", String(g.adSoyad), "b1");
        kadro.push(yeni);
        return yanit(201, { ogretmen: yeni, davetBelirteci: "tek-sefer" });
      }
      if (yol.endsWith("/yayinla")) return yanit(200, { oturum: oturum("a") });
      return yanit(200, { tarihler: [], sureDk: 60, oturum: {} });
    }
    if (yol.startsWith("/branslar")) return yanit(200, { branslar: [{ id: "b1", ad: "Fizik", aktif: true, surum: 1 }, { id: "b2", ad: "Kimya", aktif: true, surum: 1 }] });
    if (yol.startsWith("/kurslar")) return yanit(200, { kurslar: [kurs("k1", "Fizik 9", "b1"), kurs("k2", "Kimya 10", "b2")] });
    if (yol.startsWith("/ogretmenler")) return yanit(200, { ogretmenler: [...kadro] });
    if (yol.startsWith("/ders-oturumlari")) return yanit(200, { oturumlar: o.oturumlar ?? [oturum("a")], baslangicAt: iso(-24), bitisAt: iso(24), kesildi: false });
    if (yol.startsWith("/randevular")) return yanit(200, { randevular: [{ id: "r1", oturumId: "a", ogrenciAd: "Deniz Kaya", yasSinifi: "yas_13_17", durum: "onaylandi", katilim: null, iptalEdilebilir: true, kursAd: "x", ogretmenAd: "y", baslangicAt: iso(1), bitisAt: iso(2), sureDk: 60, tur: "grup", iptalSonuAt: iso(0), telafi: null, olusmaAt: iso(-1), planItirazEdilebilir: false, ogrenciId: "s1" }], sunucuSaati: iso(0) });
    if (yol.startsWith("/is-listesi")) return yanit(200, { kalemler: o.isler ?? [], kesildi: false, sunucuSaati: iso(0) });
    if (yol.startsWith("/ogrenciler/is-kalemleri")) return yanit(200, { kalemler: o.hesaplar ?? [] });
    return yanit(404, { kod: "BULUNAMADI", parametreler: {} });
  }));
  return yazmalar;
}
const IZ = ["takvim.goruntule", "randevu.goruntule", "ogrenci.duzenle"];
const PLAN = [...IZ, "takvim.duzenle", "ogretmen.goruntule", "ogretmen.duzenle"];
const acT = (G: () => React.JSX.Element, izinler = IZ) => sar(<TakvimSaglayici><Routes><Route path="/takvim" element={<G />} /></Routes></TakvimSaglayici>, { kullanici: sahteKullanici("yonetici", { id: "b", izinler }), yol: "/takvim", api: sahteOturumApi() });
const acG = (G: () => React.JSX.Element) => sar(<GenelSaglayici><Routes><Route path="/genel" element={<G />} /></Routes></GenelSaglayici>, { kullanici: sahteKullanici("yonetici", { id: "b", izinler: IZ }), yol: "/genel", api: sahteOturumApi() });
afterEach(() => { vi.unstubAllGlobals(); onbellekTemizle(); });

describe("Takvim model", () => {
  const o = (id: string, ogretmen: string, dk: number, sure = 60) => oturum(id, { ogretmenId: ogretmen, ...at(dk, sure) }) as never;
  it("süre kadar uzayan blok, 08:00 üstü kırpma; kesişenler yan yana şeritte", () => {
    const y = sutunYerlesimi([o("a", "t1", 0, 120), o("b", "t2", 30, 60), o("c", "t3", 300, 60)]);
    expect(y[0]!.yukseklik).toBeCloseTo(96); // 2 saat * 48
    expect(y[0]!.seritSayisi).toBe(2);
    expect(y[1]!.serit).toBe(1);
    expect(y[2]!.seritSayisi).toBe(1);
  });
  it("aynı öğretmenin kesişen blokları çakışma; farklı öğretmeninki değil", () => {
    const y = sutunYerlesimi([o("a", "t1", 0, 120), o("b", "t1", 60, 60), o("c", "t2", 60, 60)]);
    expect(y.find((x) => x.oturum.id === "a")!.cakisma).toBe(true);
    expect(y.find((x) => x.oturum.id === "b")!.cakisma).toBe(true);
    expect(y.find((x) => x.oturum.id === "c")!.cakisma).toBe(false);
  });
  it("hafta: Pzt-Cmt; Pazar yalnız dersi varsa", () => {
    expect(haftaGunleri("2026-11-18", [])).toEqual(["2026-11-16", "2026-11-17", "2026-11-18", "2026-11-19", "2026-11-20", "2026-11-21"]);
    expect(haftaGunleri("2026-11-18", [oturum("p", { baslangicAt: "2026-11-22T10:00:00+03:00", bitisAt: "2026-11-22T11:00:00+03:00" }) as never])).toHaveLength(7);
  });
});

describe("Takvim ay", () => {
  it("ızgara tam haftalardan oluşur, API sınırı 42 günü aşmaz; ay kaydırma yıl sınırını geçer", () => {
    for (let ay = 1; ay <= 12; ay++) {
      const g = ayGunleri(`2027-${String(ay).padStart(2, "0")}-31`);
      expect(g.length % 7).toBe(0);
      expect(g.length).toBeLessThanOrEqual(42);
      expect(g).toContain(`2027-${String(ay).padStart(2, "0")}-01`);
    }
    expect(ayGunleri("2026-02-10")[0]).toBe("2026-01-26");
    expect(ayGunleri("2026-02-10").at(-1)).toBe("2026-03-01");
    expect([ayKaydir("2026-12-31", 1), ayKaydir("2026-01-31", -1)]).toEqual(["2027-01-01", "2025-12-01"]);
  });
  it("web: günde üç ders, fazlası sayıyla; güne tıklayınca gün görünümü", async () => {
    sunucu({ oturumlar: ["a", "b", "c", "d", "e"].map((x) => oturum(x)) });
    acT(TakvimWeb);
    await userEvent.click(await screen.findByRole("button", { name: "Ay" }));
    const fazla = await screen.findByRole("button", { name: "+2 ders" });
    expect(screen.getAllByRole("button", { name: /Ders [a-e]$/ })).toHaveLength(3);
    const adresler = vi.mocked(fetch).mock.calls.map((c) => String(c[0]));
    expect(adresler.some((u) => /baslangic=.*bitis=/.test(u))).toBe(true);
    await userEvent.click(fazla);
    expect(await screen.findByRole("group", { name: "Mert Aydın" })).toBeInTheDocument();
  });
  it("mobil: gün düğmesi ders sayısını söyler, dokununca ajanda", async () => {
    sunucu();
    acT(TakvimMobil);
    await userEvent.click(await screen.findByRole("button", { name: "Ay" }));
    const ay = await screen.findByRole("group", { name: "Ay" });
    await userEvent.click(await within(ay).findByRole("button", { name: /, 1 ders$/ }));
    expect(await screen.findByRole("button", { name: /Ders a/ })).toBeInTheDocument();
  });
});

describe("Takvim web", () => {
  it("hafta ızgarası: blok, doluluk, bugün sütunu; bloğa tıkla yan panel öğrenci adı + yaş sınıfı", async () => {
    sunucu();
    acT(TakvimWeb);
    const blok = await screen.findByRole("button", { name: /Ders a/ });
    expect(blok).toHaveTextContent("3/5");
    await userEvent.click(blok);
    const panel = await screen.findByRole("complementary", { name: "Ders ayrıntısı" });
    expect(await within(panel).findByText("Deniz Kaya")).toBeInTheDocument();
    expect(panel).toHaveTextContent("13-17 yaş");
    expect(panel.textContent).not.toMatch(/@|\+90|doğum/i);
  });

  it("çakışma işareti; filtre sonucu boşsa metin ve temizle", async () => {
    sunucu({ oturumlar: [oturum("a", at(0, 120)), oturum("b", at(60))] });
    acT(TakvimWeb);
    expect((await screen.findAllByText(/Çakışma/)).length).toBe(2);
    await userEvent.selectOptions(screen.getByLabelText("Tür"), "bireysel");
    expect(await screen.findByText("Bu filtreye uyan ders yok.")).toBeInTheDocument();
    await userEvent.click(screen.getAllByRole("button", { name: "Filtreleri temizle" })[0]!);
    expect(await screen.findByRole("button", { name: /Ders a/ })).toBeInTheDocument();
  });

  it("boş hafta metni; Gün görünümünde öğretmen sütunu", async () => {
    sunucu({ oturumlar: [] });
    acT(TakvimWeb);
    expect(await screen.findByText("Bu hafta planlanmış ders yok.")).toBeInTheDocument();
  });

  it("Gün görünümü: her öğretmen bir sütun", async () => {
    sunucu({ oturumlar: [oturum("a"), oturum("b", { ogretmenId: "t2", ogretmenAd: "Selin Demir", ...at(120) })] });
    acT(TakvimWeb);
    await userEvent.click(await screen.findByRole("button", { name: "Gün" }));
    expect(await screen.findByRole("group", { name: "Mert Aydın" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Selin Demir" })).toBeInTheDocument();
  });
});

describe("Takvim mobil", () => {
  it("gün şeridi günde ders sayısı; gün seçince ajanda; satır alt sayfa açar", async () => {
    sunucu();
    acT(TakvimMobil);
    expect(await screen.findByRole("group", { name: "Haftanın günleri" })).toBeInTheDocument();
    await userEvent.click(await screen.findByRole("button", { name: /Ders a/ }));
    expect(await screen.findByRole("dialog", { name: "Ders ayrıntısı" })).toBeInTheDocument();
  });
});

describe("Takvimden planlama", () => {
  // Hafta sonuna bağlı kalmasın diye gelecek hafta gezilir.
  const sonrakiHafta = async () => userEvent.click(await screen.findByRole("button", { name: "Sonraki" }));

  it("dokunulan yükseklik yarım saate iner, ızgara dışına taşmaz; geçmiş saat ayrılır", () => {
    expect([saatBul(-5), saatBul(0), saatBul(48 * 6 + 30), saatBul(99_999)]).toEqual(["08:00", "08:00", "14:30", "23:30"]);
    const simdi = Date.parse("2026-12-24T12:00:00+03:00");
    expect([gelecekMi("2026-12-24", "11:30", simdi), gelecekMi("2026-12-24", "12:30", simdi)]).toEqual([false, true]);
  });

  it("web: boş takvimde boş saate tıklayınca form o gün ve saatle açılır; süzgeçteki kurs dolu gelir", async () => {
    sunucu({ oturumlar: [] });
    acT(TakvimWeb, PLAN);
    await sonrakiHafta();
    await waitFor(() => expect(within(screen.getByLabelText("Kurs")).getByText("Fizik (tüm branş)")).toBeInTheDocument());
    await userEvent.selectOptions(screen.getByLabelText("Kurs"), "k:k1");
    const sutun = screen.getAllByRole("group", { name: /^Çar / })[0]!;
    fireEvent.click(sutun.querySelector(".tk-sutun-govde")!, { clientY: 48 * 6 + 30 });
    const form = await screen.findByRole("dialog", { name: "Yeni ders" });
    expect(within(form).getByLabelText("Saat")).toHaveValue("14:30");
    expect((within(form).getByLabelText("Tarih") as HTMLInputElement).value).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    await waitFor(() => expect(within(form).getByLabelText("Kurs")).toHaveValue("k1"));
  });

  it("web: Gün'de dersi olmayan öğretmen de sütun; '+' formu o öğretmenle açar, yalnız verebileceği kurslar listelenir", async () => {
    sunucu({ oturumlar: [oturum("a")] });
    acT(TakvimWeb, PLAN);
    await userEvent.click(await screen.findByRole("button", { name: "Gün" }));
    await userEvent.click(await screen.findByRole("button", { name: "Selin Demir: ders ekle" }));
    const form = await screen.findByRole("dialog", { name: "Yeni ders" });
    await waitFor(() => expect(within(form).getByLabelText("Öğretmen")).toHaveValue("t2"));
    const kurslar = within(form).getByLabelText("Kurs");
    expect(within(kurslar).getByText("Kimya 10")).toBeInTheDocument();
    expect(within(kurslar).queryByText("Fizik 9")).toBeNull();
  });

  it("web: branş süzgeci dersleri ve boş öğretmenleri birlikte süzer", async () => {
    sunucu({ oturumlar: [oturum("a"), oturum("b", { kursId: "k2", bransId: "b2", ogretmenId: "t2", ogretmenAd: "Selin Demir", ...at(120) })] });
    acT(TakvimWeb, PLAN);
    await screen.findByRole("button", { name: /Ders b/ });
    await userEvent.selectOptions(screen.getByLabelText("Kurs"), "b:b1");
    expect(screen.queryByRole("button", { name: /Ders b/ })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Gün" }));
    expect(await screen.findByRole("group", { name: "Mert Aydın" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Selin Demir" })).toBeNull();
  });

  it("web: taslak ders takvimden yayınlanır", async () => {
    const y = sunucu({ oturumlar: [oturum("a", { durum: "taslak", randevuSayisi: 0 })] });
    acT(TakvimWeb, PLAN);
    await userEvent.click(await screen.findByRole("button", { name: /Ders a/ }));
    const panel = await screen.findByRole("complementary", { name: "Ders ayrıntısı" });
    await userEvent.click(within(panel).getByRole("button", { name: "Yayınla" }));
    expect(await within(panel).findByText("Ders yayınlandı.")).toBeInTheDocument();
    expect(y.map((x) => x.yol)).toEqual(["/ders-oturumlari/a/yayinla"]);
  });

  it("yalnız görme izni: ekleme ve yönetme yok", async () => {
    sunucu();
    acT(TakvimWeb);
    await userEvent.click(await screen.findByRole("button", { name: /Ders a/ }));
    expect(screen.queryByRole("button", { name: /ders ekle/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Yeni ders" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Düzenle" })).toBeNull();
    const govde = document.querySelector(".tk-sutun-govde")!;
    fireEvent.click(govde, { clientY: 500 });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it.each([["web", TakvimWeb], ["mobil", TakvimMobil]] as const)("%s: formdan yeni öğretmen eklenir; davet bağlantısı kapanınca ders formu yazılanlarla ve o öğretmenle döner", async (tur, G) => {
    const y = sunucu({ oturumlar: [] });
    acT(G, PLAN);
    const k = userEvent.setup();
    await sonrakiHafta();
    await k.click((await screen.findAllByRole("button", { name: /: ders ekle$/ }))[0]!);
    const form = await screen.findByRole("dialog", { name: "Yeni ders" });
    await within(form).findByRole("option", { name: "Fizik 9" });
    await k.selectOptions(within(form).getByLabelText("Kurs"), "k1");
    await k.click(within(form).getByRole("button", { name: "Yeni öğretmen ekle" }));
    await k.type(await screen.findByLabelText("Ad soyad"), "Ela Kurt");
    await k.type(screen.getByLabelText("E-posta"), "ela@example.com");
    await k.type(screen.getByLabelText("Telefon"), "05321112233");
    if (tur === "mobil") await k.click(screen.getByRole("button", { name: "İleri" }));
    expect(await screen.findByRole("checkbox", { name: "Fizik" })).toBeChecked();
    await k.click(screen.getByRole("button", { name: tur === "mobil" ? "Kaydet ve devam et" : "Devam et" }));
    await k.type(await screen.findByLabelText(/Gerekçe/), "Yeni kadro alımı");
    await k.click(screen.getByRole("button", { name: "Öğretmeni ekle" }));
    const davet = await screen.findByRole("dialog", { name: "Davet bağlantısı" });
    expect(screen.queryByRole("dialog", { name: "Yeni ders" })).toBeNull();
    await k.click(within(davet).getByRole("button", { name: "Kapat" }));
    const donen = await screen.findByRole("dialog", { name: "Yeni ders" });
    await waitFor(() => expect(within(donen).getByLabelText("Öğretmen")).toHaveValue("t9"));
    expect(within(donen).getByLabelText("Kurs")).toHaveValue("k1");
    expect(within(donen).queryByText(/yetkin değil/)).toBeNull();
    expect(y.find((x) => x.yol === "/ogretmenler")!.g).toMatchObject({ adSoyad: "Ela Kurt", branslar: ["b1"] });
  });

  it("mobil: Gün görünümünde şerit öbür günlerin ders sayısını da yazar", async () => {
    sunucu();
    acT(TakvimMobil);
    const serit = await screen.findByRole("group", { name: "Haftanın günleri" });
    await waitFor(() => expect(within(serit).getAllByRole("button").some((b) => /1$/.test(b.textContent ?? "") && b.getAttribute("aria-current") === "date")).toBe(true));
    await userEvent.click(within(serit).getAllByRole("button").find((b) => b.getAttribute("aria-current") !== "date")!);
    expect(await screen.findByText("Bu gün ders yok.")).toBeInTheDocument();
    expect(within(serit).getAllByRole("button").find((b) => b.getAttribute("aria-current") === "date")).toHaveTextContent(/1$/);
  });

  it("mobil: haftada boş gün de yazılır; Gün'de boş öğretmene dokununca form onunla açılır", async () => {
    sunucu({ oturumlar: [] });
    acT(TakvimMobil, PLAN);
    await sonrakiHafta();
    expect(await screen.findAllByRole("button", { name: /: ders ekle$/ })).toHaveLength(6);
    await userEvent.click(within(screen.getByRole("group", { name: "Haftanın günleri" })).getAllByRole("button")[2]!);
    expect(await screen.findByRole("button", { name: "Bu güne ders ekle" })).toBeInTheDocument();
    await userEvent.click(await screen.findByText("Dersi olmayan öğretmenler (2)"));
    await userEvent.click(screen.getByRole("button", { name: "Selin Demir: ders ekle" }));
    const form = await screen.findByRole("dialog", { name: "Yeni ders" });
    await waitFor(() => expect(within(form).getByLabelText("Öğretmen")).toHaveValue("t2"));
  });
});

describe("Genel Bakış iş listesi", () => {
  const isler = [
    { tur: "yoklama_eksik", oturumId: "d1", kursAd: "Fizik", ogretmenAd: "Mert", ...at(-300), durum: "yayinda", sayi: 2, min: null, sureGecti: true, olayAt: null },
    { tur: "min_alti", oturumId: "d2", kursAd: "Matematik", ogretmenAd: "Mert", ...at(2000), durum: "yayinda", sayi: 3, min: 5, sureGecti: null, olayAt: null },
    { tur: "yapamadi", oturumId: "d3", kursAd: "Kimya", ogretmenAd: "Ayşe Hoca", ...at(-1500), durum: "iptal", sayi: 4, min: null, sureGecti: null, olayAt: iso(-20) },
  ];
  it("web: bekleyen işler tek blokta, metin ve tek eylem; hesap kalemi; iletişim verisi yok", async () => {
    sunucu({ isler, hesaplar: [{ tur: "on_sekize_giriyor", ogrenciId: "s1", adSoyad: "Can Bal", kalanGun: 10 }] });
    acG(GenelWeb);
    const isler_ = await screen.findByRole("region", { name: "Bekleyen işler" });
    expect(await within(isler_).findByText(/Fizik/)).toHaveTextContent("Öğretmenin süresi doldu.");
    expect(isler_).toHaveTextContent("Min 5, 3 kayıt.");
    expect(isler_).toHaveTextContent("Ayşe Hoca dersi yapamadı");
    const hesap = (await within(isler_).findByText(/Can Bal/)).closest("li")!;
    expect(hesap).toHaveTextContent("Can Bal: 10 gün sonra 18 yaşına giriyor");
    expect(within(hesap).getByRole("link", { name: "Kaydı aç" })).toHaveAttribute("href", "/ogrenciler/s1");
    expect(document.body.textContent).not.toMatch(/@|\+90/);
  });

  it("boş: 'Bekleyen iş yok.'", async () => {
    sunucu();
    acG(GenelWeb);
    expect(await screen.findByText("Bekleyen iş yok.")).toBeInTheDocument();
  });

  it("mobil: satırlar, aynı türden çok kart varsa ilk 3 + Tümü (N)", async () => {
    const cok = Array.from({ length: 5 }, (_, i) => ({ tur: "min_alti", oturumId: `m${i}`, kursAd: `K${i}`, ogretmenAd: "x", ...at(2000 + i), durum: "yayinda", sayi: 1, min: 3, sureGecti: null, olayAt: null }));
    sunucu({ isler: cok });
    acG(GenelMobil);
    const bolum = await screen.findByRole("region", { name: "Bekleyen işler" });
    await waitFor(() => expect(within(bolum).getAllByRole("link")).toHaveLength(3));
    await userEvent.click(within(bolum).getByRole("button", { name: "Min altı: tümü (5)" }));
    expect(within(bolum).getAllByRole("link")).toHaveLength(5);
  });
});

describe("adresteki ders", () => {
  it.each([["web", TakvimWeb], ["mobil", TakvimMobil]] as const)("%s: /takvim?gun&ders o günü ve dersi açar; bozuk gün bugüne düşer", async (_ad, G) => {
    sunucu({ oturumlar: [oturum("a", { baslangicAt: "2026-11-10T10:00:00+03:00", bitisAt: "2026-11-10T11:00:00+03:00" })] });
    const git = (yol: string) => sar(<TakvimSaglayici><Routes><Route path="/takvim" element={<G />} /></Routes></TakvimSaglayici>, { kullanici: sahteKullanici("yonetici", { id: "b", izinler: IZ }), yol });
    const e = git("/takvim?gun=2026-11-10&ders=a");
    expect(await screen.findByText("Deniz Kaya")).toBeInTheDocument();
    expect(vi.mocked(fetch).mock.calls.some((c) => String(c[0]).includes("hafta=2026-11-09"))).toBe(true);
    e.unmount(); onbellekTemizle(); vi.mocked(fetch).mockClear();
    git("/takvim?gun=2026-99-99");
    await waitFor(() => expect(vi.mocked(fetch).mock.calls.some((c) => String(c[0]).startsWith("/ders-oturumlari"))).toBe(true));
    expect(vi.mocked(fetch).mock.calls.some((c) => String(c[0]).includes("99"))).toBe(false);
  });
});
