import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DERS_DURUMLARI, durumBul, KATILIM_DURUMLARI, PAKET_DURUMLARI, ODEME_DURUMLARI, RANDEVU_DURUMLARI } from "../shared/durumSozlugu";
import { AdimKabugu, AjandaListesi, AltSayfa, DersDurumu, Doluluk, Fab, IsaretListesi, Segment, YanPanel } from "./index";
import { klavyeIzle } from "./klavye";

const geri = async () => {
  await act(async () => {
    window.history.back();
    await new Promise((c) => setTimeout(c, 20));
  });
};

const isaretVar = () => !!(window.history.state as { akademiKatman?: boolean } | null)?.akademiKatman;

afterEach(async () => {
  await new Promise((c) => setTimeout(c, 10));
});

describe("Android geri tuşu", () => {
  it("AltSayfa: geri tuşu ekranı terk etmeden sayfayı kapatır; geçmişte işaret kalmaz", async () => {
    const onceki = window.history.length;
    function Ekran() {
      const [acik, setAcik] = useState(true);
      return acik ? <AltSayfa etiket="Form" kapat={() => setAcik(false)}><p>içerik</p></AltSayfa> : <p>liste</p>;
    }
    render(<Ekran />);
    await waitFor(() => expect(isaretVar()).toBe(true));
    expect(window.history.length).toBe(onceki + 1);
    await geri();
    expect(screen.getByText("liste")).toBeInTheDocument();
    expect(isaretVar()).toBe(false);
  });

  it("düğmeyle kapanınca işaret temizlenir, yeniden açılabilir", async () => {
    function Ekran() {
      const [acik, setAcik] = useState(true);
      return acik ? <AltSayfa etiket="Form" kapat={() => setAcik(false)}><button onClick={() => setAcik(false)}>kapat</button></AltSayfa> : <button onClick={() => setAcik(true)}>aç</button>;
    }
    const k = userEvent.setup();
    render(<Ekran />);
    await k.click(screen.getByRole("button", { name: "kapat" }));
    await waitFor(() => expect(isaretVar()).toBe(false));
    await k.click(screen.getByRole("button", { name: "aç" }));
    await waitFor(() => expect(isaretVar()).toBe(true));
    await k.click(screen.getByRole("button", { name: "kapat" }));
    await waitFor(() => expect(isaretVar()).toBe(false));
  });

  it("kapat yoksa (iş sürüyor, tek seferlik bağlantı) geri tuşu yutulur, sayfa açık kalır, işaret geri gelir", async () => {
    const { unmount } = render(<AltSayfa etiket="Tek seferlik"><p>bağlantı</p></AltSayfa>);
    await waitFor(() => expect(isaretVar()).toBe(true));
    await geri();
    expect(screen.getByText("bağlantı")).toBeInTheDocument();
    await waitFor(() => expect(isaretVar()).toBe(true));
    unmount();
    await waitFor(() => expect(isaretVar()).toBe(false));
  });

  it("katman değişimi (form -> onay) geçmişi iki kez itmez, yarış olmaz", async () => {
    function Ekran() {
      const [adim, setAdim] = useState(1);
      return adim === 1
        ? <AltSayfa etiket="Bir" kapat={() => setAdim(0)}><button onClick={() => setAdim(2)}>ileri</button></AltSayfa>
        : adim === 2 ? <AltSayfa etiket="İki" kapat={() => setAdim(1)}><p>ikinci</p></AltSayfa> : <p>bitti</p>;
    }
    render(<Ekran />);
    await waitFor(() => expect(isaretVar()).toBe(true));
    const onceki = window.history.length;
    await userEvent.click(screen.getByRole("button", { name: "ileri" }));
    await act(async () => { await new Promise((c) => setTimeout(c, 20)); });
    expect(screen.getByText("ikinci")).toBeInTheDocument();
    expect(isaretVar()).toBe(true);
    expect(window.history.length).toBe(onceki);
    await geri(); // İki -> Bir: işaret yeniden konur
    expect(screen.getByRole("dialog", { name: "Bir" })).toBeInTheDocument();
    await waitFor(() => expect(isaretVar()).toBe(true));
    await geri(); // Bir -> bitti
    expect(screen.getByText("bitti")).toBeInTheDocument();
  });

  it("AdimKabugu: geri tuşu ve düğme önceki adıma döner, ilk adımda kapatır", async () => {
    function Ekran() {
      const [adim, setAdim] = useState(2);
      if (adim === 0) return <p>kapalı</p>;
      return <AdimKabugu baslik="Ekle" adim={adim} toplam={2} geri={() => setAdim((a) => a - 1)} altEylem={<button>İleri</button>}><p>adım {adim}</p></AdimKabugu>;
    }
    render(<Ekran />);
    expect(screen.getByText("Adım 2 / 2")).toBeInTheDocument();
    await waitFor(() => expect(isaretVar()).toBe(true));
    await geri();
    expect(screen.getByText("adım 1")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Kapat" }));
    expect(screen.getByText("kapalı")).toBeInTheDocument();
  });
});

describe("iOS klavye", () => {
  it("visualViewport farkı jetona yazılır; yakınlaştırma klavye sayılmaz; destek yoksa sessiz", () => {
    const dinleyici: Array<() => void> = [];
    const vv = { height: 400, offsetTop: 0, scale: 1, addEventListener: (_: string, f: () => void) => dinleyici.push(f), removeEventListener: () => {} };
    Object.defineProperty(window, "visualViewport", { value: vv, configurable: true });
    Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });
    const birak = klavyeIzle();
    expect(document.documentElement.style.getPropertyValue("--klavye")).toBe("400px");
    expect(document.documentElement.hasAttribute("data-klavye")).toBe(true);
    vv.scale = 2;
    dinleyici[0]!();
    expect(document.documentElement.style.getPropertyValue("--klavye")).toBe("0px");
    expect(document.documentElement.hasAttribute("data-klavye")).toBe(false);
    birak();
    Object.defineProperty(window, "visualViewport", { value: undefined, configurable: true });
    expect(() => klavyeIzle()()).not.toThrow();
  });
});

