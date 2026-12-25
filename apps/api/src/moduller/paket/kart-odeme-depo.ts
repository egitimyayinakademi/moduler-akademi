import type { AktorTx } from "../../cekirdek/db/aktor";

export type KartDenemeDurumu = "basarili" | "basarisiz" | "tutar_uyusmazligi" | "cakisma" | "basladi";
export interface KartDenemesi { deneme_id: string; tutar_kurus: string; paket_ad: string; ad: string; soyad: string; eposta: string | null; telefon: string | null }

/** Kartla ödeme (0030). Yetki, tutar ve hak yazımı DB işlevlerinde (DEFINER); burada yalnız çağrılır. */
export async function odemeOgrencininMi(odemeId: string, ogrenciId: string, tx: AktorTx): Promise<boolean> {
  const [o] = await tx`SELECT 1 FROM paket.odeme WHERE id = ${odemeId} AND ogrenci_id = ${ogrenciId}`;
  return o !== undefined;
}
export async function kartDenemesiBaslat(odemeId: string, tx: AktorTx): Promise<KartDenemesi | null> {
  const [r] = await tx<KartDenemesi[]>`
    SELECT deneme_id, tutar_kurus::text AS tutar_kurus, paket_ad, ad, soyad, eposta, telefon FROM paket.kart_odeme_baslat(${odemeId}::uuid)`;
  return r ?? null;
}
export async function kartTokenYaz(denemeId: string, token: string, tx: AktorTx): Promise<void> {
  await tx`SELECT paket.kart_odeme_token_yaz(${denemeId}::uuid, ${token})`;
}
export async function kartDenemesiBul(token: string, tx: AktorTx): Promise<{ deneme_id: string; durum: KartDenemeDurumu; odeme_id: string } | null> {
  const [r] = await tx<{ deneme_id: string; durum: KartDenemeDurumu; odeme_id: string }[]>`SELECT deneme_id, durum, odeme_id FROM paket.kart_odeme_bul(${token})`;
  return r ?? null;
}
export async function kartSonuclandir(token: string, s: { basarili: boolean; odenenKurus: number | null; odemeNo: string | null; hata: string | null }, tx: AktorTx): Promise<KartDenemeDurumu> {
  const [r] = await tx<{ durum: KartDenemeDurumu }[]>`
    SELECT paket.kart_odeme_sonuclandir(${token}, ${s.basarili}, ${s.odenenKurus}::bigint, ${s.odemeNo}, ${s.hata}) AS durum`;
  return r!.durum;
}
export async function kartMutabakatAdaylari(tx: AktorTx): Promise<string[]> {
  return (await tx<{ token: string }[]>`SELECT token FROM paket.kart_mutabakat_adaylari()`).map((r) => r.token);
}
/** Dönüş: bildirilen deneme sayısı. */
export async function kartBelirsizleriBildir(tx: AktorTx): Promise<number> {
  const [n] = await tx<{ n: number }[]>`SELECT paket.kart_belirsizleri_bildir() AS n`;
  return n?.n ?? 0;
}
