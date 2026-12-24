import { z } from "zod";
import { gerekceSemasi } from "./ayar";
import { DERS_TURLERI, kimlikSemasi } from "./ders";
import { anSemasi } from "./ders-oturumu";

/** /randevularim, /randevular, /ders-bul sözleşmesi (G-10, G-12..G-15, G-23; ekip/kararlar/13_faz1_randevu.md). */

export const RANDEVU_DURUMLARI = ["onay_bekliyor", "onaylandi", "iptal", "tamamlandi", "katilmadi", "telafi_bekliyor"] as const;
export type RandevuDurumu = (typeof RANDEVU_DURUMLARI)[number];
/** Kontenjanı tutan durumlar (`ders.randevu` EXCLUDE ve kontenjan tetikleyicisiyle aynı küme). Telafi bekliyor ve iptal yer tutmaz. */
export const YER_TUTAN_DURUMLAR = ["onay_bekliyor", "onaylandi", "tamamlandi", "katilmadi"] as const;

/** `iptal_olayi.kaynak` değerleri. Faz 1'de ogrenci (G-14, personel adına da), istisna (G-15) ve akademi (ders iptali) yazılır. */
export const IPTAL_KAYNAKLARI = ["ogrenci", "yonetim", "istisna", "akademi", "ogretmen_yapamadi", "plan_itirazi", "min_katilimci", "yer_tutma_suresi", "odeme_reddi"] as const;

/** Telafi türetilmiş durumu (L-7): randevu `telafi_bekliyor` kalır, durum telafi paketinden çıkar. */
export const TELAFI_DURUMLARI = ["bekliyor", "kullanildi", "suresi_doldu"] as const;
export type TelafiDurumu = (typeof TELAFI_DURUMLARI)[number];

/** Telafi ve yeni hak satırlarındaki sabit nedenler (serbest metin değil, kişi verisi taşımaz). */
export const HAK_NEDENLERI = { ogrenciIptali: "ogrenci_iptali", istisna: "istisna", dersIptali: "ders_iptali", ogretmenYapamadi: "ogretmen_yapamadi", planItirazi: "plan_itirazi" } as const;

/** `DOGRULAMA_HATASI` / `CAKISMA` için `parametreler.kural` değerleri. */
export const RANDEVU_KURALLARI = {
  /** 409 `CAKISMA`: öğrencinin en çok 2 açık yer tutması var (karar 04/34). */
  yerTutmaLimiti: "YER_TUTMA_LIMITI",
  /** 409 `CAKISMA`: öğrencinin bu derste zaten yer tutan randevusu var. */
  zatenRandevu: "ZATEN_RANDEVU",
  /** 400: ders yayında değil, iptal edilmiş ya da rezervasyon kapanışı geçmiş. */
  randevuKapali: "RANDEVU_KAPALI",
  /** 400: öğrenci hesabı pasif ya da arşivde. */
  ogrenciPasif: "OGRENCI_PASIF",
  /** 400: randevu bu durumda bu işleme uygun değil (ör. tamamlanmış randevu iptal edilmez). */
  durumUygunDegil: "RANDEVU_DURUMU_UYGUN_DEGIL",
  /** 403 `YETKISIZ`: istisnayı kendi kaydına ya da velisi olduğu öğrenciye veremez (karar 04/21). */
  kendiKaydi: "KENDI_KAYDI",
  /** 400: yayından alma, yer tutan randevusu olan derste yapılmaz (G-07). */
  randevuVar: "RANDEVU_VAR",
} as const;

/** Plan itirazı ve plan çakışması telafilerinin iptal olayı gerekçeleri (sabit metin: kişi verisi taşımaz). */
export const PLAN_ITIRAZI_GEREKCESI = "Plan değişikliğine öğrenci itirazı";
export const PLAN_CAKISMA_GEREKCESI = "Plan değişikliği: öğrencinin başka dersiyle çakışma";

