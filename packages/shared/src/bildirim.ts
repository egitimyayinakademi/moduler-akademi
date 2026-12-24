import { z } from "zod";

/**
 * Uygulama içi bildirim merkezi (Faz 3 dilim 1; ekip/faz3/01_bildirim_cekirdegi.md). Herkes yalnız KENDİ bildirimini görür (RLS + servis).
 * Yazma tek eylemdir: okundu işareti. Bildirim üretimi sunucudadır (tetikleyici ve ileride worker); istemci bildirim oluşturamaz.
 */
export const BILDIRIM_SAYFA_VARSAYILAN = 20;
export const BILDIRIM_SAYFA_EN_COK = 50;

export interface BildirimGorunumu {
  id: string;
  /** Olay anahtarı (örn. "ders.plan_degisti"); istemci simge/gruplama için kullanır, metin sunucudan gelir. */
  olay: string;
  baslik: string;
  metin: string;
  /** Uygulama içi göreli yol ("/randevularim"); yoksa null. Derin bağlantı yalnız bu yola gider. */
  hedefYol: string | null;
  olusmaAt: string;
  okunduAt: string | null;
}

export interface BildirimListesi {
  bildirimler: BildirimGorunumu[];
  /** Tüm okunmamışların sayısı (sayfadan bağımsız); rozet için. */
  okunmamisSayisi: number;
  /** Sonraki sayfa için `oncesi` değeri; sayfa dolu değilse null. */
  sonraki: string | null;
}

const bosIseYok = (v: unknown) => (v === "" ? undefined : v);

/** GET /bildirimlerim?okunmamis=true&limit=20&oncesi=<ISO zaman> */
export const bildirimSuzgecSemasi = z.strictObject({
  okunmamis: z.preprocess(bosIseYok, z.enum(["true", "false"]).optional()).transform((v) => v === "true"),
  limit: z.preprocess(bosIseYok, z.coerce.number().int().min(1).max(BILDIRIM_SAYFA_EN_COK).default(BILDIRIM_SAYFA_VARSAYILAN)),
  oncesi: z.preprocess(bosIseYok, z.string().datetime({ offset: true }).optional()),
});
export type BildirimSuzgeci = z.infer<typeof bildirimSuzgecSemasi>;

/**
 * Dış iletim (0040; ekip/kararlar/22): tarayıcı/telefon bildirimi ve e-posta. Sunucunun istek attığı adres kullanıcıdan gelir; bu yüzden yalnız bilinen tarayıcı
 * bildirim sunucuları kabul edilir (iç ağa ya da başka siteye istek attırılamaz).
 */
const ILETIM_SUNUCULARI = [/^fcm\.googleapis\.com$/, /^([a-z0-9-]+\.)*push\.services\.mozilla\.com$/, /^([a-z0-9-]+\.)*push\.apple\.com$/, /^([a-z0-9-]+\.)*notify\.windows\.com$/];
export function iletimAdresiGecerli(adres: string): boolean {
  let u: URL;
  try { u = new URL(adres); } catch { return false; }
  return u.protocol === "https:" && u.port === "" && u.username === "" && u.password === "" && ILETIM_SUNUCULARI.some((d) => d.test(u.hostname));
}

const iletimAdresiSemasi = z.string().max(1000).refine(iletimAdresiGecerli, { message: "Desteklenmeyen bildirim adresi" });
/** Tarayıcının `PushSubscription.toJSON()` çıktısından: P-256 açık anahtarı 65 bayt, gizli 16 bayt (base64url). */
export const bildirimAboneligiSemasi = z.strictObject({
  adres: iletimAdresiSemasi,
  acikAnahtar: z.string().regex(/^[A-Za-z0-9_-]{87}$/),
  gizli: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
});
export const bildirimAboneligiBirakSemasi = z.strictObject({ adres: iletimAdresiSemasi });
export const bildirimTercihiSemasi = z.strictObject({ eposta: z.boolean() });

export interface BildirimAyarlari {
  /** Sunucunun VAPID açık anahtarı; bu özellik sunucuda kapalıysa null (düğme çizilmez). */
  cihazAnahtari: string | null;
  /** Sunucuda e-posta bildirimi açık mı; kapalıysa seçenek çizilmez. */
  epostaKanali: boolean;
  /** Kullanıcının tercihi (varsayılan açık). */
  eposta: boolean;
}
