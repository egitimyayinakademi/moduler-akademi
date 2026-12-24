import { gonderenCoz, SmtpEpostaSaglayici, smtpAyariCoz, smtpTasiyiciOlustur } from "../oturum/eposta-saglayici";
import type { EpostaSaglayici } from "../oturum/kod-gonderici";
import { vapidKimligi, type VapidKimligi } from "./push";

type Ortam = Record<string, string | undefined>;
const oku = (o: Ortam, ad: string): string | null => o[ad]?.trim() || null;

/**
 * Tarayıcı bildirimi: VAPID_ACIK, VAPID_GIZLI ve VAPID_ILETISIM birlikte verilirse açılır; hiçbiri yoksa kapalı. Yarım ayar hata (sessizce kapanmaz).
 * Anahtar üretimi: `node scripts/vapid-uret.mjs`. Anahtar değişirse bütün cihazlar yeniden izin vermek zorunda kalır.
 */
export function pushKimligi(ortam: Ortam = process.env): VapidKimligi | null {
  const [acik, gizli, iletisim] = [oku(ortam, "VAPID_ACIK"), oku(ortam, "VAPID_GIZLI"), oku(ortam, "VAPID_ILETISIM")];
  if (!acik && !gizli && !iletisim) return null;
  if (!acik || !gizli || !iletisim) throw new Error("VAPID_ACIK, VAPID_GIZLI ve VAPID_ILETISIM birlikte verilmeli");
  return vapidKimligi(acik, gizli, iletisim);
}

/** E-posta bildirimi ayrıca açılır (EPOSTA_BILDIRIM=1): SMTP yalnız giriş kodu için kurulmuş olabilir. */
export const epostaBildirimiAcik = (ortam: Ortam = process.env): boolean => ortam.EPOSTA_BILDIRIM === "1" && !!oku(ortam, "SMTP_URL") && !!oku(ortam, "EPOSTA_GONDEREN");

export interface EpostaKanali { saglayici: EpostaSaglayici; adres: string }
export function epostaKanali(ortam: Ortam = process.env): EpostaKanali | null {
  if (!epostaBildirimiAcik(ortam)) return null;
  const adres = oku(ortam, "GENEL_ADRES") ?? oku(ortam, "WEB_ORIGIN")?.split(",")[0]?.trim();
  if (!adres || !/^https?:\/\/[^/\s]+$/.test(adres)) throw new Error("E-posta bildirimi için GENEL_ADRES gerekli (sonda / olmadan)");
  return { saglayici: new SmtpEpostaSaglayici(smtpTasiyiciOlustur(smtpAyariCoz(oku(ortam, "SMTP_URL")!)), gonderenCoz(oku(ortam, "EPOSTA_GONDEREN")!)), adres };
}

/** API'nin ekrana bildirdiği: hangi kanallar açık. Gizli anahtar dönmez. */
export const bildirimKanallari = (ortam: Ortam = process.env) => ({ cihazAnahtari: pushKimligi(ortam)?.acik ?? null, epostaKanali: epostaBildirimiAcik(ortam) });
