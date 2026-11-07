import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { onbellekTemizle } from "../../shared/sorgu";
import { yazmaHataMetni } from "../../shared/yazmaHatasi";
import { ApiHata } from "../../shared/hata";
import { sahteKullanici, sar } from "../../test/yardimci";
import { KursSaglayici } from "./hooks";
import { KurslarMobil } from "./mobile/KurslarMobil";
import { atamaPlani, bransAltMetni, bransOzetleri, kursGovdesi, kursOzeti, kursuDenetle, BOS_KURS } from "./model";
import { KurslarWeb } from "./web/KurslarWeb";

const MAT = "11111111-1111-4111-8111-111111111111";
const FIZ = "22222222-2222-4222-8222-222222222222";
const yanit = (status: number, govde?: unknown) => new Response(govde === undefined ? null : JSON.stringify(govde), { status });

function sahteSunucu(yazma: (yontem: string, yol: string, g: Record<string, unknown>, sira: number) => { status: number; govde?: unknown } | null = () => null) {
  const branslar = [{ id: MAT, ad: "Matematik", aktif: true, surum: 2 }, { id: FIZ, ad: "Fizik", aktif: true, surum: 1 }];
  const kurslar = [{ id: "c1", bransId: MAT, ad: "TYT Matematik", varsayilanTur: "grup", varsayilanSureDk: 60, varsayilanMin: 3, varsayilanMax: 8, aktif: true, surum: 1 }];
  const ogretmenler = [
    { id: "o1", kullaniciId: "u1", adSoyad: "Ayşe Hoca", durum: "aktif", hesapDurumu: "aktif", branslar: [{ id: MAT, ad: "Matematik" }], baglantiVar: false, surum: 4 },
    { id: "o2", kullaniciId: "u2", adSoyad: "Mert Hoca", durum: "aktif", hesapDurumu: "aktif", branslar: [{ id: FIZ, ad: "Fizik" }, { id: MAT, ad: "Matematik" }], baglantiVar: false, surum: 2 },
  ];
  const yazmalar: Array<{ yontem: string; yol: string; g: Record<string, unknown> }> = [];
  const f = vi.fn(async (yol: string, s: RequestInit = {}) => {
    const yontem = s.method ?? "GET";
    if (yontem === "GET") {
      if (yol === "/branslar") return yanit(200, { branslar });
      if (yol === "/kurslar") return yanit(200, { kurslar });
      if (yol === "/ogretmenler") return yanit(200, { ogretmenler });
      return yanit(404, { kod: "BULUNAMADI", parametreler: {} });
    }
    const g = JSON.parse(String(s.body)) as Record<string, unknown>;
    yazmalar.push({ yontem, yol, g });
    const ozel = yazma(yontem, yol, g, yazmalar.length);
    if (ozel) return yanit(ozel.status, ozel.govde);
    if (yol === "/branslar") branslar.push({ id: "33333333-3333-4333-8333-333333333333", ad: String(g.ad), aktif: true, surum: 1 });
    if (yol === "/kurslar") kurslar.push({ id: "c9", bransId: String(g.bransId), ad: String(g.ad), varsayilanTur: String(g.varsayilanTur), varsayilanSureDk: Number(g.varsayilanSureDk), varsayilanMin: Number(g.varsayilanMin), varsayilanMax: Number(g.varsayilanMax), aktif: true, surum: 1 });
    if (yol.endsWith("/pasiflestir") && yol.startsWith("/kurslar/")) kurslar[0]!.aktif = false;
    return yanit(200, {});
  });
  vi.stubGlobal("fetch", f);
  return { yazmalar };
}

const yetkili = sahteKullanici("yonetici", { izinler: ["kurs.duzenle", "takvim.goruntule", "ogretmen.goruntule", "ogretmen.duzenle"] });

function agac(Gorunum: () => React.JSX.Element) {
  return (
    <KursSaglayici>
      <Routes>
        <Route path="/kurslar" element={<Gorunum />} />
        <Route path="/kurslar/:bransId" element={<Gorunum />} />
      </Routes>
    </KursSaglayici>
  );
}

const ac = (G: () => React.JSX.Element, yol = "/kurslar") => sar(agac(G), { kullanici: yetkili, yol });

afterEach(() => {
  vi.unstubAllGlobals();
  onbellekTemizle();
});

