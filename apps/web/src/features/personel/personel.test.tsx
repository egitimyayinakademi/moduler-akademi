import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Uygulama } from "../../app/Uygulama";
import { genisligiAyarla, sahteKullanici, sahteOturumApi, sar } from "../../test/yardimci";
import { PersonelSaglayici } from "./hooks";
import { formuDenetle, kuralMetni, ROLLER, telefonGecerli } from "./katalog";
import { PersonelMobil } from "./mobile/PersonelMobil";
import { PersonelWeb } from "./web/PersonelWeb";

const BELIRTEC = "gizli-davet-belirteci-99";
const SIFRE = "gizli-sifre-77";
const GEREKCE = "Yeni işe başladı";

const kisi = (ek: Record<string, unknown>) => ({ id: "p2", adSoyad: "Elif Kaya", eposta: "elif@ornek.test", telefon: "05551112233", roller: ["finans"], durum: "aktif", surum: 3, ...ek });

function baslangic() {
  return [
    kisi({ id: "k1", adSoyad: "Deniz Yılmaz", eposta: "deniz@ornek.test", telefon: null, roller: ["super_yonetici"] }),
    kisi({}),
    kisi({ id: "p3", adSoyad: "Mert Aydın", eposta: "mert@ornek.test", roller: ["planlama"], durum: "davet_bekliyor", surum: 1 }),
    kisi({ id: "p4", adSoyad: "Selin Demir", eposta: "selin@ornek.test", roller: ["destek"], durum: "pasif", surum: 2 }),
  ];
}

type Ozel = { status: number; govde?: unknown } | null;

/** Sözleşme fetch düzeyinde sahte: gerçek istemci kodu çalışır. `yazma` null dönerse işlem başarılı sayılır. */
function sahteSunucu(yazma: (yontem: string, yol: string, govde: Record<string, unknown>, sira: number) => Ozel = () => null) {
  const liste = baslangic();
  const yazmalar: Array<{ yontem: string; yol: string; govde: Record<string, unknown> }> = [];
  const yanit = (status: number, govde?: unknown) => new Response(govde === undefined ? null : JSON.stringify(govde), { status });
  const f = vi.fn(async (yol: string, s: RequestInit = {}) => {
    const yontem = s.method ?? "GET";
    if (yontem === "GET") return yol === "/personel" ? yanit(200, { personel: liste }) : yanit(404, { kod: "BULUNAMADI", parametreler: {} });
    const govde = JSON.parse(String(s.body)) as Record<string, unknown>;
    yazmalar.push({ yontem, yol, govde });
    const ozel = yazma(yontem, yol, govde, yazmalar.length);
    if (ozel) return yanit(ozel.status, ozel.govde);
    if (yol === "/personel") {
      const yeni = kisi({ id: "p9", adSoyad: govde.adSoyad, eposta: govde.eposta, telefon: govde.telefon, roller: govde.roller, durum: "davet_bekliyor", surum: 1 });
      liste.push(yeni);
      return yanit(201, { personel: yeni, davetBelirteci: BELIRTEC });
    }
    const id = /^\/personel\/([^/]+)\//.exec(yol)![1]!;
    const k = liste.find((x) => x.id === id)!;
    if (yol.endsWith("/roller")) Object.assign(k, { roller: govde.roller, surum: k.surum + 1 });
    if (yol.endsWith("/pasiflestir")) k.durum = "pasif";
    if (yol.endsWith("/aktiflestir")) k.durum = "aktif";
    if (yol.endsWith("/davet")) return yanit(200, { davetBelirteci: BELIRTEC });
    return yanit(200, { personel: k });
  });
  vi.stubGlobal("fetch", f);
  return { yazmalar, liste, f };
}

const sup = () => sahteKullanici("yonetici", { id: "k1", izinler: ["personel.goruntule", "personel.duzenle", "personel.tam"] });
const salt = () => sahteKullanici("yonetici", { id: "k1", izinler: ["personel.goruntule"] });
const dogrulamaIste = (_y: string, _p: string, _g: unknown, sira: number): Ozel => (sira === 1 ? { status: 403, govde: { kod: "YENIDEN_DOGRULAMA_GEREKLI", parametreler: {} } } : null);

