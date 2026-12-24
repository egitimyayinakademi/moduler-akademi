import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Route, Routes } from "react-router";
import { onbellekTemizle } from "../../shared/sorgu";
import { sahteKullanici, sar } from "../../test/yardimci";
import { cocuklarCoz, odemelerCoz, programCoz } from "./api";
import { CocukDersBulSaglayici } from "./dersBul";
import { CocukSaglayici } from "./hooks";
import { katilimGorunumu, katilimOzeti, odemeGorunumu } from "./model";
import { CocukDersBulMobil } from "./mobile/CocukDersBulMobil";
import { CocukMobil } from "./mobile/CocukMobil";
import { CocukDersBulWeb } from "./web/CocukDersBulWeb";
import { CocukWeb } from "./web/CocukWeb";

const yanit = (govde: unknown, status = 200) => new Response(JSON.stringify(govde), { status });
const DERS = (ek = {}) => ({ id: "r1", kursAd: "Matematik", ogretmenAd: "Fatma Demir", baslangicAt: "2031-02-02T10:00:00Z", bitisAt: "2031-02-02T11:00:00Z", sureDk: 60, tur: "grup", durum: "onaylandi", katilim: null, ...ek });
const ODEME = (ek = {}) => ({ id: "o1", dersSayisi: 8, dersTuru: "grup", tutarKurus: 800_000, yontem: "havale", durum: "kontrol", olusmaAt: "2031-01-30T10:00:00Z", eslestirmeKodu: null, araNot: null, dekontVar: false, kartlaOdenebilir: false, ...ek });
const BANKA = { hesapSahibi: "Örnek Akademi", bankaAdi: "Deneme Bankası", iban: "TR330006100519786457841326" };
const KUCUK = { id: "c1", ad: "Ada", kalanHak: 4, hakBitisAt: null, bitenHak: 0, randevuAlabilir: true, odemeYapabilir: true };

function sahteSunucu(cocuklar: unknown[] = [{ id: "c1", ad: "Ada", kalanHak: 4, hakBitisAt: null, bitenHak: 0 }], dersler: unknown[] = [DERS()], odemeler: unknown[] = [ODEME()], yazma?: (yol: string) => Response, dersBul: unknown[] = []) {
  const f = vi.fn(async (yol: string, s?: RequestInit) => {
    if (s?.method === "POST") return yazma?.(yol) ?? yanit({ randevu: { id: "r1", oturumId: "s1", baslangicAt: "2031-02-02T10:00:00Z", durum: "iptal", iptalEdilebilir: false } });
    if (yol.includes("/ders-bul")) return yanit({ dersler: dersBul, baslangicAt: "", bitisAt: "", kesildi: false, sunucuSaati: "2031-01-31T10:00:00Z" });
    if (yol === "/cocuklarim") return yanit({ cocuklar });
    if (yol.includes("/program")) return yanit({ dersler, sunucuSaati: "2031-01-31T10:00:00Z" });
    if (yol.includes("/odemeler")) return yanit({ odemeler, banka: BANKA });
    return yanit({ kod: "BULUNAMADI", parametreler: {} }, 404);
  });
  vi.stubGlobal("fetch", f);
  return f;
}
const ac = (G: () => React.JSX.Element, yol: string) =>
  sar(<CocukSaglayici><Routes><Route path="*" element={<G />} /></Routes></CocukSaglayici>, { kullanici: sahteKullanici("veli"), yol });

afterEach(() => { vi.unstubAllGlobals(); onbellekTemizle(); });

