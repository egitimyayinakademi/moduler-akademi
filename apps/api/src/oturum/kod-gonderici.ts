import type { FastifyBaseLogger } from "fastify";
import { telefonNormalize } from "@akademi/shared";
import type { KodAmaci } from "../depo";

export interface KodGonderimi {
  kullaniciId: string;
  telefon: string | null;
  /** Giriş e-postası. Yalnız e-posta kanalı kullanır. */
  eposta?: string | null;
  /** "kendi": hesabın kendi hedefi. "veli": 13-17 öğrencinin kodu birincil velinin numarasına gider (karar 04/19). */
  kanal?: "kendi" | "veli";
  kod: string;
  amac: KodAmaci;
  bitisAt: Date;
}

/** Göndericinin hedefi değerlendirmesi için: çözülmüş telefon (kendi ya da veli), hesabın giriş e-postası ve kanal. */
export interface KodHedefBilgisi {
  telefon: string | null;
  eposta: string | null;
  kanal?: "kendi" | "veli";
}

/** Doğrulama kodunu kullanıcıya ulaştırır. Kanal: SMS (karar 04/14) veya pilotta e-posta (karar 46). */
export interface KodGonderici {
  /** true ise bu uygulama üretimde kullanılamaz: sunucu açılmaz. */
  readonly yalnizGelistirme: boolean;
  /**
   * Hesabın bu kanaldan kod alabilecek bir hedefi var mı. Yoksa giriş parolasız hesapla aynı 401'i alır (numaralandırma yok).
   * Verilmezse telefon kanalı sayılır (geliştirme göndericisi ve SMS).
   */
  hedefVar?(hedef: KodHedefBilgisi): boolean;
  /** `hedefVar` false dönünce denetim kaydına yazılan neden. Verilmezse "telefon_yok". */
  readonly hedefYokNedeni?: string;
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

const KOD_ADI: Readonly<Record<KodAmaci, string>> = { giris: "giriş", parola: "şifre yenileme" };

export function smsKodMetni(kod: string, amac: KodAmaci = "giris"): string {
  return `Akademi ${KOD_ADI[amac]} kodunuz: ${kod}. Kimseyle paylaşmayın.`;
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
      try { await Promise.race([this.saglayici.gonder(telefon, smsKodMetni(g.kod, g.amac)), asim]); } finally { clearTimeout(zamanlayici); }
    } catch {
      gunluk.error({ kullaniciId: g.kullaniciId, amac: g.amac }, "sms saglayicisi hata dondu");
      throw new KodGonderimHatasi();
    }
  }
}

/** E-posta taşıyıcısı sözleşmesi. Gerçek uygulama SMTP'dir (eposta-saglayici.ts); testte sahte çift verilir. */
export interface EpostaSaglayici {
  /** Başarısızlıkta hata fırlatır; ileti, adres ve kod bu hatadan dışarı taşınmaz. */
  gonder(kime: string, konu: string, metin: string): Promise<void>;
}

export const EPOSTA_KOD_KONUSU = "Akademi giriş kodunuz";
export const EPOSTA_PAROLA_KONUSU = "Akademi şifre yenileme kodunuz";

/** Düz metin, bağlantı yok (kimlik avı kalıbına benzemesin). Kod yalnız bu iletide geçer. */
export function epostaKodMetni(kod: string, gecerliDakika: number, amac: KodAmaci = "giris"): string {
  return [
    `Akademi ${KOD_ADI[amac]} kodunuz: ${kod}`,
    "",
    `Bu kod ${gecerliDakika} dakika geçerlidir. Kimseyle paylaşmayın; Akademi çalışanları sizden kod istemez.`,
    amac === "giris" ? "Giriş yapmayı siz denemediyseniz bu iletiyi dikkate almayın." : "Şifre yenilemeyi siz istemediyseniz bu iletiyi dikkate almayın; şifreniz değişmez.",
  ].join("\n");
}

/** E-posta adresi için bilerek dar bir denetim: tek `@`, alan adında nokta, kontrol karakteri ve boşluk yok. Başlık enjeksiyonu engellenir. */
export function gonderilebilirEpostaMi(eposta: string | null | undefined): eposta is string {
  if (typeof eposta !== "string") return false;
  if (eposta.length < 3 || eposta.length > 254) return false;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f\s<>(),;:"\\]/.test(eposta)) return false;
  const parcalar = eposta.split("@");
  return parcalar.length === 2 && parcalar[0]!.length > 0 && parcalar[1]!.includes(".") && !parcalar[1]!.startsWith(".") && !parcalar[1]!.endsWith(".");
}

/** Kodu hesabın giriş e-postasına gönderir. Pilot kanalı (karar 46). */
export class EpostaKodGonderici implements KodGonderici {
  readonly yalnizGelistirme = false;
  readonly hedefYokNedeni = "eposta_yok";
  constructor(private readonly saglayici: EpostaSaglayici, private readonly simdi: () => Date = () => new Date()) {}

  /** Yalnız hesabın kendi e-postası: veli kanalında (13-17, kendi numarası yok) kod e-postaya GİTMEZ, karar 04/46 bu kanalı tanımsız bırakır. */
  hedefVar(hedef: KodHedefBilgisi): boolean {
    return hedef.kanal !== "veli" && gonderilebilirEpostaMi(hedef.eposta);
  }

  async gonder(g: KodGonderimi, gunluk: FastifyBaseLogger): Promise<void> {
    if (g.kanal === "veli" || !gonderilebilirEpostaMi(g.eposta)) throw new KodGonderimHatasi();
    // Geçerlilik süresi iletide gerçek bitişten hesaplanır (ayar değişirse ileti yanlış söylemez).
    const dakika = Math.max(1, Math.round((g.bitisAt.getTime() - this.simdi().getTime()) / 60_000));
    try {
      await this.saglayici.gonder(g.eposta, g.amac === "parola" ? EPOSTA_PAROLA_KONUSU : EPOSTA_KOD_KONUSU, epostaKodMetni(g.kod, dakika, g.amac));
    } catch {
      gunluk.error({ kullaniciId: g.kullaniciId, amac: g.amac }, "eposta saglayicisi hata dondu");
      throw new KodGonderimHatasi();
    }
  }
}

/** Sağlayıcı verilirse SMS. Verilmezse geliştirme göndericisi: development/test dışında hata fırlatır, sunucu açılmaz. */
export function kodGondericiOlustur(ortam: Record<string, string | undefined> = process.env, saglayici?: SmsSaglayici): KodGonderici {
  return saglayici ? new SmsKodGonderici(saglayici) : new GelistirmeKodGonderici(ortam);
}