/** Görünüm sağlayıcıyla, ekranın kendi kaydındaki gibi. */
const web = (): ReactElement => <PersonelSaglayici><PersonelWeb /></PersonelSaglayici>;
const mobil = (): ReactElement => <PersonelSaglayici><PersonelMobil /></PersonelSaglayici>;

function izSorgula() {
  const depo = JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage });
  expect(depo).not.toContain(BELIRTEC);
  expect(window.location.href).not.toContain(BELIRTEC);
  expect(JSON.stringify(window.history.state)).not.toContain(BELIRTEC);
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

describe("katalog", () => {
  it("rol kodları sözleşmeyle aynı, hepsinin Türkçe adı var", () => {
    const kaynak = readFileSync(join(__dirname, "../../../../../packages/shared/src/yetki.ts"), "utf8");
    const m = /PERSONEL_ROLLERI = \[([^\]]+)\]/.exec(kaynak)!;
    const kodlar = [...m[1]!.matchAll(/"([a-z_]+)"/g)].map((x) => x[1]);
    expect(ROLLER.map((r) => r.kod)).toEqual(kodlar);
    for (const r of ROLLER) expect(r.ad).not.toMatch(/_/);
  });

  it("form denetimi: telefon zorunlu, en az bir rol", () => {
    const h = formuDenetle({ adSoyad: "", eposta: "x", telefon: "", roller: [] });
    expect(Object.keys(h).sort()).toEqual(["adSoyad", "eposta", "roller", "telefon"]);
    expect(formuDenetle({ adSoyad: "Elif Kaya", eposta: "e@o.test", telefon: "0555 111 22 33", roller: ["finans"] })).toEqual({});
    expect(formuDenetle({ adSoyad: "Elif Kaya", eposta: "e@o.test", telefon: "abc", roller: ["finans"] }).telefon).toBeTruthy();
    expect(formuDenetle({ adSoyad: "Elif", eposta: "e@o.test", telefon: "05551112233", roller: ["finans"] }).adSoyad).toBeTruthy();
    for (const iyi of ["05551112233", "0555 111 22 33", "+905551112233", "5551112233", "905551112233", "+4915112345678"]) expect(telefonGecerli(iyi), iyi).toBe(true);
    for (const kotu of ["02125551122", "+902125551122", "4915112345678", "0555111", "abc"]) expect(telefonGecerli(kotu), kotu).toBe(false);
  });
});

