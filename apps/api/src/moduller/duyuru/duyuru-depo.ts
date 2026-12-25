import type { DuyuruGonderIstegi, DuyuruGorunumu, DuyuruHedefi } from "@akademi/shared";
import type { AktorTx } from "../../cekirdek/db/aktor";
import type { DuyuruDeposu } from "./tipler";

/** Duyuru (0036). Gönderim ve alıcı hesabı DEFINER işlevde; geçmiş RLS ile yalnız `bildirim.goruntule` sahibine. */
export class PgDuyuruDeposu implements DuyuruDeposu {
  async aliciSayisi(hedef: DuyuruHedefi, kursId: string | null, tx: AktorTx): Promise<number> {
    const [r] = await tx<{ n: number | null }[]>`SELECT bildirim.duyuru_alici_sayisi(${hedef}, ${kursId}::uuid) AS n`;
    return r!.n ?? 0;
  }

  async gonder(g: DuyuruGonderIstegi, tx: AktorTx): Promise<string> {
    const [r] = await tx<{ id: string }[]>`SELECT bildirim.duyuru_gonder(${g.baslik}, ${g.metin}, ${g.hedef}, ${g.kursId}::uuid) AS id`;
    return r!.id;
  }

  async listele(limit: number, tx: AktorTx): Promise<DuyuruGorunumu[]> {
    const rows = await tx<{ id: string; baslik: string; metin: string; hedef: DuyuruHedefi; kurs_ad: string | null; alici_sayisi: number; gonderen_ad: string; olusma_at: Date }[]>`
      SELECT d.id, d.baslik, d.metin, d.hedef, k.ad AS kurs_ad, d.alici_sayisi, btrim(u.ad || ' ' || u.soyad) AS gonderen_ad, d.olusma_at
        FROM bildirim.duyuru d JOIN kimlik.kullanici u ON u.id = d.gonderen_id LEFT JOIN ders.kurs k ON k.id = d.kurs_id
       ORDER BY d.olusma_at DESC, d.id LIMIT ${limit}`;
    return rows.map((r) => ({ id: r.id, baslik: r.baslik, metin: r.metin, hedef: r.hedef, kursAd: r.kurs_ad, aliciSayisi: r.alici_sayisi, gonderenAd: r.gonderen_ad, olusmaAt: r.olusma_at.toISOString() }));
  }
}
