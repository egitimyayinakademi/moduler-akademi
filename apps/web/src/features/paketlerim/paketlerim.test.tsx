import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { onbellekTemizle } from "../../shared/sorgu";
import { sahteKullanici, sar } from "../../test/yardimci";
import { PaketlerimSaglayici } from "./hooks";
import { PaketlerimMobil } from "./mobile/PaketlerimMobil";
import { dekontDenetle, yapilacak } from "./model";
import { PaketlerimWeb } from "./web/PaketlerimWeb";

const yanit = (status: number, govde?: unknown) => new Response(govde === undefined ? null : JSON.stringify(govde), { status });
const PAKET = { id: "op1", dersTuru: "grup", dersSayisi: 8, bakiye: 6, baslangicAt: "2026-11-22T10:00:00Z", bitisAt: "2027-02-22T10:00:00Z", durum: "aktif", telafi: false, odemeDurumu: "basarili", iadeEdilebilir: true, acikIadeTalebiId: null };
const ODEME = (ek = {}) => ({ odemeId: "o1", satisId: "s1", dersSayisi: 8, netKurus: 800_000, yontem: "havale", durum: "bekleniyor", eslestirmeKodu: "AKD-7K4Q2M9X", araNot: null, retNedeni: null, dekont: null, olusmaAt: "2026-11-22T10:00:00Z", ...ek });
const ONIZLEME = { ogrenciPaketiId: "op1", odenenNetKurus: 800_000, paketDersSayisi: 8, kullanilmayanDers: 6, iadeDers: 6, iadeKurus: 600_000, kalanIadeDers: 0, kalanIadeKurus: 200_000, formulSurumu: 1, istisnaHakSayisi: 0 };

function sahteSunucu(odemeler: unknown[] = [ODEME()], banka: unknown = null) {
  const yazmalar: Array<{ yol: string; govde: unknown; init: RequestInit }> = [];
  vi.stubGlobal("fetch", vi.fn(async (yol: string, s: RequestInit = {}) => {
    if ((s.method ?? "GET") === "GET") {
      if (yol === "/paketlerim") return yanit(200, { paketler: [PAKET] });
      if (yol === "/odemelerim") return yanit(200, { odemeler, banka });
      if (yol === "/iade-taleplerim") return yanit(200, { iadeler: [] });
      if (yol.startsWith("/paketlerim/op1/iade-onizleme")) return yanit(200, { onizleme: ONIZLEME });
      return yanit(404, { kod: "BULUNAMADI", parametreler: {} });
    }
    yazmalar.push({ yol, govde: typeof s.body === "string" ? JSON.parse(s.body) : s.body, init: s });
    if (yol.endsWith("/kart")) return yanit(200, { odemeSayfasiUrl: "https://sandbox-cpp.iyzipay.com/?token=abc" });
    return yanit(201, yol.endsWith("/dekont") ? { odeme: {} } : { iade: { id: "i1" } });
  }));
  return { yazmalar };
}

const ogrenci = sahteKullanici("ogrenci", { izinler: ["hak.kendi.goruntule", "odeme.kendi.goruntule", "odeme.kendi.dekont", "iade.kendi.talep"] });
const ac = (G: () => React.JSX.Element) => sar(<PaketlerimSaglayici><G /></PaketlerimSaglayici>, { kullanici: ogrenci, yol: "/haklarim" });

afterEach(() => { vi.unstubAllGlobals(); onbellekTemizle(); });

describe("kart dönüşü", () => {
  it("?kart=basarili sonucu bir kez gösterilir ve adresten silinir", async () => {
    sahteSunucu([ODEME({ durum: "basarili" })]);
    window.history.replaceState(null, "", "/odemelerim?kart=basarili");
    ac(PaketlerimWeb);
    expect(await screen.findByText("Ödemeniz alındı. Ders hakkınız tanımlandı.")).toBeInTheDocument();
    expect(window.location.search).toBe("");
  });
});

describe("model", () => {
  it("yapılacak: dekont bekleyen önce, kontroldeki sonra, yoksa null", () => {
    expect(yapilacak([ODEME() as never])?.tur).toBe("dekont");
    expect(yapilacak([ODEME({ durum: "kontrol" }) as never])?.tur).toBe("bekle");
    expect(yapilacak([ODEME({ durum: "basarili" }) as never])).toBeNull();
    expect(yapilacak([ODEME({ yontem: "elden" }) as never])).toBeNull();
  });
  it("dekont ön kontrolü: tür ve boyut", () => {
    expect(dekontDenetle({ type: "application/pdf", size: 10 })).toBeNull();
    expect(dekontDenetle({ type: "image/gif", size: 10 })).not.toBeNull();
    expect(dekontDenetle({ type: "image/png", size: 6 * 1024 * 1024 })).not.toBeNull();
    expect(dekontDenetle({ type: "image/png", size: 0 })).not.toBeNull();
  });
});

