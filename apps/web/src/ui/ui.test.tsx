import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiHata } from "../shared/hata";
import { AltSayfa, Bildirim, Bos, Dugme, Etiket, Girdi, GuvenlikOnayi, Hata, MetinAlani, OnayOzeti, Pencere, Secim, Yukleniyor } from "./index";

afterEach(() => vi.restoreAllMocks());

describe("Dugme", () => {
  it("tür ve tam genişlik sınıfları; varsayılan tip button", () => {
    render(<><Dugme>A</Dugme><Dugme tur="ikincil" tam>B</Dugme><Dugme tur="metin">C</Dugme></>);
    expect(screen.getByRole("button", { name: "A" })).toHaveClass("dugme");
    expect(screen.getByRole("button", { name: "A" })).toHaveAttribute("type", "button");
    expect(screen.getByRole("button", { name: "B" })).toHaveClass("dugme-ikincil", "dugme-tam");
    expect(screen.getByRole("button", { name: "C" })).toHaveClass("dugme-metin");
  });

  it("meşgulken kapalı ve metni değişir; çift tıklama işlemez", async () => {
    const tikla = vi.fn();
    render(<Dugme mesgul mesgulMetni="Kaydediliyor…" onClick={tikla}>Kaydet</Dugme>);
    const d = screen.getByRole("button", { name: "Kaydediliyor…" });
    expect(d).toBeDisabled();
    await userEvent.click(d);
    expect(tikla).not.toHaveBeenCalled();
  });
});