describe("kurs modeli", () => {
  it("kontenjan: sunucudaki CHECK ile aynı; bireysel 1/1 gider", () => {
    expect(kursuDenetle({ ...BOS_KURS, ad: "A" }).ad).toBeDefined();
    expect(kursuDenetle({ ...BOS_KURS, ad: "TYT", min: "5", max: "3" }).max).toContain("küçük olamaz");
    expect(kursuDenetle({ ...BOS_KURS, ad: "TYT", min: "0" }).min).toBeDefined();
    expect(kursuDenetle({ ...BOS_KURS, ad: "TYT", max: "201" }).max).toBeDefined();
    expect(kursuDenetle({ ...BOS_KURS, ad: "TYT", min: "abc", max: "x" }).min).toBeDefined();
    expect(kursuDenetle({ ...BOS_KURS, ad: "TYT" })).toEqual({});
    expect(kursuDenetle({ ...BOS_KURS, ad: "TYT", tur: "bireysel", min: "x" })).toEqual({});
    expect(kursGovdesi({ ...BOS_KURS, ad: " TYT ", tur: "bireysel", min: "5", max: "9" })).toEqual({ ad: "TYT", varsayilanTur: "bireysel", varsayilanSureDk: 60, varsayilanMin: 1, varsayilanMax: 1 });
  });

  it("özet: aktif önce, sayılar yalnız aktif", () => {
    const k = (id: string, aktif: boolean) => ({ id, bransId: "b", ad: id, varsayilanTur: "grup" as const, varsayilanSureDk: 60, varsayilanMin: 1, varsayilanMax: 2, aktif, surum: 1 });
    const o = (id: string, durum: string) => ({ id, adSoyad: id, durum, branslar: [{ id: "b", ad: "B" }], surum: 1 });
    const [ilk, ikinci] = bransOzetleri([{ id: "p", ad: "P", aktif: false, surum: 1 }, { id: "b", ad: "B", aktif: true, surum: 1 }], [k("x", false), k("y", true)], [o("t", "aktif"), o("u", "pasif")]);
    expect(ilk!.brans.id).toBe("b");
    expect(ikinci!.brans.id).toBe("p");
    expect(bransAltMetni(ilk!)).toBe("1 kurs · 1 öğretmen");
    expect(ilk!.kurslar[0]!.id).toBe("y");
    expect(kursOzeti(k("x", true))).toBe("Grup · 60 dk · 1-2 kişi");
  });

  it("atama: değişmeyene istek yok; tek branşı alınan öğretmen engeli", () => {
    const a = { id: "a", adSoyad: "A K", durum: "aktif", surum: 3, branslar: [{ id: "b", ad: "B" }] };
    const c = { id: "c", adSoyad: "C K", durum: "aktif", surum: 1, branslar: [{ id: "x", ad: "X" }, { id: "b", ad: "B" }] };
    const d = { id: "d", adSoyad: "D K", durum: "aktif", surum: 1, branslar: [{ id: "x", ad: "X" }] };
    expect(atamaPlani("b", ["a", "c"], [a, c, d]).degisen).toEqual([]);
    expect(atamaPlani("b", ["a", "c", "d"], [a, c, d]).degisen).toEqual([{ ogretmen: d, branslar: ["x", "b"] }]);
    expect(atamaPlani("b", ["a"], [a, c, d]).degisen).toEqual([{ ogretmen: c, branslar: ["x"] }]);
    expect(atamaPlani("b", ["c"], [a, c, d]).engel).toContain("A K");
  });

  it("kural ve çakışma metinleri: sunucu kodu görünmez", () => {
    expect(yazmaHataMetni(new ApiHata("DOGRULAMA_HATASI", { kural: "BRANS_AKTIF_KURS_VAR", kursSayisi: 2 }))).toBe("Bu branşta 2 aktif kurs var. Önce kursları pasifleştirin.");
    expect(yazmaHataMetni(new ApiHata("CAKISMA", { guncelSurum: 3 }))).toBe("Bu kayıt az önce değişti. Yenileyip tekrar deneyin.");
    expect(yazmaHataMetni(new ApiHata("CAKISMA", { alan: "telefon" }))).toContain("telefon başka");
    expect(yazmaHataMetni(new ApiHata("YETKISIZ", { kural: "PERSONEL_HEDEFI" }))).toContain("Süper yönetici");
    expect(yazmaHataMetni(new ApiHata("YETKISIZ", { kural: "GIZLI_KOD" }))).not.toContain("GIZLI");
  });
});

