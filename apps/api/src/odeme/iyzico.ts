import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * iyzico Checkout Form istemcisi (kullanıcı kararı 2026-11-27: iyzico; hesap yok, sandbox ile kodlandı, canlı anahtarı kullanıcı girer).
 * Kimlik doğrulama IYZWSv2 (HMAC-SHA256: rastgele anahtar + yol + gövde). Yanıt imzası `signature` alanıyla doğrulanır (iyzipay-node örnekleriyle aynı alan sırası).
 * Kart verisi bu sunucuya HİÇ gelmez: öğrenci iyzico'nun ödeme sayfasında öder, biz yalnız token ve iyzico ödeme numarasını tutarız.
 * Ağ çağrısı ve günlük: anahtarlar, token ve kişi verisi günlüğe yazılmaz.
 */

export interface KartFormuIstegi {
  denemeId: string;
  tutarKurus: number;
  paketAd: string;
  alici: { id: string; ad: string; soyad: string; eposta: string; telefon: string | null; ip: string };
  donusAdresi: string;
}
export interface KartFormuYaniti { token: string; odemeSayfasiUrl: string }
export interface KartSonucuHam {
  /** iyzico ödemeyi kesin aldı mı (status=success, paymentStatus=SUCCESS, fraudStatus=1, imza ve kimlik eşleşti). */
  basarili: boolean;
  odenenKurus: number | null;
  odemeNo: string | null;
  /** Kullanıcıya gösterilmez; finans kaydı için kısa neden. */
  hata: string | null;
  /** İmza doğrulanamadı ya da yanıt beklenen denemeye ait değil: sonuç YAZILMAZ (deneme açık kalır, finans bakar). */
  guvenilmez?: boolean;
}

export interface KartOdemeSaglayici {
  formBaslat(i: KartFormuIstegi): Promise<KartFormuYaniti>;
  sonucGetir(token: string, beklenenDenemeId: string): Promise<KartSonucuHam>;
}

export interface IyzicoAyarlari { apiKey: string; secretKey: string; baseUrl: string; fetch?: typeof fetch }

/** iyzipay-node `formatPrice` ile aynı: 150 -> "150.0", 12.5 -> "12.5". Kuruş tamsayıdan üretilir, kayan nokta toplama yok. */
export function fiyatYaz(kurus: number): string {
  if (!Number.isSafeInteger(kurus) || kurus <= 0) throw new Error("gecersiz tutar");
  const tl = Math.trunc(kurus / 100);
  const k = kurus % 100;
  if (k === 0) return `${tl}.0`;
  return `${tl}.${String(k).padStart(2, "0").replace(/0$/, "")}`;
}

/** Yanıttaki fiyat (sayı ya da dizgi) -> kuruş. Yuvarlama yalnız kayan nokta temsil hatası için. */
export function kurusaCevir(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100);
}

export function imzaHesapla(parcalar: readonly unknown[], gizli: string): string {
  return createHmac("sha256", gizli).update(parcalar.map((p) => String(p)).join(":")).digest("hex");
}

