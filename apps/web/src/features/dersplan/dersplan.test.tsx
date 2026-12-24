import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { onbellekTemizle } from "../../shared/sorgu";
import { sahteKullanici, sahteOturumApi, sar } from "../../test/yardimci";
import { DerslerSaglayici } from "../ders/saglayici";
import { DerslerMobil } from "../ders/mobile/DerslerMobil";
import { DerslerWeb } from "../ders/web/DerslerWeb";
import { BOS_FORM, formHatalari, yerelAn } from "./hooks";

const yanit = (status: number, govde?: unknown) => new Response(govde === undefined ? null : JSON.stringify(govde), { status });
const kurs = { id: "k1", bransId: "b1", ad: "Fizik 9", varsayilanTur: "grup", varsayilanSureDk: 60, varsayilanMin: 2, varsayilanMax: 6, aktif: true, surum: 1 };
const ogretmen = (id: string, ad: string, bransId: string) => ({ id, kullaniciId: `u${id}`, adSoyad: ad, durum: "aktif", hesapDurumu: "aktif", branslar: [{ id: bransId, ad: "x" }], baglantiVar: true, surum: 1 });

function sunucu(o: { onizleme?: (g: Record<string, unknown>) => { status: number; govde?: unknown }; yazma?: { status: number; govde?: unknown } } = {}) {
  const yazmalar: Array<{ yol: string; g: Record<string, unknown> }> = [];
  vi.stubGlobal("fetch", vi.fn(async (yol: string, s: RequestInit = {}) => {
    const yontem = s.method ?? "GET";
    if (yontem === "GET") {
      if (yol.startsWith("/kurslar")) return yanit(200, { kurslar: [kurs, { ...kurs, id: "k2", ad: "Pasif kurs", aktif: false }] });
      if (yol.startsWith("/ogretmenler")) return yanit(200, { ogretmenler: [ogretmen("t1", "Ayşe Hoca", "b1"), ogretmen("t2", "Mert Aydın", "b2")] });
      if (yol.startsWith("/ders-oturumlari")) return yanit(200, { oturumlar: [], baslangicAt: "x", bitisAt: "y", kesildi: false });
      return yanit(404, { kod: "BULUNAMADI", parametreler: {} });
    }
    const g = JSON.parse(String(s.body ?? "{}")) as Record<string, unknown>;
    if (yol === "/ders-serileri/onizleme") {
      const ozel = o.onizleme?.(g);
      if (ozel) return yanit(ozel.status, ozel.govde);
      const n = g.haftaSayisi as number;
      return yanit(200, { sureDk: 60, tarihler: Array.from({ length: n }, (_, i) => ({ sira: i + 1, baslangicAt: new Date(Date.parse(yerelAn(String(g.ilkGun), String(g.yerelSaat))) + i * 7 * 86_400_000).toISOString(), cakisma: null })) });
    }
    yazmalar.push({ yol, g });
    if (o.yazma) return yanit(o.yazma.status, o.yazma.govde);
    return yanit(200, yol === "/ders-serileri" ? { seriId: "s", oturumlar: [{}, {}], atlananlar: [] } : { oturum: {} });
  }));
  return yazmalar;
}

const IZ = ["takvim.goruntule", "takvim.duzenle"];
const ac = (G: () => React.JSX.Element, izinler = IZ) => sar(<DerslerSaglayici><Routes><Route path="/dersler" element={<G />} /></Routes></DerslerSaglayici>, { kullanici: sahteKullanici("yonetici", { id: "ben", izinler }), yol: "/dersler", api: sahteOturumApi() });
afterEach(() => { vi.unstubAllGlobals(); onbellekTemizle(); });

async function doldur(k: ReturnType<typeof userEvent.setup>) {
  await k.selectOptions(await screen.findByLabelText("Kurs"), "k1");
  await k.selectOptions(screen.getByLabelText("Öğretmen"), "t1");
  await k.type(screen.getByLabelText("Tarih"), "2030-03-12");
  await k.type(screen.getByLabelText("Saat"), "14:00");
}