describe("Kurslar web", { timeout: 30_000 }, () => {
  it("iki sütun, ilk branş seçili; kurs ekleme yan panelde; gövde sözleşmeye uygun", async () => {
    const s = sahteSunucu();
    const k = userEvent.setup();
    ac(KurslarWeb);
    const icerik = await screen.findByRole("region", { name: "Matematik" });
    expect(within(icerik).getByText("Grup · 60 dk · 3-8 kişi")).toBeInTheDocument();
    expect(within(icerik).getByText("Ayşe Hoca")).toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Branşlar" })).toBeInTheDocument();

    await k.click(screen.getByRole("button", { name: "Kurs ekle" }));
    const panel = screen.getByRole("complementary", { name: "Kurs ve branş formu" });
    await k.click(within(panel).getByRole("button", { name: "Kaydet" }));
    expect(within(panel).getByText("En az 2 karakter yazın.")).toBeInTheDocument();
    await k.type(within(panel).getByLabelText("Kurs adı"), "AYT Matematik");
    await k.click(within(panel).getByRole("button", { name: "90 dk" }));
    await k.click(within(panel).getByRole("button", { name: "Bireysel" }));
    expect(within(panel).queryByLabelText("En az kişi")).toBeNull();
    await k.click(within(panel).getByRole("button", { name: "Kaydet" }));

    await waitFor(() => expect(s.yazmalar).toHaveLength(1));
    expect(s.yazmalar[0]).toEqual({ yontem: "POST", yol: "/kurslar", g: { ad: "AYT Matematik", varsayilanTur: "bireysel", varsayilanSureDk: 90, varsayilanMin: 1, varsayilanMax: 1, bransId: MAT } });
    await waitFor(() => expect(within(screen.getByRole("region", { name: "Matematik" })).getByText("AYT Matematik")).toBeInTheDocument());
    expect(screen.getByRole("status")).toHaveTextContent("AYT Matematik eklendi.");
    expect(screen.queryByRole("complementary")).toBeNull();
  });

  it("aynı ad: alan altında kalır, form açık; sürüm çakışması genel metin", async () => {
    sahteSunucu((_y, yol) => (yol === "/branslar" ? { status: 409, govde: { kod: "CAKISMA", parametreler: { alan: "ad" } } } : { status: 409, govde: { kod: "CAKISMA", parametreler: { guncelSurum: 9 } } }));
    const k = userEvent.setup();
    ac(KurslarWeb);
    await k.click(await screen.findByRole("button", { name: "Branş ekle" }));
    const panel = screen.getByRole("complementary", { name: "Kurs ve branş formu" });
    await k.type(within(panel).getByLabelText("Branş adı"), "Matematik");
    await k.click(within(panel).getByRole("button", { name: "Kaydet" }));
    expect(await within(panel).findByText("Bu ad zaten kullanılıyor. Başka bir ad yazın.")).toBeInTheDocument();
    await k.click(within(panel).getByRole("button", { name: "Vazgeç" }));
    await k.click(screen.getByRole("button", { name: "Adı değiştir" }));
    const panel2 = screen.getByRole("complementary", { name: "Kurs ve branş formu" });
    await k.click(within(panel2).getByRole("button", { name: "Kaydet" }));
    expect(await within(panel2).findByRole("alert")).toHaveTextContent("Bu kayıt az önce değişti");
  });

  it("pasifleştirme: gerekçe zorunlu, aktif kurs kuralı metne çevrilir", async () => {
    const s = sahteSunucu((_y, yol) => (yol.startsWith("/branslar/") ? { status: 400, govde: { kod: "DOGRULAMA_HATASI", parametreler: { kural: "BRANS_AKTIF_KURS_VAR", kursSayisi: 1 } } } : null));
    const k = userEvent.setup();
    ac(KurslarWeb);
    await k.click(await screen.findByRole("button", { name: "Pasifleştir" }));
    const onay = screen.getByRole("dialog", { name: "Branşı pasifleştir" });
    await k.click(within(onay).getByRole("button", { name: "Pasifleştir" }));
    expect(within(onay).getByText(/Gerekçeyi en az 3/)).toBeInTheDocument();
    expect(s.yazmalar).toHaveLength(0);
    await k.type(within(onay).getByLabelText("Gerekçe"), "Kapanıyor");
    await k.click(within(onay).getByRole("button", { name: "Pasifleştir" }));
    expect(await within(onay).findByRole("alert")).toHaveTextContent("Bu branşta 1 aktif kurs var");
    expect(s.yazmalar[0]).toEqual({ yontem: "POST", yol: `/branslar/${MAT}/pasiflestir`, g: { gerekce: "Kapanıyor" } });
  });

  it("öğretmen ata: sürümle, yalnız değişene; tek branşı alınamaz", async () => {
    const s = sahteSunucu();
    const k = userEvent.setup();
    ac(KurslarWeb, `/kurslar/${FIZ}`);
    await k.click(await screen.findByRole("button", { name: "Öğretmen ata" }));
    const panel = screen.getByRole("complementary", { name: "Kurs ve branş formu" });
    await k.click(within(panel).getByRole("checkbox", { name: /Ayşe Hoca/ }));
    await k.click(within(panel).getByRole("button", { name: "Kaydet" }));
    await waitFor(() => expect(s.yazmalar).toHaveLength(1));
    expect(s.yazmalar[0]).toEqual({ yontem: "PUT", yol: "/ogretmenler/o1/branslar", g: { branslar: [MAT, FIZ], surum: 4 } });
  });

  it("hata ve yeniden deneme: veri yoksa Tekrar dene", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("ağ"); }));
    ac(KurslarWeb);
    expect(await screen.findByText("Sunucuya ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin.")).toBeInTheDocument();
    sahteSunucu();
    await userEvent.click(screen.getByRole("button", { name: "Tekrar dene" }));
    expect(await screen.findByRole("region", { name: "Matematik" })).toBeInTheDocument();
  });
});

