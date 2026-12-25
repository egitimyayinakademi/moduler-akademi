import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

// Bu dosya yalnız node:crypto kullanır ve yalnız silinebilir TS söz dizimi içerir:
// scripts/gelistirme-kullanicilari.mjs onu Node'un tür ayıklamasıyla doğrudan içe aktarır.

export interface ScryptParametreleri {
  N: number;
  r: number;
  p: number;
}

/** OWASP'ın scrypt önerilerinden: 64 MiB bellek, p=2. Parametreler özetle saklanır, sonradan yükseltilebilir. */
export const VARSAYILAN_SCRYPT: ScryptParametreleri = { N: 2 ** 16, r: 8, p: 2 };

const TUZ_BAYT = 16;
const ANAHTAR_BAYT = 32;

function turet(parola: string, tuz: Buffer, uzunluk: number, { N, r, p }: ScryptParametreleri): Promise<Buffer> {
  return new Promise((coz, reddet) => {
    scrypt(parola.normalize("NFKC"), tuz, uzunluk, { N, r, p, maxmem: 128 * N * r * 2 + 128 * r * p }, (hata, sonuc) => {
      if (hata) reddet(hata);
      else coz(sonuc);
    });
  });
}

/** Biçim: `scrypt$N$r$p$tuz$ozet` (tuz ve özet base64url). */
export async function parolaOzetle(parola: string, parametre: ScryptParametreleri = VARSAYILAN_SCRYPT): Promise<string> {
  const tuz = randomBytes(TUZ_BAYT);
  const ozet = await turet(parola, tuz, ANAHTAR_BAYT, parametre);
  return ["scrypt", parametre.N, parametre.r, parametre.p, tuz.toString("base64url"), ozet.toString("base64url")].join("$");
}

function ayristir(saklanan: string): { parametre: ScryptParametreleri; tuz: Buffer; ozet: Buffer } | null {
  const m = /^scrypt\$(\d+)\$(\d+)\$(\d+)\$([A-Za-z0-9_-]+)\$([A-Za-z0-9_-]+)$/.exec(saklanan);
  if (!m) return null;
  const parametre = { N: Number(m[1]), r: Number(m[2]), p: Number(m[3]) };
  // Bozuk/kötü niyetli kayıt sunucuyu bellek tüketimine zorlayamasın.
  const uygun = parametre.N >= 2 ** 10 && parametre.N <= 2 ** 20 && (parametre.N & (parametre.N - 1)) === 0
    && parametre.r >= 1 && parametre.r <= 32 && parametre.p >= 1 && parametre.p <= 16;
  if (!uygun) return null;
  const tuz = Buffer.from(m[4]!, "base64url");
  const ozet = Buffer.from(m[5]!, "base64url");
  if (tuz.length < 8 || ozet.length < 16 || ozet.length > 64) return null;
  return { parametre, tuz, ozet };
}

/** Sabit zamanlı karşılaştırma; biçimi bozuk kayıt false döner. */
export async function parolaDogrula(parola: string, saklanan: string): Promise<boolean> {
  const a = ayristir(saklanan);
  if (!a) return false;
  const aday = await turet(parola, a.tuz, a.ozet.length, a.parametre);
  return timingSafeEqual(aday, a.ozet);
}
