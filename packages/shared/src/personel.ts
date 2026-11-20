import { z } from "zod";
import { gerekceSemasi } from "./ayar";
import { UygulamaHatasi } from "./hata";
import { EPOSTA_BICIMI } from "./oturum";
import { PERSONEL_ROLLERI, type PersonelRolu } from "./yetki";

/** /personel ve /oturum/davet-kabul API sözleşmesi (ekip/kararlar/09_personel_davet_sms.md). */

/** Kullanıcı karşısında kural kodları: hata `{kod: DOGRULAMA_HATASI | YETKISIZ, parametreler: {kural}}`. */
export const PERSONEL_KURALLARI = {
  /** 403 YETKISIZ: kimse kendi rolünü değiştiremez (PLAN 3). */
  kendiRolu: "KENDI_ROLU",
  /** 403 YETKISIZ: kimse kendini pasifleştiremez. */
  kendiniPasiflestirme: "KENDINI_PASIFLESTIRME",
  /** 400: son aktif Süper yönetici kaldırılamaz. */
  sonSuper: "SON_SUPER_YONETICI",
  /** 400: yalnız personel rol kodları kabul edilir. */
  personelRoluDegil: "PERSONEL_ROLU_DEGIL",
  /** 400: yeni davet yalnız davet bekleyen hesaba verilir; aktif hesapta parola sıfırlama yolu olmasın. */
  davetDurumu: "DAVET_DURUMU_UYGUN_DEGIL",
  /** 400: aktifleştirme yalnız pasif hesapta. */
  durumUygunDegil: "DURUM_UYGUN_DEGIL",
} as const;

// E.164: "+" ve en çok 15 rakam. Türkiye'de giriş kodu SMS ile gideceği için yalnız cep (+905XXXXXXXXX).
const E164 = /^\+[1-9]\d{7,14}$/;
const TR_CEP = /^\+905\d{9}$/;
const TELEFON_KARAKTERLERI = /^\+?[0-9 ()./-]+$/;

/**
 * Telefonu E.164'e çevirir; çevrilemiyorsa null. Kurallar DB `kimlik.telefon_normalize` (0005) ile aynı sonucu verir,
 * yani bu işlevin ürettiği numara tekillik indeksine aynı anahtarla düşer. Ek olarak harf ve egzotik karakter reddedilir,
 * Türkiye numarası cep olmalıdır (sabit hat SMS alamaz). `+` veya `00` olmadan yabancı numara kabul edilmez.
 */
export function telefonNormalize(ham: string | null | undefined): string | null {
  if (typeof ham !== "string") return null;
  const metin = ham.trim();
  if (!metin || !TELEFON_KARAKTERLERI.test(metin)) return null;
  const rakam = metin.replace(/\D/g, "");
  let e164: string;
  if (metin.startsWith("+")) e164 = `+${rakam}`;
  else if (rakam.startsWith("00")) e164 = `+${rakam.slice(2)}`;
  else if (/^0[1-9]/.test(rakam) && rakam.length === 11) e164 = `+90${rakam.slice(1)}`;
  else if (/^[1-9]/.test(rakam) && rakam.length === 10) e164 = `+90${rakam}`;
  else if (/^90[1-9]/.test(rakam) && rakam.length === 12) e164 = `+${rakam}`;
  else return null;
  if (!E164.test(e164)) return null;
  if (e164.startsWith("+90") && !TR_CEP.test(e164)) return null;
  return e164;
}

export const PAROLA_EN_AZ = 10;
export const PAROLA_KURALLARI = { kisa: "PAROLA_COK_KISA", eposta: "PAROLA_EPOSTA_ICERIYOR", zayif: "PAROLA_ZAYIF" } as const;
export type ParolaKurali = (typeof PAROLA_KURALLARI)[keyof typeof PAROLA_KURALLARI];
// Yerel bölüm bundan kısaysa olağan parolaları haksız yere reddederdi ("a@x.test" için her "a" harfi).
const YEREL_BOLUM_EN_AZ = 4;

