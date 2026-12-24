import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { onbellekTemizle } from "../../shared/sorgu";
import { sahteKullanici, sahteOturumApi, sar } from "../../test/yardimci";
import { DerslerSaglayici } from "../ders/saglayici";
import { DerslerMobil } from "../ders/mobile/DerslerMobil";
import { DerslerWeb } from "../ders/web/DerslerWeb";
import { istisnaTuru } from "./hooks";

const yanit = (status: number, govde?: unknown) => new Response(govde === undefined ? null : JSON.stringify(govde), { status });
const iso = (s: number) => new Date(Date.now() + s * 3_600_000).toISOString();
const r = (ek: Record<string, unknown> = {}) => ({
  id: "r1", oturumId: "o1", ogrenciId: "s1", ogrenciAd: "Deniz Kaya", yasSinifi: "yas_13_17", kursAd: "Matematik", ogretmenAd: "Mert Aydın",
  baslangicAt: iso(3), bitisAt: iso(4), sureDk: 60, tur: "grup", durum: "onaylandi", katilim: null, iptalSonuAt: iso(-1), iptalEdilebilir: false,
  telafi: null, olusmaAt: iso(-30), planItirazEdilebilir: false, ...ek,
});

function sunucu(randevular: unknown[], o: { ilkYazma?: { status: number; govde?: unknown } } = {}) {
  const yazmalar: Array<{ yol: string; g: Record<string, unknown>; anahtar: string | null }> = [];
  let ilk = o.ilkYazma;
  vi.stubGlobal("fetch", vi.fn(async (yol: string, s: RequestInit = {}) => {
    if ((s.method ?? "GET") === "GET") {
      if (yol.startsWith("/ogrenciler")) return yanit(200, { ogrenciler: [{ id: "s1", adSoyad: "Deniz Kaya", yasSinifi: "yas_13_17", hesapDurumu: "aktif", yaklasanDers: null }] });
      if (yol.startsWith("/ders-oturumlari")) return yanit(200, { oturumlar: [], sunucuSaati: iso(0), kesildi: false });
      if (yol.startsWith("/randevular")) return yanit(200, { randevular, sunucuSaati: iso(0) });
      return yanit(404, { kod: "BULUNAMADI", parametreler: {} });
    }
    yazmalar.push({ yol, g: JSON.parse(String(s.body ?? "{}")), anahtar: new Headers(s.headers).get("Idempotency-Key") });
    if (ilk) { const y = ilk; ilk = undefined; return yanit(y.status, y.govde); }
    return yanit(200, { randevu: r({ durum: "iptal" }) });
  }));
  return yazmalar;
}

const IZ = ["randevu.goruntule", "randevu.duzenle", "randevu.istisna", "ogrenci.goruntule"];
const ac = (G: () => React.JSX.Element, izinler = IZ) => sar(<DerslerSaglayici><Routes><Route path="/dersler" element={<G />} /></Routes></DerslerSaglayici>, { kullanici: sahteKullanici("yonetici", { id: "ben", izinler }), yol: "/dersler", api: sahteOturumApi({ yenidenDogrula: async () => {} }) });
afterEach(() => { vi.unstubAllGlobals(); onbellekTemizle(); });

async function ogrenciSec() {
  await userEvent.type(screen.getByLabelText("Öğrenciye göre bul"), "Den");
  await userEvent.click(await screen.findByRole("button", { name: /Deniz Kaya/ }));
}

describe("İstisna türü", () => {
  it("süresi geçmiş onaylı randevu iptal, Katılmadı hak iadesi; süre içi ve tamamlanmış için yok", () => {
    expect(istisnaTuru(r() as never)).toBe("iptal");
    expect(istisnaTuru(r({ iptalEdilebilir: true }) as never)).toBeNull();
    expect(istisnaTuru(r({ durum: "katilmadi" }) as never)).toBe("katilmadi");
    expect(istisnaTuru(r({ durum: "tamamlandi" }) as never)).toBeNull();
    expect(istisnaTuru(r({ durum: "iptal" }) as never)).toBeNull();
  });
});

