import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { onbellekTemizle } from "../../shared/sorgu";
import { sahteKullanici, sahteOturumApi, sar } from "../../test/yardimci";
import type { SatisGorunumu } from "./api";
import { FinansSaglayici } from "./hooks";
import { FinansMobil } from "./mobile/FinansMobil";
import { dekontEksik, gecenSure, kuyrukOzeti, onayEngeli } from "./model";
import { FinansWeb } from "./web/FinansWeb";

const yanit = (status: number, govde?: unknown) => new Response(govde === undefined ? null : JSON.stringify(govde), { status });
const dekont = { id: "d1", tur: "pdf" as const, bayt: 184_000, olusmaAt: "2026-11-27T09:00:00Z" };
const satis = (id: string, o: Partial<SatisGorunumu>, od: Record<string, unknown> = {}): SatisGorunumu => ({
  id, ogrenciId: `og-${id}`, paketTanimiId: "p1", dersSayisi: 8, gecerlilikGun: 90, dersTuru: "bireysel", bransId: "b1", listeKurus: 800_000, indirimKurus: 0, netKurus: 800_000,
  durum: "odeme_bekliyor", olusturanId: "baska", olusmaAt: "2026-11-27T10:00:00Z", yerTutmaSayisi: 2,
  odeme: { id: `o-${id}`, satisId: id, yontem: "havale", tutarKurus: 800_000, durum: "kontrol", eslestirmeKodu: `AKD-${id}`, referans: null, notMetni: null, retNedeni: null, kararVerenId: null, kararAt: null, ogrenciPaketiId: null, araNot: null, dekont, olusmaAt: "2026-11-27T10:00:00Z", ...od },
  ...o,
}) as SatisGorunumu;

const LISTE = [
  satis("yeni", { olusmaAt: "2026-11-27T12:00:00Z" }),
  satis("eski", { olusmaAt: "2026-11-25T12:00:00Z" }),
];

function sahteSunucu(liste: SatisGorunumu[] = LISTE, dortGoz = 1, sifreVar: () => boolean = () => true) {
  const yazmalar: Array<{ yol: string; g: Record<string, unknown>; basliklar: Record<string, string> }> = [];
  vi.stubGlobal("fetch", vi.fn(async (yol: string, s: RequestInit = {}) => {
    if ((s.method ?? "GET") === "GET") {
      if (yol.startsWith("/satislar")) return yanit(200, { satislar: liste });
      if (yol.startsWith("/ogrenciler")) return yanit(200, { ogrenciler: liste.map((x) => ({ id: x.ogrenciId, adSoyad: `Ad ${x.id}`, yasSinifi: "yas_18_arti", hesapDurumu: "aktif", yaklasanDers: null })) });
      if (yol === "/finans-ayarlari") return yanit(200, { ayarlar: [{ anahtar: "odeme.dort_goz", deger: dortGoz, surum: 1 }, { anahtar: "satis.indirim_tavan_yuzde", deger: 20, surum: 1 }] });
      return yanit(404, { kod: "BULUNAMADI", parametreler: {} });
    }
    yazmalar.push({ yol, g: JSON.parse(String(s.body)) as Record<string, unknown>, basliklar: (s.headers ?? {}) as Record<string, string> });
    if (yol.endsWith("/onayla") && !sifreVar()) return yanit(403, { kod: "YENIDEN_DOGRULAMA_GEREKLI", parametreler: {} });
    return yanit(200, { satis: liste[0] });
  }));
  return { yazmalar };
}

const yetkili = sahteKullanici("yonetici", { izinler: ["finans.goruntule", "finans.duzenle"] });
const agac = (G: () => React.JSX.Element) => <FinansSaglayici><Routes><Route path="/finans" element={<G />} /></Routes></FinansSaglayici>;
const ac = (G: () => React.JSX.Element) => sar(agac(G), { kullanici: yetkili, yol: "/finans" });

afterEach(() => { vi.unstubAllGlobals(); onbellekTemizle(); });