describe("Personel - WEB görünümü", () => {
  beforeEach(() => genisligiAyarla(1280));

  it("tablo + yan panel; roller Türkçe, ham kod yok; alt sayfa yok", async () => {
    sahteSunucu();
    sar(web(), { kullanici: sup() });
    const tablo = await screen.findByRole("table");
    expect(tablo).toHaveTextContent("Süper yönetici");
    expect(tablo).toHaveTextContent("Davet bekliyor");
    expect(tablo).not.toHaveTextContent("super_yonetici");
    expect(screen.getByRole("complementary", { name: "Personel ayrıntısı" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("ekleme: form denetimi, onay özeti, zorunlu gerekçe, Güvenlik onayı ve tekrar, bağlantı bir kez", async () => {
    const s = sahteSunucu(dogrulamaIste);
    const yenidenDogrula = vi.fn(async () => {});
    const konsol = (["log", "info", "warn", "error", "debug"] as const).map((a) => vi.spyOn(console, a));
    const u = userEvent.setup();
    sar(web(), { kullanici: sup(), api: sahteOturumApi({ yenidenDogrula }) });
    await screen.findByRole("table");

    await u.click(screen.getByRole("button", { name: "Personel ekle" }));
    const panel = screen.getByRole("complementary");
    await u.click(within(panel).getByRole("button", { name: "Devam et" }));
    expect(within(panel).getByText("En az bir rol seçin.")).toBeInTheDocument();
    expect(within(panel).getByLabelText("Ad soyad")).toHaveFocus();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await u.type(within(panel).getByLabelText("Ad soyad"), "Ayşe Can");
    await u.type(within(panel).getByLabelText("E-posta"), "ayse@ornek.test");
    await u.type(within(panel).getByLabelText("Telefon"), "05559998877");
    await u.click(within(panel).getByRole("checkbox", { name: /Finans/ }));
    await u.click(within(panel).getByRole("button", { name: "Devam et" }));

    const onay = screen.getByRole("dialog", { name: "Personeli ekle" });
    expect(onay).toHaveTextContent("Ayşe Can eklenecek. Rolleri: Finans.");
    expect(within(onay).getByLabelText("Gerekçe")).toHaveAccessibleDescription(/Kişi bilgisi yazmayın\./);
    await u.click(within(onay).getByRole("button", { name: "Personeli ekle" }));
    expect(within(onay).getByText(/Gerekçeyi en az 3/)).toBeInTheDocument();
    expect(s.yazmalar).toHaveLength(0);

    await u.type(within(onay).getByLabelText("Gerekçe"), GEREKCE);
    await u.click(within(onay).getByRole("button", { name: "Personeli ekle" }));

    const guvenlik = await screen.findByRole("dialog", { name: "Güvenlik onayı" });
    await u.type(within(guvenlik).getByLabelText("Şifre"), SIFRE);
    expect(document.documentElement.outerHTML).not.toContain(SIFRE);
    await u.click(within(guvenlik).getByRole("button", { name: "Onayla ve devam et" }));

    const davet = await screen.findByRole("dialog", { name: "Davet bağlantısı" });
    expect(yenidenDogrula).toHaveBeenCalledWith(SIFRE);
    expect(s.yazmalar).toHaveLength(2);
    expect(s.yazmalar[1]).toEqual({ yontem: "POST", yol: "/personel", govde: { adSoyad: "Ayşe Can", eposta: "ayse@ornek.test", telefon: "05559998877", roller: ["finans"], gerekce: GEREKCE } });

    expect(davet).toHaveTextContent(`${window.location.origin}/davet#${BELIRTEC}`);
    expect(davet).toHaveTextContent("Bu bağlantı bir daha gösterilmez. Kişisel kanaldan iletin.");
    izSorgula();
    for (const c of konsol) for (const cagri of c.mock.calls) expect(JSON.stringify(cagri)).not.toContain(BELIRTEC);

    // Tek seferlik: Escape kapatmaz, yalnız Kapat kapatır; kapanınca DOM'da yok ve geri gelmez.
    await u.keyboard("{Escape}");
    expect(screen.getByRole("dialog", { name: "Davet bağlantısı" })).toBeInTheDocument();
    await u.click(within(davet).getByRole("button", { name: "Kapat" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.documentElement.outerHTML).not.toContain(BELIRTEC);
    expect(await screen.findByRole("status")).toHaveTextContent("Ayşe Can eklendi.");
    expect(await screen.findByRole("button", { name: "Ayşe Can" })).toBeInTheDocument();
    izSorgula();
  });

  it("Kopyala panoya tam bağlantıyı yazar; pano yoksa elle kopyalama der", async () => {
    sahteSunucu();
    const u = userEvent.setup();
    sar(web(), { kullanici: sup() });
    await screen.findByRole("table");
    await u.click(screen.getByRole("button", { name: "Mert Aydın" }));
    await u.click(screen.getByRole("button", { name: "Daveti yenile" }));
    const onay = screen.getByRole("dialog", { name: "Daveti yenile" });
    expect(onay).toHaveTextContent("önceki bağlantı geçersiz olur");
    await u.type(within(onay).getByLabelText("Gerekçe"), GEREKCE);
    await u.click(within(onay).getByRole("button", { name: "Yeni bağlantı oluştur" }));
    const davet = await screen.findByRole("dialog", { name: "Davet bağlantısı" });

    const yaz = vi.fn(async (_m: string) => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText: yaz }, configurable: true });
    await act(async () => within(davet).getByRole("button", { name: "Kopyala" }).click());
    expect(yaz).toHaveBeenCalledWith(`${window.location.origin}/davet#${BELIRTEC}`);
    expect(within(davet).getByText("Bağlantı kopyalandı.")).toBeInTheDocument();

    yaz.mockRejectedValueOnce(new Error("izin yok"));
    await act(async () => within(davet).getByRole("button", { name: "Kopyala" }).click());
    expect(within(davet).getByRole("alert")).toHaveTextContent("elle kopyalayın");
  });

  it("rol değiştirme: özet önce → sonra, gövdede sürüm ve gerekçe", async () => {
    const s = sahteSunucu();
    const u = userEvent.setup();
    sar(web(), { kullanici: sup() });
    await screen.findByRole("table");
    await u.click(screen.getByRole("button", { name: "Elif Kaya" }));
    await u.click(screen.getByRole("button", { name: "Rolleri değiştir" }));
    const panel = screen.getByRole("complementary");
    await u.click(within(panel).getByRole("button", { name: "Devam et" }));
    expect(within(panel).getByText("Rollerde değişiklik yok.")).toBeInTheDocument();
    await u.click(within(panel).getByRole("checkbox", { name: /Destek/ }));
    await u.click(within(panel).getByRole("button", { name: "Devam et" }));
    const onay = screen.getByRole("dialog", { name: "Rolleri değiştir" });
    expect(onay).toHaveTextContent("Elif Kaya: Finans → Finans, Destek.");
    await u.type(within(onay).getByLabelText("Gerekçe"), GEREKCE);
    await u.click(within(onay).getByRole("button", { name: "Rolleri kaydet" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Elif Kaya için roller güncellendi.");
    expect(s.yazmalar[0]).toEqual({ yontem: "PUT", yol: "/personel/p2/roller", govde: { roller: ["finans", "destek"], surum: 3, gerekce: GEREKCE } });
    await waitFor(() => expect(screen.getByRole("table")).toHaveTextContent("Finans, Destek"));
  });

  it("409 CAKISMA: akış kapanır, liste yenilenir, açıklayıcı hata", async () => {
    const s = sahteSunucu(() => ({ status: 409, govde: { kod: "CAKISMA", parametreler: {} } }));
    const u = userEvent.setup();
    sar(web(), { kullanici: sup() });
    await screen.findByRole("table");
    await u.click(screen.getByRole("button", { name: "Elif Kaya" }));
    await u.click(screen.getByRole("button", { name: "Rolleri değiştir" }));
    await u.click(within(screen.getByRole("complementary")).getByRole("checkbox", { name: /Destek/ }));
    await u.click(within(screen.getByRole("complementary")).getByRole("button", { name: "Devam et" }));
    await u.type(screen.getByLabelText("Gerekçe"), GEREKCE);
    const once = s.f.mock.calls.length;
    await u.click(screen.getByRole("button", { name: "Rolleri kaydet" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Elif Kaya az önce başka biri tarafından değiştirildi");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => expect(s.f.mock.calls.slice(once).some((c) => c[0] === "/personel" && c[1]?.method === "GET")).toBe(true));
  });

  it("sunucu kuralları: son Süper yönetici ve kullanılmış e-posta Türkçe, onayda kalır", async () => {
    sahteSunucu(() => ({ status: 400, govde: { kod: "DOGRULAMA_HATASI", parametreler: { kural: "SON_SUPER_YONETICI" } } }));
    const u = userEvent.setup();
    sar(web(), { kullanici: sup() });
    await screen.findByRole("table");
    await u.click(screen.getByRole("button", { name: "Elif Kaya" }));
    await u.click(screen.getByRole("button", { name: "Pasifleştir" }));
    await u.type(screen.getByLabelText("Gerekçe"), GEREKCE);
    await u.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Pasifleştir" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(kuralMetni("SON_SUPER_YONETICI")!);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("pasifleştirme ve aktifleştirme: onay, uç, durum", async () => {
    const s = sahteSunucu();
    const u = userEvent.setup();
    sar(web(), { kullanici: sup() });
    await screen.findByRole("table");
    await u.click(screen.getByRole("button", { name: "Elif Kaya" }));
    await u.click(screen.getByRole("button", { name: "Pasifleştir" }));
    const onay = screen.getByRole("dialog", { name: "Hesabı pasifleştir" });
    expect(onay).toHaveTextContent("giriş yapamayacak");
    await u.type(within(onay).getByLabelText("Gerekçe"), GEREKCE);
    await u.click(within(onay).getByRole("button", { name: "Pasifleştir" }));
    expect(await screen.findByRole("status")).toHaveTextContent("pasifleştirildi");
    expect(s.yazmalar[0]).toEqual({ yontem: "POST", yol: "/personel/p2/pasiflestir", govde: { gerekce: GEREKCE } });
    const aktif = await screen.findByRole("button", { name: "Aktifleştir" });
    await u.click(aktif);
    await u.type(screen.getByLabelText("Gerekçe"), GEREKCE);
    await u.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Aktifleştir" }));
    await waitFor(() => expect(s.yazmalar[1]!.yol).toBe("/personel/p2/aktiflestir"));
  });

  it("kendi satırı: rol ve pasifleştirme kapalı, açıklamalı", async () => {
    sahteSunucu();
    const u = userEvent.setup();
    sar(web(), { kullanici: sup() });
    await screen.findByRole("table");
    await u.click(screen.getByRole("button", { name: "Deniz Yılmaz (siz)" }));
    const panel = screen.getByRole("complementary");
    const rol = within(panel).getByRole("button", { name: "Rolleri değiştir" });
    const pasif = within(panel).getByRole("button", { name: "Pasifleştir" });
    expect(rol).toBeDisabled();
    expect(pasif).toBeDisabled();
    expect(rol).toHaveAccessibleDescription(/Kendi rolünüzü değiştiremez/);
  });

  it("yalnız görüntüleme izni: ekleme ve işlem düğmeleri yok", async () => {
    sahteSunucu();
    const u = userEvent.setup();
    sar(web(), { kullanici: salt() });
    await screen.findByRole("table");
    expect(screen.queryByRole("button", { name: "Personel ekle" })).not.toBeInTheDocument();
    await u.click(screen.getByRole("button", { name: "Elif Kaya" }));
    expect(within(screen.getByRole("complementary")).queryByRole("button")).not.toBeInTheDocument();
  });

  it("yükleme hatası Türkçe, biçim dışı yanıt genel hata", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ personel: [{ id: 1 }] }), { status: 200 })));
    sar(web(), { kullanici: sup() });
    expect(await screen.findByRole("alert")).toHaveTextContent("Beklenmeyen bir sorun");
  });
});

describe("Personel - MOBİL görünümü", () => {
  beforeEach(() => genisligiAyarla(390));

  it("gruplu satırlar; tablo ve yan panel yok; sabit tek ana eylem", async () => {
    sahteSunucu();
    sar(mobil(), { kullanici: sup() });
    expect(await screen.findByRole("heading", { name: "Davet bekleyenler" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Aktif" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Pasif" })).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Personel ekle" })).toHaveClass("dugme-tam");
    expect(screen.getByRole("button", { name: /Elif Kaya/ })).toHaveTextContent("Finans");
  });

  it("satır: alt sayfa, ilk düğme ana eylem; rol akışı alt sayfalarla; sonuç sayfada", async () => {
    const s = sahteSunucu();
    const u = userEvent.setup();
    sar(mobil(), { kullanici: sup() });
    await u.click(await screen.findByRole("button", { name: /Elif Kaya/ }));
    const sayfa = screen.getByRole("dialog", { name: "Personel ayrıntısı" });
    const dugmeler = within(sayfa).getAllByRole("button");
    expect(dugmeler[0]).toHaveTextContent("Rolleri değiştir");
    expect(dugmeler[0]).toHaveClass("dugme");
    expect(dugmeler.slice(1).every((d) => d.className.includes("dugme-metin"))).toBe(true);
    await u.click(dugmeler[0]!);
    const rol = screen.getByRole("dialog", { name: "Rolleri değiştir" });
    await u.click(within(rol).getByRole("checkbox", { name: /Planlama/ }));
    await u.click(within(rol).getByRole("button", { name: "Devam et" }));
    const onay = await screen.findByRole("dialog", { name: "Rolleri değiştir" });
    expect(onay).toHaveTextContent("Finans → Finans, Planlama");
    await u.type(within(onay).getByLabelText("Gerekçe"), GEREKCE);
    expect(within(onay).getByLabelText("Gerekçe")).toHaveAccessibleDescription(/Kişi bilgisi yazmayın\./);
    await u.click(within(onay).getByRole("button", { name: "Rolleri kaydet" }));
    expect(await screen.findByRole("status")).toHaveTextContent("roller güncellendi");
    expect(s.yazmalar[0]!.govde).toEqual({ roller: ["finans", "planlama"], surum: 3, gerekce: GEREKCE });
  });

  it("ekleme: alt sayfada form, Güvenlik onayı, bağlantı tek sefer alt sayfada; kapanınca iz yok", async () => {
    sahteSunucu(dogrulamaIste);
    const u = userEvent.setup();
    sar(mobil(), { kullanici: sup() });
    await u.click(await screen.findByRole("button", { name: "Personel ekle" }));
    const form = screen.getByRole("dialog", { name: "Personel ekle" });
    expect(within(form).getByLabelText("Ad soyad")).toHaveFocus();
    expect(within(form).getByLabelText("Telefon")).toHaveAttribute("inputmode", "tel");
    await u.type(within(form).getByLabelText("Ad soyad"), "Ayşe Can");
    await u.type(within(form).getByLabelText("E-posta"), "ayse@ornek.test");
    await u.type(within(form).getByLabelText("Telefon"), "05559998877");
    await u.click(within(form).getByRole("checkbox", { name: /Destek/ }));
    await u.click(within(form).getByRole("button", { name: "Devam et" }));
    const onay = await screen.findByRole("dialog", { name: "Personeli ekle" });
    await u.type(within(onay).getByLabelText("Gerekçe"), GEREKCE);
    await u.click(within(onay).getByRole("button", { name: "Personeli ekle" }));
    const g = await screen.findByRole("dialog", { name: "Güvenlik onayı" });
    await u.type(within(g).getByLabelText("Şifre"), SIFRE);
    await u.click(within(g).getByRole("button", { name: "Onayla ve devam et" }));

    const davet = await screen.findByRole("dialog", { name: "Davet bağlantısı" });
    expect(davet).toHaveClass("alt-sayfa");
    expect(davet).toHaveTextContent(`/davet#${BELIRTEC}`);
    expect(davet).toHaveTextContent("Kişisel kanaldan iletin.");
    izSorgula();
    await u.click(within(davet).getByRole("button", { name: "Kapat" }));
    expect(document.documentElement.outerHTML).not.toContain(BELIRTEC);
    expect(await screen.findByRole("status")).toHaveTextContent("Ayşe Can eklendi.");
    izSorgula();
  });

  it("kendi satırı: yalnız açıklama ve Kapat", async () => {
    sahteSunucu();
    const u = userEvent.setup();
    sar(mobil(), { kullanici: sup() });
    await u.click(await screen.findByRole("button", { name: /Deniz Yılmaz/ }));
    const sayfa = screen.getByRole("dialog", { name: "Personel ayrıntısı" });
    expect(sayfa).toHaveTextContent("Kendi rolünüzü değiştiremez");
    expect(within(sayfa).getAllByRole("button").map((b) => b.textContent)).toEqual(["Kapat"]);
  });

  it("alt sayfa Escape ile kapanır, odak satıra döner", async () => {
    sahteSunucu();
    const u = userEvent.setup();
    sar(mobil(), { kullanici: sup() });
    const satir = await screen.findByRole("button", { name: /Elif Kaya/ });
    await u.click(satir);
    await u.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(satir).toHaveFocus();
  });
});

describe("Ekran kaydı", () => {
  it("izinsiz yönetici adresle gelse de erişemez", () => {
    genisligiAyarla(1280);
    sar(<Uygulama />, { kullanici: sahteKullanici("yonetici", { izinler: ["ayar.goruntule"] }), yol: "/personel" });
    expect(screen.getByRole("alert")).toHaveTextContent("erişim izniniz yok");
  });

  it("izinli yönetici kabuk içinde görür", async () => {
    genisligiAyarla(1280);
    sahteSunucu();
    sar(<Uygulama />, { kullanici: sup(), yol: "/personel" });
    expect(await screen.findByRole("table")).toBeInTheDocument();
    expect(within(screen.getByRole("navigation", { name: "Ana menü" })).getByRole("link", { name: "Personel" })).toHaveAttribute("aria-current", "page");
  });
});
