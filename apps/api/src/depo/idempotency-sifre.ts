import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * Idempotency yanıt gövdesi depoda düz metin durmaz (QA B-19, karar 08): AES-256-GCM, yalnız node:crypto.
 * Biçim: "v1." + base64url(iv | etiket | şifreli). Düz metnin ilk baytı tür: 0 metin, 1 ikili.
 * Ek doğrulama verisi satır anahtarıdır: şifreli gövde başka satıra (başka kullanıcıya) taşınırsa çözülmez.
 */
const SURUM = "v1.";
const IV_BAYT = 12;
const ETIKET_BAYT = 16;
const ANAHTAR_BAYT = 32;

export const IDEMPOTENCY_ANAHTARI_HATASI =
  "Üretimde IDEMPOTENCY_SIFRE_ANAHTARI zorunludur: base64 kodlu 32 bayt rastgele değer. Sunucu anahtarsız açılmaz.";
export const IDEMPOTENCY_ANAHTARI_BICIM_HATASI = "IDEMPOTENCY_SIFRE_ANAHTARI geçersiz: base64 kodlu 32 bayt olmalı.";

// Geliştirme ve testte süreç başına: süreç yeniden açılınca eski gövdeler çözülmez, yanıt gövdesiz yeniden oynatılır.
const gelistirmeAnahtari = randomBytes(ANAHTAR_BAYT);

/** Değer hiçbir hata metnine ya da günlüğe yazılmaz. */
export function sifreAnahtariCoz(ham: string | undefined, uretim: boolean): Buffer {
  const deger = ham?.trim();
  if (!deger) {
    if (uretim) throw new Error(IDEMPOTENCY_ANAHTARI_HATASI);
    return gelistirmeAnahtari;
  }
  const anahtar = Buffer.from(deger, "base64");
  if (anahtar.length !== ANAHTAR_BAYT) throw new Error(IDEMPOTENCY_ANAHTARI_BICIM_HATASI);
  return anahtar;
}

export function govdeSifrele(anahtar: Buffer, satirAnahtari: string, govde: string | Buffer): string {
  const iv = randomBytes(IV_BAYT);
  const c = createCipheriv("aes-256-gcm", anahtar, iv);
  c.setAAD(Buffer.from(satirAnahtari, "utf8"));
  const tur = Buffer.from([typeof govde === "string" ? 0 : 1]);
  const veri = typeof govde === "string" ? Buffer.from(govde, "utf8") : govde;
  const sifreli = Buffer.concat([c.update(tur), c.update(veri), c.final()]);
  return SURUM + Buffer.concat([iv, c.getAuthTag(), sifreli]).toString("base64url");
}

/** Çözülemezse (anahtar değişti, satır oynandı) null. 0010 öncesinden kalan şifresiz satır olduğu gibi döner. */
export function govdeCoz(anahtar: Buffer, satirAnahtari: string, saklanan: string): string | Buffer | null {
  if (!saklanan.startsWith(SURUM)) return saklanan;
  try {
    const ham = Buffer.from(saklanan.slice(SURUM.length), "base64url");
    const d = createDecipheriv("aes-256-gcm", anahtar, ham.subarray(0, IV_BAYT));
    d.setAuthTag(ham.subarray(IV_BAYT, IV_BAYT + ETIKET_BAYT));
    d.setAAD(Buffer.from(satirAnahtari, "utf8"));
    const acik = Buffer.concat([d.update(ham.subarray(IV_BAYT + ETIKET_BAYT)), d.final()]);
    return acik[0] === 0 ? acik.subarray(1).toString("utf8") : Buffer.from(acik.subarray(1));
  } catch {
    return null;
  }
}
