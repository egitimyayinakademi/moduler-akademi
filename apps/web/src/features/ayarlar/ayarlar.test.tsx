import { readFileSync } from "node:fs";
import { join } from "node:path";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiHata } from "../../shared/hata";
import { genisligiAyarla, sahteKullanici, sahteOturumApi, sar } from "../../test/yardimci";
import { gonderimSirasi } from "./hooks";
import { AYAR_GRUPLARI, degerYaz, metniCoz, TUM_AYARLAR } from "./katalog";
import { AyarlarMobil } from "./mobile/AyarlarMobil";
import { AyarlarWeb } from "./web/AyarlarWeb";

const SIFRE = "gizli-sifre-77";
const ZAMAN = "2026-11-06T09:00:00.000Z";

function baslangic() {
  return [
    { anahtar: "iptal.ucretsiz_sure_saat", deger: 6, birim: "saat", surum: 3, guncellemeAt: ZAMAN },
    { anahtar: "telafi.gecerlilik_gun", deger: 60, birim: "gun", surum: 1, guncellemeAt: ZAMAN },
    { anahtar: "min_katilimci.kontrol_saat", deger: 24, birim: "saat", surum: 1, guncellemeAt: ZAMAN },
    { anahtar: "katilim.girme_sure_saat", deger: 24, birim: "saat", surum: 1, guncellemeAt: ZAMAN },
    { anahtar: "hak.bitis_bildirim_gun", deger: [7, 1], birim: "gun", surum: 1, guncellemeAt: ZAMAN },
    { anahtar: "hatirlatma.saat", deger: [24, 1], birim: "saat", surum: 1, guncellemeAt: ZAMAN },
  ] as Array<{ anahtar: string; deger: number | number[]; birim: string; surum: number; guncellemeAt: string }>;
}

type PutYaniti = { status: number; govde?: unknown } | null;

/** Sözleşme fetch düzeyinde sahte: gerçek istemci kodu çalışır. `put` null dönerse kayıt başarılı sayılır. */
function sahteSunucu(put: (anahtar: string, govde: Record<string, unknown>, sira: number) => PutYaniti = () => null) {
  const ayarlar = baslangic();
  const putlar: Array<{ anahtar: string; govde: Record<string, unknown> }> = [];
  const yanit = (status: number, govde?: unknown) =>
    new Response(govde === undefined ? null : JSON.stringify(govde), { status, headers: { "Content-Type": "application/json" } });
  const fetchSahte = vi.fn(async (yol: string, secenek: RequestInit = {}) => {
    if (yol === "/ayarlar" && (secenek.method ?? "GET") === "GET") return yanit(200, { ayarlar });
    if (yol === "/yasal-metinler/yonetim") return yanit(200, { metinler: { aydinlatma: null, ders_kaydi_rizasi: null } });
    const m = /^\/ayarlar\/(.+)$/.exec(yol);
    if (m && secenek.method === "PUT") {
      const anahtar = decodeURIComponent(m[1]!);
      const govde = JSON.parse(String(secenek.body)) as Record<string, unknown>;
      putlar.push({ anahtar, govde });
      const ozel = put(anahtar, govde, putlar.length);
      if (ozel) return yanit(ozel.status, ozel.govde);
      const a = ayarlar.find((x) => x.anahtar === anahtar)!;
      a.deger = govde.deger as number;
      a.surum += 1;
      return yanit(200, { ayar: a });
    }
    return yanit(404, { kod: "BULUNAMADI", parametreler: {} });
  });
  vi.stubGlobal("fetch", fetchSahte);
  return { ayarlar, putlar, fetchSahte };
}