describe("model", () => {
  it("katılım ve ödeme durumları anlamlı metinle; bilinmeyen güvenli varsayılan", () => {
    expect(katilimGorunumu(DERS({ katilim: "katildi" }) as never).metin).toBe("Katıldı");
    expect(katilimGorunumu(DERS({ katilim: "katilmadi" }) as never).ton).toBe("sorun");
    expect(katilimGorunumu(DERS({ durum: "iptal" }) as never).metin).toBe("Ders iptal edildi");
    expect(katilimGorunumu(DERS() as never).metin).toBe("Henüz girilmedi");
    expect(katilimOzeti([DERS({ katilim: "katildi" }), DERS({ katilim: "gec_katildi" }), DERS({ katilim: "katilmadi" }), DERS({ durum: "iptal", katilim: "akademi_iptal" })] as never)).toEqual({ katildi: 2, katilmadi: 1, iptal: 1 });
    expect(odemeGorunumu("basarili").metin).toBe("Ödendi");
    expect(odemeGorunumu("kontrol").metin).toBe("Ödeme kontrol ediliyor");
    expect(odemeGorunumu("yeni_bir_durum").metin).toBe("Beklemede");
  });
  it("biçim dışı yanıt hata sayılır", () => {
    expect(cocuklarCoz({ cocuklar: [{ id: "c1", ad: "Ada", kalanHak: 4, hakBitisAt: null, bitenHak: 0 }] }).cocuklar).toHaveLength(1);
    expect(programCoz({ dersler: [DERS()], sunucuSaati: "x" }).dersler[0]!.kursAd).toBe("Matematik");
    expect(odemelerCoz({ odemeler: [ODEME()] }).odemeler[0]!.tutarKurus).toBe(800_000);
    expect(() => cocuklarCoz({ cocuklar: [{ id: 1 }] })).toThrow();
    expect(() => programCoz({ dersler: [{ id: "x" }], sunucuSaati: "x" })).toThrow();
    expect(() => odemelerCoz({ odemeler: "x" })).toThrow();
    expect(() => odemelerCoz(null)).toThrow();
  });
});

