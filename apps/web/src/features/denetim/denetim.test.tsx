import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Uygulama } from "../../app/Uygulama";
import { webMenusu } from "../../app/navigasyon";
import { genisligiAyarla, sahteKullanici, sar } from "../../test/yardimci";
import { ertesiGunBaslangici, filtreyiDenetle, BOS_FILTRE, sorguYaz, SAYFA_BOYUTU } from "./hooks";
import { eylemBilgisi, ozetMetni } from "./katalog";
import { DenetimMobil } from "./mobile/DenetimMobil";
import { DenetimWeb } from "./web/DenetimWeb";

const izinli = () => sahteKullanici("yonetici", { izinler: ["denetim.oku"] });

function kayit(ek: Partial<Record<string, unknown>> = {}) {
  return { id: "1", zaman: new Date().toISOString(), eylem: "ayar.guncellendi", aktorAd: "Deniz Yılmaz", nesneTur: "ayar", nesneId: "iptal.ucretsiz_sure_saat", ozet: "6 -> 12", ...ek };
}

/** Sayfalar sırayla döner; gelen sorgular `sorgular`da. */
function sahteSunucu(sayfalar: Array<{ kayitlar: unknown[]; sonrakiImlec: string | null } | number>) {
  const sorgular: URLSearchParams[] = [];
  let i = 0;
  vi.stubGlobal("fetch", vi.fn(async (yol: string) => {
    sorgular.push(new URL(yol, "http://x").searchParams);
    const s = sayfalar[Math.min(i++, sayfalar.length - 1)]!;
    if (typeof s === "number") return new Response(JSON.stringify({ kod: "YETKISIZ", parametreler: {} }), { status: s });
    return new Response(JSON.stringify(s), { status: 200 });
  }));
  return sorgular;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Denetim - WEB görünümü", () => {
  beforeEach(() => genisligiAyarla(1280));

  it("filtreli tablo çizer; eylem kodu Türkçeye çevrilir, ham kod görünmez", async () => {
    sahteSunucu([{ kayitlar: [kayit(), kayit({ id: "2", eylem: "oturum.giris_basarisiz", aktorAd: null, nesneTur: null, nesneId: null, ozet: "neden=hesap_durumu" })], sonrakiImlec: null }]);
    sar(<DenetimWeb />, { kullanici: izinli() });
    const tablo = await screen.findByRole("table");
    expect(screen.getByRole("form", { name: "Filtreler" })).toBeInTheDocument();
    expect(tablo).toHaveTextContent("Ayar değiştirildi");
    expect(tablo).toHaveTextContent("Ücretsiz iptal süresi: 6 → 12 saat");
    expect(tablo).toHaveTextContent("Giriş denemesi başarısız");
    expect(tablo).toHaveTextContent("hesap durumu uygun değil");
    expect(tablo).toHaveTextContent("Sistem"); // aktör yok
    expect(tablo).not.toHaveTextContent("ayar.guncellendi");
    expect(tablo).not.toHaveTextContent("neden=");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("imleçle daha fazla: ikinci sayfa eklenir, imleç gönderilir, son sayfada düğme kalkar", async () => {
    const u = userEvent.setup();
    const sorgular = sahteSunucu([
      { kayitlar: [kayit()], sonrakiImlec: "IML2" },
      { kayitlar: [kayit({ id: "2" })], sonrakiImlec: null },
    ]);
    sar(<DenetimWeb />, { kullanici: izinli() });
    const tablo = await screen.findByRole("table");
    expect(sorgular[0]!.get("imlec")).toBeNull();
    expect(sorgular[0]!.get("limit")).toBe(String(SAYFA_BOYUTU));
    await u.click(screen.getByRole("button", { name: "Daha fazla göster" }));
    await waitFor(() => expect(within(tablo).getAllByRole("row")).toHaveLength(3));
    expect(sorgular[1]!.get("imlec")).toBe("IML2");
    expect(screen.queryByRole("button", { name: "Daha fazla göster" })).not.toBeInTheDocument();
  });

  it("daha fazla hatası listeyi silmez; metin gösterilir", async () => {
    const u = userEvent.setup();
    sahteSunucu([{ kayitlar: [kayit()], sonrakiImlec: "IML2" }, 403]);
    sar(<DenetimWeb />, { kullanici: izinli() });
    const tablo = await screen.findByRole("table");
    await u.click(screen.getByRole("button", { name: "Daha fazla göster" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("yetkiniz yok");
    expect(within(tablo).getAllByRole("row")).toHaveLength(2);
  });

  it("filtre uygulanınca sorgu gider, liste baştan yüklenir; Temizle sıfırlar", async () => {
    const u = userEvent.setup();
    const sorgular = sahteSunucu([{ kayitlar: [kayit()], sonrakiImlec: "IML2" }]);
    sar(<DenetimWeb />, { kullanici: izinli() });
    await screen.findByRole("table");
    await u.selectOptions(screen.getByLabelText("İşlem"), "oturum.cikis");
    await u.selectOptions(screen.getByLabelText("Kayıt türü"), "ayar");
    await u.type(screen.getByLabelText("Başlangıç"), "2026-11-01");
    await u.type(screen.getByLabelText("Bitiş"), "2026-11-02");
    await u.click(screen.getByRole("button", { name: "Uygula" }));
    await waitFor(() => expect(sorgular.length).toBe(2));
    const s = sorgular[1]!;
    expect(s.get("eylem")).toBe("oturum.cikis");
    expect(s.get("nesne")).toBe("ayar");
    expect(s.get("baslangic")).toBe("2026-11-01T00:00:00+03:00");
    expect(s.get("bitis")).toBe("2026-11-03T00:00:00+03:00"); // bitiş hariç: seçilen gün dahil olsun
    expect(s.get("imlec")).toBeNull();

    await u.click(screen.getByRole("button", { name: "Temizle" }));
    await waitFor(() => expect(sorgular.length).toBe(3));
    expect(sorgular[2]!.get("eylem")).toBeNull();
    expect(screen.getByLabelText("İşlem")).toHaveValue("");
  });

  it("ters tarih sunucuya gitmez, alan hatası çıkar", async () => {
    const u = userEvent.setup();
    const sorgular = sahteSunucu([{ kayitlar: [], sonrakiImlec: null }]);
    sar(<DenetimWeb />, { kullanici: izinli() });
    await screen.findByText("Bu filtrelerle kayıt bulunamadı.");
    await u.type(screen.getByLabelText("Başlangıç"), "2026-11-02");
    await u.type(screen.getByLabelText("Bitiş"), "2026-11-01");
    await u.click(screen.getByRole("button", { name: "Uygula" }));
    expect(screen.getByLabelText("Bitiş")).toHaveAttribute("aria-invalid", "true");
    expect(sorgular).toHaveLength(1);
  });

  it("kullanıcı kimliği filtresi yok", async () => {
    sahteSunucu([{ kayitlar: [], sonrakiImlec: null }]);
    sar(<DenetimWeb />, { kullanici: izinli() });
    await screen.findByText("Bu filtrelerle kayıt bulunamadı.");
    expect(screen.queryByLabelText("Kullanıcı kimliği")).not.toBeInTheDocument();
  });

  it("yükleme hatası: Türkçe metin ve Tekrar dene", async () => {
    const u = userEvent.setup();
    sahteSunucu([403, { kayitlar: [kayit()], sonrakiImlec: null }]);
    sar(<DenetimWeb />, { kullanici: izinli() });
    expect(await screen.findByRole("alert")).toHaveTextContent("Bu işlem için yetkiniz yok.");
    await u.click(screen.getByRole("button", { name: "Tekrar dene" }));
    expect(await screen.findByRole("table")).toBeInTheDocument();
  });

  it("geç gelen eski filtre yanıtı yeni listeyi ezmez", async () => {
    const u = userEvent.setup();
    let birinciBitir: (r: Response) => void = () => {};
    const fetchSahte = vi.fn((yol: string) => {
      if (yol.includes("eylem=")) return Promise.resolve(new Response(JSON.stringify({ kayitlar: [kayit({ aktorAd: "Yeni" })], sonrakiImlec: null })));
      return new Promise<Response>((c) => { birinciBitir = c; });
    });
    vi.stubGlobal("fetch", fetchSahte);
    sar(<DenetimWeb />, { kullanici: izinli() });
    await u.selectOptions(screen.getByLabelText("İşlem"), "oturum.cikis");
    await u.click(screen.getByRole("button", { name: "Uygula" }));
    await screen.findByText("Yeni");
    birinciBitir(new Response(JSON.stringify({ kayitlar: [kayit({ aktorAd: "Eski" })], sonrakiImlec: null })));
    await new Promise((c) => setTimeout(c, 0));
    expect(screen.queryByText("Eski")).not.toBeInTheDocument();
    expect(screen.getByText("Yeni")).toBeInTheDocument();
  });
});

describe("Denetim - MOBİL görünümü", () => {
  beforeEach(() => genisligiAyarla(375));

  it("günlere ayrılmış liste; tablo ve satır içi filtre yok", async () => {
    sahteSunucu([{ kayitlar: [kayit(), kayit({ id: "2", zaman: "2026-01-15T10:00:00.000Z" })], sonrakiImlec: null }]);
    sar(<DenetimMobil />, { kullanici: izinli() });
    expect(await screen.findByRole("heading", { name: "Bugün" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /15 Ocak/ })).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("İşlem")).not.toBeInTheDocument();
    expect(screen.getAllByText("Ayar değiştirildi")).toHaveLength(2);
  });

  it("filtre alt sayfası: uygula sorgu gönderir, sayfa kapanır, çip çıkar; çip dokununca filtre kalkar", async () => {
    const u = userEvent.setup();
    const sorgular = sahteSunucu([{ kayitlar: [kayit()], sonrakiImlec: null }]);
    sar(<DenetimMobil />, { kullanici: izinli() });
    await screen.findByRole("heading", { name: "Bugün" });
    await u.click(screen.getByRole("button", { name: "Filtre" }));
    const sayfa = screen.getByRole("dialog", { name: "Filtreler" });
    expect(sayfa).toHaveClass("alt-sayfa");
    await u.selectOptions(within(sayfa).getByLabelText("İşlem"), "oturum.cikis");
    await u.click(within(sayfa).getByRole("button", { name: "Filtreleri uygula" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => expect(sorgular[1]?.get("eylem")).toBe("oturum.cikis"));

    const cip = await screen.findByRole("button", { name: "Çıkış yapıldı filtresini kaldır" });
    expect(screen.getByRole("button", { name: "Filtre, 1 seçili" })).toBeInTheDocument();
    await u.click(cip);
    await waitFor(() => expect(sorgular[2]?.get("eylem")).toBeNull());
    expect(screen.queryByRole("list", { name: "Seçili filtreler" })).not.toBeInTheDocument();
  });

  it("filtre sayfası açılınca odak içeride, Escape kapatır ve filtreyi uygulamaz", async () => {
    const u = userEvent.setup();
    const sorgular = sahteSunucu([{ kayitlar: [], sonrakiImlec: null }]);
    sar(<DenetimMobil />, { kullanici: izinli() });
    await screen.findByText("Bu filtrelerle kayıt bulunamadı.");
    const dugme = screen.getByRole("button", { name: "Filtre" });
    await u.click(dugme);
    expect(screen.getByRole("dialog")).toHaveFocus();
    await u.selectOptions(screen.getByLabelText("İşlem"), "oturum.cikis");
    await u.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(dugme).toHaveFocus();
    expect(sorgular).toHaveLength(1);
  });

  it("filtre sayfasında kullanıcı kimliği alanı yok", async () => {
    const u = userEvent.setup();
    sahteSunucu([{ kayitlar: [], sonrakiImlec: null }]);
    sar(<DenetimMobil />, { kullanici: izinli() });
    await screen.findByText("Bu filtrelerle kayıt bulunamadı.");
    await u.click(screen.getByRole("button", { name: "Filtre" }));
    expect(within(screen.getByRole("dialog", { name: "Filtreler" })).queryByLabelText("Kullanıcı kimliği")).not.toBeInTheDocument();
  });

  it("daha fazla sayfası gün gruplarına eklenir; düğme tam genişlik", async () => {
    const u = userEvent.setup();
    sahteSunucu([{ kayitlar: [kayit()], sonrakiImlec: "IML2" }, { kayitlar: [kayit({ id: "2", zaman: "2026-01-15T10:00:00.000Z" })], sonrakiImlec: null }]);
    sar(<DenetimMobil />, { kullanici: izinli() });
    await screen.findByRole("heading", { name: "Bugün" });
    const d = screen.getByRole("button", { name: "Daha fazla göster" });
    expect(d).toHaveClass("dugme-tam");
    await u.click(d);
    expect(await screen.findByRole("heading", { name: /15 Ocak/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Daha fazla göster" })).not.toBeInTheDocument();
  });
});

describe("Denetim - izin ve çekirdek", () => {
  it("menü öğesi yalnız denetim.oku izniyle görünür; izni hiçbir rol kendiliğinden almaz", () => {
    const yollar = (izinler: string[]) => webMenusu(sahteKullanici("yonetici", { izinler })).flatMap((g) => g.ogeler.map((o) => o.yol));
    expect(yollar(["ayar.goruntule"])).not.toContain("/denetim");
    expect(yollar(["denetim.oku"])).toContain("/denetim");
    for (const tur of ["ogrenci", "ogretmen", "veli"] as const) {
      expect(webMenusu(sahteKullanici(tur)).flatMap((g) => g.ogeler.map((o) => o.yol))).not.toContain("/denetim");
    }
  });

  it("izin yoksa adres doğrudan açılsa da ekran çizilmez, istek gitmez", () => {
    genisligiAyarla(1280);
    const sorgular = sahteSunucu([{ kayitlar: [], sonrakiImlec: null }]);
    sar(<Uygulama />, { kullanici: sahteKullanici("yonetici", { izinler: ["ayar.goruntule"] }), yol: "/denetim" });
    expect(screen.getByRole("alert")).toHaveTextContent("erişim izniniz yok");
    expect(sorgular).toHaveLength(0);
  });

  it("sorguYaz boş filtre göndermez; imleç eklenir, aktör parametresi hiç gitmez", () => {
    expect(sorguYaz(BOS_FILTRE)).toBe(`/denetim?limit=${SAYFA_BOYUTU}`);
    expect(sorguYaz(BOS_FILTRE, "IML")).toBe(`/denetim?imlec=IML&limit=${SAYFA_BOYUTU}`);
    expect(Object.keys(BOS_FILTRE)).not.toContain("aktor");
  });

  it("ertesi gün ay ve yıl sınırını geçer", () => {
    expect(ertesiGunBaslangici("2026-12-31")).toBe("2027-01-01T00:00:00+03:00");
  });

  it("filtreyiDenetle: aynı gün geçer, ters tarih yakalanır", () => {
    expect(filtreyiDenetle({ ...BOS_FILTRE, baslangic: "2026-01-01", bitis: "2026-01-01" })).toEqual({});
    expect(filtreyiDenetle({ ...BOS_FILTRE, baslangic: "2026-01-02", bitis: "2026-01-01" }).bitis).toBeTruthy();
  });

  it("bilinmeyen eylem ham kod olarak görünmez; tanınmayan özet gösterilmez", () => {
    expect(eylemBilgisi("yeni.bir_kod").metin).toBe("Diğer işlem");
    expect(ozetMetni({ eylem: "yeni.bir_kod", nesneId: null, ozet: "ham=deger" })).toBe("");
    expect(ozetMetni({ eylem: "ice_aktarim.on_izleme", nesneId: null, ozet: "toplam=3 gecerli=2 hatali=1" })).toBe("3 satır: 2 geçerli, 1 hatalı");
    expect(ozetMetni({ eylem: "ayar.guncellendi", nesneId: "hatirlatma.saat", ozet: "[24,1] -> [12]" })).toBe("Ders hatırlatmaları: 24, 1 → 12 saat");
  });
});

const GEREKCE_METNI = "Dönem kuralı değişti";

/** Liste yanıtı gerekçe taşısa bile listede görünmez; ayrıntı yalnız GET /denetim/:id ile gelir. */
function ayrintiliSunucu(ayrinti: (id: string) => Response) {
  const istekler: string[] = [];
  vi.stubGlobal("fetch", vi.fn(async (yol: string) => {
    istekler.push(yol);
    if (yol.startsWith("/denetim?")) return new Response(JSON.stringify({ kayitlar: [kayit({ gerekce: GEREKCE_METNI }), kayit({ id: "2", eylem: "personel.roller_degisti", nesneTur: "kullanici", nesneId: "x", ozet: "finans -> finans,destek", gerekce: GEREKCE_METNI })], sonrakiImlec: null }), { status: 200 });
    return ayrinti(decodeURIComponent(yol.slice("/denetim/".length)));
  }));
  return istekler;
}
const ayrintiYaniti = (id: string) => new Response(JSON.stringify({ kayit: { ...kayit({ id }), gerekce: GEREKCE_METNI } }), { status: 200 });

describe("Denetim ayrıntısı", () => {
  it("özet çevirisi: personel rol ve durum kodları Türkçe", () => {
    expect(ozetMetni({ eylem: "personel.roller_degisti", nesneId: "x", ozet: "finans -> finans,destek" })).toBe("Finans → Finans, Destek");
    expect(ozetMetni({ eylem: "personel.olusturuldu", nesneId: "x", ozet: "durum=davet_bekliyor roller=super_yonetici" })).toBe("Davet bekliyor · Süper yönetici");
    expect(eylemBilgisi("personel.olusturuldu").metin).toBe("Personel eklendi");
  });

  it("WEB: gerekçe listede yok; satır seçilince yan panelde GET /denetim/:id ile gelir", async () => {
    genisligiAyarla(1280);
    const istekler = ayrintiliSunucu(ayrintiYaniti);
    const u = userEvent.setup();
    sar(<DenetimWeb />, { kullanici: izinli() });
    const tablo = await screen.findByRole("table");
    expect(document.body).not.toHaveTextContent(GEREKCE_METNI);
    expect(screen.queryByRole("option", { name: /gerekçe/i })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/gerekçe/i)).not.toBeInTheDocument();
    expect(istekler.filter((y) => !y.startsWith("/denetim?"))).toEqual([]);
    await u.click(within(tablo).getAllByRole("button")[0]!);
    const panel = screen.getByRole("complementary", { name: "Kayıt ayrıntısı" });
    await within(panel).findByText(GEREKCE_METNI);
    expect(istekler).toContain("/denetim/1");
    expect(tablo).not.toHaveTextContent(GEREKCE_METNI);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await u.click(within(panel).getByRole("button", { name: "Paneli kapat" }));
    expect(document.body).not.toHaveTextContent(GEREKCE_METNI);
  });

  it("WEB: ayrıntı hatası Türkçe ve tekrar denenir; geç gelen eski yanıt yeni seçimi ezmez", async () => {
    genisligiAyarla(1280);
    let cagri = 0;
    const bekleyen: Array<() => void> = [];
    vi.stubGlobal("fetch", vi.fn(async (yol: string) => {
      if (yol.startsWith("/denetim?")) return new Response(JSON.stringify({ kayitlar: [kayit(), kayit({ id: "2" })], sonrakiImlec: null }), { status: 200 });
      cagri += 1;
      if (cagri === 1) return new Response(JSON.stringify({ kod: "BULUNAMADI", parametreler: {} }), { status: 404 });
      if (cagri === 2) {
        await new Promise<void>((c) => bekleyen.push(c));
        return new Response(JSON.stringify({ kayit: { ...kayit({ id: "1" }), gerekce: "eski yanit" } }), { status: 200 });
      }
      return new Response(JSON.stringify({ kayit: { ...kayit({ id: "2" }), gerekce: "yeni yanit" } }), { status: 200 });
    }));
    const u = userEvent.setup();
    sar(<DenetimWeb />, { kullanici: izinli() });
    const tablo = await screen.findByRole("table");
    await u.click(within(tablo).getAllByRole("button")[0]!);
    const panel = screen.getByRole("complementary", { name: "Kayıt ayrıntısı" });
    expect(await within(panel).findByRole("alert")).toHaveTextContent("kayıt bulunamadı");
    await u.click(within(panel).getByRole("button", { name: "Tekrar dene" }));
    await u.click(within(tablo).getAllByRole("button")[1]!);
    await within(panel).findByText("yeni yanit");
    bekleyen.forEach((c) => c());
    await new Promise((c) => setTimeout(c, 20));
    expect(panel).not.toHaveTextContent("eski yanit");
  });

  it("MOBİL: gerekçe listede yok; satıra dokununca alt sayfada gelir; Kapat ile iner", async () => {
    genisligiAyarla(390);
    ayrintiliSunucu(ayrintiYaniti);
    const u = userEvent.setup();
    sar(<DenetimMobil />, { kullanici: izinli() });
    const satir = await screen.findByRole("button", { name: /Ayar değiştirildi/ });
    expect(document.body).not.toHaveTextContent(GEREKCE_METNI);
    await u.click(satir);
    const sayfa = screen.getByRole("dialog", { name: "Kayıt ayrıntısı" });
    await within(sayfa).findByText(GEREKCE_METNI);
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
    await u.click(within(sayfa).getByRole("button", { name: "Kapat" }));
    expect(document.body).not.toHaveTextContent(GEREKCE_METNI);
  });
});
