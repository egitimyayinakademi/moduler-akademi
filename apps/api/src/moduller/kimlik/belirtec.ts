import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

/** 256 bit rastgele opak belirteç (oturum belirteci, giriş bileti). */
export function rastgeleBelirtec(): string {
  return randomBytes(32).toString("base64url");
}

/** 6 haneli doğrulama kodu (kriptografik rastgele, baştaki sıfırlar korunur). */
export function kodUret(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

export function sha256(metin: string): string {
  return createHash("sha256").update(metin, "utf8").digest("hex");
}

/** Kod özeti: düz bilet anahtarlı HMAC. Bilet DB'de yok, bu yüzden DB sızıntısından kod çıkarılamaz. */
export function kodOzeti(girisBileti: string, kod: string): string {
  return createHmac("sha256", girisBileti).update(kod, "utf8").digest("hex");
}

/** Aynı uzunlukta hex özetler için sabit zamanlı eşitlik. */
export function ozetlerEsit(a: string, b: string): boolean {
  const x = Buffer.from(a, "utf8");
  const y = Buffer.from(b, "utf8");
  return x.length === y.length && timingSafeEqual(x, y);
}
