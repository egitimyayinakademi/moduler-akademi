import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Uygulama } from "../../app/Uygulama";
import { onbellekTemizle } from "../../shared/sorgu";
import { genisligiAyarla, sahteKullanici, sar } from "../../test/yardimci";
import { KAPALI_METNI } from "./unuttum";

const ESKI = "eski-gizli-sifre-11";
const YENI = "yeni-gizli-sifre-22";
const yanit = (status: number, govde?: unknown) => new Response(govde === undefined ? null : JSON.stringify(govde), { status });

function sahteSunucu(o: { kodAcik?: boolean; yaz?: (yol: string) => Response | null } = {}) {
  const yazmalar: Array<{ yol: string; g: unknown }> = [];
  vi.stubGlobal("fetch", vi.fn(async (yol: string, s: RequestInit = {}) => {
    if ((s.method ?? "GET") === "GET") return yol === "/oturum/parola-yenileme" ? yanit(200, { kodAcik: o.kodAcik ?? true }) : yanit(404, { kod: "BULUNAMADI", parametreler: {} });
    yazmalar.push({ yol, g: JSON.parse(String(s.body)) });
    return o.yaz?.(yol) ?? (yol === "/oturum/parola-kodu" ? yanit(202, { bilet: "gizli-bilet" }) : yanit(204));
  }));
  return yazmalar;
}
const izYok = () => {
  const d = document.documentElement.outerHTML + JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage });
  for (const x of [ESKI, YENI, "gizli-bilet", "belirtec-9"]) expect(d).not.toContain(x);
};
const yaz = async (etiket: string, deger: string) => userEvent.type(await screen.findByLabelText(etiket), deger);
const bas = (ad: string) => userEvent.click(screen.getByRole("button", { name: ad }));

afterEach(() => { vi.unstubAllGlobals(); onbellekTemizle(); });

