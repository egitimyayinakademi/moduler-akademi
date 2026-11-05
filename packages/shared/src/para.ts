/** Para: tamsayı kuruş (bigint). Ondalık sayı (float) ile para tutulmaz. */
export type Kurus = bigint;

export function kurusOlustur(deger: bigint | number | string): Kurus {
  if (typeof deger === "number") {
    if (!Number.isSafeInteger(deger)) throw new RangeError("Kuruş tamsayı olmalı");
    return BigInt(deger);
  }
  return BigInt(deger);
}

/** TL metni (ör. "1250,50" veya "1250.5") -> kuruş. Sağlayıcı sınırında kullanılır. */
export function tldenKurusa(metin: string): Kurus {
  const m = /^(-?)(\d+)(?:[.,](\d{1,2}))?$/.exec(metin.trim());
  if (!m) throw new RangeError(`Geçersiz tutar: ${metin}`);
  const eksi = m[1];
  const tam = m[2] ?? "0";
  const kesir = m[3] ?? "";
  const k = BigInt(tam) * 100n + BigInt(kesir.padEnd(2, "0"));
  return eksi ? -k : k;
}

/** Kuruş -> "1.250,50 ₺" (tr-TR). Yalnız bigint aritmetiği; float yok. */
export function tlBicimle(kurus: Kurus): string {
  const eksi = kurus < 0n;
  const mutlak = eksi ? -kurus : kurus;
  const tam = (mutlak / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const kesir = (mutlak % 100n).toString().padStart(2, "0");
  return `${eksi ? "-" : ""}${tam},${kesir} ₺`;
}