describe("ortak bileşenler", () => {
  it("Segment: seçili düğme aria-pressed, tıklama değer verir", async () => {
    const degistir = vi.fn();
    render(<Segment etiket="Süre" deger={60} degistir={degistir} secenekler={[{ deger: 45, metin: "45 dk" }, { deger: 60, metin: "60 dk" }]} />);
    expect(screen.getByRole("group", { name: "Süre" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "60 dk" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: "45 dk" }));
    expect(degistir).toHaveBeenCalledWith(45);
  });

  it("YanPanel: odağı alır, Escape kapatır, kapat yoksa düğme yok", async () => {
    const kapat = vi.fn();
    const { rerender } = render(<YanPanel etiket="Form" baslik="Ekle" kapat={kapat}><input aria-label="ad" /></YanPanel>);
    expect(screen.getByRole("complementary", { name: "Form" })).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    expect(kapat).toHaveBeenCalledTimes(1);
    rerender(<YanPanel etiket="Form" baslik="Ekle"><input aria-label="ad" /></YanPanel>);
    expect(screen.queryByRole("button", { name: "Kapat" })).toBeNull();
  });

  it("AjandaListesi: boş grup çizilmez; yol bağlantı, tikla düğme", async () => {
    const tikla = vi.fn();
    render(<MemoryRouter><AjandaListesi gruplar={[{ baslik: "Boş", ogeler: [] }, { baslik: "Dolu", ogeler: [{ id: "1", baslik: "Bir", yol: "/x" }, { id: "2", baslik: "İki", alt: "alt", tikla }] }]} /></MemoryRouter>);
    expect(screen.queryByRole("heading", { name: "Boş" })).toBeNull();
    expect(screen.getByRole("link", { name: /Bir/ })).toHaveAttribute("href", "/x");
    await userEvent.click(screen.getByRole("button", { name: /İki/ }));
    expect(tikla).toHaveBeenCalled();
  });

  it("Fab metni görünür, yalnız + değil", () => {
    render(<Fab>Branş ekle</Fab>);
    expect(screen.getByRole("button", { name: /Branş ekle/ })).toBeInTheDocument();
  });

  it("IsaretListesi: Türkçe arama, seçim, hata", async () => {
    const degistir = vi.fn();
    render(<IsaretListesi etiket="Öğretmen" aramaEsik={0} bosMetni="yok" secili={["1"]} degistir={degistir} hata="En az bir" secenekler={[{ id: "1", metin: "İpek Işık" }, { id: "2", metin: "Ali Veli" }]} />);
    expect(screen.getByRole("checkbox", { name: /İpek/ })).toBeChecked();
    await userEvent.type(screen.getByLabelText("Ara"), "ipek");
    expect(screen.queryByRole("checkbox", { name: /Ali/ })).toBeNull();
    await userEvent.click(screen.getByRole("checkbox", { name: /İpek/ }));
    expect(degistir).toHaveBeenCalledWith("1");
    expect(screen.getByText("En az bir")).toBeInTheDocument();
  });

  it("DersDurumu: simge + metin; bilinmeyen kod sızmaz; plan değişti ek rozet", () => {
    const { rerender, container } = render(<DersDurumu durum="kesinlesti" planDegisti />);
    expect(screen.getByText("Kesinleşti")).toBeInTheDocument();
    expect(screen.getByText("Planlama değişti")).toBeInTheDocument();
    expect(container.querySelector(".ders-durumu-kesinlesti")).not.toBeNull();
    rerender(<DersDurumu durum="gizli_kod_9" />);
    expect(screen.getByText("Bilinmiyor")).toBeInTheDocument();
    expect(container.textContent).not.toContain("gizli");
  });

  it("Doluluk: görünür sayı ve ekran okuyucu metni; en az altında uyarı", () => {
    const { container } = render(<Doluluk dolu={2} max={8} min={3} />);
    expect(screen.getByRole("img", { name: "8 kişilik, 2 dolu, en az 3" })).toBeInTheDocument();
    expect(container.textContent).toContain("2/8");
    expect(container.querySelector(".doluluk-eksik")).not.toBeNull();
  });
});

