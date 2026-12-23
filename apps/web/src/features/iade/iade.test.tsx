import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { onbellekTemizle } from "../../shared/sorgu";
import { sahteKullanici, sar } from "../../test/yardimci";
import type { HakDuzeltmeGorunumu, IadeOnizlemeGorunumu, IadeTalebiGorunumu } from "./api";
import { IadeSaglayici } from "./hooks";
import { IadeMobil } from "./mobile/IadeMobil";
import { adetCoz, bankaRefHatasi, hesapDegistiMi, iptalEdebilir, istenenDersCoz, kararEngeli, kayitlariSirala, tamamlayabilir, type Kayit } from "./model";
import { IadeWeb } from "./web/IadeWeb";

const yanit = (status: number, govde?: unknown) => new Response(govde === undefined ? null : JSON.stringify(govde), { status });

const iade = (id: string, o: Partial<IadeTalebiGorunumu> = {}): IadeTalebiGorunumu => ({
  id, ogrenciPaketiId: `p-${id}`, ogrenciId: `og-${id}`, istenenDers: 3, hesapKurus: 300_000, formulSurumu: 1, durum: "bekliyor", kaynak: "personel", gerekce: "Taşınıyor",
  talepEdenId: "baska", onaylayanId: null, onayAt: null, karar: null, bankaReferansi: null, tamamlayanId: null, tamamlanmaAt: null, olusmaAt: "2026-11-27T10:00:00Z", ...o,
});
const duz = (id: string, o: Partial<HakDuzeltmeGorunumu> = {}): HakDuzeltmeGorunumu => ({
  id, ogrenciPaketiId: `p-${id}`, ogrenciId: `og-${id}`, adet: -2, gerekce: "Yanlış bildirim", durum: "bekliyor", talepEdenId: "baska", onaylayanId: null, onayAt: null, karar: null,
  olusmaAt: "2026-11-26T10:00:00Z", ...o,
});
const onizleme = (o: Partial<IadeOnizlemeGorunumu> = {}): IadeOnizlemeGorunumu => ({
  ogrenciPaketiId: "p", odenenNetKurus: 800_000, paketDersSayisi: 8, kullanilmayanDers: 3, iadeDers: 3, iadeKurus: 300_000, kalanIadeDers: 0, kalanIadeKurus: 500_000, formulSurumu: 1,
  istisnaHakSayisi: 0, ...o,
});

function sahteSunucu(s: { iadeler?: IadeTalebiGorunumu[]; duzeltmeler?: HakDuzeltmeGorunumu[]; onizleme?: IadeOnizlemeGorunumu } = {}) {
  const yazmalar: Array<{ yol: string; g: Record<string, unknown>; basliklar: Record<string, string> }> = [];
  const okumalar: string[] = [];
  const iadeler = s.iadeler ?? [iade("a")];
  const duzeltmeler = s.duzeltmeler ?? [];
  vi.stubGlobal("fetch", vi.fn(async (yol: string, r: RequestInit = {}) => {
    if ((r.method ?? "GET") === "GET") {
      okumalar.push(yol);
      if (yol.startsWith("/iadeler/onizleme")) return yanit(200, { onizleme: s.onizleme ?? onizleme() });
      if (yol.startsWith("/iadeler")) return yanit(200, { iadeler });
      if (yol.startsWith("/hak-duzeltmeleri")) return yanit(200, { duzeltmeler });
      if (yol.startsWith("/satislar")) {
        return yanit(200, { satislar: [{ id: "s1", ogrenciId: "og-x", dersSayisi: 8, dersTuru: "bireysel", netKurus: 800_000, olusmaAt: "2026-11-20T10:00:00Z", odeme: { ogrenciPaketiId: "pk-1" } }] });
      }
      if (yol.startsWith("/ogrenciler")) {
        const ids = new Set([...iadeler.map((x) => x.ogrenciId), ...duzeltmeler.map((x) => x.ogrenciId), "og-x"]);
        return yanit(200, { ogrenciler: [...ids].map((id) => ({ id, adSoyad: `Ad ${id}`, yasSinifi: "yas_18_arti", hesapDurumu: "aktif", yaklasanDers: null })) });
      }
      return yanit(404, { kod: "BULUNAMADI", parametreler: {} });
    }
    yazmalar.push({ yol, g: JSON.parse(String(r.body)) as Record<string, unknown>, basliklar: (r.headers ?? {}) as Record<string, string> });
    return yanit(200, {});
  }));
  return { yazmalar, okumalar };
}

