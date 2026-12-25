import type { AktorTx } from "../../cekirdek/db/aktor";
import type { BildirimDeposu, BildirimKaydi } from "./tipler";

interface Satir { id: string; olay: string; baslik: string; metin: string; hedef_yol: string | null; olusma_at: Date; okundu_at: Date | null }

/** Bildirim merkezi (0025). Her sorgu `alici_id` ile süzülür; RLS (aktör = alıcı) ikinci kilittir. Metin sunucuda üretilir, istemci yazmaz. */
export class PgBildirimDeposu implements BildirimDeposu {
  async aboneOl(g: { oturumId: string; adres: string; acikAnahtar: string; gizli: string }, tx: AktorTx): Promise<void> {
    await tx`SELECT bildirim.abone_ol(${g.oturumId}::uuid, ${g.adres}, ${g.acikAnahtar}, ${g.gizli})`;
  }

  async abonelikBirak(adres: string, tx: AktorTx): Promise<boolean> {
    const [r] = await tx<{ v: boolean }[]>`SELECT bildirim.abonelik_birak(${adres}) AS v`;
    return r!.v;
  }

  async epostaAcik(tx: AktorTx): Promise<boolean> {
    const [r] = await tx<{ v: boolean }[]>`SELECT bildirim.eposta_acik() AS v`;
    return r!.v;
  }

  async epostaYaz(acik: boolean, tx: AktorTx): Promise<void> {
    await tx`SELECT bildirim.eposta_yaz(${acik})`;
  }

  async listele(g: { aliciId: string; yalnizOkunmamis: boolean; limit: number; oncesi: string | null }, tx: AktorTx): Promise<BildirimKaydi[]> {
    const rows = await tx<Satir[]>`
      SELECT id, olay, baslik, metin, hedef_yol, olusma_at, okundu_at FROM bildirim.bildirim
       WHERE alici_id = ${g.aliciId}
         AND (${!g.yalnizOkunmamis}::boolean OR okundu_at IS NULL)
         AND (${g.oncesi}::timestamptz IS NULL OR olusma_at < ${g.oncesi}::timestamptz)
       ORDER BY olusma_at DESC, id DESC LIMIT ${g.limit}`;
    return rows.map((r) => ({ id: r.id, olay: r.olay, baslik: r.baslik, metin: r.metin, hedefYol: r.hedef_yol, olusmaAt: r.olusma_at, okunduAt: r.okundu_at }));
  }

  async okunmamisSayisi(aliciId: string, tx: AktorTx): Promise<number> {
    const [r] = await tx<{ n: number }[]>`SELECT count(*)::int AS n FROM bildirim.bildirim WHERE alici_id = ${aliciId} AND okundu_at IS NULL`;
    return r?.n ?? 0;
  }

  async okunduYap(id: string, aliciId: string, tx: AktorTx): Promise<boolean> {
    await tx`UPDATE bildirim.bildirim SET okundu_at = now() WHERE id = ${id} AND alici_id = ${aliciId} AND okundu_at IS NULL`;
    const [r] = await tx<{ n: number }[]>`SELECT count(*)::int AS n FROM bildirim.bildirim WHERE id = ${id} AND alici_id = ${aliciId}`;
    return (r?.n ?? 0) > 0;
  }

  async tumunuOkunduYap(aliciId: string, tx: AktorTx): Promise<number> {
    const rows = await tx<{ id: string }[]>`UPDATE bildirim.bildirim SET okundu_at = now() WHERE alici_id = ${aliciId} AND okundu_at IS NULL RETURNING id`;
    return rows.length;
  }
}
