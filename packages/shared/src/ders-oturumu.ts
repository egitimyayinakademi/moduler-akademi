import { z } from "zod";
import { gerekceSemasi } from "./ayar";
import { DERS_TURLERI, dersBaglantisiSemasi, KONTENJAN_EN_COK, kimlikSemasi } from "./ders";

/** /ders-oturumlari, /ders-serileri sözleşmesi (G-04..G-08, G-16; ekip/kararlar/12_faz1_ders_oturumu.md). Saklanan durum dörttür (01/4). */

export const OTURUM_DURUMLARI = ["taslak", "yayinda", "tamamlandi", "iptal"] as const;
export type OturumDurumu = (typeof OTURUM_DURUMLARI)[number];
export const LINK_MODLARI = ["ogretmen_sabit", "derse_ozel"] as const;
export type LinkModu = (typeof LINK_MODLARI)[number];
/** Bu pakette yönetim iptali yazılır; öğretmen "yapamadım" ve Akademi iptali sonraki paketlerde (G-20). */
export const OTURUM_IPTAL_KAYNAGI_YONETIM = "yonetim";
/** Faz 3 dilim 2: asgari katılımcıya ulaşılamayan grup dersinin otomatik iptali (sistem aktörü, worker). */
export const OTURUM_IPTAL_KAYNAGI_MIN_KATILIMCI = "min_katilimci";
/** 0027: giriş bilgisi olmayan pasif hesap; otomatik işlerin aktörü (denetimde "Sistem"). */
export const SISTEM_AKTOR_ID = "00000000-0000-4000-8000-0000000000f1";

/** 24 saat kuralı (G-07): yayındaki dersin saati/öğretmeni bu süreden yakında gerekçeyle değişir. */
export const SAAT_DEGISIKLIGI_SERBEST_SAAT = 24;
export const SERI_HAFTA_EN_AZ = 2;
export const SERI_HAFTA_EN_COK = 16;
/** GET /ders-oturumlari aralık sınırı: tek sorguda en çok bu kadar gün. */
export const TAKVIM_EN_COK_GUN = 42;
export const TAKVIM_EN_COK_SATIR = 1000;

/** `DOGRULAMA_HATASI` / `CAKISMA` için `parametreler.kural` değerleri. */
export const OTURUM_KURALLARI = {
  /** 400: başlangıç şimdiden önce ya da şimdi. */
  gecmisZaman: "GECMIS_ZAMAN",
  /** 400: bireyselde min=max=1, max >= min. */
  kontenjanTutarsiz: "KONTENJAN_TUTARSIZ",
  /** 400: yayında bağlantı çözülemez (sabit oda yok ya da özel bağlantı yok). */
  baglantiYok: "BAGLANTI_YOK",
  /** 400: öğretmen pasif. */
  ogretmenPasif: "OGRETMEN_PASIF",
  /** 400: kurs pasif, yeni ders açılmaz. */
  kursPasif: "KURS_PASIF",
  /** 400: geçiş bu durumda yapılamaz (iptal edilmiş, tamamlanmış). */
  durumUygunDegil: "OTURUM_DURUMU_UYGUN_DEGIL",
  /** 400: yayındaki dersin 24 saatten yakın saat/öğretmen değişikliği gerekçe ister. */
  gerekceGerekli: "GEREKCE_GEREKLI",
  /** 400: ders başlamış, saat/öğretmen değişmez. */
  oturumBaslamis: "OTURUM_BASLAMIS",
  /** Kullanımdan kalktı (P9b): randevulu ders saati/öğretmeni önizleme + `telafiyeAlinacak` ile değişir. Sabit uyumluluk için duruyor, üretilmez. */
  randevuluDegisiklik: "RANDEVULU_DEGISIKLIK",
  /** 400: max mevcut randevu sayısının altına inemez (+`mevcut`). */
  maxRandevudanAz: "MAX_RANDEVUDAN_AZ",
  /** Kullanımdan kalktı (P7): randevulu ders artık iptal edilir, randevular telafiye alınır. Sabit uyumluluk için duruyor. */
  randevuVarIptal: "RANDEVU_VAR_IPTAL",
  /** 400 (`POST /ogretmenler/:id/pasiflestir`, G-02): öğretmenin başlangıcı gelecekte taslak/yayında dersi var; `dersSayisi` ve en yakın 20 `dersler[{id,baslangicAt,kursAd}]` döner. */
  ogretmenGelecekDersVar: "OGRETMEN_GELECEK_DERS_VAR",
  /** 400: takvim sorgusunda aralık eksik, çelişkili ya da çok geniş. */
  aralikGecersiz: "ARALIK_GECERSIZ",
} as const;

