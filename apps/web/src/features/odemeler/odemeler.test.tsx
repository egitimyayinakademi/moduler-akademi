import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SatisGorunumu } from "@akademi/shared";
import { Uygulama } from "../../app/Uygulama";
import "../../app/ekranlar";
import { onbellekTemizle } from "../../shared/sorgu";
import { genisligiAyarla, sahteKullanici, sar } from "../../test/yardimci";
import { hesapOzeti } from "./model";

const yanit = (g: unknown, status = 200) => new Response(JSON.stringify(g), { status });
const S = (id: string, odeme: string, durum = "odendi", ogrenciId = "k1") => ({
  id, ogrenciId, paketTanimiId: "p", dersSayisi: 8, gecerlilikGun: 60, dersTuru: "bireysel", bransId: "b", listeKurus: 100_000, indirimKurus: 0, netKurus: 100_000, durum, olusturanId: "u", olusmaAt: "2031-03-04T10:00:00Z", yerTutmaSayisi: 0,
  odeme: { id: `od-${id}`, satisId: id, yontem: "havale", tutarKurus: 100_000, durum: odeme, eslestirmeKodu: "AB12", referans: null, notMetni: null, retNedeni: null, kararVerenId: null, kararAt: null, ogrenciPaketiId: null, araNot: null, dekont: null, olusmaAt: "2031-03-04T10:00:00Z" },
}) as unknown as SatisGorunumu;
const istenen: string[] = [];
beforeEach(() => {
  genisligiAyarla(1280); onbellekTemizle(); istenen.length = 0;
  vi.stubGlobal("fetch", vi.fn(async (yol: string) => {
    if (yol.startsWith("/satislar")) { istenen.push(yol); return yanit({ satislar: [S("1", "basarili"), S("2", "kontrol", "odeme_bekliyor")] }); }
    if (yol.startsWith("/ogrenciler")) return yanit({ ogrenciler: [{ id: "k1", adSoyad: "Ali Can", yasSinifi: "yas_18_ustu", hesapDurumu: "aktif", yaklasanDers: 0 }] });
    return yanit({ kod: "BULUNAMADI", parametreler: {} }, 404);
  }));
});
afterEach(() => vi.unstubAllGlobals());

describe("Finans > Ödemeler", () => {
  it("özet: ret ve iptal toplanmaz, iade düşülmez", () => {
    expect(hesapOzeti([S("1", "basarili"), S("2", "kismi_iade"), S("3", "reddedildi", "iptal"), S("4", "bekleniyor", "odeme_bekliyor"), S("5", "bekleniyor", "iptal")])).toEqual({ alinan: 200_000, bekleyen: 100_000 });
  });
  for (const g of [390, 1280]) {
    it(`öğrenci seçilince onun hesabı açılır (${g}px)`, async () => {
      genisligiAyarla(g);
      sar(<Uygulama />, { kullanici: sahteKullanici("yonetici", { izinler: ["finans.goruntule", "ogrenci.goruntule"] }), yol: "/finans/odemeler" });
      const l = await screen.findByRole("list", { name: "Ödemeler" });
      expect(within(l).getAllByText("Ali Can")).toHaveLength(2);
      await userEvent.type(screen.getByLabelText("Öğrenci ara"), "ali");
      await userEvent.click(await screen.findByRole("button", { name: "Ali Can" }));
      expect(await screen.findByRole("heading", { name: "Ali Can" })).toBeInTheDocument();
      expect(istenen.at(-1)).toBe("/satislar?ogrenciId=k1");
    });
  }
  it("durum süzgeci sunucuya gider", async () => {
    sar(<Uygulama />, { kullanici: sahteKullanici("yonetici", { izinler: ["finans.goruntule"] }), yol: "/finans/odemeler?ogrenci=k1" });
    await screen.findByRole("list", { name: "Ödemeler" });
    await userEvent.click(screen.getByText("Bekleyen", { selector: "button, button *, label, label *" }));
    await vi.waitFor(() => expect(istenen.at(-1)).toBe("/satislar?durum=odeme_bekliyor&ogrenciId=k1"));
  });
});
