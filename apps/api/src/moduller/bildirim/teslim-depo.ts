import type { Sql } from "../../cekirdek/db/baglanti";
import type { TeslimKanali, TeslimKaydi } from "./tipler";

/** Dış bildirim iletimi (0040): kime ne gideceğine DB işlevleri karar verir; bağlantı aktörsüzdür. */
export async function teslimAl(kanal: TeslimKanali, sinir: number, sql: Sql): Promise<TeslimKaydi[]> {
  const rows = await sql<{ bildirim_id: string; baslik: string; metin: string; hedef_yol: string | null; eposta: string | null; abonelikler: TeslimKaydi["abonelikler"] | null }[]>`
    SELECT * FROM bildirim.teslim_al(${kanal}, ${sinir})`;
  return rows.map((r) => ({ bildirimId: r.bildirim_id, baslik: r.baslik, metin: r.metin, hedefYol: r.hedef_yol, eposta: r.eposta, abonelikler: r.abonelikler ?? [] }));
}
export async function teslimBitir(bildirimId: string, kanal: TeslimKanali, tamam: boolean, sql: Sql): Promise<void> {
  await sql`SELECT bildirim.teslim_bitir(${bildirimId}::uuid, ${kanal}, ${tamam})`;
}
export async function abonelikOldu(id: string, sql: Sql): Promise<void> {
  await sql`SELECT bildirim.abonelik_oldu(${id}::uuid)`;
}
export async function teslimTemizle(sql: Sql): Promise<number> {
  const [r] = await sql<{ n: number }[]>`SELECT bildirim.teslim_temizle() AS n`;
  return r?.n ?? 0;
}