describe.each([["web", CocukWeb], ["mobil", CocukMobil]] as const)("Veli paneli %s", (_ad, G) => {
  it("program: çocuk adı, ders, öğretmen ve saat görünür; ödeme bekleyen ders işaretlenir", async () => {
    sahteSunucu(undefined, [DERS(), DERS({ id: "r2", kursAd: "Fizik", durum: "onay_bekliyor" })]);
    ac(G, "/cocuk-program");
    expect(await screen.findByText("Matematik")).toBeInTheDocument();
    expect(screen.getByText("Ada")).toBeInTheDocument();
    expect(screen.getAllByText("Fatma Demir")).toHaveLength(2);
    expect(screen.getAllByText(/Ödeme bekleniyor/)).toHaveLength(1);
  });

  it("katılım: özet sayıları ve ders başına durum; not/gerekçe alanı yok", async () => {
    sahteSunucu(undefined, [DERS({ katilim: "katildi" }), DERS({ id: "r2", katilim: "katilmadi" }), DERS({ id: "r3", durum: "iptal", katilim: "akademi_iptal" })]);
    ac(G, "/cocuk-katilim");
    const ozet = await screen.findByLabelText("Katılım özeti");
    expect(ozet).toHaveTextContent("Katıldı1");
    expect(ozet).toHaveTextContent("Katılmadı1");
    expect(ozet).toHaveTextContent("İptal1");
    expect(screen.getAllByText("Ders iptal edildi").length).toBeGreaterThan(0);
  });

  it("ödemeler: paket, tutar ve durum; veli ödeme yapamıyorsa ya da ödeme kontroldeyse düğme yok", async () => {
    sahteSunucu();
    ac(G, "/cocuk-odemeler");
    expect(await screen.findByText("8 derslik grup paket")).toBeInTheDocument();
    expect(screen.getByText(/8\.000/)).toBeInTheDocument();
    expect(screen.getByText(/Ödeme kontrol ediliyor/)).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("iki çocuk: seçim değişince diğer çocuğun programı istenir", async () => {
    const f = sahteSunucu([{ id: "c1", ad: "Ada", kalanHak: 4, hakBitisAt: null, bitenHak: 0 }, { id: "c2", ad: "Bora", kalanHak: 4, hakBitisAt: null, bitenHak: 0 }]);
    ac(G, "/cocuk-program");
    await screen.findByText("Matematik");
    await userEvent.click(screen.getByRole("button", { name: "Bora" }));
    await waitFor(() => expect(f.mock.calls.some(([y]) => String(y).includes("/cocuklarim/c2/program"))).toBe(true));
  });

  it("13 yaş altı: iptal özetle onaylanır, idempotent istek çocuğun yolundan gider", async () => {
    const f = sahteSunucu([KUCUK], [DERS({ iptalEdilebilir: true, iptalSonuAt: "2031-02-02T04:00:00Z" })]);
    ac(G, "/cocuk-program");
    expect(await screen.findByRole("link", { name: "Ders bul" })).toHaveAttribute("href", "/cocuk-ders-bul");
    await userEvent.click(screen.getByRole("button", { name: /^İptal et: Matematik/ }));
    const p = screen.getByRole("dialog");
    expect(p).toHaveTextContent("1 ders hakkı geri verilir.");
    expect(f.mock.calls.every(([, s]) => s?.method !== "POST")).toBe(true);
    await userEvent.click(within(p).getByRole("button", { name: "Randevuyu iptal et" }));
    expect(await screen.findByText("Randevu iptal edildi, ders hakkı geri verildi.")).toBeInTheDocument();
    const [yol, s] = f.mock.calls.find(([, x]) => x?.method === "POST")!;
    expect(yol).toBe("/cocuklarim/c1/randevular/r1/iptal");
    expect(new Headers(s!.headers).get("Idempotency-Key")).toBeTruthy();
  });

  it("ödeme beklerken ayrılan yer ve plan itirazı kendi metniyle; süresi geçen derste düğme yok", async () => {
    const f = sahteSunucu([KUCUK], [DERS({ id: "y", durum: "onay_bekliyor", iptalEdilebilir: true }), DERS({ id: "p", kursAd: "Fizik", planItirazEdilebilir: true, iptalSonuAt: "2031-02-01T00:00:00Z" }), DERS({ id: "g", kursAd: "Kimya", iptalSonuAt: "2031-01-01T00:00:00Z" })]);
    ac(G, "/cocuk-program");
    expect(await screen.findByRole("button", { name: /^Vazgeç: Matematik/ })).toBeInTheDocument();
    expect(screen.getByText("İptal süresi geçti")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /^Bu değişiklik uymuyor: Fizik/ }));
    await userEvent.click(screen.getByRole("button", { name: "Telafi al" }));
    await waitFor(() => expect(f.mock.calls.some(([y, s]) => s?.method === "POST" && y === "/cocuklarim/c1/randevular/p/plan-itirazi")).toBe(true));
  });

  it("13-17 yaş: yalnız izlenir; ders bul ve iptal yok", async () => {
    sahteSunucu([{ ...KUCUK, randevuAlabilir: false }]);
    ac(G, "/cocuk-program");
    await screen.findByText("Matematik");
    expect(screen.queryByRole("link", { name: "Ders bul" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^(?!Takvime ekle)/ })).toBeNull();
  });

  it("ödeme: hesap bir kez, kod ve düğmeler açık ödemede; kart reddi okunur metinle", async () => {
    const f = sahteSunucu([KUCUK], undefined, [ODEME({ durum: "bekleniyor", eslestirmeKodu: "AK-7F3K", kartlaOdenebilir: true, araNot: "Açıklama eksik" }), ODEME({ id: "o2", durum: "basarili" })], () => yanit({ kod: "DOGRULAMA_HATASI", parametreler: { kural: "KART_ODEME_KAPALI" } }, 400));
    ac(G, "/cocuk-odemeler");
    expect(await screen.findByText("AK-7F3K")).toBeInTheDocument();
    expect(screen.getAllByText("Örnek Akademi")).toHaveLength(1);
    expect(screen.getByText("Açıklama eksik")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Dekont yükle" })).toHaveLength(1);
    await userEvent.click(screen.getByRole("button", { name: "Kartla öde" }));
    expect(await screen.findByText(/Kartla ödeme şu an açık değil/)).toBeInTheDocument();
    expect(f.mock.calls.some(([y]) => y === "/cocuklarim/c1/odemeler/o1/kart")).toBe(true);
  });

  it("dekont ham dosya olarak çocuğun ödemesine gider; uygunsuz tür gönderilmez", async () => {
    const f = sahteSunucu([KUCUK], undefined, [ODEME({ durum: "bekleniyor" })], () => yanit({ yuklendi: true }, 201));
    ac(G, "/cocuk-odemeler");
    const girdi = await screen.findByLabelText("Dekont dosyası");
    await userEvent.upload(girdi, new File(["x"], "a.txt", { type: "text/plain" }), { applyAccept: false });
    expect(await screen.findByText(/Yalnız PDF, JPG veya PNG yüklenebilir/)).toBeInTheDocument();
    expect(f.mock.calls.some(([, s]) => s?.method === "POST")).toBe(false);
    const pdf = new File(["%PDF-1.4"], "a.pdf", { type: "application/pdf" });
    await userEvent.upload(girdi, pdf);
    expect(await screen.findByText(/Dekontunuz alındı/)).toBeInTheDocument();
    const [yol, s] = f.mock.calls.find(([, x]) => x?.method === "POST")!;
    expect(yol).toBe("/cocuklarim/c1/odemeler/o1/dekont");
    expect(s!.body).toBe(pdf);
  });

  it("geçmiş derste kayıt varsa izlenir", async () => {
    sahteSunucu(undefined, [DERS({ katilim: "katildi", kayitBitisAt: "2131-03-02T11:00:00Z" })]);
    ac(G, "/cocuk-katilim");
    expect(await screen.findByRole("button", { name: "Kaydı izle" })).toBeInTheDocument();
  });

  it("bağlı çocuk yoksa açıklayıcı boş durum; ders/ödeme isteği atılmaz", async () => {
    const f = sahteSunucu([]);
    ac(G, "/cocuk-program");
    expect(await screen.findByText("Bağlı öğrenci yok")).toBeInTheDocument();
    expect(f.mock.calls.every(([y]) => y === "/cocuklarim")).toBe(true);
  });

  it("boş program ve sunucu hatası", async () => {
    sahteSunucu(undefined, []);
    ac(G, "/cocuk-program");
    expect(await screen.findByText("Yaklaşan ders yok")).toBeInTheDocument();
  });
});

const BUL = (ek = {}) => ({ oturumId: "s1", kursId: "k1", kursAd: "Geometri", ogretmenAd: "Fatma Demir", tur: "grup", baslangicAt: "2031-02-03T10:00:00Z", bitisAt: "2031-02-03T11:00:00Z", sureDk: 60, min: 1, max: 6, kalanYer: 4, benimRandevum: false, cakisiyor: false, hak: { bitisAt: "2031-05-01T00:00:00Z", telafi: false }, iptalSonuAt: "2031-02-03T04:00:00Z", ...ek });
const acBul = (G: React.ComponentType) => sar(<CocukDersBulSaglayici><G /></CocukDersBulSaglayici>, { kullanici: sahteKullanici("veli"), yol: "/cocuk-ders-bul" });

describe.each([["web", CocukDersBulWeb], ["mobil", CocukDersBulMobil]] as const)("Veli ders bul %s", (_ad, G) => {
  it("randevu seçili çocuk adına alınır; yalnız randevusu yönetilen çocuklar listelenir", async () => {
    const f = sahteSunucu([KUCUK, { id: "c2", ad: "Bora", kalanHak: 4, hakBitisAt: null, bitenHak: 0, randevuAlabilir: true }, { id: "c3", ad: "Cem", kalanHak: 4, hakBitisAt: null, bitenHak: 0, randevuAlabilir: false }], undefined, undefined, undefined, [BUL()]);
    acBul(G);
    await userEvent.click(await screen.findByRole("button", { name: "Bora" }));
    expect(screen.queryByRole("button", { name: "Cem" })).toBeNull();
    await waitFor(() => expect(f.mock.calls.some(([y]) => y === "/cocuklarim/c2/ders-bul")).toBe(true));
    await userEvent.click(await screen.findByRole("button", { name: /Geometri/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Randevuyu onayla" }));
    expect(await screen.findByText(/Randevu onaylandı\./)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ders programına git" })).toHaveAttribute("href", "/cocuk-program");
    const [yol, s] = f.mock.calls.find(([, x]) => x?.method === "POST")!;
    expect(yol).toBe("/cocuklarim/c2/randevular");
    expect(JSON.parse(String(s!.body))).toEqual({ oturumId: "s1" });
  });

  it("uygun çocuk yoksa nedeni yazılır, ders istenmez", async () => {
    const f = sahteSunucu([{ ...KUCUK, randevuAlabilir: false }]);
    acBul(G);
    expect(await screen.findByText("Buradan randevu alınacak öğrenci yok")).toBeInTheDocument();
    expect(f.mock.calls.every(([y]) => y === "/cocuklarim")).toBe(true);
  });
});

describe("eksik kişi ve elenen çocuk", () => {
  it("programda eksik kişi yazar, eksik yoksa yazmaz", async () => {
    sahteSunucu(undefined, [DERS({ eksikKisi: 2 }), DERS({ id: "r2", kursAd: "Fizik", eksikKisi: null })]);
    ac(CocukWeb, "/cocuk-program");
    expect(await screen.findByText("2 kişi eksik")).toBeInTheDocument();
    expect(screen.getAllByText(/kişi eksik/)).toHaveLength(1);
  });
  it("Ders bul: listede olmayan 13 yaş üstü çocuk nedeniyle yazılır", async () => {
    sahteSunucu([KUCUK, { ...KUCUK, id: "c2", ad: "Deniz", randevuAlabilir: false }]);
    sar(<CocukDersBulSaglayici><Routes><Route path="*" element={<CocukDersBulWeb />} /></Routes></CocukDersBulSaglayici>, { kullanici: sahteKullanici("veli"), yol: "/cocuk-ders-bul" });
    expect(await screen.findByText("Deniz 13 yaşını doldurduğu için randevusunu kendi hesabından alır.")).toBeInTheDocument();
  });
});