describe("durum sözlüğü, PLAN 6", () => {
  const metinler = (s: Record<string, { metin: string }>) => Object.values(s).map((d) => d.metin);

  it("metinler plandakiyle birebir", () => {
    expect(metinler(RANDEVU_DURUMLARI)).toEqual(["Onay bekliyor", "Onaylandı", "İptal edildi", "Tamamlandı", "Katılmadı", "Telafi bekliyor"]);
    expect(metinler(KATILIM_DURUMLARI)).toEqual(["Katıldı", "Geç katıldı", "Katılmadı", "Öğretmen yapamadı", "Akademi iptal etti", "Öğrenci önceden iptal etti"]);
    expect(metinler(DERS_DURUMLARI)).toEqual(expect.arrayContaining(["Taslak", "Rezervasyona açık", "Kesinleşti", "Kontenjan doldu", "Devam ediyor", "Tamamlandı", "İptal edildi"]));
    expect(metinler(ODEME_DURUMLARI)).toContain("Ödeme kontrol ediliyor");
    expect(metinler(PAKET_DURUMLARI)).toContain("Hakları tükendi");
  });

  it("her durumun simgesi var; prototip kod adı (__proto__) sözlükten geçmez", () => {
    for (const s of [RANDEVU_DURUMLARI, KATILIM_DURUMLARI, DERS_DURUMLARI, ODEME_DURUMLARI, PAKET_DURUMLARI]) {
      for (const d of Object.values(s)) expect(d.simge).toBeTruthy();
    }
    expect(durumBul(RANDEVU_DURUMLARI, "__proto__").metin).toBe("Bilinmiyor");
  });
});