const TAM_IZIN = ["finans.goruntule", "finans.duzenle", "iade.talep", "iade.onayla", "hak.duzelt", "hak.duzelt.onayla", "ogrenci.goruntule"];
const yonetici = sahteKullanici("yonetici", { izinler: TAM_IZIN });
const agac = (G: () => React.JSX.Element) => <IadeSaglayici><Routes><Route path="/finans/iade" element={<G />} /></Routes></IadeSaglayici>;
const ac = (G: () => React.JSX.Element, kullanici = yonetici) => sar(agac(G), { kullanici, yol: "/finans/iade" });

afterEach(() => { vi.unstubAllGlobals(); onbellekTemizle(); });

const ik = (v: IadeTalebiGorunumu): Kayit => ({ tur: "iade", v });
const dk = (v: HakDuzeltmeGorunumu): Kayit => ({ tur: "duzeltme", v });

describe("iade modeli", () => {
  it("iki kişi: talebi açan karar veremez; yetkisi olmayana neden yazılır", () => {
    expect(kararEngeli(ik(iade("a", { talepEdenId: "k1" })), "k1", TAM_IZIN)).toMatch(/siz açtınız/);
    expect(kararEngeli(ik(iade("a")), "k1", TAM_IZIN)).toBeNull();
    expect(kararEngeli(ik(iade("a")), "k1", ["finans.goruntule"])).toMatch(/yetkiniz yok/);
    expect(kararEngeli(dk(duz("d", { talepEdenId: "k1" })), "k1", TAM_IZIN)).toMatch(/siz açtınız/);
    expect(kararEngeli(dk(duz("d")), "k1", ["hak.duzelt"])).toMatch(/yetkiniz yok/);
  });
  it("iptal: talebi açan ya da onay yetkilisi; tamamlama yalnız onaylanmış iadede ve finans.duzenle ile", () => {
    expect(iptalEdebilir(ik(iade("a", { talepEdenId: "k1" })), "k1", ["iade.talep"])).toBe(true);
    expect(iptalEdebilir(ik(iade("a")), "k1", ["iade.talep"])).toBe(false);
    expect(iptalEdebilir(ik(iade("a", { durum: "tamamlandi" })), "k1", TAM_IZIN)).toBe(false);
    expect(tamamlayabilir(ik(iade("a", { durum: "onaylandi" })), ["finans.duzenle"])).toBe(true);
    expect(tamamlayabilir(ik(iade("a", { durum: "bekliyor" })), ["finans.duzenle"])).toBe(false);
    expect(tamamlayabilir(ik(iade("a", { durum: "onaylandi" })), ["iade.onayla"])).toBe(false);
  });
  it("sıralama: açıklar en eski önce, kapananlar en yeni önce; onaylanmış iade açıktır", () => {
    const { acik, kapali } = kayitlariSirala(
      [iade("yeni", { olusmaAt: "2026-11-27T12:00:00Z" }), iade("eski", { olusmaAt: "2026-11-20T12:00:00Z", durum: "onaylandi" }), iade("bitti", { durum: "tamamlandi", tamamlanmaAt: "2026-11-27T13:00:00Z" })],
      [duz("ret", { durum: "reddedildi", karar: { veren: "x", at: "2026-11-26T00:00:00Z", neden: "hayır" } })],
    );
    expect(acik.map((k) => k.v.id)).toEqual(["eski", "yeni"]);
    expect(kapali.map((k) => k.v.id)).toEqual(["bitti", "ret"]);
  });
  it("girdi çözümleri ve hesap sapması", () => {
    expect(istenenDersCoz("", 3)).toEqual({ deger: null });
    expect(istenenDersCoz("4", 3).hata).toMatch(/En çok 3/);
    expect(istenenDersCoz("2", 3)).toEqual({ deger: 2 });
    expect(adetCoz("−2")).toEqual({ deger: -2 });
    expect(adetCoz("+1")).toEqual({ deger: 1 });
    expect(adetCoz("0").hata).toMatch(/0 olamaz/);
    expect(adetCoz("1.5").hata).toBeDefined();
    expect(bankaRefHatasi(" ab ")).toBeDefined();
    expect(bankaRefHatasi("EFT-1")).toBeUndefined();
    expect(hesapDegistiMi(iade("a"), onizleme())).toBe(false);
    expect(hesapDegistiMi(iade("a"), onizleme({ iadeDers: 2, iadeKurus: 200_000 }))).toBe(true);
    expect(hesapDegistiMi(iade("a", { durum: "tamamlandi" }), onizleme({ iadeDers: 0 }))).toBe(false);
  });
});