describe("finans modeli", () => {
  it("dört göz: kendi satışı onaylanamaz; havalede dekont yoksa onay kapalı; elden dekont istemez", () => {
    expect(onayEngeli(satis("a", { olusturanId: "k1" }), "k1")).toMatch(/siz kaydettiniz/);
    expect(onayEngeli(satis("a", {}), "k1")).toBeNull();
    expect(onayEngeli(satis("k", {}, { yontem: "kart" }), "k1")).toMatch(/iyzico/);
    const dekontsuz = satis("b", {}, { dekont: null, durum: "bekleniyor" });
    expect(dekontEksik(dekontsuz)).toBe(true);
    expect(onayEngeli(dekontsuz, "k1")).toMatch(/dekont/);
    expect(dekontEksik(satis("c", {}, { yontem: "elden", dekont: null }))).toBe(false);
  });
  it("süre ve kuyruk özeti", () => {
    const simdi = Date.parse("2026-11-27T13:00:00Z");
    expect(gecenSure("2026-11-27T12:59:30Z", simdi)).toBe("az önce");
    expect(gecenSure("2026-11-27T10:00:00Z", simdi)).toBe("3 sa önce");
    expect(gecenSure("2026-11-25T13:00:00Z", simdi)).toBe("2 gün önce");
    expect(kuyrukOzeti([LISTE[1]!, LISTE[0]!], simdi)).toContain("Toplam 2 bekleyen");
    expect(kuyrukOzeti([], simdi)).toBe("");
  });
});

