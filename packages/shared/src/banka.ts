import { z } from "zod";
import { gerekceSemasi } from "./ayar";

/** Havale için akademinin banka bilgisi (karar 04/35; ekip/kararlar/16_acilis_eksikleri.md). Boş başlar; değerini yalnız yönetim girer. */

/** Boşluk ve tireyi atar, büyük harfe çevirir. Biçim denetimi `ibanGecerliMi`. */
export const ibanNormalize = (ham: string): string => ham.replace(/[\s-]+/g, "").toUpperCase();

/** Yalnız Türkiye IBAN'ı (TR + 24 rakam) ve ISO 13616 mod 97 denetimi: tek hane yanlışı yakalanır, para başka hesaba gitmez. */
export function ibanGecerliMi(iban: string): boolean {
  if (!/^TR\d{24}$/.test(iban)) return false;
  const sayi = `${iban.slice(4)}2927${iban.slice(2, 4)}`; // T=29, R=27
  let kalan = 0;
  for (const h of sayi) kalan = (kalan * 10 + Number(h)) % 97;
  return kalan === 1;
}

/** Okunur yazım: dörtlü gruplar. */
export const ibanYaz = (iban: string): string => iban.replace(/(.{4})(?=.)/g, "$1 ");

const metin = (enAz: number, enCok: number) => z.string().trim().min(enAz).max(enCok).refine((m) => !/[\p{Cc}\p{Cf}]/u.test(m));

export const bankaBilgisiSemasi = z.strictObject({
  hesapSahibi: metin(3, 150),
  bankaAdi: metin(2, 100),
  iban: z.string().max(64).transform(ibanNormalize).refine(ibanGecerliMi),
});
export type BankaBilgisi = z.infer<typeof bankaBilgisiSemasi>;

/** `banka: null` bilgiyi kaldırır (öğrenciye "akademiden isteyin" yazılır). */
export const bankaBilgisiGuncelleIstegiSemasi = z.strictObject({ banka: bankaBilgisiSemasi.nullable(), surum: z.number().int().positive(), gerekce: gerekceSemasi });

export interface BankaBilgisiGorunumu { banka: BankaBilgisi | null; surum: number; guncellemeAt: string }