describe("Randevu istisnası (G-15)", () => {
  it("web: özet metni, gerekçe zorunlu, şifre onayı sonrası aynı anahtar ve gerekçeyle gider; başarı mesajı", async () => {
    const y = sunucu([r()], { ilkYazma: { status: 403, govde: { kod: "YENIDEN_DOGRULAMA_GEREKLI", parametreler: {} } } });
    ac(DerslerWeb);
    await ogrenciSec();
    const tablo = await screen.findByRole("table");
    await userEvent.click(within(tablo).getByRole("button", { name: "İstisna ile iptal et" }));
    const onay = await screen.findByRole("dialog", { name: "İstisna ile iptal et" });
    expect(onay).toHaveTextContent("Deniz Kaya, Matematik");
    expect(onay).toHaveTextContent("İptal süresi geçti. Bu iptal istisnadır.");
    expect(onay).toHaveTextContent("İşlem adınızla denetim kaydına yazılır.");
    expect(onay.textContent).not.toMatch(/para iadesi/i);
    await userEvent.click(within(onay).getByRole("button", { name: "İstisna ile iptal et" }));
    expect(y).toHaveLength(0);
    await userEvent.type(within(onay).getByLabelText("Gerekçe"), "Öğrenci sağlık nedeniyle iptal edemedi");
    await userEvent.click(within(onay).getByRole("button", { name: "İstisna ile iptal et" }));
    const guvenlik = await screen.findByRole("dialog", { name: "Güvenlik onayı" });
    await userEvent.type(within(guvenlik).getByLabelText("Şifre"), "parola-12345");
    await userEvent.click(within(guvenlik).getByRole("button", { name: "Onayla ve devam et" }));
    await waitFor(() => expect(y).toHaveLength(2));
    expect(y[0]).toMatchObject({ yol: "/randevular/r1/istisna", g: { gerekce: "Öğrenci sağlık nedeniyle iptal edemedi" } });
    expect(y[1]!.g).toEqual(y[0]!.g);
    expect(y[0]!.anahtar).toBeTruthy();
    expect(y[1]!.anahtar).toBe(y[0]!.anahtar);
    expect(await screen.findByText("İstisna kaydedildi, ders hakkı geri verildi.")).toBeInTheDocument();
  });

  it("Katılmadı randevuda hakkı geri ver düğmesi ve metni", async () => {
    sunucu([r({ durum: "katilmadi", iptalEdilebilir: false })]);
    ac(DerslerWeb);
    await ogrenciSec();
    const tablo = await screen.findByRole("table");
    await userEvent.click(within(tablo).getByRole("button", { name: "İstisna ile hakkı geri ver" }));
    expect(await screen.findByRole("dialog", { name: "İstisna ile hakkı geri ver" })).toHaveTextContent("Öğrenci derse katılmadı. Bu iade istisnadır.");
  });

  it("randevu.istisna izni yoksa düğme çizilmez", async () => {
    sunucu([r()]);
    ac(DerslerWeb, ["randevu.goruntule", "randevu.duzenle", "ogrenci.goruntule"]);
    await ogrenciSec();
    await screen.findByRole("table");
    expect(screen.queryByRole("button", { name: /İstisna/ })).toBeNull();
  });

  it("sunucu KENDI_KAYDI reddi metin olarak görünür", async () => {
    sunucu([r()], { ilkYazma: { status: 403, govde: { kod: "YETKISIZ", parametreler: { kural: "KENDI_KAYDI" } } } });
    ac(DerslerWeb);
    await ogrenciSec();
    await userEvent.click(within(await screen.findByRole("table")).getByRole("button", { name: "İstisna ile iptal et" }));
    const onay = await screen.findByRole("dialog", { name: "İstisna ile iptal et" });
    await userEvent.type(within(onay).getByLabelText("Gerekçe"), "Deneme gerekçesi");
    await userEvent.click(within(onay).getByRole("button", { name: "İstisna ile iptal et" }));
    expect(await within(onay).findByText(/Kendi kaydınız ya da velisi olduğunuz öğrenci/)).toBeInTheDocument();
  });

  it("mobil: ayrıntı alt sayfasında metin düğme; özet ve gerekçe ikinci adım, ayrıntı sayfası gizlenir", async () => {
    sunucu([r()]);
    ac(DerslerMobil);
    await ogrenciSec();
    await userEvent.click(await screen.findByRole("button", { name: /Matematik/ }));
    const detay = await screen.findByRole("dialog", { name: "Randevu ayrıntısı" });
    await userEvent.click(within(detay).getByRole("button", { name: "İstisna ile iptal et" }));
    const onay = await screen.findByRole("dialog", { name: "İstisna ile iptal et" });
    expect(onay).toHaveTextContent("İptal süresi geçti. Bu iptal istisnadır.");
    expect(screen.queryByRole("dialog", { name: "Randevu ayrıntısı" })).toBeNull();
  });
});