describe.each([["web", PaketlerimWeb], ["mobil", PaketlerimMobil]] as const)("Paketlerim %s", (ad, G) => {
  it("kartla öde: yalnız kartlaOdenebilir ödemede görünür, başlatma isteği sonrası iyzico sayfasına yönlenir", async () => {
    const s = sahteSunucu([ODEME({ kartlaOdenebilir: true })]);
    const git = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign: git, href: window.location.href });
    ac(G);
    await screen.findByText("Ödemeniz bekleniyor");
    await userEvent.click(screen.getAllByRole("button", { name: "Kartla öde" })[0]!);
    await waitFor(() => expect(git).toHaveBeenCalledWith("https://sandbox-cpp.iyzipay.com/?token=abc"));
    expect(s.yazmalar[0]!.yol).toBe("/odemelerim/o1/kart");
  });

  it("kartla öde düğmesi kartlaOdenebilir false iken yok", async () => {
    sahteSunucu([ODEME({ kartlaOdenebilir: false })]);
    ac(G);
    await screen.findByText("Ödemeniz bekleniyor");
    expect(screen.queryByRole("button", { name: "Kartla öde" })).toBeNull();
  });

  it("havale bilgisi: girilmemişse akademiye yönlendirir, girilmişse hesap ve IBAN görünür", async () => {
    sahteSunucu();
    const bos = ac(G);
    expect(await screen.findByText(/Hesap bilgisi henüz eklenmemiş/)).toBeInTheDocument();
    bos.unmount();
    onbellekTemizle();
    sahteSunucu([ODEME()], { hesapSahibi: "Örnek Akademi", bankaAdi: "Örnek Banka", iban: "TR330006100519786457841326" });
    ac(G);
    expect(await screen.findAllByText("TR33 0006 1005 1978 6457 8413 26")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "IBAN’ı kopyala" })).toBeInTheDocument();
  });

  it("ne yapmalıyım satırı, paket ve eşleştirme kodu görünür", async () => {
    sahteSunucu();
    ac(G);
    expect(await screen.findByText("Ödemeniz bekleniyor")).toBeInTheDocument();
    expect((await screen.findAllByText("AKD-7K4Q2M9X")).length).toBeGreaterThan(0);
    if (ad === "mobil") await userEvent.click(screen.getByRole("button", { name: "Paketler" }));
    expect(await screen.findByText("6 / 8 ders")).toBeInTheDocument();
  });

  it("dekont ham dosya olarak doğru uca gider", async () => {
    const s = sahteSunucu();
    ac(G);
    await screen.findByText("Ödemeniz bekleniyor");
    const dosya = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "d.png", { type: "image/png" });
    await userEvent.upload(screen.getAllByLabelText("Dekont dosyası")[0]!, dosya);
    await waitFor(() => expect(s.yazmalar).toHaveLength(1));
    expect(s.yazmalar[0]!.yol).toBe("/odemelerim/o1/dekont");
    expect((s.yazmalar[0]!.init.headers as Record<string, string>)["Content-Type"]).toBe("image/png");
    expect(await screen.findByText(/Dekontunuz alındı/)).toBeInTheDocument();
  });

  it("iade: önizleme sunucudan, talep idempotent gider", async () => {
    const s = sahteSunucu([]);
    ac(G);
    if (ad === "mobil") await userEvent.click(await screen.findByRole("button", { name: "Paketler" }));
    await userEvent.click(await screen.findByRole("button", { name: "İade iste" }));
    expect(await screen.findByText(/6\.000/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Talebi gönder" }));
    await waitFor(() => expect(s.yazmalar).toHaveLength(1));
    expect(s.yazmalar[0]!.yol).toBe("/paketlerim/op1/iade-talebi");
    expect((s.yazmalar[0]!.init.headers as Record<string, string>)["Idempotency-Key"]).toBeTruthy();
    expect(await screen.findByText(/İade talebiniz alındı/)).toBeInTheDocument();
  });
});
