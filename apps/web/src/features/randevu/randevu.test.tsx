import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { Uygulama } from "../../app/Uygulama";
import { genisligiAyarla, sar } from "../../test/yardimci";
import { RandevularimMobil } from "./mobile/RandevularimMobil";
import { RandevularimWeb } from "./web/RandevularimWeb";
import { ApiHata } from "../../shared/hata";
import { sahteRandevuDeposu, type RandevuDeposu } from "./data/randevuDeposu";

/** Arayüz süreyi açık görse de sunucu reddeder (saat farkı vb.): ret korunmalı. */
function reddedenDepo(): RandevuDeposu {
  return {
    ...sahteRandevuDeposu(),
    iptalEtVeHakkiGeriVer: async () => {
      throw new ApiHata("IPTAL_SURESI_GECTI", { saat: 24 });
    },
  };
}

describe("Randevularım - WEB görünümü", () => {
  beforeEach(() => genisligiAyarla(1280));

  it("tablo + yan panel çizer", async () => {
    sar(<RandevularimWeb />);
    expect(await screen.findByRole("table")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Randevularım" })).toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: "Randevu ayrıntısı" })).toBeInTheDocument();
    expect(screen.getByText(/Kalan ders hakkınız/)).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument(); // alt sayfa mobile özgü
  });

  it("iptal ekranında ana eylem 'Hakkımı geri ver', altında 'Başka derse geç'; para iadesi yok; hak 4 → 5", async () => {
    const u = userEvent.setup();
    sar(<RandevularimWeb />);
    await screen.findByRole("table");
    const satirlar = screen.getAllByRole("button", { pressed: false }).filter((b) => b.className.includes("satir-dugme"));
    await u.click(satirlar[1]!); // r2: iptal süresi açık
    await u.click(screen.getByRole("button", { name: "Randevuyu iptal et" }));
    const panel = screen.getByRole("complementary");
    const dugmeler = within(panel).getAllByRole("button").map((b) => b.textContent);
    expect(dugmeler).toEqual(["Hakkımı geri ver", "Başka derse geç", "Vazgeç"]);
    expect(panel).not.toHaveTextContent(/para iadesi/i);
    expect(panel).toHaveTextContent("4 → 5");
    await u.click(within(panel).getByRole("button", { name: "Hakkımı geri ver" }));
    expect(await screen.findByRole("status")).toHaveTextContent("kalan hakkınız: 5");
  });

  it("süresi dolmuş randevuda iptal düğmesi yok, açıklama kalır", async () => {
    const u = userEvent.setup();
    sar(<RandevularimWeb />);
    await screen.findByRole("table");
    const satirlar = screen.getAllByRole("button").filter((b) => b.className.includes("satir-dugme"));
    await u.click(satirlar[0]!); // r1: 5 saat sonra, 24 saatlik süre geçmiş
    const panel = screen.getByRole("complementary");
    expect(within(panel).queryByRole("button")).not.toBeInTheDocument();
    expect(panel).toHaveTextContent("İptal süresi geçti. Randevuyu başlamadan en az 24 saat önce");
  });

  it("süre arayüzde açık görünse de sunucu reddederse Türkçe mesaj gösterilir", async () => {
    const u = userEvent.setup();
    sar(<RandevularimWeb />, { depo: reddedenDepo() });
    await screen.findByRole("table");
    await u.click(screen.getAllByRole("button").filter((b) => b.className.includes("satir-dugme"))[1]!); // r2: süre açık
    await u.click(screen.getByRole("button", { name: "Randevuyu iptal et" }));
    await u.click(screen.getByRole("button", { name: "Hakkımı geri ver" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("İptal süresi geçti. Randevuyu başlamadan en az 24 saat önce");
  });

  it("süresi geçen randevuda da para iadesi girişi yok; sahte depoda iade yöntemi kalmadı", async () => {
    const u = userEvent.setup();
    sar(<RandevularimWeb />);
    await screen.findByRole("table");
    await u.click(screen.getAllByRole("button").filter((b) => b.className.includes("satir-dugme"))[0]!); // r1: süre geçmiş
    expect(screen.queryByRole("button", { name: /iade/i })).not.toBeInTheDocument();
    expect(Object.keys(sahteRandevuDeposu()).filter((a) => /para|iadesi/i.test(a))).toEqual([]);
  });
});

describe("Randevularım - MOBİL görünümü", () => {
  beforeEach(() => genisligiAyarla(390));

  it("ajanda satırları çizer; tablo ve yan panel yok", async () => {
    sar(<RandevularimMobil />);
    expect((await screen.findAllByRole("heading", { level: 2 })).length).toBeGreaterThan(0);
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
    expect(screen.getAllByText("İngilizce Konuşma").length).toBeGreaterThan(0);
  });

  it("satıra dokununca alt sayfa açılır, tek ana eylem; iptal adımında 'Hakkımı geri ver' ana eylemdir", async () => {
    const u = userEvent.setup();
    sar(<RandevularimMobil />);
    await screen.findAllByRole("heading", { level: 2 });
    await u.click(screen.getAllByRole("button", { name: /Matematik/ })[0]!);
    const sayfa = screen.getByRole("dialog", { name: "Randevu ayrıntısı" });
    expect(within(sayfa).getAllByRole("button")).toHaveLength(1);
    await u.click(within(sayfa).getByRole("button", { name: "İptal et" }));
    const iptal = screen.getByRole("dialog", { name: "Randevuyu iptal et" });
    expect(within(iptal).getAllByRole("button").map((b) => b.textContent)).toEqual([
      "Hakkımı geri ver", "Başka derse geç", "Vazgeç",
    ]);
    await u.click(within(iptal).getByRole("button", { name: "Hakkımı geri ver" }));
    expect(await screen.findByRole("status")).toHaveTextContent("kalan hakkınız: 5");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("süresi dolmuş randevuda iptal düğmesi yok, açıklama ve Kapat kalır", async () => {
    const u = userEvent.setup();
    sar(<RandevularimMobil />);
    await screen.findAllByRole("heading", { level: 2 });
    await u.click(screen.getAllByRole("button", { name: /İngilizce Konuşma/ })[0]!); // r1: süre geçmiş
    const sayfa = screen.getByRole("dialog", { name: "Randevu ayrıntısı" });
    expect(within(sayfa).queryByRole("button", { name: "İptal et" })).not.toBeInTheDocument();
    expect(within(sayfa).getByRole("button", { name: "Kapat" })).toBeInTheDocument();
    expect(sayfa).toHaveTextContent("İptal süresi geçti. Randevuyu başlamadan en az 24 saat önce");
  });

  it("alt sayfa odak tuzağı: Tab içeride döner, adım değişince odak içeride kalır, Escape kapatır ve odak satıra döner", async () => {
    const u = userEvent.setup();
    sar(<RandevularimMobil />);
    await screen.findAllByRole("heading", { level: 2 });
    const satir = screen.getAllByRole("button", { name: /Matematik/ })[0]!;
    await u.click(satir);
    const sayfa = screen.getByRole("dialog", { name: "Randevu ayrıntısı" });
    expect(sayfa).toHaveFocus();
    await u.tab();
    expect(within(sayfa).getByRole("button", { name: "İptal et" })).toHaveFocus();
    await u.tab();
    expect(within(sayfa).getByRole("button", { name: "İptal et" })).toHaveFocus(); // tek düğme: dışarı çıkmaz
    await u.click(within(sayfa).getByRole("button", { name: "İptal et" }));
    const iptal = screen.getByRole("dialog", { name: "Randevuyu iptal et" });
    expect(iptal).toHaveFocus(); // tıklanan düğme yok oldu, odak body'ye düşmedi
    await u.tab({ shift: true });
    expect(within(iptal).getByRole("button", { name: "Vazgeç" })).toHaveFocus();
    await u.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(satir).toHaveFocus();
  });

  it("sunucu reddi alt sayfada gösterilir", async () => {
    const u = userEvent.setup();
    sar(<RandevularimMobil />, { depo: reddedenDepo() });
    await screen.findAllByRole("heading", { level: 2 });
    await u.click(screen.getAllByRole("button", { name: /Matematik/ })[0]!); // r2: süre açık
    await u.click(screen.getByRole("button", { name: "İptal et" }));
    await u.click(screen.getByRole("button", { name: "Hakkımı geri ver" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("İptal süresi geçti");
  });
});

describe("Kabuk ile tam uygulama", () => {
  it("web: gruplu sol menü, Randevularım tablosu", async () => {
    genisligiAyarla(1280);
    sar(<Uygulama />);
    const menu = screen.getByRole("navigation", { name: "Ana menü" });
    for (const g of ["Bugün", "Program", "Para", "Sistem"]) expect(within(menu).getByRole("heading", { name: g })).toBeInTheDocument();
    expect(await screen.findByRole("table")).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Alt gezinme" })).not.toBeInTheDocument();
  });

  it("mobil: 4 sekme + Menü alt gezinme, ajanda görünümü", async () => {
    genisligiAyarla(390);
    sar(<Uygulama />);
    const alt = screen.getByRole("navigation", { name: "Alt gezinme" });
    expect(within(alt).getAllByRole("link").map((l) => l.textContent)).toEqual(["Ana", "Ders Bul", "Randevular", "Haklarım", "Menü"]);
    expect((await screen.findAllByRole("heading", { level: 2 })).length).toBeGreaterThan(0);
    expect(screen.queryByRole("navigation", { name: "Ana menü" })).not.toBeInTheDocument();
  });

  it("701-1024 aralığı web düzenindedir", () => {
    genisligiAyarla(900);
    sar(<Uygulama />);
    expect(screen.getByRole("navigation", { name: "Ana menü" })).toBeInTheDocument();
  });

  it("izinsiz rol ekranı göremez", () => {
    genisligiAyarla(1280);
    sar(<Uygulama />, { rol: "ogretmen" });
    expect(screen.getByRole("alert")).toHaveTextContent("erişim izniniz yok");
  });
});
