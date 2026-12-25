import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { fiyatYaz, imzaHesapla, IyzicoBelirsiz, iyzicoOlustur, IyzicoSaglayici, kurusaCevir, yetkiBasligi } from "../src/moduller/paket/iyzico";

const GIZLI = "sandbox-gizli";
const imza = (p: unknown[]) => createHmac("sha256", GIZLI).update(p.map(String).join(":")).digest("hex");

function sahteFetch(yanit: (yol: string, govde: Record<string, unknown>) => Record<string, unknown>) {
  const cagrilar: { yol: string; basliklar: Record<string, string>; govde: string }[] = [];
  const f = (async (url: string, init: RequestInit) => {
    const yol = new URL(url).pathname;
    cagrilar.push({ yol, basliklar: init.headers as Record<string, string>, govde: String(init.body) });
    return new Response(JSON.stringify(yanit(yol, JSON.parse(String(init.body)))), { status: 200 });
  }) as unknown as typeof fetch;
  return { f, cagrilar };
}
const ISTEK = { denemeId: "d-1", tutarKurus: 125_050, paketAd: "8 ders", donusAdresi: "https://ornek.test/odemelerim/kart/donus",
  alici: { id: "k1", ad: "Ali", soyad: "Öğrenci", eposta: "a@ornek.test", telefon: "+905551112233", ip: "10.0.0.1" } };

describe("iyzico yardımcıları", () => {
  it("fiyat biçimi iyzipay formatPrice ile aynı; kuruşa çevirme", () => {
    expect(fiyatYaz(15_000)).toBe("150.0");
    expect(fiyatYaz(1_250)).toBe("12.5");
    expect(fiyatYaz(1_205)).toBe("12.05");
    expect(() => fiyatYaz(0)).toThrow();
    expect(kurusaCevir(1250.5)).toBe(125_050);
    expect(kurusaCevir("12.05")).toBe(1_205);
    expect(kurusaCevir("x")).toBeNull();
  });
  it("IYZWSv2 başlığı: apiKey, randomKey ve gövde imzası", () => {
    const b = yetkiBasligi("api", GIZLI, "/yol", "{}", "rnd");
    const coz = Buffer.from(b.replace("IYZWSv2 ", ""), "base64").toString();
    expect(coz).toBe(`apiKey:api&randomKey:rnd&signature:${createHmac("sha256", GIZLI).update("rnd/yol{}").digest("hex")}`);
    expect(imzaHesapla(["a", 1], GIZLI)).toBe(imza(["a", 1]));
  });
  it("anahtar yoksa kapalı; https olmayan adres reddedilir", () => {
    expect(iyzicoOlustur({})).toBeUndefined();
    expect(() => iyzicoOlustur({ IYZICO_API_KEY: "a", IYZICO_SECRET_KEY: "b", IYZICO_BASE_URL: "http://x" })).toThrow();
  });
  it("üretimde adres zorunlu; sandbox adresi yalnız IYZICO_SANDBOX=1 ile", () => {
    const k = { IYZICO_API_KEY: "a", IYZICO_SECRET_KEY: "b", NODE_ENV: "production" };
    expect(() => iyzicoOlustur(k)).toThrow(/açıkça/);
    expect(() => iyzicoOlustur({ ...k, IYZICO_BASE_URL: "https://sandbox-api.iyzipay.com" })).toThrow(/IYZICO_SANDBOX/);
    expect(iyzicoOlustur({ ...k, IYZICO_BASE_URL: "https://sandbox-api.iyzipay.com", IYZICO_SANDBOX: "1" })).toBeDefined();
    expect(iyzicoOlustur({ ...k, IYZICO_BASE_URL: "https://api.iyzipay.com" })).toBeDefined();
  });
});