const sureSemasi = z.union([z.literal(45), z.literal(60), z.literal(90)]);
const kontenjanSemasi = z.number().int().min(1).max(KONTENJAN_EN_COK);
/** Mutlak an. Ofsetli ISO 8601; UTC'ye indirilir. Duvar saati değil: İstanbul çevirisi istemcide ya da seri girdisinde. */
export const anSemasi = z.iso.datetime({ offset: true }).transform((s) => new Date(s).toISOString());
/** Yerel gün (Europe/Istanbul) ve yerel duvar saati. Seri ve gün/hafta sorgusu içindir. */
export const YEREL_GUN_YIL_EN_AZ = 2000;
export const YEREL_GUN_YIL_EN_COK = 2100;
/** P4-B2: makul yıl aralığı (2000-2100); aralık dışı 400. Uç yıllar PG/JS biçim farkıyla 500 üretiyordu. */
export const yerelGunSemasi = z.iso.date().refine((g) => {
  const y = Number(g.slice(0, 4));
  return y >= YEREL_GUN_YIL_EN_AZ && y <= YEREL_GUN_YIL_EN_COK;
}, { message: "yıl aralığı dışı" });
export const yerelSaatSemasi = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

const baglantiAlanlari = {
  linkModu: z.enum(LINK_MODLARI).default("ogretmen_sabit"),
  /** Yalnız `linkModu: derse_ozel` ile. Alan adı listesi `dersBaglantisiSemasi`. */
  ozelLink: dersBaglantisiSemasi.nullish(),
};

type BaglantiGirdisi = { linkModu: LinkModu; ozelLink?: string | null | undefined };
const baglantiTutarli = (g: BaglantiGirdisi) => (g.linkModu === "derse_ozel" ? typeof g.ozelLink === "string" : g.ozelLink == null);
const baglantiHatasi = { path: ["ozelLink"] };

/** Oturum ile seri ortak alanları. Boş bırakılan süre, tür, min, max kurs varsayılanlarıyla dolar (sunucuda). */
const ortakAlanlar = {
  kursId: kimlikSemasi,
  ogretmenId: kimlikSemasi,
  sureDk: sureSemasi.optional(),
  tur: z.enum(DERS_TURLERI).optional(),
  min: kontenjanSemasi.optional(),
  max: kontenjanSemasi.optional(),
  ...baglantiAlanlari,
  /** `taslak`: öğretmeni tutar ama randevu almaz. `yayinda`: bağlantı çözülmüş olmalı. */
  durum: z.enum(["taslak", "yayinda"]).default("taslak"),
};

export const oturumOlusturIstegiSemasi = z.strictObject({
  ...ortakAlanlar,
  baslangicAt: anSemasi,
  /** Verilmezse başlangıçta kapanır. */
  rezervasyonKapanisAt: anSemasi.optional(),
}).refine(baglantiTutarli, baglantiHatasi);
export type OturumOlusturIstegi = z.infer<typeof oturumOlusturIstegiSemasi>;