describe("Sihirbaz model", () => {
  it("boş form gönderimde dört zorunlu alan hatası; min>max ve özel bağlantı hataları", () => {
    expect(Object.keys(formHatalari(BOS_FORM)).sort()).toEqual(["gun", "kursId", "ogretmenId", "saat"]);
    const dolu = { ...BOS_FORM, kursId: "a", ogretmenId: "b", gun: "2030-01-01", saat: "10:00" };
    expect(formHatalari({ ...dolu, min: "5", max: "3" }).min).toBe("Minimum, maksimumdan büyük olamaz.");
    expect(formHatalari({ ...dolu, linkModu: "derse_ozel" }).ozelLink).toContain("Derse özel bağlantı");
  });
  it("yerel an Türkiye saatiyle UTC'ye çevrilir", () => {
    expect(yerelAn("2030-03-12", "14:00")).toBe("2030-03-12T11:00:00.000Z");
  });
});

describe("Sihirbaz web", () => {
  it("Yeni ders düğmesi yetkiye bağlı", async () => {
    sunucu();
    ac(DerslerWeb, ["takvim.goruntule"]);
    await screen.findByRole("heading", { name: "Dersler" });
    expect(screen.queryByRole("button", { name: "Yeni ders" })).toBeNull();
  });

  it("tek ders: öğretmenler kursun branşına süzülür; canlı kontrol; Dersi yayınla gövdesi ve başarı mesajı", async () => {
    const yazmalar = sunucu();
    ac(DerslerWeb);
    const k = userEvent.setup();
    await k.click(await screen.findByRole("button", { name: "Yeni ders" }));
    const kursSecim = await screen.findByLabelText("Kurs");
    await within(kursSecim).findByText("Fizik 9");
    expect(within(kursSecim).queryByText("Pasif kurs")).toBeNull();
    await k.selectOptions(kursSecim, "k1");
    const ogr = screen.getByLabelText("Öğretmen");
    expect(within(ogr).getByText("Ayşe Hoca")).toBeInTheDocument();
    expect(within(ogr).queryByText("Mert Aydın")).toBeNull();
    await doldur(k);
    expect(await screen.findByText("✓ Çakışma yok")).toBeInTheDocument();
    await k.click(screen.getByRole("button", { name: "Dersi yayınla" }));
    await waitFor(() => expect(yazmalar).toHaveLength(1));
    expect(yazmalar[0]!.yol).toBe("/ders-oturumlari");
    expect(yazmalar[0]!.g).toMatchObject({ kursId: "k1", ogretmenId: "t1", durum: "yayinda", baslangicAt: "2030-03-12T11:00:00.000Z", rezervasyonKapanisAt: "2030-03-12T11:00:00.000Z", linkModu: "ogretmen_sabit" });
    expect(await screen.findByText("Ders yayınlandı, öğrenciler görebilir.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Yeni ders" })).toBeNull();
  });

  it("çakışma kartı ders adını gösterir; ana düğme pasif olmaz; sunucu reddi mesajı formu korur", async () => {
    const yazmalar = sunucu({
      onizleme: (g) => ({ status: 200, govde: { sureDk: 60, tarihler: Array.from({ length: g.haftaSayisi as number }, (_, i) => ({ sira: i + 1, baslangicAt: "2030-03-12T11:00:00.000Z", cakisma: i === 0 ? { dersAd: "Kimya 10", baslangicAt: "2030-03-12T10:00:00.000Z", bitisAt: "2030-03-12T12:00:00.000Z" } : null })) } }),
      yazma: { status: 409, govde: { kod: "OGRETMEN_CAKISMA", parametreler: {} } },
    });
    ac(DerslerWeb);
    const k = userEvent.setup();
    await k.click(await screen.findByRole("button", { name: "Yeni ders" }));
    await doldur(k);
    const kart = await screen.findByText(/bu saatte başka derste/);
    expect(kart.closest("[role=alert]")).toHaveTextContent("Kimya 10");
    const ana = screen.getByRole("button", { name: "Dersi yayınla" });
    expect(ana).toBeEnabled();
    await k.click(ana);
    await waitFor(() => expect(yazmalar).toHaveLength(1));
    expect(await screen.findByText(/başka dersi var/)).toBeInTheDocument();
    expect(screen.getByLabelText("Tarih")).toHaveValue("2030-03-12");
  });

  it("seri: 3 hafta, ikisi çakışıyor; düğme 'Çakışanları atla, 1 ders planla'; yalnız temiz sıralar gönderilir", async () => {
    const yazmalar = sunucu({
      onizleme: (g) => ({ status: 200, govde: { sureDk: 60, tarihler: Array.from({ length: g.haftaSayisi as number }, (_, i) => ({ sira: i + 1, baslangicAt: `2030-03-${12 + i * 7}T11:00:00.000Z`, cakisma: i < 2 ? { dersAd: "Kimya", baslangicAt: "a", bitisAt: "b" } : null })) } }),
    });
    ac(DerslerWeb);
    const k = userEvent.setup();
    await k.click(await screen.findByRole("button", { name: "Yeni ders" }));
    await doldur(k);
    const hafta = screen.getByLabelText("Kaç hafta tekrar");
    await k.clear(hafta);
    await k.type(hafta, "3");
    expect(await screen.findByText("3 dersin 2'si çakışıyor.")).toBeInTheDocument();
    await k.click(screen.getByRole("button", { name: "Çakışanları atla, 1 ders planla" }));
    await waitFor(() => expect(yazmalar).toHaveLength(1));
    expect(yazmalar[0]!.yol).toBe("/ders-serileri");
    expect(yazmalar[0]!.g).toMatchObject({ haftaSayisi: 3, ilkGun: "2030-03-12", yerelSaat: "14:00", siralar: [3], durum: "yayinda" });
  });

  it("boş formda gönderim alan hatalarını gösterir ve istek atmaz; Taslak kaydet durum taslak yollar", async () => {
    const yazmalar = sunucu();
    ac(DerslerWeb);
    const k = userEvent.setup();
    await k.click(await screen.findByRole("button", { name: "Yeni ders" }));
    await k.click(await screen.findByRole("button", { name: "Taslak kaydet" }));
    expect(await screen.findByText("Kurs seçin.")).toBeInTheDocument();
    expect(yazmalar).toHaveLength(0);
    await doldur(k);
    await k.click(screen.getByRole("button", { name: "Taslak kaydet" }));
    await waitFor(() => expect(yazmalar[0]?.g).toMatchObject({ durum: "taslak" }));
    expect(await screen.findByText("Taslak kaydedildi, öğrenciler görmez.")).toBeInTheDocument();
  });
});

