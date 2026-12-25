import type { Bekleyen } from "@akademi/shared";
import type { AktorTx } from "../../cekirdek/db/aktor";
import type { BeklemeDeposu } from "./tipler";

/** Bekleme listesi (0035). Tabloya yetki yok; doluluk, süre ve sahiplik DB işlevlerinde. */
export class PgBeklemeDeposu implements BeklemeDeposu {
  async gir(oturumId: string, ogrenciId: string, tx: AktorTx): Promise<void> {
    await tx`SELECT ders.bekleme_gir(${oturumId}::uuid, ${ogrenciId}::uuid)`;
  }

  async cik(oturumId: string, ogrenciId: string, tx: AktorTx): Promise<boolean> {
    const [r] = await tx<{ v: boolean }[]>`SELECT ders.bekleme_cik(${oturumId}::uuid, ${ogrenciId}::uuid) AS v`;
    return r!.v;
  }

  async bekleyenler(oturumId: string, tx: AktorTx): Promise<Bekleyen[]> {
    const rows = await tx<{ ogrenci_id: string; ad: string; olusma_at: Date; bildirildi_at: Date | null }[]>`SELECT ogrenci_id, ad, olusma_at, bildirildi_at FROM ders.bekleyenler(${oturumId})`;
    return rows.map((r) => ({ ogrenciId: r.ogrenci_id, ad: r.ad, eklenmeAt: r.olusma_at.toISOString(), bildirildiAt: r.bildirildi_at?.toISOString() ?? null }));
  }
}
