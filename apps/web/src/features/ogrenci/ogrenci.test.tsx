import { bugunTR } from "@akademi/shared";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { onbellekTemizle } from "../../shared/sorgu";
import { sahteKullanici, sahteOturumApi, sar } from "../../test/yardimci";
import { VeliSaglayici } from "../veli/hooks";
import { VelilerMobil } from "../veli/mobile/VelilerMobil";
import { VelilerWeb } from "../veli/web/VelilerWeb";
import { OgrenciSaglayici } from "./hooks";
import { OgrencilerMobil } from "./mobile/OgrencilerMobil";
import { BOS_FORM, BOS_VELI, kayitGovdesi, kisiDenetle, onizleme, tumDenetle, veliDenetle } from "./model";
import { OgrencilerWeb } from "./web/OgrencilerWeb";

const BELIRTEC = "gizli-davet-belirteci-91";
const VELI_NO = "+905559998877";
const yanit = (status: number, govde?: unknown) => new Response(govde === undefined ? null : JSON.stringify(govde), { status });
const yil = Number(bugunTR().slice(0, 4));
const dogumYas = (yas: number) => `${yil - yas}-01-01`;

const satir = (ek: Record<string, unknown> = {}) => ({ id: "s1", adSoyad: "Deniz Kaya", yasSinifi: "yas_13_17", hesapDurumu: "aktif", yaklasanDers: null, kalanHak: 6, hakBitisAt: null, bitenHak: 0, bekleyenOdeme: null, ...ek });
const ayrinti = (ek: Record<string, unknown> = {}) => ({
  ...satir(), dogumTarihi: null, eposta: "deniz@ornek.test", telefon: null, kvkkOnayTarihi: "2026-11-01", davetBekliyor: false,
  veliler: [{ veliId: "v1", adSoyad: "Ayşe Kaya", iliski: "anne", birincil: true }, { veliId: "v2", adSoyad: "Ali Kaya", iliski: "baba", birincil: false }],
  randevular: [], kullanilabilirHak: 3, ...ek,
});

function sahteSunucu(ek: { isKalemleri?: unknown[]; yazma?: (yol: string, g: Record<string, unknown>) => { status: number; govde?: unknown } | null; ayrinti?: Record<string, unknown>; numaraAcilabilir?: boolean; telefonYok?: boolean } = {}) {
  const liste = [satir({ id: "s0", adSoyad: "Ahmet Pasif", hesapDurumu: "pasif", kalanHak: 0 }), satir(), satir({ id: "s2", adSoyad: "Mert Çelik", yasSinifi: "yas_18_ustu", kalanHak: 0, bekleyenOdeme: 1 })];
  const yazmalar: Array<{ yol: string; g: Record<string, unknown> }> = [];
  const okumalar: string[] = [];
  const f = vi.fn(async (yol: string, s: RequestInit = {}) => {
    const yontem = s.method ?? "GET";
    if (yontem === "GET") {
      okumalar.push(yol);
      if (yol.startsWith("/ogrenciler/is-kalemleri")) return yanit(200, { kalemler: ek.isKalemleri ?? [] });
      if (yol.startsWith("/ogrenciler?") || yol === "/ogrenciler") return yanit(200, { ogrenciler: liste });
      if (yol.startsWith("/ogrenciler/")) return yanit(200, { ogrenci: ayrinti(ek.ayrinti) });
      if (yol === "/veliler/v1/iletisim") return yanit(200, { iletisim: { telefon: "+905551112277", eposta: "ayse@kaya.test" } });
      if (yol.startsWith("/veliler")) return yanit(200, { veliler: [{ id: "v1", adSoyad: "Ayşe Kaya", telefon: ek.telefonYok ? null : "+90*******77", eposta: "a***@***", numaraAcilabilir: ek.numaraAcilabilir ?? true, cocuklar: [{ id: "s1", adSoyad: "Deniz Kaya", yasSinifi: "yas_13_17" }] }] });
      return yanit(404, { kod: "BULUNAMADI", parametreler: {} });
    }
    const g = JSON.parse(String(s.body ?? "{}")) as Record<string, unknown>;
    yazmalar.push({ yol, g });
    const ozel = ek.yazma?.(yol, g);
    if (ozel) return yanit(ozel.status, ozel.govde);
    if (yol === "/veliler/ara") return yanit(200, { sonuc: g.telefon === VELI_NO ? { bulundu: true, veliId: "v1", maskeliAd: "A*** K." } : { bulundu: false } });
    if (yol === "/ogrenciler") return yanit(201, { ogrenci: satir({ id: "s9", adSoyad: g.adSoyad }), davetBelirteci: g.eposta ? BELIRTEC : null });
    return yanit(200, {});
  });
  vi.stubGlobal("fetch", f);
  return { yazmalar, okumalar };
}

