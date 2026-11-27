import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { OnIzlemeYaniti } from "@akademi/shared";
import { onbellekTemizle } from "../../shared/sorgu";
import { sahteKullanici, sar } from "../../test/yardimci";
import { IceAktarSaglayici } from "./hooks";
import { IceAktarMobil } from "./mobile/IceAktarMobil";
import { aktarilabilir, dosyaBoyutuHatasi, sonucMetni } from "./model";
import { IceAktarWeb } from "./web/IceAktarWeb";

const yanit = (status: number, govde?: unknown) => new Response(govde === undefined ? null : JSON.stringify(govde), { status });
const IYI: OnIzlemeYaniti = { kayitId: "k1", toplam: 2, gecerli: 2, hatali: 0, satirlar: [{ satir: 2, durum: "gecerli", hatalar: [] }, { satir: 3, durum: "gecerli", hatalar: [] }] };
const KOTU: OnIzlemeYaniti = {
  kayitId: "k2", toplam: 2, gecerli: 1, hatali: 1,
  satirlar: [{ satir: 2, durum: "gecerli", hatalar: [] }, { satir: 3, durum: "hatali", hatalar: ["PAKET_KODU_BILINMIYOR", "VELI_TELEFON_ZORUNLU"] }],
};
const CSV = "ad,soyad,dogum_tarihi\nAli,Kaya,2000-01-01\n";

function sahteSunucu(onizleme: OnIzlemeYaniti, gecmis: unknown[] = []) {
  const istekler: Array<{ yol: string; yontem: string; tur: string | undefined; govde: string | undefined }> = [];
  vi.stubGlobal("fetch", vi.fn(async (yol: string, s: RequestInit = {}) => {
    const baslik = (s.headers ?? {}) as Record<string, string>;
    const yontem = s.method ?? "GET";
    if (yontem === "GET") return yol.startsWith("/ice-aktarim/gecmis") ? yanit(200, { aktarimlar: gecmis }) : yanit(404, { kod: "BULUNAMADI", parametreler: {} });
    istekler.push({ yol, yontem, tur: baslik["Content-Type"], govde: typeof s.body === "string" ? s.body : undefined });
    if (yol.startsWith("/ice-aktarim/ogrenci/on-izleme")) return yanit(200, onizleme);
    if (yol === "/ice-aktarim/ogrenci/uygula") return yanit(201, { kayitId: "k1", olusturulan: 2, mevcutAtlanan: 0, paketAcilan: 1, hakToplam: 5 });
    if (yol.endsWith("/iptal")) return yanit(200, { kayitId: "g1", iptalEdilen: 2 });
    return yanit(404, { kod: "BULUNAMADI", parametreler: {} });
  }));
  return { istekler };
}

const yetkili = sahteKullanici("yonetici", { izinler: ["ogrenci.duzenle", "finans.duzenle"] });
const ac = (G: () => React.JSX.Element) => sar(<IceAktarSaglayici><Routes><Route path="/ice-aktar" element={<G />} /></Routes></IceAktarSaglayici>, { kullanici: yetkili, yol: "/ice-aktar" });
const dosyaVer = async (icerik = CSV) => {
  const girdi = await screen.findByLabelText("CSV dosyası seç");
  await userEvent.upload(girdi, new File([icerik], "ogrenciler.csv", { type: "text/csv" }));
};

afterEach(() => { vi.unstubAllGlobals(); onbellekTemizle(); });