export const oturumGuncelleIstegiSemasi = z.strictObject({
  surum: z.number().int().positive(),
  baslangicAt: anSemasi.optional(),
  ogretmenId: kimlikSemasi.optional(),
  min: kontenjanSemasi.optional(),
  max: kontenjanSemasi.optional(),
  rezervasyonKapanisAt: anSemasi.optional(),
  linkModu: z.enum(LINK_MODLARI).optional(),
  ozelLink: dersBaglantisiSemasi.nullish(),
  /** 24 saatten yakın saat/öğretmen değişikliğinde zorunlu (G-07 istisnası). */
  gerekce: gerekceSemasi.optional(),
  /** L-14: önizlemede çakışan çıkan randevu kimlikleri aynen geri gönderilir; sunucudaki küme farklıysa `PLAN_ONIZLEME_ESKI`. Telafi ve saat tek işlemde. */
  telafiyeAlinacak: z.array(kimlikSemasi).max(KONTENJAN_EN_COK).optional(),
}).superRefine((g, ctx) => {
  const { surum: _s, gerekce: _g, telafiyeAlinacak: _t, ...alanlar } = g;
  if (Object.values(alanlar).every((v) => v === undefined)) ctx.addIssue({ code: "custom", message: "en az bir alan", path: [] });
  if (g.linkModu === undefined && g.ozelLink != null) ctx.addIssue({ code: "custom", message: "linkModu gerekli", path: ["linkModu"] });
  if (g.linkModu === "derse_ozel" && typeof g.ozelLink !== "string") ctx.addIssue({ code: "custom", message: "ozelLink gerekli", path: ["ozelLink"] });
  if (g.linkModu === "ogretmen_sabit" && g.ozelLink != null) ctx.addIssue({ code: "custom", message: "ozelLink olmaz", path: ["ozelLink"] });
});
export type OturumGuncelleIstegi = z.infer<typeof oturumGuncelleIstegiSemasi>;

export const oturumYayinlaIstegiSemasi = z.strictObject({ surum: z.number().int().positive() });
export const oturumIptalIstegiSemasi = z.strictObject({ gerekce: gerekceSemasi });
/** Yayından al (G-07): yayında -> taslak, yer tutan randevu 0 ve ders başlamamış olmalı. */
export const oturumYayindanAlIstegiSemasi = z.strictObject({ surum: z.number().int().positive() });

const seriAlanlari = {
  ...ortakAlanlar,
  /** İlk dersin yerel günü (Europe/Istanbul). Sonrakiler 7 gün arayla aynı duvar saatinde. */
  ilkGun: yerelGunSemasi,
  yerelSaat: yerelSaatSemasi,
  haftaSayisi: z.number().int().min(SERI_HAFTA_EN_AZ).max(SERI_HAFTA_EN_COK),
  /** Rezervasyon kapanışı: dersten kaç dakika önce (0 = başlangıçta). */
  kapanisOnceDk: z.number().int().min(0).max(10080).default(0),
};

/** Yazmasız önizleme: aynı gövde, `durum` ve bağlantı yazılmaz ama kabul edilir (istemci aynı nesneyi yollar). */
export const seriOnizlemeIstegiSemasi = z.strictObject(seriAlanlari).refine(baglantiTutarli, baglantiHatasi);
export const seriOlusturIstegiSemasi = z.strictObject({
  ...seriAlanlari,
  /** Verilirse yalnız bu sıralar düşünülür (önizlemede kullanıcının bıraktığı satırlar). Yoksa tümü. Çakışan sıra her halde atlanır. */
  siralar: z.array(z.number().int().min(1).max(SERI_HAFTA_EN_COK)).max(SERI_HAFTA_EN_COK).optional(),
}).refine(baglantiTutarli, baglantiHatasi);
export type SeriOlusturIstegi = z.infer<typeof seriOlusturIstegiSemasi>;

