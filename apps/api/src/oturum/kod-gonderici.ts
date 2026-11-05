import type { FastifyBaseLogger } from "fastify";

export interface KodGonderimi {
  kullaniciId: string;
  telefon: string | null;
  kod: string;
  amac: "giris";
  bitisAt: Date;
}

/** Doğrulama kodunu kullanıcıya ulaştırır. Gerçek SMS/WhatsApp uygulaması MVP-B'de gelir. */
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

/** Ortama göre gönderici. Gerçek sağlayıcı henüz yok: development/test dışında hata fırlatır. */
export function kodGondericiOlustur(ortam: Record<string, string | undefined> = process.env): KodGonderici {
  return new GelistirmeKodGonderici(ortam);
}