describe("içe aktarım modeli", () => {
  it("aktarım yalnız hatasız ve boş olmayan dosyada açılır; büyük dosya sunucuya gitmeden reddedilir; sonuç cümlesi", () => {
    expect(aktarilabilir(IYI)).toBe(true);
    expect(aktarilabilir(KOTU)).toBe(false);
    expect(aktarilabilir({ ...IYI, toplam: 0, gecerli: 0, satirlar: [] })).toBe(false);
    expect(aktarilabilir(null)).toBe(false);
    expect(dosyaBoyutuHatasi(1024 * 1024 + 1)).toMatch(/1 MB/);
    expect(dosyaBoyutuHatasi(10)).toBeNull();
    expect(sonucMetni({ olusturulan: 2, mevcutAtlanan: 1, paketAcilan: 1, hakToplam: 5 })).toBe("2 öğrenci eklendi, 1 pakette toplam 5 kalan hak yazıldı, 1 öğrenci sistemde olduğu için atlandı.");
  });
});

describe.each([["web", IceAktarWeb, "web"], ["mobil", IceAktarMobil, "mobile"]] as const)("içe aktar ekranı (%s)", (_ad, Gorunum, yerlesim) => {
  it("dosya seçilince ön izleme gelir; hatalı satır varsa aktarım kapalı ve nedenler satır numarasıyla yazılır", async () => {
    const { istekler } = sahteSunucu(KOTU);
    const { container } = ac(Gorunum);
    expect(container.querySelector(`[data-yerlesim="${yerlesim}"]`)).not.toBeNull();
    await dosyaVer();
    expect(await screen.findByText("2 satır: 1 geçerli, 1 hatalı.")).toBeInTheDocument();
    expect(screen.getByText("Satır 3")).toBeInTheDocument();
    expect(screen.getByText(/Paket kodu tanımlı değil/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Aktar|Önce hataları düzeltin/ })).toBeDisabled();
    // Dosya metni ham olarak text/csv gövdesiyle gitti.
    expect(istekler[0]).toMatchObject({ yontem: "POST", tur: "text/csv", govde: CSV });
    expect(istekler[0]!.yol).toContain("uygulama=1");
  });

  it("hatasız dosya: onay özeti (girişsiz, KVKK) -> aktar -> sonuç; yalnız onaydan sonra uygula çağrılır", async () => {
    const { istekler } = sahteSunucu(IYI);
    ac(Gorunum);
    await dosyaVer();
    await userEvent.click(await screen.findByRole("button", { name: "2 satırı aktar…" }));
    expect(await screen.findByText(/girişsiz açılır ve KVKK onayı boş kalır/)).toBeInTheDocument();
    expect(istekler.some((i) => i.yol === "/ice-aktarim/ogrenci/uygula")).toBe(false);
    await userEvent.click(screen.getByRole("button", { name: "Aktar" }));
    expect(await screen.findByText("2 öğrenci eklendi, 1 pakette toplam 5 kalan hak yazıldı.")).toBeInTheDocument();
    const u = istekler.find((i) => i.yol === "/ice-aktarim/ogrenci/uygula");
    expect(u).toMatchObject({ tur: "text/csv", govde: CSV });
  });

  it("geçmiş: geri al onaydan sonra çağrılır; geri alınmış aktarım düğmesiz görünür", async () => {
    const { istekler } = sahteSunucu(IYI, [
      { id: "g1", asama: "uygulandi", toplam: 2, olusmaAt: "2026-11-27T10:00:00Z", iptalEdildi: false },
      { id: "g0", asama: "uygulandi", toplam: 9, olusmaAt: "2026-11-20T10:00:00Z", iptalEdildi: true },
    ]);
    ac(Gorunum);
    expect(await screen.findByText("Geri alındı")).toBeInTheDocument();
    await userEvent.click(await screen.findByRole("button", { name: "Geri al…" }));
    expect(istekler.some((i) => i.yol.endsWith("/iptal"))).toBe(false);
    await userEvent.click(await screen.findByRole("button", { name: "Geri al" }));
    await waitFor(() => expect(istekler.some((i) => i.yol === "/ice-aktarim/g1/iptal")).toBe(true));
    expect(await screen.findByText(/Aktarım geri alındı: 2 öğrenci arşive taşındı/)).toBeInTheDocument();
  });
});