describe("Finans > Bekleyenler (web)", () => {
  it("en eski üstte listelenir ve ilk kayıt seçilir", async () => {
    sahteSunucu();
    ac(FinansWeb);
    const dugmeler = await screen.findAllByRole("button", { name: /Ad (eski|yeni)/ });
    expect(dugmeler[0]!.textContent).toContain("Ad eski");
    expect(await screen.findByText("AKD-eski")).toBeTruthy();
  });

  it("onay, idempotency anahtarıyla doğru uca gider", async () => {
    const { yazmalar } = sahteSunucu();
    const u = userEvent.setup();
    ac(FinansWeb);
    await u.click(await screen.findByRole("button", { name: "Onayla…" }));
    expect(yazmalar).toHaveLength(0);
    expect(screen.queryByLabelText(/Gerekçe/)).toBeNull();
    await u.click(await screen.findByRole("button", { name: "Ödemeyi onayla" }));
    await waitFor(() => expect(yazmalar).toHaveLength(1));
    expect(yazmalar[0]!.yol).toBe("/odemeler/o-eski/onayla");
    expect(JSON.stringify(yazmalar[0]!.basliklar)).toContain("Idempotency-Key");
    expect(await screen.findByText(/Ad eski · .* onaylandı\. Ödeme başarılı sayılır/)).toBeTruthy();
  });

  it("şifre süresi geçmişse onay şifre ister, şifreden sonra aynı ödeme onaylanır", async () => {
    let verildi = false;
    const { yazmalar } = sahteSunucu(LISTE, 1, () => verildi);
    const yenidenDogrula = vi.fn(async () => { verildi = true; });
    const u = userEvent.setup();
    sar(agac(FinansWeb), { kullanici: yetkili, yol: "/finans", api: sahteOturumApi({ yenidenDogrula }) });
    await u.click(await screen.findByRole("button", { name: "Onayla…" }));
    await u.click(await screen.findByRole("button", { name: "Ödemeyi onayla" }));
    await u.type(await screen.findByLabelText(/Şifre/), "deneme-parolasi");
    await u.click(screen.getByRole("button", { name: "Onayla ve devam et" }));
    await screen.findByText(/Ad eski · .* onaylandı/);
    expect(yazmalar.map((y) => y.yol)).toEqual(["/odemeler/o-eski/onayla", "/odemeler/o-eski/onayla"]);
    expect(yenidenDogrula).toHaveBeenCalledWith("deneme-parolasi");
  });

  it("kendi açtığı satışta onay düğmesi kapalı ve neden yazılı; istek gitmez", async () => {
    const { yazmalar } = sahteSunucu([satis("kendi", { olusturanId: "k1" })]);
    ac(FinansWeb);
    const d = await screen.findByRole("button", { name: "Onayla…" });
    expect((d as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/Bu satışı siz kaydettiniz/)).toBeTruthy();
    expect(yazmalar).toHaveLength(0);
  });

  it("ikinci kişi kuralı kapalıysa satışı kaydeden de onaylayabilir", async () => {
    sahteSunucu([satis("kendi", { olusturanId: "k1" })], 0);
    ac(FinansWeb);
    await waitFor(() => expect(screen.getByRole("button", { name: "Onayla…" })).toBeEnabled());
    expect(screen.queryByText(/Bu satışı siz kaydettiniz/)).toBeNull();
  });

  it("havalede dekont yoksa onay kapalı", async () => {
    sahteSunucu([satis("d", {}, { dekont: null, durum: "bekleniyor" })]);
    ac(FinansWeb);
    const d = await screen.findByRole("button", { name: "Onayla…" });
    expect((d as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/Dekont henüz yüklenmedi/)).toBeTruthy();
  });

  it("ret gerekçe ister ve gerekçeyle gönderilir", async () => {
    const { yazmalar } = sahteSunucu();
    const u = userEvent.setup();
    ac(FinansWeb);
    await u.click(await screen.findByRole("button", { name: "Reddet…" }));
    await u.type(await screen.findByLabelText(/Gerekçe/), "Tutar dekontla uyuşmuyor");
    await u.click(screen.getAllByRole("button", { name: "Reddet" }).at(-1)!);
    await waitFor(() => expect(yazmalar).toHaveLength(1));
    expect(yazmalar[0]!.yol).toBe("/odemeler/o-eski/reddet");
    expect(yazmalar[0]!.g).toEqual({ gerekce: "Tutar dekontla uyuşmuyor" });
  });

  it("eksik bilgi isteği durum ve gerekçeyle gider", async () => {
    const { yazmalar } = sahteSunucu();
    const u = userEvent.setup();
    ac(FinansWeb);
    await u.click(await screen.findByRole("button", { name: "Eksik bilgi iste…" }));
    await u.type(await screen.findByLabelText(/Gerekçe/), "Açıklama kodu görünmüyor");
    await u.click(screen.getAllByRole("button", { name: "Gönder" }).at(-1)!);
    await waitFor(() => expect(yazmalar).toHaveLength(1));
    expect(yazmalar[0]!.yol).toBe("/odemeler/o-eski/incele");
    expect(yazmalar[0]!.g).toEqual({ durum: "eksik_bilgi", gerekce: "Açıklama kodu görünmüyor" });
  });

  it("kuyruk boşsa boş durum metni", async () => {
    sahteSunucu([]);
    ac(FinansWeb);
    expect(await screen.findByText("Bekleyen ödeme yok")).toBeTruthy();
  });
});

describe("Finans > Bekleyenler (mobil)", () => {
  it("tek kart gösterir, Sonraki ile sıradakine geçer, onay tam genişlik", async () => {
    const { yazmalar } = sahteSunucu();
    const u = userEvent.setup();
    ac(FinansMobil);
    await screen.findByText("AKD-eski");
    expect(screen.getByText("1 / 2")).toBeTruthy();
    await u.click(screen.getByRole("button", { name: "Sonraki" }));
    await screen.findByText("AKD-yeni");
    await u.click(screen.getByRole("button", { name: "Onayla…" }));
    await u.click(await screen.findByRole("button", { name: "Ödemeyi onayla" }));
    await waitFor(() => expect(yazmalar).toHaveLength(1));
    expect(yazmalar[0]!.yol).toBe("/odemeler/o-yeni/onayla");
  });
});