/** GET /ders-oturumlari. Tam olarak bir aralık biçimi: `gun`, `hafta` ya da `baslangic`+`bitis`. Bilinmeyen parametre 400. */
const bosIseYok = (v: unknown) => (v === "" ? undefined : v);
export const oturumSuzgecSemasi = z.strictObject({
  gun: z.preprocess(bosIseYok, yerelGunSemasi.optional()),
  hafta: z.preprocess(bosIseYok, yerelGunSemasi.optional()),
  baslangic: z.preprocess(bosIseYok, anSemasi.optional()),
  bitis: z.preprocess(bosIseYok, anSemasi.optional()),
  ogretmenId: z.preprocess(bosIseYok, kimlikSemasi.optional()),
  kursId: z.preprocess(bosIseYok, kimlikSemasi.optional()),
  durum: z.preprocess(bosIseYok, z.enum(OTURUM_DURUMLARI).optional()),
});
export type OturumSuzgeci = z.infer<typeof oturumSuzgecSemasi>;

const gunSayisi = (g: string) => Math.floor(Date.UTC(Number(g.slice(0, 4)), Number(g.slice(5, 7)) - 1, Number(g.slice(8, 10))) / 86_400_000);
const gunYaz = (n: number) => new Date(n * 86_400_000).toISOString().slice(0, 10);
export const gunEkle = (g: string, n: number): string => gunYaz(gunSayisi(g) + n);
/** Verilen yerel günü içeren haftanın pazartesisi (ISO hafta). */
export function haftaBasi(g: string): string {
  const n = gunSayisi(g);
  return gunYaz(n - ((n + 3) % 7)); // 1970-01-01 Perşembe: (n+3)%7 = pazartesiden bu yana gün
}
export const takvimGunSayisi = (bas: string, bit: string): number => gunSayisi(bit) - gunSayisi(bas);

export const oturumGorunumuSemasi = z.object({
  id: z.string(),
  kursId: z.string(),
  kursAd: z.string(),
  bransId: z.string(),
  ogretmenId: z.string(),
  ogretmenAd: z.string(),
  seriId: z.string().nullable(),
  seriSira: z.number().nullable(),
  seridenAyrildi: z.boolean(),
  baslangicAt: z.string(),
  bitisAt: z.string(),
  sureDk: z.number(),
  tur: z.enum(DERS_TURLERI),
  min: z.number(),
  max: z.number(),
  rezervasyonKapanisAt: z.string(),
  durum: z.enum(OTURUM_DURUMLARI),
  planDegistiAt: z.string().nullable(),
  linkModu: z.enum(LINK_MODLARI),
  /** Bağlantı değeri değil: çözülmüş bir bağlantı var mı. Değer yalnız ayrıntıda, yetkiye göre. */
  baglantiVar: z.boolean(),
  surum: z.number(),
  /** Yer tutan randevu sayısı (G-10): onay bekliyor, onaylandı, tamamlandı, katılmadı. */
  randevuSayisi: z.number(),
});
export type OturumGorunumu = z.infer<typeof oturumGorunumuSemasi>;

/** Ayrıntı: bağlantı `ogretmen.goruntule` izni olana verilir (karar 04/24: Finans görmez), diğerine `null`. Hiçbir yerde günlüğe/denetime değeri yazılmaz. */
export interface OturumAyrintisi extends OturumGorunumu {
  baglanti: string | null;
  iptalKaynak: string | null;
  iptalGerekce: string | null;
  yayinlanmaAt: string | null;
}

export interface SeriTarihi {
  sira: number;
  baslangicAt: string;
  bitisAt: string;
  /** Aynı öğretmenin çakışan dersi (kendi adı ve saati; öğrenci verisi yok). */
  cakisma: { dersAd: string; baslangicAt: string; bitisAt: string } | null;
}
export interface SeriOnizlemesi {
  sureDk: number;
  tarihler: SeriTarihi[];
}
export interface SeriSonucu {
  seriId: string;
  oturumlar: OturumGorunumu[];
  atlananlar: { sira: number; baslangicAt: string; neden: "CAKISMA" }[];
}