const kullanici = (izinler: string[], rol: "yonetici" | "ogrenci" = "yonetici") =>
  sahteKullanici(rol, { id: "benim", izinler: ["ogrenci.goruntule", ...izinler] });
const DESTEK = ["ogrenci.duzenle", "veli.baglanti"];
const YONETICI = [...DESTEK, "ogrenci.tam"];

function ac(G: () => React.JSX.Element, izinler: string[], yol = "/ogrenciler") {
  return sar(
    <OgrenciSaglayici>
      <Routes>
        <Route path="/ogrenciler" element={<G />} />
        <Route path="/ogrenciler/:id" element={<G />} />
      </Routes>
    </OgrenciSaglayici>,
    { kullanici: kullanici(izinler), yol, api: sahteOturumApi({ yenidenDogrula: async () => {} }) },
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
  onbellekTemizle();
  localStorage.clear();
  sessionStorage.clear();
});

describe("öğrenci kayıt modeli (yaş sınıfına göre, karar 19)", () => {
  const kisi = { ...BOS_FORM, adSoyad: "Deniz Kaya", eposta: "d@ornek.test", telefon: "" };

  it("yaş sınıfı önizlemesi shared kuralıyla; geçersiz tarihte yok", () => {
    expect(onizleme(dogumYas(10))?.hesap).toBe(false);
    expect(onizleme(dogumYas(15))).toMatchObject({ hesap: true, veliZorunlu: true, telefonZorunlu: false });
    expect(onizleme(dogumYas(20))).toMatchObject({ veliZorunlu: false, telefonZorunlu: true });
    expect(onizleme("2999-01-01")).toBeNull();
    expect(onizleme("")).toBeNull();
  });

  it("18+: telefon zorunlu; 13-17: telefon isteğe bağlı ama verilirse geçerli; e-posta ikisinde zorunlu", () => {
    expect(kisiDenetle({ ...kisi, dogumTarihi: dogumYas(20) }).telefon).toBeDefined();
    expect(kisiDenetle({ ...kisi, dogumTarihi: dogumYas(20), telefon: "05551112233" })).toEqual({});
    expect(kisiDenetle({ ...kisi, dogumTarihi: dogumYas(15) })).toEqual({});
    expect(kisiDenetle({ ...kisi, dogumTarihi: dogumYas(15), telefon: "123" }).telefon).toBeDefined();
    expect(kisiDenetle({ ...kisi, dogumTarihi: dogumYas(15), eposta: "" }).eposta).toBeDefined();
    expect(kisiDenetle({ ...kisi, dogumTarihi: dogumYas(10), eposta: "", telefon: "" })).toEqual({});
  });

  it("veli: 18 altı zorunlu (bulunan + teyit ya da bulunamadı + yeni veli), 18+ aranmaz", () => {
    const f = { ...kisi, dogumTarihi: dogumYas(15) };
    expect(veliDenetle(f).veli).toBe("18 yaş altı öğrenci için veli bilgisi zorunlu.");
    expect(veliDenetle({ ...f, veli: { ...BOS_VELI, bulunan: { veliId: "v1", maskeliAd: "A*** K." } } }).veli).toBeDefined();
    expect(veliDenetle({ ...f, veli: { ...BOS_VELI, bulunan: { veliId: "v1", maskeliAd: "A*** K." }, teyit: true } })).toEqual({});
    const yeni = { ...BOS_VELI, bulunamadi: true, adSoyad: "Ayşe Kaya", telefon: "05551112233" };
    expect(veliDenetle({ ...f, veli: yeni })).toEqual({});
    expect(veliDenetle({ ...f, veli: { ...yeni, telefon: "1" } }).veliTelefon).toBeDefined();
    expect(veliDenetle({ ...kisi, dogumTarihi: dogumYas(20) })).toEqual({});
  });

  it("gövde: 13 altında e-posta ve telefon gönderilmez; 18+ veli göndermez; KVKK zorunlu", () => {
    const k = kayitGovdesi({ ...kisi, dogumTarihi: dogumYas(10), telefon: "05551112233", veli: { ...BOS_VELI, bulunan: { veliId: "v1", maskeliAd: "A" }, teyit: true }, kvkk: true }, false);
    expect(k).not.toHaveProperty("eposta");
    expect(k).not.toHaveProperty("telefon");
    expect(k.veliler).toEqual([{ veliId: "v1", teyit: true, iliski: "anne" }]);
    expect(kayitGovdesi({ ...kisi, dogumTarihi: dogumYas(20), telefon: "05551112233", kvkk: true }, false).veliler).toEqual([]);
    expect(tumDenetle({ ...kisi, dogumTarihi: dogumYas(20), telefon: "05551112233", kvkk: false }).kvkk).toBeDefined();
  });
});

