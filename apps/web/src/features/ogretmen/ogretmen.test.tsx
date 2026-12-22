import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { onbellekTemizle } from "../../shared/sorgu";
import { sahteKullanici, sahteOturumApi, sar } from "../../test/yardimci";
import { OgretmenSaglayici } from "./hooks";
import { OgretmenlerMobil } from "./mobile/OgretmenlerMobil";
import { aramaSuz, bransDenetle, BOS_FORM, gorunurDurum, kisiDenetle } from "./model";
import { OgretmenlerWeb } from "./web/OgretmenlerWeb";

const MAT = "11111111-1111-4111-8111-111111111111";
const BELIRTEC = "gizli-davet-belirteci-77";
const SIFRE = "gizli-sifre-11";
const yanit = (status: number, govde?: unknown) => new Response(govde === undefined ? null : JSON.stringify(govde), { status });

const ogretmen = (ek: Record<string, unknown> = {}) => ({ id: "o1", kullaniciId: "u1", adSoyad: "Ayşe Hoca", durum: "aktif", hesapDurumu: "aktif", branslar: [{ id: MAT, ad: "Matematik" }], baglantiVar: false, surum: 4, ...ek });

function sahteSunucu(yazma: (yontem: string, yol: string, g: Record<string, unknown>, sira: number) => { status: number; govde?: unknown } | null = () => null) {
  const liste = [ogretmen(), ogretmen({ id: "o2", kullaniciId: "u2", adSoyad: "Mert Can", hesapDurumu: "davet_bekliyor", surum: 1 }), ogretmen({ id: "o3", kullaniciId: "u3", adSoyad: "Selin Ak", durum: "pasif", hesapDurumu: "pasif" })];
  const yazmalar: Array<{ yontem: string; yol: string; g: Record<string, unknown> }> = [];
  const okumalar: string[] = [];
  const f = vi.fn(async (yol: string, s: RequestInit = {}) => {
    const yontem = s.method ?? "GET";
    if (yontem === "GET") {
      okumalar.push(yol);
      if (yol === "/ogretmenler") return yanit(200, { ogretmenler: liste });
      if (yol === "/branslar") return yanit(200, { branslar: [{ id: MAT, ad: "Matematik", aktif: true, surum: 1 }, { id: "p", ad: "Eski", aktif: false, surum: 1 }] });
      if (yol.startsWith("/ogretmenler/")) return yanit(200, { ogretmen: { ...ogretmen(), eposta: "ayse@ornek.test", telefon: "+905551112233", sabitLink: null } });
      return yanit(404, { kod: "BULUNAMADI", parametreler: {} });
    }
    const g = JSON.parse(String(s.body)) as Record<string, unknown>;
    yazmalar.push({ yontem, yol, g });
    const ozel = yazma(yontem, yol, g, yazmalar.length);
    if (ozel) return yanit(ozel.status, ozel.govde);
    if (yol === "/ogretmenler") {
      liste.push(ogretmen({ id: "o9", kullaniciId: "u9", adSoyad: g.adSoyad, hesapDurumu: "davet_bekliyor", surum: 1 }));
      return yanit(201, { ogretmen: liste.at(-1), davetBelirteci: BELIRTEC });
    }
    if (yol.endsWith("/davet")) return yanit(200, { davetBelirteci: BELIRTEC });
    return yanit(200, {});
  });
  vi.stubGlobal("fetch", f);
  return { yazmalar, okumalar };
}

const yetkili = (ek: string[] = []) => sahteKullanici("yonetici", { id: "benim", izinler: ["ogretmen.goruntule", "ogretmen.duzenle", "takvim.goruntule", ...ek] });
const dogrulamaIste = (_y: string, _p: string, _g: unknown, sira: number) => (sira === 1 ? { status: 403, govde: { kod: "YENIDEN_DOGRULAMA_GEREKLI", parametreler: {} } } : null);