/** En sık kullanılan parolalar ve kurum/şehir/takım sözcükleri (B-48). Karşılaştırma küçük harfle ve sondaki rakam/simge atılarak yapılır. */
const YAYGIN_PAROLALAR: ReadonlySet<string> = new Set([
  "1234567890", "12345678910", "0123456789", "0987654321", "9876543210", "1q2w3e4r5t", "1qaz2wsx", "qwertyuiop", "asdfghjkl", "asdfghjklş", "zxcvbnm",
  "qwerty", "qwertyui", "qwerty123", "abcdefghij", "abcdefghijk", "password", "passw0rd", "p@ssw0rd", "letmein", "welcome", "iloveyou", "admin", "administrator",
  "master", "dragon", "monkey", "football", "baseball", "sunshine", "princess", "trustno1", "shadow", "superman", "michael", "login",
  "parola", "parolam", "sifre", "sifrem", "şifre", "şifrem", "gizli", "gizlisifre", "deneme", "test", "testtest", "merhaba", "selam", "canim", "askim", "sevgilim",
  "turkiye", "türkiye", "istanbul", "ankara", "izmir", "bursa", "antalya", "trabzon", "galatasaray", "fenerbahce", "besiktas", "trabzonspor", "ataturk", "atatürk",
  "akademi", "kurs", "okul", "ogrenci", "öğrenci", "ogretmen", "öğretmen", "veli", "yonetici", "yönetici",
]);
const SONDAKI_RAKAM_SIMGE = /[\d\s!@#$%^&*()._\-+=?]+$/u;

/** Tek karakter tekrarı ("aaaaaaaaaa"), çok az çeşit karakter ve yaygın parola. Küçük harf iki katlamasıyla (I/İ) karşılaştırılır. */
function parolaZayif(p: string): boolean {
  const cesit = new Set([...p.toLocaleLowerCase("tr")]).size;
  if (cesit < 5) return true;
  for (const kucult of [(m: string) => m.toLowerCase(), (m: string) => m.toLocaleLowerCase("tr")]) {
    const k = kucult(p).trim();
    if (YAYGIN_PAROLALAR.has(k) || YAYGIN_PAROLALAR.has(k.replace(SONDAKI_RAKAM_SIMGE, ""))) return true;
  }
  return false;
}

/**
 * PLAN 13 parola politikası: en az 10 karakter (karakter sayısı, NFKC sonrası), e-postayı ya da yerel bölümünü içeremez,
 * zayıf olamaz (B-48: tek karakter tekrarı, en az 5 çeşit karakter, yaygın parola listesi).
 */
export function parolaPolitikaIhlali(parola: string, eposta: string | null): ParolaKurali | null {
  const p = parola.normalize("NFKC");
  if ([...p].length < PAROLA_EN_AZ) return PAROLA_KURALLARI.kisa;
  if (eposta) {
    const e = eposta.normalize("NFKC").trim();
    const yerel = e.slice(0, Math.max(e.indexOf("@"), 0));
    // İki katlama: "I/İ" Türkçe ve dilden bağımsız küçültmede farklı sonuç verir.
    for (const kucult of [(m: string) => m.toLowerCase(), (m: string) => m.toLocaleLowerCase("tr")]) {
      const pk = kucult(p);
      if (pk.includes(kucult(e))) return PAROLA_KURALLARI.eposta;
      if ([...yerel].length >= YEREL_BOLUM_EN_AZ && pk.includes(kucult(yerel))) return PAROLA_KURALLARI.eposta;
    }
  }
  return parolaZayif(p) ? PAROLA_KURALLARI.zayif : null;
}

// Harf ve boşluk dışı kontrol ve biçim karakteri (görünmez ad) reddedilir; iç boşluklar teke iner.
const AD_YASAK = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}]/u;
export const adSoyadSemasi = z.string().trim().min(3).max(200)
  .refine((a) => !AD_YASAK.test(a))
  .transform((a) => a.replace(/\s+/g, " "))
  .refine((a) => a.includes(" "));

/** Son sözcük soyad, kalanı ad. Tablo `ad`/`soyad` ayrı tutar (0001). */
export function adSoyadAyir(adSoyad: string): { ad: string; soyad: string } {
  const i = adSoyad.lastIndexOf(" ");
  return { ad: adSoyad.slice(0, i), soyad: adSoyad.slice(i + 1) };
}

/** Boş bırakılamaz; `epostaNormalizeEt` depoda uygulanır. */
export const epostaSemasi = z.string().min(3).max(320).refine((e) => EPOSTA_BICIMI.test(e.trim()));
/** Türkiye'de yalnız cep; sonuç E.164. */
export const telefonSemasi = z.string().max(32).transform((t) => telefonNormalize(t)).refine((t): t is string => t !== null);

const rollerSemasi = z.array(z.string().max(40)).min(1).max(PERSONEL_ROLLERI.length * 4)
  .transform((l) => [...new Set(l)]);

export function personelRoluMu(kod: string): kod is PersonelRolu {
  return (PERSONEL_ROLLERI as readonly string[]).includes(kod);
}

/** Yalnız personel rol kodları: öğretmen, öğrenci, veli ve bilinmeyen kod bu uçlardan verilemez. */
export function personelRolleriIstegiKontrol(roller: readonly string[]): void {
  if (!roller.every(personelRoluMu)) throw new UygulamaHatasi("DOGRULAMA_HATASI", { alanlar: ["roller"], kural: PERSONEL_KURALLARI.personelRoluDegil });
}

export const personelEkleIstegiSemasi = z.strictObject({
  adSoyad: adSoyadSemasi,
  eposta: epostaSemasi,
  telefon: telefonSemasi,
  roller: rollerSemasi,
  gerekce: gerekceSemasi,
});

export const personelRollerIstegiSemasi = z.strictObject({
  roller: rollerSemasi,
  surum: z.number().int().positive(),
  gerekce: gerekceSemasi,
});

export const personelGerekceIstegiSemasi = z.strictObject({ gerekce: gerekceSemasi });
/** B-43: yanlış girilen e-posta/telefon düzeltme (yalnız Süper, yeniden doğrulama, gerekçe). Dolu telefon boşaltılamaz (0011). */
export const personelIletisimIstegiSemasi = z.strictObject({ eposta: epostaSemasi.optional(), telefon: telefonSemasi.optional(), gerekce: gerekceSemasi })
  .refine((g) => g.eposta !== undefined || g.telefon !== undefined, { message: "en az bir alan", path: [] });

export const davetKabulIstegiSemasi = z.strictObject({
  belirtec: z.string().min(1).max(128),
  parola: z.string().min(1).max(1024),
});

export const PERSONEL_DURUMLARI = ["davet_bekliyor", "aktif", "pasif", "kilitli"] as const;

export const personelGorunumuSemasi = z.object({
  id: z.string(),
  adSoyad: z.string(),
  eposta: z.string().nullable(),
  /** Eski hesapta boş olabilir; yeni hesapta zorunlu. */
  telefon: z.string().nullable(),
  roller: z.array(z.enum(PERSONEL_ROLLERI)),
  durum: z.enum(PERSONEL_DURUMLARI),
  surum: z.number(),
});
export type PersonelGorunumu = z.infer<typeof personelGorunumuSemasi>;
