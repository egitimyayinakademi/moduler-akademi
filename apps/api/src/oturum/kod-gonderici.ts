import type { FastifyBaseLogger } from "fastify";
import { telefonNormalize } from "@akademi/shared";

export interface KodGonderimi {
  kullaniciId: string;
  telefon: string | null;
  kod: string;
  amac: "giris";
  bitisAt: Date;
}

/** Doğrulama kodunu kullanıcıya ulaştırır. Pilotta kanal SMS (karar 04/14). */
export interface KodGonderici {
  /** true ise bu uygulama üretimde kullanılamaz: sunucu açılmaz. */
  readonly yalnizGelistirme: boolean;
  gonder(gonderim: KodGonderimi, gunluk: FastifyBaseLogger): Promise<void>;
}

/** Yalnız TAM `development` veya `test`. Tanımsız, `prod`, `staging`, yazım hatası: geliştirme DEĞİL. */
export function gelistirmeOrtamiMi(ortam: Record<string, string | undefined> = process.env): boolean {
  return ortam.NODE_ENV === "development" || ortam.NODE_ENV === "test";
}

/** Güvenli varsayılan: açıkça geliştirme denmedikçe her ortam üretim sayılır (Secure çerez, HSTS, gerçek gönderici). */
export function uretimOrtamiMi(ortam: Record<string, string | undefined> = process.env): boolean {
  return !gelistirmeOrtamiMi(ortam);
}

export const GELISTIRME_GONDERICI_HATASI =
  "Üretimde geliştirme kod göndericisi kullanılamaz: gerçek SMS/WhatsApp sağlayıcısı tanımlanmadan sunucu açılmaz. Geliştirmede NODE_ENV=development verin (pnpm dev:api).";

/** Kodu YALNIZ sunucu günlüğüne yazar. NODE_ENV development/test değilse oluşturulamaz. */
export class GelistirmeKodGonderici implements KodGonderici {
  readonly yalnizGelistirme = true;
  constructor(ortam: Record<string, string | undefined> = process.env) {
    if (uretimOrtamiMi(ortam)) throw new Error(GELISTIRME_GONDERICI_HATASI);
  }
  async gonder(g: KodGonderimi, gunluk: FastifyBaseLogger): Promise<void> {
    gunluk.info({ kullaniciId: g.kullaniciId, amac: g.amac, gelistirmeKodu: g.kod }, "gelistirme dogrulama kodu");
  }
}

/** SMS sağlayıcısı sözleşmesi. Sağlayıcı seçilmedi: gerçek HTTP uygulaması bu arayüzle eklenir (ekip/kararlar/09). */
export interface SmsSaglayici {
  /** `telefon` E.164. Başarısızlıkta hata fırlatır; ileti kişi verisi içerebilir, bu yüzden dışarı taşınmaz. */
  gonder(telefon: string, metin: string): Promise<void>;
}

export function smsKodMetni(kod: string): string {
  return `Akademi giriş kodunuz: ${kod}. Kimseyle paylaşmayın.`;
}

/** Bilerek ayrıntısız: sağlayıcı iletisi, telefon ve kod bu hatada taşınmaz, günlüğe düşemez. */
export class KodGonderimHatasi extends Error {
  constructor() {
    super("KOD_GONDERILEMEDI");
    this.name = "KodGonderimHatasi";
  }
}

/** Sağlayıcı yanıt vermezse giriş isteği sonsuza dek asılı kalmasın (B-50): bu süreden sonra gönderim başarısız sayılır, yanıt aynı 200 kalır. */
export const SMS_ZAMAN_ASIMI_MS = 8_000;

export class SmsKodGonderici implements KodGonderici {
  readonly yalnizGelistirme = false;
  constructor(private readonly saglayici: SmsSaglayici, private readonly zamanAsimiMs: number = SMS_ZAMAN_ASIMI_MS) {}

  async gonder(g: KodGonderimi, gunluk: FastifyBaseLogger): Promise<void> {
    const telefon = telefonNormalize(g.telefon);
    if (!telefon) throw new KodGonderimHatasi();
    try {
      let zamanlayici: ReturnType<typeof setTimeout> | undefined;
      const asim = new Promise<never>((_, red) => { zamanlayici = setTimeout(() => red(new Error("zaman asimi")), this.zamanAsimiMs); });
      try { await Promise.race([this.saglayici.gonder(telefon, smsKodMetni(g.kod)), asim]); } finally { clearTimeout(zamanlayici); }
    } catch {
      gunluk.error({ kullaniciId: g.kullaniciId, amac: g.amac }, "sms saglayicisi hata dondu");
      throw new KodGonderimHatasi();
    }
  }
}

/** Sağlayıcı verilirse SMS. Verilmezse geliştirme göndericisi: development/test dışında hata fırlatır, sunucu açılmaz. */
export function kodGondericiOlustur(ortam: Record<string, string | undefined> = process.env, saglayici?: SmsSaglayici): KodGonderici {
  return saglayici ? new SmsKodGonderici(saglayici) : new GelistirmeKodGonderici(ortam);
}