function ac(G: () => React.JSX.Element, secenek: { yol?: string; kullanici?: ReturnType<typeof yetkili>; yenidenDogrula?: (p: string) => Promise<void> } = {}) {
  return sar(
    <OgretmenSaglayici>
      <Routes>
        <Route path="/ogretmenler" element={<G />} />
        <Route path="/ogretmenler/:id" element={<G />} />
      </Routes>
    </OgretmenSaglayici>,
    { kullanici: secenek.kullanici ?? yetkili(), yol: secenek.yol ?? "/ogretmenler", api: sahteOturumApi({ yenidenDogrula: secenek.yenidenDogrula ?? (async () => {}) }) },
  );
}

function izYok() {
  const depo = JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }) + window.location.href + JSON.stringify(window.history.state);
  expect(depo).not.toContain(BELIRTEC);
  expect(depo).not.toContain(SIFRE);
}

afterEach(() => {
  vi.unstubAllGlobals();
  onbellekTemizle();
  localStorage.clear();
  sessionStorage.clear();
});

describe("öğretmen modeli", () => {
  it("telefon kuralı shared'dan; bağlantı yalnız Zoom ve Meet", () => {
    const f = { ...BOS_FORM, adSoyad: "Ayşe Hoca", eposta: "a@b.co", telefon: "05551112233" };
    expect(kisiDenetle(f)).toEqual({});
    expect(kisiDenetle({ ...f, telefon: "02125551122" }).telefon).toBeDefined(); // sabit hat
    expect(kisiDenetle({ ...f, adSoyad: "Ayşe" }).adSoyad).toBeDefined();
    expect(kisiDenetle({ ...f, kaynak: "mevcut", kullaniciId: "" })).toEqual({ kullaniciId: "Bir kişi seçin." });
    expect(bransDenetle({ branslar: [], sabitLink: "" }).branslar).toBeDefined();
    expect(bransDenetle({ branslar: ["x"], sabitLink: "https://kotu.example/oda" }).sabitLink).toBeDefined();
    expect(bransDenetle({ branslar: ["x"], sabitLink: "https://meet.google.com/abc" })).toEqual({});
    expect(bransDenetle({ branslar: ["x"], sabitLink: "https://us02web.zoom.us/j/1" })).toEqual({});
  });

  it("görünür durum ve Türkçe arama", () => {
    const o = ogretmen() as never;
    expect(gorunurDurum({ ...(o as object), durum: "pasif" } as never)).toBe("pasif");
    expect(gorunurDurum({ ...(o as object), hesapDurumu: "kilitli" } as never)).toBe("kilitli");
    expect(aramaSuz([ogretmen({ adSoyad: "İpek Işık" }) as never], "ipek")).toHaveLength(1);
    expect(aramaSuz([ogretmen() as never], "matem")).toHaveLength(1);
    expect(aramaSuz([ogretmen() as never], "zzz")).toHaveLength(0);
  });
});