export const randevuAlIstegiSemasi = z.strictObject({ oturumId: kimlikSemasi });
/** Personel adına (G-13): öğrenci kimliği açıkça verilir. */
export const randevuPersonelAlIstegiSemasi = z.strictObject({ oturumId: kimlikSemasi, ogrenciId: kimlikSemasi });
/** Öğrencinin kendi iptali gövdesiz. */
export const randevuKendiIptalIstegiSemasi = z.strictObject({});
/** Personel adına süre içi iptal: gerekçe isteğe bağlı (denetime yazılır). */
export const randevuPersonelIptalIstegiSemasi = z.strictObject({ gerekce: gerekceSemasi.optional() });
export const randevuIstisnaIstegiSemasi = z.strictObject({ gerekce: gerekceSemasi });

const bosIseYok = (v: unknown) => (v === "" ? undefined : v);
export const RANDEVU_KAPSAMLARI = ["yaklasan", "gecmis"] as const;
export const randevularimSuzgecSemasi = z.strictObject({ kapsam: z.preprocess(bosIseYok, z.enum(RANDEVU_KAPSAMLARI).default("yaklasan")) });
export const randevuListeSuzgecSemasi = z.strictObject({
  oturumId: z.preprocess(bosIseYok, kimlikSemasi.optional()),
  ogrenciId: z.preprocess(bosIseYok, kimlikSemasi.optional()),
  kapsam: z.preprocess(bosIseYok, z.enum(RANDEVU_KAPSAMLARI).optional()),
}).refine((s) => s.oturumId !== undefined || s.ogrenciId !== undefined, { message: "oturumId ya da ogrenciId gerekli", path: [] });
/** Ders Bul: varsayılan pencere [şimdi, şimdi + 14 gün); en çok 42 gün. */
export const DERS_BUL_VARSAYILAN_GUN = 14;
export const DERS_BUL_EN_COK_GUN = 42;
export const DERS_BUL_EN_COK_SATIR = 200;
/** Haftalık dersin birlikte alınabilecek en çok tarihi (kararlar/22). */
export const HAFTALIK_EN_COK = 12;
export const dersBulSuzgecSemasi = z.strictObject({
  baslangic: z.preprocess(bosIseYok, anSemasi.optional()),
  bitis: z.preprocess(bosIseYok, anSemasi.optional()),
  kursId: z.preprocess(bosIseYok, kimlikSemasi.optional()),
});

export const telafiGorunumuSemasi = z.object({ durum: z.enum(TELAFI_DURUMLARI), bitisAt: z.string() });
export type TelafiGorunumu = z.infer<typeof telafiGorunumuSemasi>;

/** Öğrencinin kendi randevusu. Başka öğrenciye ait alan yok. Süre kararı sunucudan (L-18): `iptalEdilebilir`, `iptalSonuAt`. */
export const randevuGorunumuSemasi = z.object({
  id: z.string(),
  oturumId: z.string(),
  kursAd: z.string(),
  ogretmenAd: z.string(),
  baslangicAt: z.string(),
  bitisAt: z.string(),
  sureDk: z.number(),
  tur: z.enum(DERS_TURLERI),
  durum: z.enum(RANDEVU_DURUMLARI),
  /** `ders.katilim_gorunumu`: katildi, gec_katildi, katilmadi, ogrenci_iptal, akademi_iptal, ogretmen_yapamadi, istisna; girilmemişse null. */
  katilim: z.string().nullable(),
  iptalSonuAt: z.string(),
  iptalEdilebilir: z.boolean(),
  telafi: telafiGorunumuSemasi.nullable(),
  olusmaAt: z.string(),
  /** Plan itirazı (G-07): ders planı randevudan sonra değişti, ders başlamadı, randevu onaylı. `iptal_sonu` geçmiş olsa da "Bu değişiklik bana uymuyor" ile telafi alınır. */
  planItirazEdilebilir: z.boolean(),
  /** Ders bağlantısının açılacağı an (dersten 30 dk önce); onaylı ve bitmemiş randevuda dolu, değilse null. Bağlantının kendisi burada YOK. */
  baglantiAcilisAt: z.string().nullable().optional(),
  /** Ders kaydı (kararlar/17) izlenebiliyorsa son izleme anı, değilse null. Bağlantı burada YOK. */
  kayitBitisAt: z.string().nullable().optional(),
  /** Bütün katılımcıların izni var: ders kaydedilebilir (uyarı metni). */
  kayitAlinabilir: z.boolean().optional(),
  /** Yaklaşan grup dersi: asgari sayıya kaç kişi eksik; tamamsa, bireyselse ya da ders başladıysa null. Yalnız sayı, başka öğrenci verisi yok. */
  eksikKisi: z.number().nullable().optional(),
  /** Ödemeden önce yer tutma (karar 04/34): randevu `onay_bekliyor`, hak harcanmadı. `bitisAt` hesaplanır; ödeme kontrol altındaysa `donuk` (sayaç durur). Yoksa alan gelmez. */
  yerTutma: z.object({ bitisAt: z.string(), donuk: z.boolean() }).optional(),
});
export type RandevuGorunumu = z.infer<typeof randevuGorunumuSemasi>;

