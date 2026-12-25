import type { DuyuruGonderIstegi, DuyuruGorunumu, DuyuruHedefi } from "@akademi/shared";
import type { AktorTx } from "../../cekirdek/db/aktor";

export interface DuyuruDeposu {
  aliciSayisi(hedef: DuyuruHedefi, kursId: string | null, tx: AktorTx): Promise<number>;
  gonder(g: DuyuruGonderIstegi, tx: AktorTx): Promise<string>;
  listele(limit: number, tx: AktorTx): Promise<DuyuruGorunumu[]>;
}
