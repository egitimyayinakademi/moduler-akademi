import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { onbellekTemizle } from "../../shared/sorgu";
import { sahteKullanici, sar } from "../../test/yardimci";
import { bankaCoz } from "./api";
import { BankaAyariMobil } from "./BankaAyariMobil";
import { BankaAyariWeb } from "./BankaAyariWeb";

const IBAN = "TR330006100519786457841326"; // belgelerde kullanılan örnek IBAN, gerçek hesap değil
const BANKA = { hesapSahibi: "Örnek Akademi", bankaAdi: "Örnek Banka", iban: IBAN };
const yanit = (status: number, govde: unknown) => new Response(JSON.stringify(govde), { status });

function sahteSunucu(banka: unknown, put: () => Response | null = () => null) {
  const putlar: unknown[] = [];
  vi.stubGlobal("fetch", vi.fn(async (_yol: string, s: RequestInit = {}) => {
    if ((s.method ?? "GET") === "GET") return yanit(200, { banka, surum: 4, guncellemeAt: "2026-12-22T09:00:00Z" });
    putlar.push(JSON.parse(String(s.body)));
    return put() ?? yanit(200, { banka: null, surum: 5, guncellemeAt: "2026-12-22T09:01:00Z" });
  }));
  return putlar;
}
const kisi = (...izinler: string[]) => sahteKullanici("yonetici", { izinler });
const YETKILI = kisi("finans.goruntule", "ayar.goruntule", "ayar.duzenle");

afterEach(() => { vi.unstubAllGlobals(); onbellekTemizle(); });

describe("bankaCoz", () => {
  it("eksik ya da denetim basamağı tutmayan IBAN hiç gösterilmez", () => {
    expect(bankaCoz(BANKA)).toEqual(BANKA);
    expect(bankaCoz({ ...BANKA, iban: IBAN.replace(/6$/, "7") })).toBeNull();
    expect(bankaCoz({ ...BANKA, hesapSahibi: "" })).toBeNull();
    expect(bankaCoz(null)).toBeNull();
  });
});

describe.each([["web", BankaAyariWeb], ["mobil", BankaAyariMobil]] as const)("Havale bilgileri %s", (ad, G) => {
  const ac = async (kullanici = YETKILI) => {
    const g = sar(<G />, { kullanici, yol: "/ayarlar" });
    if (ad === "mobil") await userEvent.click(await screen.findByRole("button", { name: /Hesap bilgileri/ }));
    return g;
  };
  const doldur = async (iban: string) => {
    await userEvent.click(await screen.findByRole("button", { name: "Hesap bilgisi ekle" }));
    const alan = (e: string) => screen.getByLabelText(e);
    expect(alan("IBAN")).toHaveValue("");
    await userEvent.type(alan("Hesap sahibi"), BANKA.hesapSahibi);
    await userEvent.type(alan("Banka"), BANKA.bankaAdi);
    await userEvent.type(alan("IBAN"), iban);
    await userEvent.click(screen.getByRole("button", { name: "Devam et" }));
  };

  it("boşken değer uydurulmaz; girilen bilgi gerekçe ve sürümle gider", async () => {
    const putlar = sahteSunucu(null);
    await ac();
    expect(await screen.findByText(/Henüz girilmedi/)).toBeInTheDocument();
    await doldur("tr33 0006 1005 1978 6457 8413 26");
    expect(screen.getByText("IBAN: TR33 0006 1005 1978 6457 8413 26")).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(/Gerekçe/), "ilk giriş");
    await userEvent.click(screen.getByRole("button", { name: "Bilgileri kaydet" }));
    await waitFor(() => expect(putlar).toEqual([{ banka: BANKA, surum: 4, gerekce: "ilk giriş" }]));
  });

  it("yanlış yazılmış IBAN sunucuya gitmez", async () => {
    const putlar = sahteSunucu(null);
    await ac();
    await doldur(IBAN.replace("5197", "5179"));
    expect(screen.getByText(/IBAN geçerli değil/)).toBeInTheDocument();
    expect(putlar).toHaveLength(0);
  });

  it("başkası değiştirmişse form kapanır, yenileyip denemesi yazılır", async () => {
    sahteSunucu(BANKA, () => yanit(409, { kod: "CAKISMA", parametreler: { guncelSurum: 5 } }));
    await ac();
    await userEvent.click(await screen.findByRole("button", { name: "Kaldır" }));
    await userEvent.type(screen.getByLabelText(/Gerekçe/), "hesap kapandı");
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Bilgileri kaldır" }));
    expect(await screen.findByText(/az önce değişti/)).toBeInTheDocument();
  });

  it("yalnız okuyan rol bilgiyi görür, düzenleyemez", async () => {
    sahteSunucu(BANKA);
    await ac(kisi("finans.goruntule"));
    expect(await screen.findByText("TR33 0006 1005 1978 6457 8413 26")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Değiştir" })).not.toBeInTheDocument();
  });

  it("finans izni olmayana bölüm çizilmez, istek atılmaz", () => {
    sahteSunucu(BANKA);
    const { container } = sar(<G />, { kullanici: kisi("ayar.goruntule"), yol: "/ayarlar" });
    expect(container).toBeEmptyDOMElement();
    expect(fetch).not.toHaveBeenCalled();
  });
});