/** Personel görünümü: öğrenci adı ve yaş sınıfı (doğum tarihi, telefon, veli yok). */
export interface PersonelRandevuGorunumu extends RandevuGorunumu {
  ogrenciId: string;
  ogrenciAd: string;
  yasSinifi: "yas_13_alti" | "yas_13_17" | "yas_18_ustu";
}

export interface RandevuListesi<T> {
  randevular: T[];
  /** Sunucu saati: istemci süre dolumunu bununla hesaplar (L-29). */
  sunucuSaati: string;
}

/** Ders Bul satırı: yalnız yayında, kapanışı geçmemiş, gelecekteki dersler. Başka öğrenci verisi yok. */
export interface DersBulSatiri {
  oturumId: string;
  kursId: string;
  kursAd: string;
  ogretmenAd: string;
  baslangicAt: string;
  bitisAt: string;
  sureDk: number;
  tur: "bireysel" | "grup";
  min: number;
  max: number;
  kalanYer: number;
  rezervasyonKapanisAt: string;
  /** Öğrencinin bu derste zaten yer tutan randevusu var. */
  benimRandevum: boolean;
  /** Öğrencinin başka bir yer tutan randevusuyla saat çakışması var. */
  cakisiyor: boolean;
  /** Ders dolu ve öğrenci bekleme listesinde (0035). */
  beklemede: boolean;
  /** Aynı haftalık dersin daha sonraki yayınlanmış tarihleri var: birkaç hafta birlikte alınabilir. */
  haftalik: boolean;
  /** Düşecek hak (L-15: salt okunur). Yoksa null, randevu `HAK_YOK` döner. */
  hak: { bitisAt: string; telafi: boolean } | null;
  /** Randevu anında hesaplanacak ücretsiz iptal süresinin sonu; geçmişteyse "Bu randevu iptal edilemez". */
  iptalSonuAt: string;
}

export interface DersBulSonucu {
  dersler: DersBulSatiri[];
  baslangicAt: string;
  bitisAt: string;
  kesildi: boolean;
  sunucuSaati: string;
}

/** Haftalık derste kullanılabilecek haklar: paket kimliği yok, yalnız son kullanım ve kalan sayı. */
export interface KullanilabilirHak {
  bitisAt: string;
  kalan: number;
}

/** GET /ders-bul/:id/haftalar: seçilen ders ve aynı serinin sonraki tarihleri. Yalnız önizleme; her tarih ayrı randevu olarak alınır ve sunucu her birinde yeniden denetler. */
export interface HaftalarSonucu {
  dersler: DersBulSatiri[];
  haklar: KullanilabilirHak[];
  sunucuSaati: string;
}

/**
 * Seçilen dersler tarih sırasıyla alınırsa hangisine hak yeter. `hakSec` ile aynı kural: ders başlangıcında geçerli paketlerden bitişi en yakın olan.
 * Dönen küme hak YETMEYEN derslerdir.
 */
export function hakYetmeyenler(secilen: readonly { oturumId: string; baslangicAt: string }[], haklar: readonly KullanilabilirHak[]): Set<string> {
  const kalan = haklar.map((h) => ({ bitis: Date.parse(h.bitisAt), n: h.kalan })).sort((a, b) => a.bitis - b.bitis);
  const yok = new Set<string>();
  for (const d of [...secilen].sort((a, b) => Date.parse(a.baslangicAt) - Date.parse(b.baslangicAt))) {
    const h = kalan.find((x) => x.n > 0 && Date.parse(d.baslangicAt) < x.bitis);
    if (h) h.n -= 1;
    else yok.add(d.oturumId);
  }
  return yok;
}