describe("Finans > İade ve düzeltme (web)", () => {
  it("başkasının talebi onaylanır: gerekçe sorulmaz, boş gövde ve idempotency anahtarı gider", async () => {
    const { yazmalar } = sahteSunucu();
    const u = userEvent.setup();
    ac(IadeWeb);
    expect(await screen.findByText(/İade talebi · Ad og-a/)).toBeTruthy();
    await u.click(await screen.findByRole("button", { name: "Onayla…" }));
    expect(screen.queryByLabelText(/Gerekçe/)).toBeNull();
    await u.click(screen.getAllByRole("button", { name: "Onayla" }).at(-1)!);
    await waitFor(() => expect(yazmalar).toHaveLength(1));
    expect(yazmalar[0]!.yol).toBe("/iadeler/a/onayla");
    expect(yazmalar[0]!.g).toEqual({});
    expect(JSON.stringify(yazmalar[0]!.basliklar)).toContain("Idempotency-Key");
  });

  it("kendi açtığı talepte onay/ret yok, nedeni yazılı; iptal açık", async () => {
    const { yazmalar } = sahteSunucu({ iadeler: [iade("a", { talepEdenId: "k1" })] });
    ac(IadeWeb, sahteKullanici("yonetici", { id: "k1", izinler: TAM_IZIN }));
    expect(await screen.findByText(/Bu talebi siz açtınız/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Onayla…" })).toBeNull();
    expect(screen.getByRole("button", { name: "Talebi iptal et" })).toBeTruthy();
    expect(yazmalar).toHaveLength(0);
  });

  it("talepten sonra hesap değiştiyse uyarı çıkar ve onay kapalı", async () => {
    sahteSunucu({ onizleme: onizleme({ iadeDers: 2, iadeKurus: 200_000 }) });
    ac(IadeWeb);
    expect(await screen.findByText(/Kalan hak talepten sonra değişti/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Onayla…" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("ret gerekçe ister ve gerekçeyle gider", async () => {
    const { yazmalar } = sahteSunucu();
    const u = userEvent.setup();
    ac(IadeWeb);
    await u.click(await screen.findByRole("button", { name: "Reddet…" }));
    await u.click(screen.getAllByRole("button", { name: "Reddet" }).at(-1)!);
    expect(await screen.findByText(/en az 3 karakter/)).toBeTruthy();
    expect(yazmalar).toHaveLength(0);
    await u.type(screen.getByLabelText(/Gerekçe/), "Paket süresi dolmuş");
    await u.click(screen.getAllByRole("button", { name: "Reddet" }).at(-1)!);
    await waitFor(() => expect(yazmalar).toHaveLength(1));
    expect(yazmalar[0]!.yol).toBe("/iadeler/a/reddet");
    expect(yazmalar[0]!.g).toEqual({ gerekce: "Paket süresi dolmuş" });
  });

  it("iade yapıldı: banka referansı zorunlu, onay penceresinden sonra referansla gider", async () => {
    const { yazmalar } = sahteSunucu({ iadeler: [iade("a", { durum: "onaylandi", onaylayanId: "k1" })] });
    const u = userEvent.setup();
    ac(IadeWeb);
    await u.click(await screen.findByRole("button", { name: "İade yapıldı…" }));
    expect(await screen.findByText(/Banka referansını yazın/)).toBeTruthy();
    await u.type(screen.getByLabelText("Banka referansı"), "EFT-2026-1");
    await u.click(screen.getByRole("button", { name: "İade yapıldı…" }));
    await u.click(await screen.findByRole("button", { name: "Kaydı kapat" }));
    await waitFor(() => expect(yazmalar).toHaveLength(1));
    expect(yazmalar[0]!.yol).toBe("/iadeler/a/tamamla");
    expect(yazmalar[0]!.g).toEqual({ bankaReferansi: "EFT-2026-1" });
  });

  it("yeni iade talebi: öğrenci → paket → önizleme → gerekçe; tutar gönderilmez", async () => {
    const { yazmalar } = sahteSunucu({ iadeler: [] });
    const u = userEvent.setup();
    ac(IadeWeb);
    await u.click(await screen.findByRole("button", { name: "Yeni iade talebi" }));
    await u.selectOptions(await screen.findByLabelText("Öğrenci"), "og-x");
    await u.selectOptions(await screen.findByLabelText("Paket"), "pk-1");
    expect(await screen.findByText(/iade edilebilir: 3 ders/)).toBeTruthy();
    await u.click(screen.getByRole("button", { name: "Talebi aç…" }));
    await u.type(await screen.findByLabelText(/Gerekçe/), "Öğrenci taşınıyor");
    await u.click(screen.getAllByRole("button", { name: "Talebi aç" }).at(-1)!);
    await waitFor(() => expect(yazmalar).toHaveLength(1));
    expect(yazmalar[0]!.yol).toBe("/iadeler");
    expect(yazmalar[0]!.g).toEqual({ ogrenciPaketiId: "pk-1", gerekce: "Öğrenci taşınıyor" });
  });

  it("hak düzeltme talebi işaretli adetle gider; finans rolü düzeltmeyi görmez", async () => {
    const { yazmalar } = sahteSunucu({ iadeler: [] });
    const u = userEvent.setup();
    ac(IadeWeb);
    await u.click(await screen.findByRole("button", { name: "Hak düzeltme talebi" }));
    await u.selectOptions(await screen.findByLabelText("Öğrenci"), "og-x");
    await u.selectOptions(await screen.findByLabelText("Paket"), "pk-1");
    await u.type(screen.getByLabelText("Düzeltme (ders)"), "-1");
    await u.click(screen.getByRole("button", { name: "Talebi aç…" }));
    await u.type(await screen.findByLabelText(/Gerekçe/), "Yanlış yapamadım bildirimi");
    await u.click(screen.getAllByRole("button", { name: "Talebi aç" }).at(-1)!);
    await waitFor(() => expect(yazmalar).toHaveLength(1));
    expect(yazmalar[0]!.yol).toBe("/hak-duzeltmeleri");
    expect(yazmalar[0]!.g).toEqual({ ogrenciPaketiId: "pk-1", adet: -1, gerekce: "Yanlış yapamadım bildirimi" });
  });

  it("finans rolü: düzeltme listesi istenmez, düzeltme düğmesi yok", async () => {
    const { okumalar } = sahteSunucu();
    ac(IadeWeb, sahteKullanici("yonetici", { izinler: ["finans.goruntule", "finans.duzenle", "iade.talep", "iade.onayla", "ogrenci.goruntule"] }));
    await screen.findByRole("button", { name: "Yeni iade talebi" });
    expect(screen.queryByRole("button", { name: "Hak düzeltme talebi" })).toBeNull();
    expect(okumalar.some((y) => y.startsWith("/hak-duzeltmeleri"))).toBe(false);
  });
});

describe("Finans > İade ve düzeltme (mobil)", () => {
  it("listeden talebe girer, düzeltmeyi tam genişlik düğmeyle onaylar", async () => {
    const { yazmalar } = sahteSunucu({ iadeler: [], duzeltmeler: [duz("d")] });
    const u = userEvent.setup();
    ac(IadeMobil);
    await u.click(await screen.findByRole("button", { name: /Ad og-d · hak düzeltme −2/ }));
    expect(await screen.findByText("Yanlış bildirim")).toBeTruthy();
    await u.click(screen.getByRole("button", { name: "Onayla…" }));
    await u.click(screen.getAllByRole("button", { name: "Onayla" }).at(-1)!);
    await waitFor(() => expect(yazmalar).toHaveLength(1));
    expect(yazmalar[0]!.yol).toBe("/hak-duzeltmeleri/d/onayla");
    expect(yazmalar[0]!.g).toEqual({});
  });
});