describe("Kurslar mobil", { timeout: 30_000 }, () => {
  it("branş listesi -> ayrı sayfa; tablo ve yan panel yok; Fab bağlama göre", async () => {
    const s = sahteSunucu();
    const k = userEvent.setup();
    ac(KurslarMobil);
    const satir = await screen.findByRole("link", { name: /Matematik.*1 kurs · 2 öğretmen/ });
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(screen.getByRole("button", { name: /Branş ekle/ })).toBeInTheDocument();
    await k.click(satir);

    expect(await screen.findByRole("heading", { name: "Matematik", level: 1 })).toBeInTheDocument();
    await k.click(screen.getByRole("button", { name: /Kurs ekle/ }));
    const sayfa = screen.getByRole("dialog", { name: "Kurs ekle" });
    expect(screen.queryByRole("button", { name: /Kurs ekle/ })).toBeNull(); // Fab katmanın ardında durmaz
    await k.type(within(sayfa).getByLabelText("Kurs adı"), "Geometri");
    await k.click(within(sayfa).getByRole("button", { name: "Kaydet" }));
    await waitFor(() => expect(s.yazmalar[0]?.g).toMatchObject({ ad: "Geometri", bransId: MAT }));
    expect(await screen.findByRole("button", { name: /Geometri/ })).toBeInTheDocument();
  });

  it("kurs satırı alt sayfada düzenlenir, oradan pasifleştirilir", async () => {
    const s = sahteSunucu();
    const k = userEvent.setup();
    ac(KurslarMobil, `/kurslar/${MAT}`);
    await k.click(await screen.findByRole("button", { name: /TYT Matematik/ }));
    await k.click(within(screen.getByRole("dialog", { name: "Kursu düzenle" })).getByRole("button", { name: "Kursu pasifleştir" }));
    const onay = screen.getByRole("dialog", { name: "Kursu pasifleştir" });
    await k.type(within(onay).getByLabelText("Gerekçe"), "Talep yok");
    await k.click(within(onay).getByRole("button", { name: "Pasifleştir" }));
    await waitFor(() => expect(s.yazmalar[0]?.yol).toBe("/kurslar/c1/pasiflestir"));
    expect(await screen.findByRole("status")).toHaveTextContent("TYT Matematik pasifleştirildi.");
  });

  it("olmayan branş adresi: uyarı ve dönüş", async () => {
    sahteSunucu();
    ac(KurslarMobil, "/kurslar/yok");
    expect(await screen.findByRole("alert")).toHaveTextContent("Bu branş bulunamadı.");
    expect(screen.getByRole("link", { name: /Branşlar/ })).toHaveAttribute("href", "/kurslar");
  });
});
