/** Adlar veritabanındaki `kisi.yas_sinifi()` ile aynıdır (tests/pg/06 sınır günlerinde karşılaştırır). */
export type YasSinifi = "yas_13_alti" | "yas_13_17" | "yas_18_ustu";
export type TarihGirdi = string | Date;

export const TR_SAAT_DILIMI = "Europe/Istanbul";

const TR_GUN_BICIMLEYICI = new Intl.DateTimeFormat("en-CA", {
  timeZone: TR_SAAT_DILIMI,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Bir an'ın Europe/Istanbul takvim günü -> [yıl, ay, gün]. Sunucu saat diliminden bağımsız. */
function trGunu(an: Date): [number, number, number] {
  if (Number.isNaN(an.getTime())) throw new RangeError("Geçersiz tarih");
  const p = Object.fromEntries(TR_GUN_BICIMLEYICI.formatToParts(an).map((x) => [x.type, x.value]));
  return [Number(p.year), Number(p.month), Number(p.day)];
}

/** "Bugün" = şu an'ın (veya verilen an'ın) Türkiye günü, "YYYY-MM-DD". 00:00-03:00 TR'de de doğru gündür. */
export function bugunTR(an: Date = new Date()): string {
  const [y, a, g] = trGunu(an);
  return `${String(y).padStart(4, "0")}-${String(a).padStart(2, "0")}-${String(g).padStart(2, "0")}`;
}

/**
 * "YYYY-MM-DD" (kesin, ek karakter yok, gerçek takvim günü) veya Date -> [yıl, ay, gün].
 * Date girdisi Europe/Istanbul gününe çevrilir (UTC bileşeni kullanılmaz).
 */
function parcala(t: TarihGirdi): [number, number, number] {
  if (typeof t === "string") {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
    if (!m) throw new RangeError(`Geçersiz tarih: ${t}`);
    const y = Number(m[1]);
    const a = Number(m[2]);
    const g = Number(m[3]);
    const d = new Date(Date.UTC(y, a - 1, g));
    // Date.UTC 0-99 yıllarını 1900'lere kaydırır; yıl için de açıkça karşılaştır.
    if (d.getUTCFullYear() !== y || d.getUTCMonth() !== a - 1 || d.getUTCDate() !== g) {
      throw new RangeError(`Geçersiz tarih: ${t}`);
    }
    return [y, a, g];
  }
  return trGunu(t);
}

/**
 * Tam yıl cinsinden yaş. 29 Şubat doğumlular artık olmayan yılda 1 Mart'ta yaş alır.
 * `bugun` verilmezse Türkiye'nin bugünü kullanılır. Doğum tarihi gelecekte ise RangeError.
 */
export function yasHesapla(dogumTarihi: TarihGirdi, bugun: TarihGirdi = bugunTR()): number {
  const [dy, da, dg] = parcala(dogumTarihi);
  const [by, ba, bg] = parcala(bugun);
  if (dy > by || (dy === by && (da > ba || (da === ba && dg > bg)))) {
    throw new RangeError("Doğum tarihi gelecekte olamaz");
  }
  let yas = by - dy;
  if (ba < da || (ba === da && bg < dg)) yas -= 1;
  return yas;
}

/** 13 altı / 13-17 / 18+. Doğum günü gününde yeni sınıfa geçilir. `bugun` verilmezse Türkiye bugünü. */
export function yasSinifi(dogumTarihi: TarihGirdi, bugun: TarihGirdi = bugunTR()): YasSinifi {
  const yas = yasHesapla(dogumTarihi, bugun);
  if (yas < 13) return "yas_13_alti";
  if (yas < 18) return "yas_13_17";
  return "yas_18_ustu";
}