describe("Öğrenciler web", () => {
  it("liste: ad, kalan hak, bekleyen ödeme; yalnız istisna durum yazılır, pasif en altta; telefon ve e-posta listede yok", async () => {
    sahteSunucu();
    ac(OgrencilerWeb, DESTEK);
    const tablo = await screen.findByRole("table");
    expect(within(tablo).getByText("Deniz Kaya")).toBeInTheDocument();
    const satirlar = within(tablo).getAllByRole("row").slice(1).map((r) => r.textContent);
    expect(satirlar[0]).toContain("6 ders");
    expect(satirlar[1]).toMatch(/Mert Çelik.*Hak yok.*1 ödeme/);
    expect(satirlar[2]).toMatch(/Ahmet Pasif.*Pasif/);
    expect(tablo.textContent).not.toContain("Aktif");
    expect(tablo.textContent).not.toMatch(/@|\+90/);
  });

  it("Öğrenci ekle düğmesi yalnız ogrenci.duzenle olanda", async () => {
    sahteSunucu();
    const { unmount } = ac(OgrencilerWeb, ["veli.goruntule"]);
    await screen.findByRole("table");
    expect(screen.queryByRole("button", { name: "Öğrenci ekle" })).toBeNull();
    unmount();
    ac(OgrencilerWeb, DESTEK);
    expect(await screen.findByRole("button", { name: "Öğrenci ekle" })).toBeInTheDocument();
  });

  it("18+ kayıt: davet bağlantısı bir kez pencerede, kopyala; belirteç adreste ve depoda yok", async () => {
    const s = sahteSunucu();
    ac(OgrencilerWeb, DESTEK);
    await userEvent.click(await screen.findByRole("button", { name: "Öğrenci ekle" }));
    const panel = await screen.findByRole("complementary", { name: "Öğrenci formu" });
    await userEvent.type(within(panel).getByLabelText("Ad soyad"), "Ece Yıldız");
    fireEvent.change(within(panel).getByLabelText("Doğum tarihi"), { target: { value: dogumYas(20) } });
    await userEvent.type(await within(panel).findByLabelText("E-posta"), "ece@ornek.test");
    await userEvent.type(within(panel).getByLabelText("Telefon"), "05551112233");
    expect(within(panel).getByText(/18 yaş ve üstü öğrenciye veli bağlanmaz/)).toBeInTheDocument();
    await userEvent.click(within(panel).getByRole("checkbox", { name: /KVKK/ }));
    await userEvent.click(within(panel).getByRole("button", { name: "Öğrenciyi kaydet" }));
    expect(await screen.findByRole("dialog", { name: "Davet bağlantısı" })).toBeInTheDocument();
    const gonderilen = s.yazmalar.find((y) => y.yol === "/ogrenciler")!.g;
    expect(gonderilen).toMatchObject({ adSoyad: "Ece Yıldız", kvkkOnay: true, veliler: [] });
    expect(JSON.stringify({ ...localStorage }) + window.location.href).not.toContain(BELIRTEC);
  });

  it("13-17 kayıt: veli numarayla aranır, maskeli ad + teyit; numara hiçbir yerde görünmez; kendi numarası boş bırakılabilir", async () => {
    const s = sahteSunucu();
    ac(OgrencilerWeb, DESTEK);
    await userEvent.click(await screen.findByRole("button", { name: "Öğrenci ekle" }));
    const panel = await screen.findByRole("complementary", { name: "Öğrenci formu" });
    await userEvent.type(within(panel).getByLabelText("Ad soyad"), "Deniz Aksoy");
    fireEvent.change(within(panel).getByLabelText("Doğum tarihi"), { target: { value: dogumYas(15) } });
    await userEvent.type(await within(panel).findByLabelText("E-posta"), "deniz@ornek.test");
    expect(within(panel).getByText(/Giriş kodu birincil veliye gider/)).toBeInTheDocument();
    await userEvent.type(await within(panel).findByLabelText("Velinin telefonu"), VELI_NO);
    await userEvent.click(within(panel).getByRole("button", { name: "Ara" }));
    expect(await within(panel).findByText("A*** K.")).toBeInTheDocument();
    expect(panel.textContent).not.toContain(VELI_NO.slice(-7));
    await userEvent.click(within(panel).getByRole("checkbox", { name: /KVKK/ }));
    await userEvent.click(within(panel).getByRole("button", { name: "Öğrenciyi kaydet" }));
    expect(await within(panel).findByText(/doğru veli olduğunu onaylayın/)).toBeInTheDocument();
    await userEvent.click(within(panel).getByRole("checkbox", { name: "Evet, bu kişi" }));
    await userEvent.click(within(panel).getByRole("button", { name: "Öğrenciyi kaydet" }));
    await waitFor(() => expect(s.yazmalar.some((y) => y.yol === "/ogrenciler")).toBe(true));
    const g = s.yazmalar.find((y) => y.yol === "/ogrenciler")!.g;
    expect(g.veliler).toEqual([{ veliId: "v1", teyit: true, iliski: "anne" }]);
    expect(g).not.toHaveProperty("telefon");
  });

  it("aynı ad ve doğum tarihi uyarısı: 'Yine de kaydet' yinelenenOnay ile yeniden gönderir", async () => {
    let sira = 0;
    const s = sahteSunucu({ yazma: (yol) => (yol === "/ogrenciler" && ++sira === 1 ? { status: 409, govde: { kod: "CAKISMA", parametreler: { kural: "YINELENEN_KAYIT" } } } : null) });
    ac(OgrencilerWeb, DESTEK);
    await userEvent.click(await screen.findByRole("button", { name: "Öğrenci ekle" }));
    const panel = await screen.findByRole("complementary", { name: "Öğrenci formu" });
    await userEvent.type(within(panel).getByLabelText("Ad soyad"), "Ece Yıldız");
    fireEvent.change(within(panel).getByLabelText("Doğum tarihi"), { target: { value: dogumYas(20) } });
    await userEvent.type(await within(panel).findByLabelText("E-posta"), "ece@ornek.test");
    await userEvent.type(within(panel).getByLabelText("Telefon"), "05551112233");
    await userEvent.click(within(panel).getByRole("checkbox", { name: /KVKK/ }));
    await userEvent.click(within(panel).getByRole("button", { name: "Öğrenciyi kaydet" }));
    expect(await within(panel).findByText("Aynı ad ve doğum tarihiyle bir kayıt var.")).toBeInTheDocument();
    await userEvent.click(within(panel).getByRole("button", { name: "Yine de kaydet" }));
    await waitFor(() => expect(s.yazmalar.filter((y) => y.yol === "/ogrenciler").length).toBe(2));
    expect(s.yazmalar.filter((y) => y.yol === "/ogrenciler")[1]!.g.yinelenenOnay).toBe(true);
  });

  it("ayrıntı: Destek doğum tarihini ve hedef değiştiren eylemleri görmez; yönetici görür", async () => {
    sahteSunucu();
    const { unmount } = ac(OgrencilerWeb, DESTEK, "/ogrenciler/s1");
    expect(await screen.findByRole("heading", { name: "Deniz Kaya" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "İletişimi düzelt" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Doğum tarihini düzelt" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Birincil yap" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Bağı kapat" })).toBeNull();
    unmount();
    onbellekTemizle();
    ac(OgrencilerWeb, YONETICI, "/ogrenciler/s1");
    expect(await screen.findByRole("button", { name: "Doğum tarihini düzelt" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Birincil yap" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Bağı kapat" }).length).toBe(2);
  });

  it("ayrıntı: veli numarası hiçbir yerde yok (yalnız ad ve ilişki)", async () => {
    sahteSunucu();
    ac(OgrencilerWeb, YONETICI, "/ogrenciler/s1");
    await screen.findByRole("heading", { name: "Deniz Kaya" });
    expect(document.body.textContent).not.toMatch(/\+90/);
    expect(screen.getByText("Ayşe Kaya")).toBeInTheDocument();
  });

  it("hedef değiştirme: gerekçe + şifre onayı akışı; birincil yap gerekçeyle gönderilir", async () => {
    const s = sahteSunucu({ yazma: (yol) => (yol.endsWith("/birincil") && !s0.denendi ? ((s0.denendi = true), { status: 403, govde: { kod: "YENIDEN_DOGRULAMA_GEREKLI", parametreler: {} } }) : null) });
    const s0 = { denendi: false };
    ac(OgrencilerWeb, YONETICI, "/ogrenciler/s1");
    await userEvent.click(await screen.findByRole("button", { name: "Birincil yap" }));
    await userEvent.type(await screen.findByLabelText(/Gerekçe/), "Veli talebi");
    await userEvent.click(screen.getByRole("button", { name: "Birincil veli yap" }));
    await userEvent.type(await screen.findByLabelText(/Şifre/), "Test-parola-1");
    await userEvent.click(screen.getByRole("button", { name: /Onayla|Doğrula/ }));
    await waitFor(() => expect(s.yazmalar.filter((y) => y.yol === "/ogrenciler/s1/veliler/v2/birincil").length).toBe(2));
    expect(s.yazmalar.at(-1)!.g).toEqual({ gerekce: "Veli talebi" });
  });

  it("şifre yenileme bağlantısı: öğrenci ve veli için, yalnız izinle; gerekçe gider, bağlantı bir kez pencerede", async () => {
    const s = sahteSunucu({ yazma: (yol) => (yol.endsWith("/parola-baglantisi") ? { status: 201, govde: { parolaBelirteci: BELIRTEC } } : null) });
    const k = userEvent.setup();
    const once = ac(OgrencilerWeb, YONETICI, "/ogrenciler/s1");
    await screen.findByRole("button", { name: "İletişimi düzelt" });
    expect(screen.queryByRole("button", { name: "Şifre yenileme bağlantısı" })).toBeNull();
    once.unmount();
    onbellekTemizle();
    ac(OgrencilerWeb, [...YONETICI, "hesap.parola_baglantisi"], "/ogrenciler/s1");
    const dugmeler = await screen.findAllByRole("button", { name: "Şifre yenileme bağlantısı" });
    expect(dugmeler).toHaveLength(3); // öğrenci + iki veli
    for (const d of dugmeler) {
      await k.click(d);
      const onay = screen.getByRole("dialog", { name: "Şifre yenileme bağlantısı" });
      await k.type(within(onay).getByLabelText("Gerekçe"), "Telefonla istedi");
      await k.click(within(onay).getByRole("button", { name: "Bağlantı oluştur" }));
      const p = await screen.findByText(new RegExp(`/sifre-yenile#${BELIRTEC}`));
      await k.click(within(p.closest('[role="dialog"]') as HTMLElement).getByRole("button", { name: "Kapat" }));
      expect(document.body.innerHTML).not.toContain(BELIRTEC);
    }
    expect(s.yazmalar.map((y) => y.yol).sort()).toEqual(["/ogrenciler/s1/parola-baglantisi", "/veliler/v1/parola-baglantisi", "/veliler/v2/parola-baglantisi"]);
    expect(s.yazmalar.every((y) => y.g.gerekce === "Telefonla istedi")).toBe(true);
  });

  it("yapılacaklar: iş kalemleri yönetimde görünür, numara ve e-posta içermez", async () => {
    sahteSunucu({ isKalemleri: [{ tur: "kod_gonderilemiyor", ogrenciId: "s1", adSoyad: "Deniz Kaya", kalanGun: null }, { tur: "on_sekize_giriyor", ogrenciId: "s2", adSoyad: "Mert Çelik", kalanGun: 10 }] });
    ac(OgrencilerWeb, DESTEK);
    const bolum = await screen.findByRole("region", { name: "Yapılacaklar" });
    expect(within(bolum).getByText(/Giriş kodu gönderilemiyor/)).toBeInTheDocument();
    expect(within(bolum).getByText(/10 gün sonra 18 yaşına giriyor/)).toBeInTheDocument();
  });
});

describe.each([["web", OgrencilerWeb], ["mobil", OgrencilerMobil]] as const)("giriş hesabı ve veli daveti %s", (_ad, G) => {
  const bekleyen = (epostaVar: boolean) => ({ veliler: [{ veliId: "v1", adSoyad: "Ayşe Kaya", iliski: "anne", birincil: true, davetBekliyor: true, epostaVar }] });
  const tikla = async (ad: string | RegExp) => userEvent.click(await screen.findByRole("button", { name: ad }));
  const onayla = async (dugme: string) => {
    await userEvent.type(await screen.findByLabelText(/Gerekçe/), "kendisi istedi");
    await tikla(dugme);
  };

  it("veli daveti: kayıtlı e-postayla gider, bağlantı bir kez gösterilir; şifre yenileme düğmesi yok", async () => {
    const s = sahteSunucu({ ayrinti: bekleyen(true), yazma: (yol) => (yol === "/veliler/v1/davet" ? { status: 201, govde: { davetBelirteci: BELIRTEC } } : null) });
    ac(G, [...YONETICI, "hesap.parola_baglantisi"], "/ogrenciler/s1");
    expect(await screen.findByText("Henüz giriş yapmadı")).toBeInTheDocument();
    expect(screen.queryAllByRole("button", { name: /Şifre yenileme bağlantısı/ }).length).toBeLessThan(2);
    await tikla("Davet et");
    await tikla("Devam et");
    await onayla("Davet bağlantısı oluştur");
    await waitFor(() => expect(document.body.innerHTML).toContain(BELIRTEC));
    expect(s.yazmalar).toEqual([{ yol: "/veliler/v1/davet", g: { gerekce: "kendisi istedi" } }]);
    expect(location.href).not.toContain(BELIRTEC);
  });

  it("e-postası olmayan veliye önce e-posta yazdırır", async () => {
    const s = sahteSunucu({ ayrinti: bekleyen(false) });
    ac(G, YONETICI, "/ogrenciler/s1");
    await tikla("Davet et");
    await tikla("Devam et");
    expect(screen.queryByLabelText(/Gerekçe/)).toBeNull();
    expect(screen.getByLabelText("E-posta")).toHaveAttribute("aria-invalid", "true");
    expect(s.yazmalar).toHaveLength(0);
  });

  it("Destek veli davetini görmez, girişsiz öğrenciye hesabı açar; 13 yaş altında düğme yok", async () => {
    const s = sahteSunucu({ ayrinti: { ...bekleyen(true), hesapDurumu: "girissiz", eposta: null }, yazma: (yol) => (yol === "/ogrenciler/s1/hesap" ? { status: 201, govde: { davetBelirteci: BELIRTEC } } : null) });
    const g = ac(G, DESTEK, "/ogrenciler/s1");
    await tikla("Giriş hesabı aç");
    expect(screen.queryByRole("button", { name: "Davet et" })).toBeNull();
    await tikla("Devam et");
    expect(screen.queryByLabelText(/Gerekçe/)).toBeNull();
    await userEvent.type(screen.getByLabelText("E-posta"), "deniz@ornek.test");
    await userEvent.click(screen.getByRole("checkbox", { name: /KVKK/ }));
    await tikla("Devam et");
    await onayla("Hesabı aç");
    await waitFor(() => expect(document.body.innerHTML).toContain(BELIRTEC));
    expect(s.yazmalar).toEqual([{ yol: "/ogrenciler/s1/hesap", g: { eposta: "deniz@ornek.test", kvkkOnay: true, kvkkTarihi: bugunTR(), gerekce: "kendisi istedi" } }]);
    g.unmount();
    onbellekTemizle();
    sahteSunucu({ ayrinti: { yasSinifi: "yas_13_alti", hesapDurumu: "girissiz", eposta: null } });
    ac(G, DESTEK, "/ogrenciler/s1");
    await screen.findAllByText("Deniz Kaya");
    expect(screen.queryByRole("button", { name: "Giriş hesabı aç" })).toBeNull();
  });
});

describe("Öğrenciler mobil", () => {
  it("arama öne; Fab ile iki adımlı kayıt: önce kişi, sonra veli ve hesap", async () => {
    sahteSunucu();
    ac(OgrencilerMobil, DESTEK);
    expect(await screen.findByLabelText("Ara")).toBeInTheDocument();
    await userEvent.click(await screen.findByRole("button", { name: "Öğrenci ekle" }));
    expect(await screen.findByText(/1\s*\/\s*2|Adım 1/)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Ad soyad"), "Deniz Aksoy");
    fireEvent.change(screen.getByLabelText("Doğum tarihi"), { target: { value: dogumYas(15) } });
    await userEvent.type(await screen.findByLabelText("E-posta"), "deniz@ornek.test");
    await userEvent.click(screen.getByRole("button", { name: "İleri" }));
    expect(await screen.findByLabelText("Velinin telefonu")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Öğrenciyi kaydet" })).toBeInTheDocument();
  });

  it("ayrıntı tam ekran: yönetici eylemleri tam genişlik düğme", async () => {
    sahteSunucu();
    ac(OgrencilerMobil, YONETICI, "/ogrenciler/s1");
    expect(await screen.findByRole("heading", { name: "Deniz Kaya" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Doğum tarihini düzelt" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Öğrenciler/ })).toBeInTheDocument();
  });
});

describe("Veliler", () => {
  const ac2 = (G: () => React.JSX.Element, izinler: string[]) =>
    sar(<VeliSaglayici><Routes><Route path="/veliler" element={<G />} /></Routes></VeliSaglayici>, { kullanici: sahteKullanici("yonetici", { id: "benim", izinler }), yol: "/veliler", api: sahteOturumApi({ yenidenDogrula: async () => {} }) });

  it("web: veli, öğrenci çipi (öğrenciye geçer), iletişim; maskeli numara arama bağlantısı olmaz", async () => {
    sahteSunucu();
    ac2(VelilerWeb, ["veli.goruntule"]);
    const tablo = await screen.findByRole("table");
    expect(within(tablo).getByRole("link", { name: "Deniz Kaya" })).toHaveAttribute("href", "/ogrenciler/s1");
    expect(tablo.querySelector("a[href^='tel:']")).toBeNull();
    expect(tablo.textContent).toContain("+90*******77");
    expect(tablo.textContent).not.toMatch(/doğum/i);
  });

  it("web: Göster numarayı ayrı istekle açar (arama bağlantısı, e-posta), Gizle geri kapatır; Finans'ta düğme yok", async () => {
    const s = sahteSunucu();
    ac2(VelilerWeb, ["veli.goruntule", "veli.baglanti"]);
    const tablo = await screen.findByRole("table");
    expect(s.okumalar).not.toContain("/veliler/v1/iletisim");
    await userEvent.click(within(tablo).getByRole("button", { name: "Göster" }));
    await waitFor(() => expect(tablo.querySelector("a[href='tel:+905551112277']")).not.toBeNull());
    expect(tablo.textContent).toContain("ayse@kaya.test");
    expect(s.okumalar.filter((y) => y === "/veliler/v1/iletisim")).toHaveLength(1);
    await userEvent.click(within(tablo).getByRole("button", { name: "Gizle" }));
    expect(tablo.querySelector("a[href^='tel:']")).toBeNull();
    expect(tablo.textContent).not.toContain("ayse@kaya.test");
  });

  it("web: telefonu olmayan velinin e-postası da Göster ile açılır (uç ikisini birlikte döndürür)", async () => {
    sahteSunucu({ telefonYok: true });
    ac2(VelilerWeb, ["veli.goruntule", "veli.baglanti"]);
    const tablo = await screen.findByRole("table");
    expect(tablo.textContent).toContain("Kayıtlı değil");
    expect(tablo.textContent).toContain("a***@***");
    await userEvent.click(within(tablo).getByRole("button", { name: "Göster" }));
    await waitFor(() => expect(tablo.textContent).toContain("ayse@kaya.test"));
    expect(tablo.querySelector("a[href^='tel:']")).not.toBeNull();
  });

  it("web: numara açma yetkisi yoksa Göster düğmesi çizilmez", async () => {
    sahteSunucu({ numaraAcilabilir: false });
    ac2(VelilerWeb, ["veli.goruntule"]);
    const tablo = await screen.findByRole("table");
    expect(within(tablo).queryByRole("button", { name: "Göster" })).toBeNull();
  });

  it("web: açma isteği başarısız olursa maskeli kalır ve hata görünür", async () => {
    const s = sahteSunucu();
    const eski = globalThis.fetch;
    vi.stubGlobal("fetch", vi.fn(async (yol: string, i?: RequestInit) => (yol === "/veliler/v1/iletisim" ? yanit(500, { kod: "SUNUCU_HATASI", parametreler: {} }) : eski(yol, i))));
    ac2(VelilerWeb, ["veli.goruntule", "veli.baglanti"]);
    const tablo = await screen.findByRole("table");
    await userEvent.click(within(tablo).getByRole("button", { name: "Göster" }));
    expect(await screen.findByText(/Numara açılamadı/)).toBeInTheDocument();
    expect(tablo.querySelector("a[href^='tel:']")).toBeNull();
    void s;
  });

  it("mobil: satır öğrenci adlarını gösterir; dokununca alt sayfa", async () => {
    sahteSunucu();
    ac2(VelilerMobil, ["veli.goruntule"]);
    await userEvent.click(await screen.findByRole("button", { name: /Ayşe Kaya/ }));
    expect(await screen.findByRole("dialog", { name: "Veli" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Ara" })).toBeNull();
  });

  it("mobil: Göster sonrası Ara bağlantısı çıkar; alt sayfa kapanıp açılınca numara yine maskeli", async () => {
    sahteSunucu();
    ac2(VelilerMobil, ["veli.goruntule", "veli.baglanti"]);
    await userEvent.click(await screen.findByRole("button", { name: /Ayşe Kaya/ }));
    const sayfa = await screen.findByRole("dialog", { name: "Veli" });
    await userEvent.click(within(sayfa).getByRole("button", { name: "Göster" }));
    expect(await within(sayfa).findByRole("link", { name: "Ara" })).toHaveAttribute("href", "tel:+905551112277");
    await userEvent.click(within(sayfa).getByRole("button", { name: "Kapat" }));
    await userEvent.click(await screen.findByRole("button", { name: /Ayşe Kaya/ }));
    expect(screen.queryByRole("link", { name: "Ara" })).toBeNull();
  });
});

describe("Öğrenci listesi süzgeci", () => {
  it("web: sunucu süzer; ödeme süzgeci yalnız ödeme görebilene çıkar", async () => {
    const s = sahteSunucu();
    ac(OgrencilerWeb, [...DESTEK, "finans.goruntule"]);
    const g = await screen.findByRole("group", { name: "Öğrenci süzgeci" });
    await userEvent.click(within(g).getByRole("button", { name: "Ödeme bekleyen" }));
    await waitFor(() => expect(s.okumalar.some((y) => y.startsWith("/ogrenciler?") && y.includes("suzgec=odeme"))).toBe(true));
    await userEvent.click(within(g).getByRole("button", { name: "Hepsi" }));
    expect(within(g).getByRole("button", { name: "Hepsi" })).toHaveAttribute("aria-pressed", "true");
  });
  it("mobil: seçim kutusu; finans yetkisi olmayana ödeme seçeneği yok", async () => {
    const s = sahteSunucu();
    ac(OgrencilerMobil, DESTEK);
    const k = await screen.findByLabelText("Göster");
    expect(within(k).getAllByRole("option").map((x) => x.textContent)).toEqual(["Hepsi", "Hakkı azalan", "Hakkı yok"]);
    await userEvent.selectOptions(k, "azalan");
    await waitFor(() => expect(s.okumalar.some((y) => y.includes("suzgec=azalan"))).toBe(true));
  });
});