// Uzun formlar user-event ile tek tek yazılır; 6 GB makinede 5 sn sınırı dar.
describe("Öğretmenler web", { timeout: 30_000 }, () => {
  it("tablo: iletişim listede yok, detaya bağlantı; liste açılışı ayrıntı okumaz (denetim)", async () => {
    const s = sahteSunucu();
    ac(OgretmenlerWeb);
    const tablo = await screen.findByRole("table");
    expect(within(tablo).getByRole("columnheader", { name: "Durum" })).toBeInTheDocument();
    expect(within(tablo).getByText("Davet bekliyor")).toBeInTheDocument();
    expect(within(tablo).getByRole("link", { name: "Ayşe Hoca" })).toHaveAttribute("href", "/ogretmenler/o1");
    expect(s.okumalar.some((y) => y.startsWith("/ogretmenler/"))).toBe(false);
  });

  it("ekleme: panel -> onay -> şifre -> tek seferlik bağlantı; hiçbir yerde iz yok; aynı gerekçe tekrar gider", async () => {
    const s = sahteSunucu(dogrulamaIste);
    const yenidenDogrula = vi.fn(async () => {});
    const k = userEvent.setup({ writeToClipboard: true });
    ac(OgretmenlerWeb, { yenidenDogrula });
    await k.click(await screen.findByRole("button", { name: "Öğretmen ekle" }));
    const panel = screen.getByRole("complementary", { name: "Öğretmen formu" });
    expect(within(panel).queryByRole("checkbox", { name: /Eski/ })).toBeNull();
    await k.click(within(panel).getByRole("button", { name: "Devam et" }));
    expect(within(panel).getByText("En az bir branş seçin.")).toBeInTheDocument();
    await k.type(within(panel).getByLabelText("Ad soyad"), "Yeni Hoca");
    await k.type(within(panel).getByLabelText("E-posta"), "yeni@ornek.test");
    await k.type(within(panel).getByLabelText("Telefon"), "05551234567");
    await k.click(within(panel).getByRole("checkbox", { name: /Matematik/ }));
    await k.click(within(panel).getByRole("button", { name: "Devam et" }));

    const onay = screen.getByRole("dialog", { name: "Öğretmeni ekle" });
    await k.type(within(onay).getByLabelText("Gerekçe"), "Yeni başladı");
    await k.click(within(onay).getByRole("button", { name: "Öğretmeni ekle" }));
    const guvenlik = await screen.findByRole("dialog", { name: "Güvenlik onayı" });
    await k.type(within(guvenlik).getByLabelText("Şifre"), SIFRE);
    await k.click(within(guvenlik).getByRole("button", { name: "Onayla ve devam et" }));

    const davet = await screen.findByRole("dialog", { name: "Davet bağlantısı" });
    expect(davet).toHaveTextContent(`/davet#${BELIRTEC}`);
    expect(yenidenDogrula).toHaveBeenCalledWith(SIFRE);
    expect(s.yazmalar).toHaveLength(2);
    expect(s.yazmalar[1]!.g).toEqual({ adSoyad: "Yeni Hoca", eposta: "yeni@ornek.test", telefon: "05551234567", branslar: [MAT], sabitLink: null, gerekce: "Yeni başladı" });
    izYok();
    await k.keyboard("{Escape}");
    expect(screen.getByRole("dialog", { name: "Davet bağlantısı" })).toBeInTheDocument();
    await k.click(within(davet).getByRole("button", { name: "Kopyala" }));
    expect(await within(davet).findByText("Bağlantı kopyalandı.")).toBeInTheDocument();
    await k.click(within(davet).getByRole("button", { name: "Kapat" }));
    expect(await screen.findByRole("link", { name: "Yeni Hoca" })).toBeInTheDocument();
  });

  it("ekleme: telefon çakışması onayda kalır, metni net", async () => {
    sahteSunucu(() => ({ status: 409, govde: { kod: "CAKISMA", parametreler: { alan: "telefon" } } }));
    const k = userEvent.setup();
    ac(OgretmenlerWeb);
    await k.click(await screen.findByRole("button", { name: "Öğretmen ekle" }));
    const panel = screen.getByRole("complementary", { name: "Öğretmen formu" });
    await k.type(within(panel).getByLabelText("Ad soyad"), "Yeni Hoca");
    await k.type(within(panel).getByLabelText("E-posta"), "y@ornek.test");
    await k.type(within(panel).getByLabelText("Telefon"), "05551234567");
    await k.click(within(panel).getByRole("checkbox", { name: /Matematik/ }));
    await k.click(within(panel).getByRole("button", { name: "Devam et" }));
    const onay = screen.getByRole("dialog", { name: "Öğretmeni ekle" });
    await k.type(within(onay).getByLabelText("Gerekçe"), "Deneme");
    await k.click(within(onay).getByRole("button", { name: "Öğretmeni ekle" }));
    expect(await within(onay).findByRole("alert")).toHaveTextContent("Bu telefon başka bir hesapta kayıtlı");
  });

  it("detay: liste verisiyle açılır, okuma yalnız düğmeyle; değer gösterilir", async () => {
    const s = sahteSunucu();
    const k = userEvent.setup();
    ac(OgretmenlerWeb, { yol: "/ogretmenler/o1" });
    expect(await screen.findByRole("heading", { name: "Ayşe Hoca" })).toBeInTheDocument();
    expect(s.okumalar).not.toContain("/ogretmenler/o1");
    expect(screen.queryByText("+905551112233")).toBeNull();
    await k.click(screen.getByRole("button", { name: "İletişim bilgilerini göster" }));
    expect(await screen.findByText("+905551112233")).toBeInTheDocument();
    expect(s.okumalar.filter((y) => y === "/ogretmenler/o1")).toHaveLength(1);
  });

  it("iletişim düzeltme: mevcut değer görünmez, boş gönderilmez, başarı metni", async () => {
    const s = sahteSunucu();
    const k = userEvent.setup();
    ac(OgretmenlerWeb, { yol: "/ogretmenler/o1" });
    await k.click(await screen.findByRole("button", { name: "İletişimi düzelt" }));
    const panel = screen.getByRole("complementary", { name: "Öğretmen formu" });
    expect(within(panel).getByLabelText("Yeni telefon")).toHaveValue("");
    expect(s.okumalar).not.toContain("/ogretmenler/o1");
    await k.click(within(panel).getByRole("button", { name: "Devam et" }));
    expect(within(panel).getByText("Yeni telefon ya da yeni e-posta yazın.")).toBeInTheDocument();
    await k.type(within(panel).getByLabelText("Yeni telefon"), "05559998877");
    await k.click(within(panel).getByRole("button", { name: "Devam et" }));
    const onay = screen.getByRole("dialog", { name: "İletişimi düzelt" });
    expect(onay).toHaveTextContent("Bu hesabın açık oturumları kapanır");
    await k.type(within(onay).getByLabelText("Gerekçe"), "Numara değişti");
    await k.click(within(onay).getByRole("button", { name: "İletişimi güncelle" }));
    await waitFor(() => expect(s.yazmalar[0]).toEqual({ yontem: "PUT", yol: "/ogretmenler/o1", g: { telefon: "05559998877", surum: 4, gerekce: "Numara değişti" } }));
    expect(await screen.findByRole("status")).toHaveTextContent("İletişim güncellendi. Kişi yeniden giriş yapmalı.");
  });

  it("sürüm çakışması: akış kapanır, metin görünür, liste yenilenir", async () => {
    const s = sahteSunucu(() => ({ status: 409, govde: { kod: "CAKISMA", parametreler: { guncelSurum: 9 } } }));
    const k = userEvent.setup();
    ac(OgretmenlerWeb, { yol: "/ogretmenler/o1" });
    await k.click(await screen.findByRole("button", { name: "Pasifleştir" }));
    const onay = screen.getByRole("dialog", { name: "Öğretmeni pasifleştir" });
    await k.type(within(onay).getByLabelText("Gerekçe"), "Ayrıldı");
    const once = s.okumalar.length;
    await k.click(within(onay).getByRole("button", { name: "Pasifleştir" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Bu kayıt az önce değişti");
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(s.okumalar.length).toBeGreaterThan(once));
  });

  it("yetkisiz: ekleme ve eylemler görünmez; kendi kaydında eylem yok; davet yalnız davet bekleyende", async () => {
    sahteSunucu();
    const { unmount } = ac(OgretmenlerWeb, { kullanici: sahteKullanici("yonetici", { izinler: ["ogretmen.goruntule"] }) });
    await screen.findByRole("table");
    expect(screen.queryByRole("button", { name: "Öğretmen ekle" })).toBeNull();
    unmount();
    onbellekTemizle();
    const kendi = ac(OgretmenlerWeb, { yol: "/ogretmenler/o1", kullanici: sahteKullanici("yonetici", { id: "u1", izinler: ["ogretmen.goruntule", "ogretmen.duzenle"] }) });
    expect(await screen.findByText(/Kendi kaydınızı/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Pasifleştir" })).toBeNull();
    kendi.unmount();
    onbellekTemizle();
    const bir = ac(OgretmenlerWeb, { yol: "/ogretmenler/o1" });
    await screen.findByRole("button", { name: "Pasifleştir" });
    expect(screen.queryByRole("button", { name: "Daveti yenile" })).toBeNull();
    bir.unmount();
    onbellekTemizle();
    ac(OgretmenlerWeb, { yol: "/ogretmenler/o2" });
    expect(await screen.findByRole("button", { name: "Daveti yenile" })).toBeInTheDocument();
  });

  it.each([["web", OgretmenlerWeb], ["mobil", OgretmenlerMobil]] as const)("şifre yenileme bağlantısı %s: izinle ve yalnız etkin hesapta; personel hesabı reddi okunur", async (_ad, G) => {
    sahteSunucu(() => ({ status: 400, govde: { kod: "DOGRULAMA_HATASI", parametreler: { kural: "PERSONEL_HESABI" } } }));
    const k = userEvent.setup();
    const bekleyen = ac(G, { yol: "/ogretmenler/o2", kullanici: yetkili(["hesap.parola_baglantisi"]) });
    await screen.findByRole("button", { name: "Daveti yenile" });
    expect(screen.queryByRole("button", { name: "Şifre yenileme bağlantısı" })).toBeNull();
    bekleyen.unmount();
    onbellekTemizle();
    ac(G, { yol: "/ogretmenler/o1", kullanici: yetkili(["hesap.parola_baglantisi"]) });
    await k.click(await screen.findByRole("button", { name: "Şifre yenileme bağlantısı" }));
    const onay = screen.getByRole("dialog", { name: "Şifre yenileme bağlantısı" });
    await k.type(within(onay).getByLabelText("Gerekçe"), "Şifresini unuttu");
    await k.click(within(onay).getByRole("button", { name: "Bağlantı oluştur" }));
    expect(await screen.findByText(/personel rolü de var/)).toBeInTheDocument();
  });

  it("var olan personel: yalnız personel.duzenle görür, gövdede kullaniciId, davet çıkmaz", async () => {
    const s = sahteSunucu(() => null);
    const f = globalThis.fetch as unknown as ReturnType<typeof vi.fn>;
    const eski = f.getMockImplementation() as (y: string, a: RequestInit) => Promise<Response>;
    f.mockImplementation(async (yol: string, ayar: RequestInit = {}) => {
      if (yol === "/personel") return yanit(200, { personel: [{ id: "p1", adSoyad: "Elif Kaya", eposta: null, telefon: null, roller: ["finans"], durum: "aktif", surum: 1 }] });
      if (yol === "/ogretmenler" && ayar.method === "POST") {
        s.yazmalar.push({ yontem: "POST", yol, g: JSON.parse(String(ayar.body)) as Record<string, unknown> });
        return yanit(201, { ogretmen: ogretmen({ id: "o7", adSoyad: "Elif Kaya" }), davetBelirteci: null });
      }
      return eski(yol, ayar);
    });
    const k = userEvent.setup();
    ac(OgretmenlerWeb, { kullanici: yetkili(["personel.duzenle"]) });
    await k.click(await screen.findByRole("button", { name: "Öğretmen ekle" }));
    const panel = screen.getByRole("complementary", { name: "Öğretmen formu" });
    await k.click(within(panel).getByRole("button", { name: "Var olan personel" }));
    await k.selectOptions(within(panel).getByLabelText("Personel"), await within(panel).findByRole("option", { name: "Elif Kaya" }));
    await k.click(within(panel).getByRole("checkbox", { name: /Matematik/ }));
    await k.click(within(panel).getByRole("button", { name: "Devam et" }));
    const onay = screen.getByRole("dialog", { name: "Öğretmen rolü ver" });
    await k.type(within(onay).getByLabelText("Gerekçe"), "Ders de verecek");
    await k.click(within(onay).getByRole("button", { name: "Öğretmen rolü ver" }));
    await waitFor(() => expect(s.yazmalar[0]?.g).toEqual({ kullaniciId: "p1", branslar: [MAT], sabitLink: null, gerekce: "Ders de verecek" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Elif Kaya eklendi.");
    expect(screen.queryByRole("dialog", { name: "Davet bağlantısı" })).toBeNull();
  });
});

describe("Öğretmenler mobil", { timeout: 30_000 }, () => {
  it("arama öne, gruplu satır, tablo yok; iki adımlı tam ekran ekleme; bağlantı Paylaş ile", async () => {
    const s = sahteSunucu();
    const k = userEvent.setup();
    const paylas = vi.fn(async () => {});
    Object.defineProperty(navigator, "share", { value: paylas, configurable: true });
    ac(OgretmenlerMobil);
    await screen.findByRole("heading", { name: "Davet bekleyenler" });
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.getByLabelText("Ara")).toBeInTheDocument();
    await k.type(screen.getByLabelText("Ara"), "mert");
    expect(screen.queryByRole("link", { name: /Ayşe/ })).toBeNull();
    await k.clear(screen.getByLabelText("Ara"));

    await k.click(screen.getByRole("button", { name: /Öğretmen ekle/ }));
    const form = screen.getByRole("dialog", { name: "Öğretmen ekle" });
    expect(within(form).getByText("Adım 1 / 2")).toBeInTheDocument();
    await k.click(within(form).getByRole("button", { name: "İleri" }));
    expect(within(form).getByText("Ad ve soyadı birlikte girin.")).toBeInTheDocument();
    await k.type(within(form).getByLabelText("Ad soyad"), "Yeni Hoca");
    await k.type(within(form).getByLabelText("E-posta"), "yeni@ornek.test");
    await k.type(within(form).getByLabelText("Telefon"), "05551234567");
    await k.click(within(form).getByRole("button", { name: "İleri" }));
    expect(within(form).getByText("Adım 2 / 2")).toBeInTheDocument();
    // Geri: form durur.
    await k.click(within(form).getByRole("button", { name: "Önceki adım" }));
    expect(within(form).getByLabelText("Ad soyad")).toHaveValue("Yeni Hoca");
    await k.click(within(form).getByRole("button", { name: "İleri" }));
    await k.click(within(form).getByRole("checkbox", { name: /Matematik/ }));
    await k.click(within(form).getByRole("button", { name: "Kaydet ve devam et" }));

    const onay = await screen.findByRole("dialog", { name: "Öğretmeni ekle" });
    await k.type(within(onay).getByLabelText("Gerekçe"), "Yeni başladı");
    await k.click(within(onay).getByRole("button", { name: "Öğretmeni ekle" }));
    const davet = await screen.findByRole("dialog", { name: "Davet bağlantısı" });
    await k.click(within(davet).getByRole("button", { name: "Paylaş" }));
    expect(paylas).toHaveBeenCalledWith({ url: expect.stringContaining(`/davet#${BELIRTEC}`) });
    izYok();
    expect(s.yazmalar).toHaveLength(1);
    Reflect.deleteProperty(navigator, "share");
  });

  it("detay tam ekran; branş değiştirme yeniden doğrulama istemez, sürüm gider; boş seçim engellenir", async () => {
    const s = sahteSunucu();
    const k = userEvent.setup();
    ac(OgretmenlerMobil, { yol: "/ogretmenler/o1" });
    expect(await screen.findByRole("heading", { name: "Ayşe Hoca", level: 1 })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Öğretmenler/ })).toHaveAttribute("href", "/ogretmenler");
    await k.click(screen.getByRole("button", { name: "Branşları değiştir" }));
    const sayfa = screen.getByRole("dialog", { name: "Branşları değiştir" });
    await k.click(within(sayfa).getByRole("checkbox", { name: /Matematik/ }));
    await k.click(within(sayfa).getByRole("button", { name: "Kaydet" }));
    expect(within(sayfa).getByText("En az bir branş seçin.")).toBeInTheDocument();
    expect(s.yazmalar).toHaveLength(0);
    await k.click(within(sayfa).getByRole("checkbox", { name: /Matematik/ }));
    await k.click(within(sayfa).getByRole("button", { name: "Kaydet" }));
    await waitFor(() => expect(s.yazmalar[0]).toEqual({ yontem: "PUT", yol: "/ogretmenler/o1/branslar", g: { branslar: [MAT], surum: 4 } }));
    expect(await screen.findByRole("status")).toHaveTextContent("Branşlar güncellendi.");
  });
});
