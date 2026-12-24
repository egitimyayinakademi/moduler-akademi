import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Uygulama } from "../../app/Uygulama";
import "../../app/ekranlar";
import { onbellekTemizle } from "../../shared/sorgu";
import { genisligiAyarla, sar } from "../../test/yardimci";
import { DersOdevi } from "./DersOdevi";
import { dersOdeviCoz, odevListesiCoz } from "./api";
import { odevleriAyir } from "./model";

const yanit = (g: unknown, status = 200) => new Response(JSON.stringify(g), { status });
const ODEV = (ek = {}) => ({ oturumId: "o1", kursAd: "Keman", ogretmenAd: "Ayşe Kaya", dersAt: "2031-03-04T10:00:00Z", metin: "Gam çalış", sonTarih: "2031-03-10", yapildiAt: null, isaretlenebilir: true, ...ek });

function sunucu(getler: Record<string, unknown>, yaz: (yol: string, g: Record<string, unknown>) => Response = () => yanit({})) {
  const y: { yol: string; yontem: string; g: Record<string, unknown> }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (yol: string, s: RequestInit = {}) => {
    const yontem = s.method ?? "GET";
    if (yontem !== "GET") {
      const g = JSON.parse(String(s.body ?? "{}")) as Record<string, unknown>;
      y.push({ yol, yontem, g });
      return yaz(yol, g);
    }
    return yol in getler ? yanit(getler[yol]) : yanit({ kod: "BULUNAMADI", parametreler: {} }, 404);
  }));
  return y;
}

beforeEach(() => { genisligiAyarla(1280); onbellekTemizle(); });
afterEach(() => vi.unstubAllGlobals());

describe("ödev modeli", () => {
  it("bekleyenler yakın tarihten uzağa, tarihsiz en sonda", () => {
    const { bekleyen, yapilan } = odevleriAyir({ bugun: "2031-03-05", odevler: [ODEV({ oturumId: "a", sonTarih: null }), ODEV({ oturumId: "b", sonTarih: "2031-04-01" }), ODEV({ oturumId: "c" }), ODEV({ oturumId: "d", yapildiAt: "2031-03-05T10:00:00Z" })] });
    expect(bekleyen.map((o) => o.oturumId)).toEqual(["c", "b", "a"]);
    expect(yapilan.map((o) => o.oturumId)).toEqual(["d"]);
  });
  it("biçim dışı yanıt reddedilir", () => {
    expect(() => odevListesiCoz({ bugun: "2031-03-05", odevler: [{ ...ODEV(), metin: 5 }] })).toThrow();
    expect(() => dersOdeviCoz({ verilebilir: true, odev: null })).toThrow();
  });
});

describe("Ders ayrıntısında ödev", () => {
  it("öğretmen ödev verir: boş metin gitmez, tarih isteğe bağlı", async () => {
    const y = sunucu({ "/ogretmen/dersler/d1/odev": { verilebilir: true, odev: null, ogrenciler: [] } });
    sar(<DersOdevi sahip="ogretmen" dersId="d1" yazabilir />, { rol: "ogretmen" });
    await userEvent.click(await screen.findByRole("button", { name: "Ödev ver" }));
    await userEvent.click(screen.getByRole("button", { name: "Kaydet" }));
    expect(screen.getByText("Ödevi yazın.")).toBeInTheDocument();
    expect(y).toHaveLength(0);
    await userEvent.type(screen.getByLabelText("Ne yapılacak"), " Gam çalış ");
    await userEvent.click(screen.getByRole("button", { name: "Kaydet" }));
    await waitFor(() => expect(y).toEqual([{ yol: "/ogretmen/dersler/d1/odev", yontem: "PUT", g: { metin: "Gam çalış", sonTarih: null } }]));
    expect(await screen.findByText(/Ödev kaydedildi/)).toBeInTheDocument();
  });
  it("yalnız görüntüleyen yönetici düğme görmez, kimin yaptığını görür", async () => {
    sunucu({ "/ders-oturumlari/d1/odev": { verilebilir: true, odev: { metin: "Gam", sonTarih: "2031-03-10", guncellemeAt: "2031-03-04T10:00:00Z" }, ogrenciler: [{ ogrenciId: "1", ad: "Ali", yapildiAt: "2031-03-05T10:00:00Z" }, { ogrenciId: "2", ad: "Ece", yapildiAt: null }] } });
    sar(<DersOdevi sahip="yonetim" dersId="d1" yazabilir={false} />, { rol: "yonetici" });
    expect(await screen.findByText("2 öğrenciden 1 yaptı")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });
  it("sunucu kuralı okunur metinle gösterilir", async () => {
    sunucu({ "/ogretmen/dersler/d1/odev": { verilebilir: true, odev: null, ogrenciler: [] } }, () => yanit({ kod: "DOGRULAMA_HATASI", parametreler: { kural: "ODEV_SON_TARIH" } }, 400));
    sar(<DersOdevi sahip="ogretmen" dersId="d1" yazabilir />, { rol: "ogretmen" });
    await userEvent.click(await screen.findByRole("button", { name: "Ödev ver" }));
    await userEvent.type(screen.getByLabelText("Ne yapılacak"), "Gam");
    await userEvent.click(screen.getByRole("button", { name: "Kaydet" }));
    expect(await screen.findByText(/Son tarih ders gününden önce/)).toBeInTheDocument();
  });
});

describe("Ödevlerim", () => {
  for (const g of [390, 1280]) {
    it(`öğrenci yaptığını işaretler (${g}px)`, async () => {
      genisligiAyarla(g);
      const y = sunucu({ "/odevlerim": { bugun: "2031-03-12", odevler: [ODEV()] } });
      sar(<Uygulama />, { rol: "ogrenci", yol: "/odevlerim" });
      expect(await screen.findByText("Süresi geçti")).toBeInTheDocument();
      await userEvent.click(screen.getByRole("button", { name: "Yaptım: Keman" }));
      await waitFor(() => expect(y).toEqual([{ yol: "/odevlerim/o1/yapildi", yontem: "PUT", g: { yapildi: true } }]));
    });
  }
  it("veli 13 yaş üstü çocuğun ödevini görür, işaretleyemez", async () => {
    sunucu({ "/cocuklarim": { cocuklar: [{ id: "c1", ad: "Can", kalanHak: 4, hakBitisAt: null, bitenHak: 0 }] }, "/cocuklarim/c1/odevler": { bugun: "2031-03-05", odevler: [ODEV({ isaretlenebilir: false })] } });
    sar(<Uygulama />, { rol: "veli", yol: "/cocuk-odevler" });
    const l = await screen.findByRole("list", { name: "Yapılacak ödevler" });
    expect(within(l).getByText("Gam çalış")).toBeInTheDocument();
    expect(within(l).queryByRole("button")).toBeNull();
  });
});
