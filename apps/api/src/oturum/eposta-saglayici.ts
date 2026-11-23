import { createTransport } from "nodemailer";
import { EpostaKodGonderici, gonderilebilirEpostaMi, type EpostaSaglayici } from "./kod-gonderici";

/** `nodemailer` taşıyıcısının kullandığımız dar yüzü. Testte sahte çift verilir; ağa çıkılmaz. */
export interface PostaTasiyici {
  sendMail(ileti: { from: string; to: string; subject: string; text: string }): Promise<unknown>;
}

/** Yapılandırma hatası. Mesajda SMTP adresi, kullanıcı adı veya parola ASLA yer almaz (sunucu günlüğüne düşer). */
export class EpostaAyariHatasi extends Error {
  constructor(neden: string) {
    super(`E-posta ayarı geçersiz: ${neden}`);
    this.name = "EpostaAyariHatasi";
  }
}

export interface SmtpAyari {
  host: string;
  port: number;
  secure: boolean;
  requireTLS: boolean;
  auth?: { user: string; pass: string };
}

/**
 * SMTP_URL: `smtp://kullanici:parola@sunucu:587` (STARTTLS zorunlu) veya `smtps://kullanici:parola@sunucu:465` (doğrudan TLS).
 * Şifresiz `smtp` bağlantısı kabul edilmez: kod ve oturum bilgisi düz metin gitmesin.
 */
export function smtpAyariCoz(smtpUrl: string): SmtpAyari {
  let u: URL;
  try { u = new URL(smtpUrl); } catch { throw new EpostaAyariHatasi("SMTP_URL çözümlenemedi"); }
  if (u.protocol !== "smtp:" && u.protocol !== "smtps:") throw new EpostaAyariHatasi("SMTP_URL smtp:// veya smtps:// ile başlamalı");
  if (!u.hostname) throw new EpostaAyariHatasi("SMTP_URL'de sunucu adı yok");
  const secure = u.protocol === "smtps:";
  const port = u.port ? Number(u.port) : secure ? 465 : 587;
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new EpostaAyariHatasi("SMTP portu geçersiz");
  let auth: SmtpAyari["auth"];
  if (u.username) {
    try { auth = { user: decodeURIComponent(u.username), pass: decodeURIComponent(u.password) }; }
    catch { throw new EpostaAyariHatasi("SMTP kimlik bilgisi çözümlenemedi"); }
  }
  return { host: u.hostname, port, secure, requireTLS: !secure, ...(auth ? { auth } : {}) };
}

/** EPOSTA_GONDEREN: `no-reply@alan.com` veya `Akademi <no-reply@alan.com>`. Ad kısmında kontrol karakteri ve `<>"` yok. */
export function gonderenCoz(deger: string): string {
  const d = deger.trim();
  const m = /^(?:([^<>"\r\n]{1,80}?)\s*)?<([^<>\s]+)>$/.exec(d);
  const adres = m ? m[2]! : d;
  const ad = m?.[1]?.trim();
  if (!gonderilebilirEpostaMi(adres)) throw new EpostaAyariHatasi("EPOSTA_GONDEREN geçerli bir adres değil");
  // eslint-disable-next-line no-control-regex
  if (ad && /[\u0000-\u001f\u007f]/.test(ad)) throw new EpostaAyariHatasi("EPOSTA_GONDEREN adında kontrol karakteri var");
  return ad ? `${ad} <${adres}>` : adres;
}

export class SmtpEpostaSaglayici implements EpostaSaglayici {
  constructor(private readonly tasiyici: PostaTasiyici, private readonly gonderen: string) {}
  async gonder(kime: string, konu: string, metin: string): Promise<void> {
    await this.tasiyici.sendMail({ from: this.gonderen, to: kime, subject: konu, text: metin });
  }
}

/** Gerçek SMTP taşıyıcısı. Zaman aşımları kısa: kod gönderimi giriş isteğini uzun süre bekletmesin. */
export function smtpTasiyiciOlustur(ayar: SmtpAyari): PostaTasiyici {
  return createTransport({
    host: ayar.host,
    port: ayar.port,
    secure: ayar.secure,
    requireTLS: ayar.requireTLS,
    ...(ayar.auth ? { auth: ayar.auth } : {}),
    tls: { minVersion: "TLSv1.2" },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
    disableFileAccess: true,
    disableUrlAccess: true,
  });
}

/**
 * SMTP_URL ve EPOSTA_GONDEREN birlikte verilmişse e-posta göndericisi. İkisi de yoksa null (çağıran geliştirme/SMS yoluna düşer).
 * Yalnız biri varsa hata: yarım yapılandırmayla sessizce yanlış kanala düşülmez.
 */
export function epostaKodGondericiOlustur(ortam: Record<string, string | undefined> = process.env): EpostaKodGonderici | null {
  const url = ortam.SMTP_URL?.trim();
  const gonderen = ortam.EPOSTA_GONDEREN?.trim();
  if (!url && !gonderen) return null;
  if (!url || !gonderen) throw new EpostaAyariHatasi("SMTP_URL ve EPOSTA_GONDEREN birlikte verilmeli");
  const saglayici = new SmtpEpostaSaglayici(smtpTasiyiciOlustur(smtpAyariCoz(url)), gonderenCoz(gonderen));
  return new EpostaKodGonderici(saglayici);
}