function imzaEsit(a: unknown, b: string): boolean {
  if (typeof a !== "string" || a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

export function yetkiBasligi(apiKey: string, secretKey: string, yol: string, govde: string, rastgele: string): string {
  const imza = createHmac("sha256", secretKey).update(rastgele + yol + govde).digest("hex");
  return "IYZWSv2 " + Buffer.from(`apiKey:${apiKey}&randomKey:${rastgele}&signature:${imza}`).toString("base64");
}

const temiz = (s: string, uzunluk: number) => s.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, uzunluk);

export class IyzicoSaglayici implements KartOdemeSaglayici {
  private readonly f: typeof fetch;
  constructor(private readonly a: IyzicoAyarlari) {
    this.f = a.fetch ?? fetch;
  }

  private async cagir(yol: string, nesne: Record<string, unknown>): Promise<Record<string, unknown>> {
    const govde = JSON.stringify(nesne);
    const rastgele = Date.now().toString() + randomBytes(6).toString("hex");
    const yanit = await this.f(this.a.baseUrl.replace(/\/$/, "") + yol, {
      method: "POST",
      headers: {
        "content-type": "application/json", accept: "application/json",
        "x-iyzi-rnd": rastgele, authorization: yetkiBasligi(this.a.apiKey, this.a.secretKey, yol, govde, rastgele),
      },
      body: govde,
      signal: AbortSignal.timeout(20_000),
    });
    const metin = await yanit.text();
    try { return JSON.parse(metin) as Record<string, unknown>; } catch { throw new Error(`iyzico yanıtı çözülemedi (HTTP ${yanit.status})`); }
  }

  async formBaslat(i: KartFormuIstegi): Promise<KartFormuYaniti> {
    const fiyat = fiyatYaz(i.tutarKurus);
    const adres = { contactName: temiz(`${i.alici.ad} ${i.alici.soyad}`, 100), city: "Istanbul", country: "Turkey", address: "Online egitim hizmeti" };
    const r = await this.cagir("/payment/iyzipos/checkoutform/initialize/auth/ecom", {
      locale: "tr", conversationId: i.denemeId, price: fiyat, paidPrice: fiyat, currency: "TRY", basketId: i.denemeId, paymentGroup: "PRODUCT",
      callbackUrl: i.donusAdresi, enabledInstallments: [1],
      buyer: {
        id: i.alici.id, name: temiz(i.alici.ad, 60) || "Ogrenci", surname: temiz(i.alici.soyad, 60) || "Ogrenci",
        ...(i.alici.telefon ? { gsmNumber: i.alici.telefon } : {}),
        email: i.alici.eposta,
        // TCKN saklanmaz (PLAN): iyzico bu alanı zorunlu tutar; bireysel dijital hizmette sabit değer kabul edilir [DOĞRULA: iyzico hesabı açılınca].
        identityNumber: "11111111111",
        registrationAddress: adres.address, city: adres.city, country: adres.country, ip: i.alici.ip,
      },
      shippingAddress: adres, billingAddress: adres,
      basketItems: [{ id: i.denemeId, name: temiz(i.paketAd, 100) || "Ders paketi", category1: "Egitim", itemType: "VIRTUAL", price: fiyat }],
    });
    if (r.status !== "success" || typeof r.token !== "string" || typeof r.paymentPageUrl !== "string") {
      throw new Error(`iyzico form başlatılamadı (${String(r.errorCode ?? "bilinmiyor")})`);
    }
    if (!imzaEsit(r.signature, imzaHesapla([r.conversationId, r.token], this.a.secretKey)) || r.conversationId !== i.denemeId) {
      throw new Error("iyzico form yanıtı imzası doğrulanamadı");
    }
    const url = new URL(r.paymentPageUrl);
    if (url.protocol !== "https:") throw new Error("iyzico ödeme sayfası https değil");
    return { token: r.token, odemeSayfasiUrl: url.toString() };
  }

  async sonucGetir(token: string, beklenenDenemeId: string): Promise<KartSonucuHam> {
    const r = await this.cagir("/payment/iyzipos/checkoutform/auth/ecom/detail", { locale: "tr", conversationId: beklenenDenemeId, token });
    if (r.status !== "success") {
      // Yalnız iyzico'nun bu token için açıkça FAILURE dediği yanıt kesin başarısızdır (para çekilmemiş).
      // Diğer hata yanıtları (sistem hatası, hız sınırı, yanlış anahtar) SONUÇSUZDUR: para çekilmiş olabilir; deneme açık kalır, mutabakat yeniden sorar.
      if (r.paymentStatus === "FAILURE" && r.token === token) {
        return { basarili: false, odenenKurus: null, odemeNo: null, hata: temiz(`${String(r.errorCode ?? "")} ${String(r.errorMessage ?? "")}`, 300) || "ödeme tamamlanmadı" };
      }
      throw new IyzicoBelirsiz(`iyzico sonucu belirsiz (${temiz(String(r.errorCode ?? "bilinmiyor"), 40)})`);
    }
    const odemeNo = typeof r.paymentId === "string" && /^[0-9A-Za-z-]{1,64}$/.test(r.paymentId) ? r.paymentId : null;
    const odenenKurus = kurusaCevir(r.paidPrice);
    const beklenen = imzaHesapla([r.paymentStatus, r.paymentId, r.currency, r.basketId, r.conversationId, r.paidPrice, r.price, r.token], this.a.secretKey);
    if (!imzaEsit(r.signature, beklenen) || r.token !== token || r.basketId !== beklenenDenemeId) {
      // Para alınmış olabilir: ödeme no finansa iletilir (DB denemeyi başarısız + finans bildirimi yazar), hak yazılmaz.
      return { basarili: false, odenenKurus, odemeNo, hata: "imza ya da kimlik eşleşmedi", guvenilmez: true };
    }
    if (r.paymentStatus === "SUCCESS" && r.currency === "TRY" && odemeNo && odenenKurus !== null) {
      // fraudStatus 1 = onaylı; 0 = iyzico incelemesinde (para kesin değil), -1 = ret.
      if (r.fraudStatus !== 1) return { basarili: false, odenenKurus, odemeNo, hata: `iyzico dolandırıcılık kontrolü: ${String(r.fraudStatus)}`, guvenilmez: r.fraudStatus === 0 };
      return { basarili: true, odenenKurus, odemeNo, hata: null };
    }
    return { basarili: false, odenenKurus, odemeNo, hata: temiz(`${String(r.paymentStatus ?? "")} ${String(r.errorMessage ?? "")}`, 300) || "ödeme tamamlanmadı" };
  }
}

/** Ortamdan kurar. Anahtarlardan biri yoksa kartla ödeme KAPALI (undefined): ekranda düğme görünmez, uç DOGRULAMA_HATASI döner. */
/** iyzico sonucu kesin değil (geçici hata): çağıran denemeyi açık bırakır. */
export class IyzicoBelirsiz extends Error { override name = "IyzicoBelirsiz"; }

export function iyzicoOlustur(ortam: NodeJS.ProcessEnv = process.env): KartOdemeSaglayici | undefined {
  const apiKey = ortam.IYZICO_API_KEY?.trim();
  const secretKey = ortam.IYZICO_SECRET_KEY?.trim();
  const verilen = ortam.IYZICO_BASE_URL?.trim();
  if (!apiKey || !secretKey) return undefined;
  // Üretimde adres açıkça verilmeli; sandbox ancak IYZICO_SANDBOX=1 ile (test kartıyla gerçek hak yazılmasın).
  if (ortam.NODE_ENV === "production") {
    if (!verilen) throw new Error("IYZICO_BASE_URL üretimde açıkça verilmeli");
    if (/sandbox/i.test(verilen) && ortam.IYZICO_SANDBOX !== "1") throw new Error("Üretimde sandbox iyzico adresi için IYZICO_SANDBOX=1 gerekir");
  }
  const baseUrl = verilen || "https://sandbox-api.iyzipay.com";
  if (!/^https:\/\//.test(baseUrl)) throw new Error("IYZICO_BASE_URL https olmalı");
  return new IyzicoSaglayici({ apiKey, secretKey, baseUrl });
}
