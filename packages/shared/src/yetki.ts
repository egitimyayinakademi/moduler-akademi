export const HESAP_TURLERI = ["yonetici", "ogretmen", "ogrenci", "veli"] as const;
export type HesapTuru = (typeof HESAP_TURLERI)[number];

export const PERSONEL_ROLLERI = ["super_yonetici", "yonetici", "finans", "planlama", "destek"] as const;
export type PersonelRolu = (typeof PERSONEL_ROLLERI)[number];

type Seviye = "yok" | "goruntule" | "duzenle" | "tam";
const ALANLAR = [
  "ogrenci", "takvim", "randevu", "paket", "finans", "iade",
  "hak_duzeltme", "bildirim", "destek", "ayar", "personel",
] as const;
type Alan = (typeof ALANLAR)[number];

/** PLAN.md Bölüm 3 matrisi. */
const MATRIS: Record<PersonelRolu, Record<Alan, Seviye>> = {
  super_yonetici: { ogrenci: "tam", takvim: "tam", randevu: "tam", paket: "tam", finans: "tam", iade: "tam", hak_duzeltme: "tam", bildirim: "tam", destek: "tam", ayar: "tam", personel: "tam" },
  yonetici: { ogrenci: "tam", takvim: "tam", randevu: "tam", paket: "tam", finans: "tam", iade: "duzenle", hak_duzeltme: "duzenle", bildirim: "tam", destek: "tam", ayar: "duzenle", personel: "yok" },
  finans: { ogrenci: "goruntule", takvim: "goruntule", randevu: "goruntule", paket: "goruntule", finans: "tam", iade: "duzenle", hak_duzeltme: "yok", bildirim: "goruntule", destek: "duzenle", ayar: "yok", personel: "yok" },
  planlama: { ogrenci: "goruntule", takvim: "tam", randevu: "tam", paket: "goruntule", finans: "yok", iade: "yok", hak_duzeltme: "yok", bildirim: "goruntule", destek: "duzenle", ayar: "yok", personel: "yok" },
  destek: { ogrenci: "duzenle", takvim: "goruntule", randevu: "duzenle", paket: "goruntule", finans: "goruntule", iade: "yok", hak_duzeltme: "yok", bildirim: "tam", destek: "tam", ayar: "yok", personel: "yok" },
};

export type IzinAnahtari = string;

function seviyedenIzinler(alan: Alan, s: Seviye): string[] {
  if (s === "yok") return [];
  if (s === "goruntule") return [`${alan}.goruntule`];
  if (s === "duzenle") return [`${alan}.goruntule`, `${alan}.duzenle`];
  return [`${alan}.goruntule`, `${alan}.duzenle`, `${alan}.tam`];
}

/**
 * İki kişi onayı (talep eden ≠ onaylayan, ikinciOnayGerekli) için iki ayrı yetki: talep etme ve onaylama.
 * PLAN.md Bölüm 3 matrisinde "İade onayı" / "Hak düzeltme" satırında en az "duzenle" olan rol hem talep
 * edebilir hem onaylayabilir; aynı kayıtta ikisi AYNI kişi olamaz (dört göz kuralı ayrıca uygulanır).
 *  - iade.talep, iade.onayla        <- iade >= duzenle (super_yonetici, yonetici, finans)
 *  - hak.duzelt, hak.duzelt.onayla  <- hak_duzeltme >= duzenle (super_yonetici, yonetici)
 */
export const IKI_KISI_ONAY_IZINLERI = {
  iadeTalep: "iade.talep",
  iadeOnayla: "iade.onayla",
  hakDuzeltTalep: "hak.duzelt",
  hakDuzeltOnayla: "hak.duzelt.onayla",
} as const;

function onayIzinleri(rol: PersonelRolu): string[] {
  const ok = (s: Seviye) => s === "duzenle" || s === "tam";
  const r: string[] = [];
  if (ok(MATRIS[rol].iade)) r.push(IKI_KISI_ONAY_IZINLERI.iadeTalep, IKI_KISI_ONAY_IZINLERI.iadeOnayla);
  if (ok(MATRIS[rol].hak_duzeltme)) r.push(IKI_KISI_ONAY_IZINLERI.hakDuzeltTalep, IKI_KISI_ONAY_IZINLERI.hakDuzeltOnayla);
  return r;
}

/**
 * Seviyeli alan dışında kalan izinler: kullanıcı kararları 04/10, 04/11, 04/16, 04/21, 04/26; PLAN 3 matrisinin son beş satırı; 01/6.
 * Tohum: db/migrations/0011, 0012. Değişirse ikisi birlikte güncellenir (test birebir karşılaştırır).
 */