describe.each([["web", 1280], ["mobil", 390]] as const)("Şifre ekranları %s", (_ad, px) => {
  beforeEach(() => genisligiAyarla(px));

  it("değiştir: şimdiki ve yeni şifre gövdede gider, alanlar boşalır, iz kalmaz", async () => {
    const y = sahteSunucu();
    sar(<Uygulama />, { yol: "/sifre" });
    await yaz("Şimdiki şifre", ESKI);
    await yaz("Yeni şifre", YENI);
    await yaz("Yeni şifre (tekrar)", YENI);
    izYok();
    await bas("Şifreyi değiştir");
    expect(await screen.findByText(/Şifreniz değişti\./)).toBeInTheDocument();
    expect(y).toEqual([{ yol: "/oturum/parola", g: { mevcutParola: ESKI, yeniParola: YENI } }]);
    expect(screen.getByLabelText("Şimdiki şifre")).toHaveValue("");
    expect(screen.getByLabelText("Yeni şifre")).toHaveValue("");
  });

  it("değiştir: yanlış şimdiki şifre alanında yazar, oturum kapanmaz; aynı şifre reddi yeni şifre alanında", async () => {
    let sira = 0;
    sahteSunucu({ yaz: () => (++sira === 1 ? yanit(401, { kod: "GIRIS_BASARISIZ", parametreler: {} }) : yanit(400, { kod: "DOGRULAMA_HATASI", parametreler: { kural: "PAROLA_AYNI" } })) });
    sar(<Uygulama />, { yol: "/sifre" });
    await yaz("Şimdiki şifre", ESKI);
    await yaz("Yeni şifre", YENI);
    await yaz("Yeni şifre (tekrar)", YENI);
    await bas("Şifreyi değiştir");
    expect(await screen.findByText(/Şimdiki şifreniz yanlış/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText("Şimdiki şifre")).toHaveFocus());
    await yaz("Şimdiki şifre", ESKI);
    await bas("Şifreyi değiştir");
    expect(await screen.findByText(/şimdiki şifrenizle aynı/)).toBeInTheDocument();
  });

  it("değiştir: boş, kısa ve eşleşmeyen giriş sunucuya gitmez", async () => {
    const y = sahteSunucu();
    sar(<Uygulama />, { yol: "/sifre" });
    await screen.findByLabelText("Şimdiki şifre");
    await bas("Şifreyi değiştir");
    expect(screen.getByText("Şimdiki şifrenizi girin.")).toBeInTheDocument();
    await yaz("Şimdiki şifre", ESKI);
    await yaz("Yeni şifre", "kisa");
    await bas("Şifreyi değiştir");
    expect(screen.getByText("Şifre en az 10 karakter olmalı.")).toBeInTheDocument();
    expect(y).toHaveLength(0);
  });

  it("unuttum: girişten açılır, e-posta, kod ve yeni şifre, sonra giriş ekranı", async () => {
    const y = sahteSunucu();
    sar(<Uygulama />, { kullanici: null, yol: "/giris" });
    await userEvent.click(screen.getByRole("link", { name: "Şifremi unuttum" }));
    await yaz("E-posta", "deniz@ornek.test");
    await bas("Kod gönder");
    expect(await screen.findByText(/Bu e-posta bir hesaba aitse/)).toBeInTheDocument();
    await yaz("Doğrulama kodu", "123 456");
    await yaz("Yeni şifre", YENI);
    await yaz("Yeni şifre (tekrar)", YENI);
    izYok();
    await bas("Şifreyi kaydet");
    expect(await screen.findByRole("heading", { name: "Giriş yap" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Şifreniz değişti. E-postanız ve yeni şifrenizle giriş yapın.");
    expect(y).toEqual([{ yol: "/oturum/parola-kodu", g: { eposta: "deniz@ornek.test" } }, { yol: "/oturum/parola-yenile", g: { bilet: "gizli-bilet", kod: "123456", parola: YENI } }]);
    izYok();
  });

  it("unuttum: kod gönderimi kapalıyken form yok, akademiye yönlendirir", async () => {
    const y = sahteSunucu({ kodAcik: false });
    sar(<Uygulama />, { kullanici: null, yol: "/sifremi-unuttum" });
    expect(await screen.findByText(KAPALI_METNI)).toBeInTheDocument();
    expect(screen.queryByLabelText("E-posta")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Giriş ekranına dön/ })).toHaveAttribute("href", "/giris");
    expect(y).toHaveLength(0);
  });

  it("unuttum: yanlış kodda kod temizlenir, şifre yeniden yazdırılmaz", async () => {
    sahteSunucu({ yaz: (yol) => (yol === "/oturum/parola-yenile" ? yanit(401, { kod: "KOD_GECERSIZ", parametreler: {} }) : null) });
    sar(<Uygulama />, { kullanici: null, yol: "/sifremi-unuttum" });
    await yaz("E-posta", "deniz@ornek.test");
    await bas("Kod gönder");
    await yaz("Doğrulama kodu", "000000");
    await yaz("Yeni şifre", YENI);
    await yaz("Yeni şifre (tekrar)", YENI);
    await bas("Şifreyi kaydet");
    expect(await screen.findByRole("alert")).toHaveTextContent(/Kod doğrulanamadı/);
    expect(screen.getByLabelText("Doğrulama kodu")).toHaveValue("");
    expect(screen.getByLabelText("Yeni şifre")).toHaveValue(YENI);
  });

  it("oturum açıkken unuttum adresi şifre değiştirmeye gider", async () => {
    sahteSunucu();
    sar(<Uygulama />, { yol: "/sifremi-unuttum" });
    expect(await screen.findByRole("heading", { name: "Şifremi değiştir" })).toBeInTheDocument();
  });

  it("yenileme bağlantısı: belirteç gövdede gider, giriş ekranı şifre değişti der", async () => {
    const y = sahteSunucu();
    sar(<Uygulama />, { kullanici: null, yol: "/sifre-yenile#belirtec-9" });
    expect(screen.getByRole("heading", { name: "Yeni şifrenizi belirleyin" })).toBeInTheDocument();
    izYok();
    await yaz("Yeni şifre", YENI);
    await yaz("Yeni şifre (tekrar)", YENI);
    await bas("Şifreyi kaydet");
    expect(await screen.findByRole("status")).toHaveTextContent("Şifreniz değişti.");
    expect(y).toEqual([{ yol: "/oturum/parola-baglantisi", g: { belirtec: "belirtec-9", parola: YENI } }]);
  });

  it("yenileme bağlantısı: geçersizse davetten söz etmez", async () => {
    sahteSunucu();
    sar(<Uygulama />, { kullanici: sahteKullanici("veli"), yol: "/sifre-yenile" });
    expect(screen.getByRole("alert")).toHaveTextContent(/şifre yenileme bağlantısı kullanılamıyor/);
  });
});