describe("iyzico istemcisi (sahte ağ)", () => {
  it("form: imzalı istek, tek taksit, TRY; yanıt imzası doğrulanır", async () => {
    const { f, cagrilar } = sahteFetch((_y, g) => ({ status: "success", token: "tok12345678", conversationId: g.conversationId, paymentPageUrl: "https://sandbox-cpp.iyzipay.com/?token=tok12345678", signature: imza([g.conversationId, "tok12345678"]) }));
    const s = new IyzicoSaglayici({ apiKey: "api", secretKey: GIZLI, baseUrl: "https://sandbox-api.iyzipay.com", fetch: f });
    const y = await s.formBaslat(ISTEK);
    expect(y.token).toBe("tok12345678");
    const g = JSON.parse(cagrilar[0]!.govde);
    expect(g).toMatchObject({ price: "1250.5", paidPrice: "1250.5", currency: "TRY", basketId: "d-1", conversationId: "d-1", enabledInstallments: [1], callbackUrl: ISTEK.donusAdresi });
    expect(g.basketItems[0]).toMatchObject({ itemType: "VIRTUAL", price: "1250.5" });
    const rnd = cagrilar[0]!.basliklar["x-iyzi-rnd"]!;
    expect(cagrilar[0]!.basliklar.authorization).toBe(yetkiBasligi("api", GIZLI, "/payment/iyzipos/checkoutform/initialize/auth/ecom", cagrilar[0]!.govde, rnd));
  });
  it("form: imza tutmazsa hata", async () => {
    const { f } = sahteFetch((_y, g) => ({ status: "success", token: "tok12345678", conversationId: g.conversationId, paymentPageUrl: "https://x.test/", signature: "bozuk" }));
    await expect(new IyzicoSaglayici({ apiKey: "a", secretKey: GIZLI, baseUrl: "https://x.test", fetch: f }).formBaslat(ISTEK)).rejects.toThrow(/imza/);
  });
  const sonuc = (ek: Record<string, unknown> = {}) => {
    const r: Record<string, unknown> = { status: "success", paymentStatus: "SUCCESS", paymentId: "123456", currency: "TRY", basketId: "d-1", conversationId: "d-1", paidPrice: 1250.5, price: 1250.5, token: "tok12345678", fraudStatus: 1, ...ek };
    r.signature = ek.signature ?? imza([r.paymentStatus, r.paymentId, r.currency, r.basketId, r.conversationId, r.paidPrice, r.price, r.token]);
    return r;
  };
  const istemci = (r: Record<string, unknown>) => new IyzicoSaglayici({ apiKey: "a", secretKey: GIZLI, baseUrl: "https://x.test", fetch: sahteFetch(() => r).f });
  it("sonuç: başarılı, imzalı, kimlik eşleşiyor", async () => {
    expect(await istemci(sonuc()).sonucGetir("tok12345678", "d-1")).toEqual({ basarili: true, odenenKurus: 125_050, odemeNo: "123456", hata: null });
  });
  it("sonuç: imza bozuk ya da başka denemenin sepeti -> güvenilmez, başarılı değil", async () => {
    expect(await istemci(sonuc({ signature: "x" })).sonucGetir("tok12345678", "d-1")).toMatchObject({ basarili: false, guvenilmez: true });
    expect(await istemci(sonuc()).sonucGetir("tok12345678", "d-2")).toMatchObject({ basarili: false, guvenilmez: true });
  });
  it("sonuç: FAILURE ve inceleme (fraudStatus 0) başarılı sayılmaz", async () => {
    expect(await istemci(sonuc({ paymentStatus: "FAILURE" })).sonucGetir("tok12345678", "d-1")).toMatchObject({ basarili: false });
    expect(await istemci(sonuc({ fraudStatus: 0 })).sonucGetir("tok12345678", "d-1")).toMatchObject({ basarili: false, guvenilmez: true, odemeNo: "123456" });
  });
  it("sonuç: iyzico hata yanıtı açıkça FAILURE değilse SONUÇSUZ (deneme açık kalmalı)", async () => {
    await expect(istemci({ status: "failure", errorCode: "10000", errorMessage: "Sistem hatası" }).sonucGetir("tok12345678", "d-1")).rejects.toBeInstanceOf(IyzicoBelirsiz);
    await expect(istemci({ status: "failure", paymentStatus: "FAILURE", token: "baska-token" }).sonucGetir("tok12345678", "d-1")).rejects.toBeInstanceOf(IyzicoBelirsiz);
    expect(await istemci({ status: "failure", paymentStatus: "FAILURE", token: "tok12345678", errorMessage: "Kart reddedildi" }).sonucGetir("tok12345678", "d-1"))
      .toMatchObject({ basarili: false, odemeNo: null });
  });
});