describe("alanlar", () => {
  it("Girdi: etiket bağlı, hata aria-invalid ve aria-describedby ile bağlanır", () => {
    const { rerender } = render(<Girdi etiket="Ad" aciklama="Kısa açıklama" />);
    const alan = screen.getByLabelText("Ad");
    expect(alan).toHaveAttribute("aria-invalid", "false");
    expect(alan).toHaveAccessibleDescription("Kısa açıklama");
    rerender(<Girdi etiket="Ad" hata="Boş olamaz" />);
    expect(screen.getByLabelText("Ad")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Ad")).toHaveAccessibleDescription("Boş olamaz");
  });

  it("verilen kimlik korunur, sonEk ve altEk çizilir", () => {
    render(<Girdi id="x1" etiket="Şifre" sarmalSinif="sarmal" sonEk={<button>Göster</button>} altEk={<span>Alt</span>} hata="Hata" />);
    expect(screen.getByLabelText("Şifre")).toHaveAttribute("id", "x1");
    expect(screen.getByLabelText("Şifre").parentElement).toHaveClass("sarmal");
    expect(screen.getByLabelText("Şifre")).toHaveAttribute("aria-describedby", "x1-hata");
    expect(screen.getByText("Alt")).toBeInTheDocument();
  });

  it("MetinAlani ve Secim etiketli; seçenekler çizilir", async () => {
    const degisti = vi.fn();
    render(<><MetinAlani etiket="Gerekçe" /><Secim etiket="Tür" value="a" onChange={(e) => degisti(e.target.value)} secenekler={[{ deger: "a", metin: "Bir" }, { deger: "b", metin: "İki" }]} /></>);
    expect(screen.getByLabelText("Gerekçe").tagName).toBe("TEXTAREA");
    await userEvent.selectOptions(screen.getByLabelText("Tür"), "b");
    expect(degisti).toHaveBeenCalledWith("b");
  });
});

describe("durum ve bildirim", () => {
  it("Etiket: renk tonu + simge + metin", () => {
    const { container } = render(<Etiket ton="sorun">İptal edildi</Etiket>);
    const e = container.firstElementChild!;
    expect(e).toHaveClass("rozet", "rozet-sorun");
    expect(e).toHaveTextContent("İptal edildi");
    expect(e.querySelector('[aria-hidden="true"]')).toHaveTextContent("✕");
  });

  it("verilen simge varsayılanı ezer", () => {
    const { container } = render(<Etiket ton="ok" simge="★">Tamam</Etiket>);
    expect(container.querySelector('[aria-hidden="true"]')).toHaveTextContent("★");
  });

  it("Bildirim: hata alert, diğerleri status; eylem ve kapat çalışır", async () => {
    const eylem = vi.fn();
    const kapat = vi.fn();
    const { rerender } = render(<Bildirim ton="hata">Olmadı</Bildirim>);
    expect(screen.getByRole("alert")).toHaveTextContent("Olmadı");
    rerender(<Bildirim ton="bilgi" yuzen eylem={{ metin: "Yenile", tikla: eylem }} kapat={kapat}>Yeni sürüm</Bildirim>);
    expect(screen.getByRole("status")).toHaveClass("sonuc-yuzen");
    await userEvent.click(screen.getByRole("button", { name: "Yenile" }));
    await userEvent.click(screen.getByRole("button", { name: "Kapat" }));
    expect(eylem).toHaveBeenCalledOnce();
    expect(kapat).toHaveBeenCalledOnce();
  });

  it("Bos, Yukleniyor, Hata; Hata tekrar düğmesi", async () => {
    const tekrar = vi.fn();
    render(<><Bos baslik="Kayıt yok">Henüz yok.</Bos><Yukleniyor /><Hata tekrar={tekrar}>Ulaşılamadı</Hata></>);
    expect(screen.getByRole("heading", { name: "Kayıt yok" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Yükleniyor");
    expect(screen.getByRole("alert")).toHaveTextContent("Ulaşılamadı");
    await userEvent.click(screen.getByRole("button", { name: "Tekrar dene" }));
    expect(tekrar).toHaveBeenCalledOnce();
  });
});

for (const [ad, Katman, sinif] of [["AltSayfa", AltSayfa, "alt-sayfa"], ["Pencere", Pencere, "pencere"]] as const) {
  describe(`${ad}: odak tuzağı`, () => {
    function Sahne({ kapat }: { kapat?: () => void }) {
      const [acik, setAcik] = useState(false);
      return (
        <>
          <button onClick={() => setAcik(true)}>Aç</button>
          <button>Arka plan</button>
          {acik && (
            <Katman etiket="Sayfa" kapat={() => { kapat?.(); setAcik(false); }}>
              <button>Bir</button>
              <input aria-label="İki" />
              <button disabled>Kapalı</button>
              <button>Üç</button>
            </Katman>
          )}
        </>
      );
    }

    it("açılınca odak içeri girer; rol, ad, modal doğru", async () => {
      const u = userEvent.setup();
      render(<Sahne />);
      await u.click(screen.getByRole("button", { name: "Aç" }));
      const d = screen.getByRole("dialog", { name: "Sayfa" });
      expect(d).toHaveClass(sinif);
      expect(d).toHaveAttribute("aria-modal", "true");
      expect(d).toHaveFocus();
    });

    it("Tab ve Shift+Tab içeride döner, kapalı düğme atlanır", async () => {
      const u = userEvent.setup();
      render(<Sahne />);
      await u.click(screen.getByRole("button", { name: "Aç" }));
      await u.tab();
      expect(screen.getByRole("button", { name: "Bir" })).toHaveFocus();
      await u.tab();
      expect(screen.getByLabelText("İki")).toHaveFocus();
      await u.tab();
      expect(screen.getByRole("button", { name: "Üç" })).toHaveFocus();
      await u.tab();
      expect(screen.getByRole("button", { name: "Bir" })).toHaveFocus();
      await u.tab({ shift: true });
      expect(screen.getByRole("button", { name: "Üç" })).toHaveFocus();
    });

    it("Escape kapatır, odak açan düğmeye döner, kaydırma kilidi kalkar", async () => {
      const u = userEvent.setup();
      const kapat = vi.fn();
      render(<Sahne kapat={kapat} />);
      await u.click(screen.getByRole("button", { name: "Aç" }));
      expect(document.body.style.overflow).toBe("hidden");
      await u.keyboard("{Escape}");
      expect(kapat).toHaveBeenCalledOnce();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Aç" })).toHaveFocus();
      expect(document.body.style.overflow).toBe("");
    });

    it("perdeye tıklama kapatır; kapat verilmezse Escape kapatmaz", async () => {
      const u = userEvent.setup();
      const kapat = vi.fn();
      const { container, rerender } = render(<Katman etiket="X" kapat={kapat}><button>Bir</button></Katman>);
      fireEvent.click(container.querySelector(".perde")!);
      expect(kapat).toHaveBeenCalledOnce();
      rerender(<Katman etiket="X"><button>Bir</button></Katman>);
      await u.keyboard("{Escape}");
      expect(kapat).toHaveBeenCalledOnce();
    });

    it("data-ilk-odak öğesi ilk odağı alır", () => {
      render(<Katman etiket="X"><button>Bir</button><input aria-label="Alan" data-ilk-odak="" /></Katman>);
      expect(screen.getByLabelText("Alan")).toHaveFocus();
    });
  });
}

describe("OnayOzeti", () => {
  const temel = { baslik: "Onayla", onayMetni: "Kaydet", onayla: () => {}, vazgec: () => {} };

  it("web: pencere, mobil: alt sayfa; mobil düğmeler tam genişlik", () => {
    const { rerender } = render(<OnayOzeti {...temel} kabuk="pencere">Özet</OnayOzeti>);
    expect(screen.getByRole("dialog", { name: "Onayla" })).toHaveClass("pencere");
    expect(screen.getByRole("button", { name: "Kaydet" })).not.toHaveClass("dugme-tam");
    rerender(<OnayOzeti {...temel} kabuk="alt-sayfa">Özet</OnayOzeti>);
    expect(screen.getByRole("dialog", { name: "Onayla" })).toHaveClass("alt-sayfa");
    expect(screen.getByRole("button", { name: "Kaydet" })).toHaveClass("dugme-tam");
    expect(screen.getByRole("group", { name: "İşlem özeti" })).toHaveTextContent("Özet");
  });

  it("gerekçe hatası alanı işaretler ve odaklar; onay ve vazgeç çağrılır", async () => {
    const u = userEvent.setup();
    const onayla = vi.fn();
    const vazgec = vi.fn();
    const { rerender } = render(<OnayOzeti {...temel} onayla={onayla} vazgec={vazgec} kabuk="pencere" gerekce={{ deger: "", degistir: () => {} }}>Özet</OnayOzeti>);
    await u.click(screen.getByRole("button", { name: "Kaydet" }));
    expect(onayla).toHaveBeenCalledOnce();
    rerender(<OnayOzeti {...temel} onayla={onayla} vazgec={vazgec} kabuk="pencere" gerekce={{ deger: "", degistir: () => {}, hata: "Gerekli" }}>Özet</OnayOzeti>);
    expect(screen.getByLabelText("Gerekçe")).toHaveFocus();
    expect(screen.getByLabelText("Gerekçe")).toHaveAttribute("aria-invalid", "true");
    await u.click(screen.getByRole("button", { name: "Vazgeç" }));
    expect(vazgec).toHaveBeenCalledOnce();
  });

  it("meşgulken ikisi de kapalı, Escape kapatmaz, hata gösterilir", async () => {
    const vazgec = vi.fn();
    render(<OnayOzeti {...temel} vazgec={vazgec} kabuk="alt-sayfa" mesgul hata="Olmadı">Özet</OnayOzeti>);
    expect(screen.getByRole("button", { name: "Kaydediliyor…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Vazgeç" })).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent("Olmadı");
    await userEvent.keyboard("{Escape}");
    expect(vazgec).not.toHaveBeenCalled();
  });
});

describe("GuvenlikOnayi", () => {
  const SIFRE = "gizli-sifre-77";

  it("boş şifre sunucuya gitmez; şifre alanı odaklı, password tipinde", async () => {
    const onayla = vi.fn(async () => {});
    render(<GuvenlikOnayi onayla={onayla} vazgec={() => {}} />);
    const alan = screen.getByLabelText("Şifre");
    expect(alan).toHaveFocus();
    expect(alan).toHaveAttribute("type", "password");
    await userEvent.click(screen.getByRole("button", { name: "Onayla ve devam et" }));
    expect(screen.getByText("Şifrenizi girin.")).toBeInTheDocument();
    expect(onayla).not.toHaveBeenCalled();
  });

  it("yanlış şifre: alan boşalır, metin çıkar, adım açık kalır; depolamaya ve konsola yazılmaz", async () => {
    const u = userEvent.setup();
    const depo = vi.spyOn(Storage.prototype, "setItem");
    const konsol = (["log", "info", "warn", "error", "debug"] as const).map((k) => vi.spyOn(console, k));
    const onayla = vi.fn(async () => { throw new ApiHata("GIRIS_BASARISIZ"); });
    render(<GuvenlikOnayi onayla={onayla} vazgec={() => {}} />);
    await u.type(screen.getByLabelText("Şifre"), SIFRE);
    await u.click(screen.getByRole("button", { name: "Onayla ve devam et" }));
    expect(onayla).toHaveBeenCalledWith(SIFRE);
    expect(await screen.findByRole("alert")).toHaveTextContent("eşleşmedi");
    expect(screen.getByLabelText("Şifre")).toHaveValue("");
    expect(screen.getByLabelText("Şifre")).toHaveFocus();
    const izler = JSON.stringify([depo.mock.calls, ...konsol.map((k) => k.mock.calls)]);
    expect(izler).not.toContain(SIFRE);
  });

  it("yazılırken şifre DOM value özniteliğine ve HTML'e yansımaz; gönderimde ref'ten okunur, alan hemen boşalır", async () => {
    const u = userEvent.setup();
    const onayla = vi.fn(() => new Promise<void>(() => {}));
    const { container } = render(<GuvenlikOnayi onayla={onayla} vazgec={() => {}} />);
    const alan = screen.getByLabelText("Şifre");
    await u.type(alan, SIFRE);
    expect(alan).toHaveValue(SIFRE);
    expect(alan).not.toHaveAttribute("value");
    expect(container.innerHTML).not.toContain(SIFRE);
    await u.click(screen.getByRole("button", { name: "Onayla ve devam et" }));
    expect(onayla).toHaveBeenCalledWith(SIFRE);
    expect(alan).toHaveValue("");
    expect(container.innerHTML).not.toContain(SIFRE);
  });

  it("kapanıp yeniden açılınca alan boş: şifre üstte tutulmaz", async () => {
    const u = userEvent.setup();
    const { rerender } = render(<GuvenlikOnayi key="1" onayla={async () => {}} vazgec={() => {}} />);
    await u.type(screen.getByLabelText("Şifre"), SIFRE);
    rerender(<div />);
    rerender(<GuvenlikOnayi key="2" onayla={async () => {}} vazgec={() => {}} />);
    expect(screen.getByLabelText("Şifre")).toHaveValue("");
  });
});