const duzenleyen = () => sahteKullanici("yonetici", { izinler: ["ayar.goruntule", "ayar.duzenle"] });
const dogrulamaIste = (): PutYaniti => ({ status: 403, govde: { kod: "YENIDEN_DOGRULAMA_GEREKLI", parametreler: {} } });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Ayarlar - WEB görünümü", () => {
  beforeEach(() => genisligiAyarla(1280));

  async function ciz(api = sahteOturumApi(), kullanici = duzenleyen()) {
    sar(<AyarlarWeb />, { kullanici, api, yol: "/ayarlar" });
    await screen.findByLabelText("Ücretsiz iptal süresi (saat)");
  }

  async function degistirVeOnayaGit(u: ReturnType<typeof userEvent.setup>, deger = "12") {
    const alan = screen.getByLabelText("Ücretsiz iptal süresi (saat)");
    await u.clear(alan);
    await u.type(alan, deger);
    await u.click(screen.getByRole("button", { name: "Değişiklikleri kaydet" }));
    return screen.getByRole("dialog", { name: "Değişiklikleri onayla" });
  }

  it("gruplu form ve yan panel çizer; alt sayfa yok", async () => {
    sahteSunucu();
    await ciz();
    for (const g of AYAR_GRUPLARI) expect(screen.getByRole("group", { name: g.baslik })).toBeInTheDocument();
    const panel = screen.getByRole("complementary", { name: "Değişiklik özeti" });
    expect(panel).toHaveTextContent("Henüz değişiklik yok");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("yan panel değişikliği özetler; satırdaki Geri al taslağı siler", async () => {
    const u = userEvent.setup();
    sahteSunucu();
    await ciz();
    const alan = screen.getByLabelText("Ücretsiz iptal süresi (saat)");
    await u.clear(alan);
    await u.type(alan, "12");
    const panel = screen.getByRole("complementary", { name: "Değişiklik özeti" });
    expect(panel).toHaveTextContent("6 saat → 12 saat");
    await u.click(within(panel).getByRole("button", { name: /geri al/i }));
    expect(panel).toHaveTextContent("Henüz değişiklik yok");
    expect(alan).toHaveValue("6");
  });

  it("onay özeti sonucu söyler; gerekçe zorunlu, gerekçesiz istek gitmez", async () => {
    const u = userEvent.setup();
    const s = sahteSunucu();
    await ciz();
    const onay = await degistirVeOnayaGit(u);
    expect(within(onay).getByRole("group", { name: "İşlem özeti" })).toHaveTextContent("Ücretsiz iptal süresi: 6 saat → 12 saat");
    await u.click(within(onay).getByRole("button", { name: "Ayarı kaydet" }));
    expect(within(onay).getByLabelText("Gerekçe")).toHaveAttribute("aria-invalid", "true");
    expect(within(onay).getByLabelText("Gerekçe")).toHaveFocus();
    expect(s.putlar).toHaveLength(0);
    await u.type(within(onay).getByLabelText("Gerekçe"), "  ab ");
    await u.click(within(onay).getByRole("button", { name: "Ayarı kaydet" }));
    expect(s.putlar).toHaveLength(0);
  });

  it("kayıt: doğru uç, değer, sürüm, kırpılmış gerekçe; sonra başarı metni ve taslak temiz", async () => {
    const u = userEvent.setup();
    const s = sahteSunucu();
    await ciz();
    const onay = await degistirVeOnayaGit(u);
    await u.type(within(onay).getByLabelText("Gerekçe"), "  Yeni dönem kuralı ");
    await u.click(within(onay).getByRole("button", { name: "Ayarı kaydet" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Ayar kaydedildi");
    expect(s.putlar).toEqual([{ anahtar: "iptal.ucretsiz_sure_saat", govde: { deger: 12, surum: 3, gerekce: "Yeni dönem kuralı" } }]);
    expect(s.fetchSahte.mock.calls.some(([y, o]) => y === "/ayarlar/iptal.ucretsiz_sure_saat" && (o as RequestInit).method === "PUT")).toBe(true);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("complementary")).toHaveTextContent("Henüz değişiklik yok");
    expect(screen.getByLabelText("Ücretsiz iptal süresi (saat)")).toHaveValue("12");
  });

  it("birden çok ayar: kontrol süresi uzarken önce kontrol gider; hepsi aynı gerekçe", async () => {
    const u = userEvent.setup();
    const s = sahteSunucu();
    await ciz();
    const iptal = screen.getByLabelText("Ücretsiz iptal süresi (saat)");
    await u.clear(iptal);
    await u.type(iptal, "30");
    const kontrol = screen.getByLabelText("En az öğrenci kontrolü (saat)");
    await u.clear(kontrol);
    await u.type(kontrol, "48");
    await u.click(screen.getByRole("button", { name: "Değişiklikleri kaydet" }));
    const onay = screen.getByRole("dialog");
    await u.type(within(onay).getByLabelText("Gerekçe"), "Dönem kuralı");
    await u.click(within(onay).getByRole("button", { name: "2 ayarı kaydet" }));
    expect(await screen.findByRole("status")).toHaveTextContent("2 ayar kaydedildi");
    expect(s.putlar.map((p) => p.anahtar)).toEqual(["min_katilimci.kontrol_saat", "iptal.ucretsiz_sure_saat"]);
    expect(new Set(s.putlar.map((p) => p.govde.gerekce)).size).toBe(1);
  });

  it("geçersiz değer: alan hatası, kaydet kapalı, onay açılmaz", async () => {
    const u = userEvent.setup();
    sahteSunucu();
    await ciz();
    const alan = screen.getByLabelText("Ücretsiz iptal süresi (saat)");
    await u.clear(alan);
    await u.type(alan, "500");
    expect(alan).toHaveAttribute("aria-invalid", "true");
    expect(alan).toHaveAccessibleDescription(/1 ile 168 arasında/);
    expect(screen.queryByRole("button", { name: "Değişiklikleri kaydet" })).not.toBeInTheDocument();
  });

  it("[KARAR] kuralı istemcide de görünür: kontrol iptalden uzun olmalı", async () => {
    const u = userEvent.setup();
    sahteSunucu();
    await ciz();
    const alan = screen.getByLabelText("En az öğrenci kontrolü (saat)");
    await u.clear(alan);
    await u.type(alan, "6");
    expect(alan).toHaveAccessibleDescription(/ücretsiz iptal süresinden \(6 saat\) uzun olmalı/);
    expect(screen.getByRole("button", { name: "Değişiklikleri kaydet" })).toBeDisabled();
  });

  it("409 CAKISMA: pencere kapanır, güncel değer söylenir, taslak korunur, yeni sürümle yeniden kaydedilir", async () => {
    const u = userEvent.setup();
    let ilk = true;
    const s = sahteSunucu(() => {
      if (!ilk) return null;
      ilk = false;
      s.ayarlar[0]!.deger = 8;
      s.ayarlar[0]!.surum = 4;
      return { status: 409, govde: { kod: "CAKISMA", parametreler: { guncelSurum: 4 } } };
    });
    await ciz();
    let onay = await degistirVeOnayaGit(u);
    await u.type(within(onay).getByLabelText("Gerekçe"), "Dönem kuralı");
    await u.click(within(onay).getByRole("button", { name: "Ayarı kaydet" }));
    const uyari = await screen.findByRole("alert");
    expect(uyari).toHaveTextContent("Ücretsiz iptal süresi az önce başka biri tarafından değiştirildi. Güncel değer: 8 saat.");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    const panel = screen.getByRole("complementary");
    expect(panel).toHaveTextContent("8 saat → 12 saat");

    await u.click(within(panel).getByRole("button", { name: "Değişiklikleri kaydet" }));
    onay = screen.getByRole("dialog");
    expect(within(onay).getByLabelText("Gerekçe")).toHaveValue("Dönem kuralı");
    await u.click(within(onay).getByRole("button", { name: "Ayarı kaydet" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Ayar kaydedildi");
    expect(s.putlar[1]!.govde).toMatchObject({ deger: 12, surum: 4 });
  });

  it("400 DOGRULAMA_HATASI: pencere açık kalır, metin içinde gösterilir; kural metni özel", async () => {
    const u = userEvent.setup();
    sahteSunucu(() => ({ status: 400, govde: { kod: "DOGRULAMA_HATASI", parametreler: { kural: "MIN_KONTROL_IPTALDEN_UZUN_OLMALI", minKontrolSaat: 24, ucretsizIptalSaat: 30 } } }));
    await ciz();
    const onay = await degistirVeOnayaGit(u);
    await u.type(within(onay).getByLabelText("Gerekçe"), "Dönem kuralı");
    await u.click(within(onay).getByRole("button", { name: "Ayarı kaydet" }));
    expect(await within(onay).findByRole("alert")).toHaveTextContent("En az öğrenci kontrolü (24 saat), ücretsiz iptal süresinden (30 saat) uzun olmalı.");
    expect(screen.getByRole("dialog", { name: "Değişiklikleri onayla" })).toBeInTheDocument();
  });

  it("403 YENIDEN_DOGRULAMA_GEREKLI: güvenlik onayı, başarıda aynı istek tekrarlanır", async () => {
    const u = userEvent.setup();
    let dogrulandi = false;
    const yenidenDogrula = vi.fn(async () => { dogrulandi = true; });
    const s = sahteSunucu(() => (dogrulandi ? null : dogrulamaIste()));
    await ciz(sahteOturumApi({ yenidenDogrula }));
    const onay = await degistirVeOnayaGit(u);
    await u.type(within(onay).getByLabelText("Gerekçe"), "Dönem kuralı");
    await u.click(within(onay).getByRole("button", { name: "Ayarı kaydet" }));

    const guvenlik = await screen.findByRole("dialog", { name: "Güvenlik onayı" });
    expect(within(guvenlik).getByLabelText("Şifre")).toHaveFocus();
    await u.type(within(guvenlik).getByLabelText("Şifre"), SIFRE);
    await u.click(within(guvenlik).getByRole("button", { name: "Onayla ve devam et" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Ayar kaydedildi");
    expect(yenidenDogrula).toHaveBeenCalledWith(SIFRE);
    expect(s.putlar).toHaveLength(2);
    expect(s.putlar[1]!.govde).toEqual(s.putlar[0]!.govde);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("yanlış şifre: istek tekrarlanmaz, adım açık, alan boş; vazgeçince onay özetine döner, şifre iz bırakmaz", async () => {
    const u = userEvent.setup();
    const depo = vi.spyOn(Storage.prototype, "setItem");
    const konsol = (["log", "info", "warn", "error", "debug"] as const).map((k) => vi.spyOn(console, k));
    const s = sahteSunucu(dogrulamaIste);
    await ciz(sahteOturumApi({ yenidenDogrula: async () => { throw new ApiHata("GIRIS_BASARISIZ"); } }));
    const onay = await degistirVeOnayaGit(u);
    await u.type(within(onay).getByLabelText("Gerekçe"), "Dönem kuralı");
    await u.click(within(onay).getByRole("button", { name: "Ayarı kaydet" }));
    const guvenlik = await screen.findByRole("dialog", { name: "Güvenlik onayı" });
    await u.type(within(guvenlik).getByLabelText("Şifre"), SIFRE);
    await u.click(within(guvenlik).getByRole("button", { name: "Onayla ve devam et" }));
    expect(await within(guvenlik).findByRole("alert")).toHaveTextContent("eşleşmedi");
    expect(within(guvenlik).getByLabelText("Şifre")).toHaveValue("");
    expect(s.putlar).toHaveLength(1);

    await u.click(within(guvenlik).getByRole("button", { name: "Vazgeç" }));
    const donus = screen.getByRole("dialog", { name: "Değişiklikleri onayla" });
    expect(within(donus).getByLabelText("Gerekçe")).toHaveValue("Dönem kuralı");
    const izler = JSON.stringify([depo.mock.calls, ...konsol.map((k) => k.mock.calls), s.fetchSahte.mock.calls, document.body.innerHTML]);
    expect(izler).not.toContain(SIFRE);
  });

  it("düzenleme izni yoksa alanlar kapalı, kaydetme yok", async () => {
    sahteSunucu();
    await ciz(sahteOturumApi(), sahteKullanici("yonetici", { izinler: ["ayar.goruntule"] }));
    expect(screen.getByLabelText("Ücretsiz iptal süresi (saat)")).toBeDisabled();
    expect(screen.getByRole("complementary")).toHaveTextContent("değiştirme yetkiniz yok");
  });

  it("yükleme hatası Türkçe metin ve Tekrar dene; biçim dışı yanıt kabul edilmez", async () => {
    const u = userEvent.setup();
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ayarlar: [{ anahtar: "x" }] }), { status: 200 })));
    sar(<AyarlarWeb />, { kullanici: duzenleyen(), yol: "/ayarlar" });
    expect(await screen.findByRole("alert")).toHaveTextContent("Beklenmeyen bir sorun");
    sahteSunucu();
    await u.click(screen.getByRole("button", { name: "Tekrar dene" }));
    expect(await screen.findByLabelText("Ücretsiz iptal süresi (saat)")).toBeInTheDocument();
  });
});

describe("Ayarlar - MOBİL görünümü", () => {
  beforeEach(() => genisligiAyarla(375));

  async function ciz(api = sahteOturumApi(), kullanici = duzenleyen()) {
    sar(<AyarlarMobil />, { kullanici, api, yol: "/ayarlar" });
    await screen.findByRole("button", { name: /Ücretsiz iptal süresi/ });
  }

  async function ayarSayfasiAc(u: ReturnType<typeof userEvent.setup>, deger = "12") {
    await u.click(screen.getByRole("button", { name: /Ücretsiz iptal süresi/ }));
    const sayfa = screen.getByRole("dialog", { name: "Ücretsiz iptal süresi" });
    const alan = within(sayfa).getByLabelText("Yeni değer (saat)");
    await u.clear(alan);
    await u.type(alan, deger);
    return sayfa;
  }

  it("grup listesi çizer: form, tablo ve yan panel yok; değerler birimiyle", async () => {
    sahteSunucu();
    await ciz();
    for (const g of AYAR_GRUPLARI) expect(screen.getByRole("heading", { name: g.baslik })).toBeInTheDocument();
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Ders hatırlatmaları/ })).toHaveTextContent("24 ve 1 saat");
  });

  it("satır alt sayfa açar; alan odaklı; değer değişmeden ana düğme kapalı", async () => {
    const u = userEvent.setup();
    sahteSunucu();
    await ciz();
    await u.click(screen.getByRole("button", { name: /Ücretsiz iptal süresi/ }));
    const sayfa = screen.getByRole("dialog", { name: "Ücretsiz iptal süresi" });
    expect(sayfa).toHaveClass("alt-sayfa");
    expect(within(sayfa).getByLabelText("Yeni değer (saat)")).toHaveFocus();
    expect(within(sayfa).getByRole("button", { name: "Devam et" })).toBeDisabled();
    expect(within(sayfa).getByRole("button", { name: "Devam et" })).toHaveClass("dugme-tam");
  });

  it("Vazgeç taslağı siler ve odağı satıra döndürür", async () => {
    const u = userEvent.setup();
    sahteSunucu();
    await ciz();
    const sayfa = await ayarSayfasiAc(u);
    await u.click(within(sayfa).getByRole("button", { name: "Vazgeç" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    const satir = screen.getByRole("button", { name: /Ücretsiz iptal süresi/ });
    expect(satir).toHaveTextContent("6 saat");
    expect(satir).toHaveFocus();
  });

  it("tam akış: alt sayfa → onay (gerekçe zorunlu) → 403 → güvenlik onayı → tekrar → başarı", async () => {
    const u = userEvent.setup();
    let dogrulandi = false;
    const yenidenDogrula = vi.fn(async () => { dogrulandi = true; });
    const s = sahteSunucu(() => (dogrulandi ? null : dogrulamaIste()));
    await ciz(sahteOturumApi({ yenidenDogrula }));
    const sayfa = await ayarSayfasiAc(u);
    await u.click(within(sayfa).getByRole("button", { name: "Devam et" }));

    const onay = screen.getByRole("dialog", { name: "Değişikliği onayla" });
    expect(onay).toHaveClass("alt-sayfa");
    expect(within(onay).getByRole("group", { name: "İşlem özeti" })).toHaveTextContent("6 saat → 12 saat");
    await u.click(within(onay).getByRole("button", { name: "Ayarı kaydet" }));
    expect(s.putlar).toHaveLength(0);
    await u.type(within(onay).getByLabelText("Gerekçe"), "Dönem kuralı");
    await u.click(within(onay).getByRole("button", { name: "Ayarı kaydet" }));

    const guvenlik = await screen.findByRole("dialog", { name: "Güvenlik onayı" });
    expect(guvenlik).toHaveClass("alt-sayfa");
    await u.type(within(guvenlik).getByLabelText("Şifre"), SIFRE);
    await u.click(within(guvenlik).getByRole("button", { name: "Onayla ve devam et" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Ayar kaydedildi");
    expect(yenidenDogrula).toHaveBeenCalledWith(SIFRE);
    expect(s.putlar).toHaveLength(2);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Ücretsiz iptal süresi/ })).toHaveTextContent("12 saat");
  });

  it("onaydan Geri dön düzenleme sayfasına döner, taslak korunur", async () => {
    const u = userEvent.setup();
    sahteSunucu();
    await ciz();
    const sayfa = await ayarSayfasiAc(u);
    await u.click(within(sayfa).getByRole("button", { name: "Devam et" }));
    await u.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Geri dön" }));
    expect(within(screen.getByRole("dialog", { name: "Ücretsiz iptal süresi" })).getByLabelText("Yeni değer (saat)")).toHaveValue("12");
  });

  it("409 CAKISMA: sayfalar kapanır, güncel değer söylenir, satır 'Kaydedilmedi' gösterir", async () => {
    const u = userEvent.setup();
    const s = sahteSunucu(() => {
      s.ayarlar[0]!.deger = 8;
      s.ayarlar[0]!.surum = 4;
      return { status: 409, govde: { kod: "CAKISMA", parametreler: {} } };
    });
    await ciz();
    const sayfa = await ayarSayfasiAc(u);
    await u.click(within(sayfa).getByRole("button", { name: "Devam et" }));
    const onay = screen.getByRole("dialog");
    await u.type(within(onay).getByLabelText("Gerekçe"), "Dönem kuralı");
    await u.click(within(onay).getByRole("button", { name: "Ayarı kaydet" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Güncel değer: 8 saat");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: /Ücretsiz iptal süresi/ })).toHaveTextContent("Kaydedilmedi");
  });

  it("düzenleme izni yoksa alt sayfa salt okunur", async () => {
    const u = userEvent.setup();
    sahteSunucu();
    await ciz(sahteOturumApi(), sahteKullanici("yonetici", { izinler: ["ayar.goruntule"] }));
    await u.click(screen.getByRole("button", { name: /Ücretsiz iptal süresi/ }));
    const sayfa = screen.getByRole("dialog");
    expect(within(sayfa).queryByRole("textbox")).not.toBeInTheDocument();
    expect(within(sayfa).getByRole("button", { name: "Kapat" })).toBeInTheDocument();
  });
});

describe("Ayarlar - çekirdek", () => {
  const liste = TUM_AYARLAR.find((t) => t.liste)!;
  const tekil = TUM_AYARLAR.find((t) => !t.liste)!;

  it("metniCoz: tek değer, aralık, tam sayı", () => {
    expect(metniCoz(tekil, " 12 ")).toEqual({ deger: 12 });
    expect(metniCoz(tekil, "").hata).toBe("Bir değer girin.");
    expect(metniCoz(tekil, "1,5").hata).toBeTruthy();
    expect(metniCoz(tekil, "abc").hata).toBe("Yalnız tam sayı girin.");
    expect(metniCoz(tekil, "0").hata).toMatch(/arasında olmalı/);
  });

  it("metniCoz: liste sıralanır, yinelenen ve 5'ten fazlası reddedilir", () => {
    expect(metniCoz(liste, "1, 24")).toEqual({ deger: [24, 1] });
    expect(metniCoz(liste, "24, 24").hata).toMatch(/iki kez/);
    expect(metniCoz(liste, "1,2,3,4,5,6").hata).toMatch(/En çok 5/);
  });

  it("degerYaz Türkçe birim", () => {
    expect(degerYaz(60, "gun")).toBe("60 gün");
    expect(degerYaz([24, 1], "saat")).toBe("24 ve 1 saat");
    expect(degerYaz([7, 3, 1], "gun")).toBe("7, 3 ve 1 gün");
  });

  it("gonderimSirasi: kontrol uzuyorsa önce kontrol, değilse önce iptal", () => {
    const isler = [{ anahtar: "iptal.ucretsiz_sure_saat" }, { anahtar: "telafi.gecerlilik_gun" }, { anahtar: "min_katilimci.kontrol_saat" }];
    expect(gonderimSirasi(isler, true)[0]!.anahtar).toBe("min_katilimci.kontrol_saat");
    expect(gonderimSirasi(isler, false)[0]!.anahtar).toBe("iptal.ucretsiz_sure_saat");
  });

  it("katalog sözleşmeyle aynı: anahtarlar ve aralıklar packages/shared/src/ayar.ts ile eşleşir", () => {
    const kaynak = readFileSync(join(__dirname, "../../../../../packages/shared/src/ayar.ts"), "utf8");
    const satirlar = [...kaynak.matchAll(/"([a-z_.]+)": \{ birim: "(saat|gun)", varsayilan: [^,\]]+(?:, \d+\])?, sema: (tamSayi|tamSayiListesi)\((\d+), (\d+)\) \}/g)];
    expect(satirlar).toHaveLength(6);
    expect(TUM_AYARLAR.map((t) => t.anahtar).sort()).toEqual(satirlar.map((m) => m[1]).sort());
    for (const m of satirlar) {
      const t = TUM_AYARLAR.find((x) => x.anahtar === m[1])!;
      expect([t.enAz, t.enCok, !!t.liste], t.anahtar).toEqual([Number(m[4]), Number(m[5]), m[3] === "tamSayiListesi"]);
    }
  });
});