export const EK_IZIN_ROLLERI: Readonly<Record<string, readonly PersonelRolu[]>> = {
  "denetim.oku": ["super_yonetici", "yonetici"],
  "veli.baglanti": ["super_yonetici", "yonetici", "destek"],
  "ogretmen.goruntule": ["super_yonetici", "yonetici", "planlama", "destek"],
  "veli.goruntule": ["super_yonetici", "yonetici", "destek", "finans"],
  "rapor.ders.goruntule": ["super_yonetici", "yonetici", "planlama"],
  "rapor.finans.goruntule": ["super_yonetici", "yonetici", "finans"],
  "kurs.duzenle": ["super_yonetici", "yonetici", "planlama"],
  "ogretmen.duzenle": ["super_yonetici", "yonetici", "planlama"],
  "yoklama.duzenle": ["super_yonetici", "yonetici", "planlama"],
  "randevu.istisna": ["super_yonetici", "yonetici"],
  // Faz 2 dilim 2 (0022, karar 04/36): dekont yukleme. Indirme finans.goruntule ile.
  "odeme.dekont.yukle": ["super_yonetici", "yonetici", "finans"],
  // 0031 (kararlar/16): ogrenci/ogretmen/veli icin sifre yenileme baglantisi. Personel hesabi icin kullanilamaz (servis).
  "hesap.parola_baglantisi": ["super_yonetici", "yonetici"],
};

function personelIzinleri(rol: PersonelRolu): ReadonlySet<string> {
  const k = new Set<string>();
  for (const alan of ALANLAR) for (const i of seviyedenIzinler(alan, MATRIS[rol][alan])) k.add(i);
  for (const i of onayIzinleri(rol)) k.add(i);
  for (const [izin, roller] of Object.entries(EK_IZIN_ROLLERI)) if (roller.includes(rol)) k.add(izin);
  return k;
}

const PERSONEL_IZIN = Object.fromEntries(
  PERSONEL_ROLLERI.map((r) => [r, personelIzinleri(r)]),
) as Record<PersonelRolu, ReadonlySet<string>>;

/** Bir personel rolünün tüm izin anahtarları (belge/migrasyon hizalaması ve testler için). */
export function personelRolIzinleri(rol: PersonelRolu): readonly string[] {
  return [...PERSONEL_IZIN[rol]].sort();
}

/** Öğretmen/öğrenci/veli sabit izinleri; kaynak sahipliği ayrıca servis katmanında denetlenir. */
const TUR_IZIN: Record<Exclude<HesapTuru, "yonetici">, ReadonlySet<string>> = {
  ogretmen: new Set(["oturum.kendi.goruntule", "yoklama.kendi.gir", "oturum.kendi.yapamadi", "ogretmen.kendi.baglanti"]),
  ogrenci: new Set(["randevu.kendi.goruntule", "randevu.kendi.olustur", "randevu.kendi.iptal", "hak.kendi.goruntule", "odeme.kendi.goruntule", "odeme.kendi.dekont", "iade.kendi.talep"]),
  veli: new Set(["cocuk.goruntule", "cocuk.randevu.goruntule", "cocuk.randevu.olustur", "cocuk.randevu.iptal", "odeme.cocuk.goruntule", "odeme.cocuk.yap"]),
};

/** Hesap türünün sabit izinleri (migrasyon tohumu hizalaması ve testler için). */
export function turIzinleri(tur: Exclude<HesapTuru, "yonetici">): readonly string[] {
  return [...TUR_IZIN[tur]].sort();
}

export interface Kimlik {
  kullaniciId: string;
  turler: readonly HesapTuru[];
  /** Yalnız "yonetici" türü olan hesapta geçerli. */
  personelRolleri?: readonly PersonelRolu[];
  /**
   * Veritabanından (`kimlik.rol_izin`) çözülmüş izinler. Verildiyse TEK kaynak budur: matris ayarlanabilir olduğu için
   * gerçek oturumda karar buradan verilir. Verilmezse kod içi PLAN matrisi kullanılır (kodla gelen tohumun kaynağı).
   */
  izinler?: readonly string[];
}

/** Varsayılan ret: kimlik yok, izin bilinmiyor ya da verilmemişse false. */
export function izinVarMi(kimlik: Kimlik | null | undefined, izin: IzinAnahtari): boolean {
  if (!kimlik || !izin) return false;
  if (kimlik.izinler) return kimlik.izinler.includes(izin);
  for (const tur of kimlik.turler) {
    if (tur === "yonetici") {
      for (const rol of kimlik.personelRolleri ?? []) if (PERSONEL_IZIN[rol]?.has(izin)) return true;
    } else if (TUR_IZIN[tur]?.has(izin)) return true;
  }
  return false;
}