describe("Sihirbaz mobil", () => {
  it("Fab açar; 3 adım: Ders, Zaman (çakışma kartı), Katılım ve yayın; boş adımda ilerlemez", async () => {
    const yazmalar = sunucu();
    ac(DerslerMobil);
    const k = userEvent.setup();
    await k.click(await screen.findByRole("button", { name: /Yeni ders/ }));
    expect(await screen.findByText("Adım 1 / 3")).toBeInTheDocument();
    await k.click(screen.getByRole("button", { name: "Devam" }));
    expect(await screen.findByText("Kurs seçin.")).toBeInTheDocument();
    await k.selectOptions(screen.getByLabelText("Kurs"), "k1");
    await k.selectOptions(screen.getByLabelText("Öğretmen"), "t1");
    await k.click(screen.getByRole("button", { name: "Devam" }));
    expect(await screen.findByText("Adım 2 / 3")).toBeInTheDocument();
    await k.type(screen.getByLabelText("Tarih"), "2030-03-12");
    await k.type(screen.getByLabelText("Saat"), "14:00");
    expect(await screen.findByText("✓ Çakışma yok")).toBeInTheDocument();
    await k.click(screen.getByRole("button", { name: "Devam" }));
    expect(await screen.findByText("Adım 3 / 3")).toBeInTheDocument();
    await k.click(screen.getByRole("button", { name: "Dersi yayınla" }));
    await waitFor(() => expect(yazmalar).toHaveLength(1));
    expect(yazmalar[0]!.g).toMatchObject({ kursId: "k1", ogretmenId: "t1", durum: "yayinda" });
    expect(await screen.findByText("Ders yayınlandı, öğrenciler görebilir.")).toBeInTheDocument();
  });

  it("geri düğmesi bir adım geri; ilk adımda formu kapatır", async () => {
    sunucu();
    ac(DerslerMobil);
    const k = userEvent.setup();
    await k.click(await screen.findByRole("button", { name: /Yeni ders/ }));
    await k.selectOptions(await screen.findByLabelText("Kurs"), "k1");
    await k.selectOptions(screen.getByLabelText("Öğretmen"), "t1");
    await k.click(screen.getByRole("button", { name: "Devam" }));
    await k.click(screen.getByRole("button", { name: "Önceki adım" }));
    expect(await screen.findByText("Adım 1 / 3")).toBeInTheDocument();
    await k.click(screen.getByRole("button", { name: "Kapat" }));
    expect(screen.queryByRole("dialog", { name: "Yeni ders" })).toBeNull();
  });
});
