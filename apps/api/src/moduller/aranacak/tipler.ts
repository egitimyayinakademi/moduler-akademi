import type { AramaSonucu, Aranacak, PaketIstegi } from "@akademi/shared";
import type { AktorTx } from "../../cekirdek/db/aktor";

/** 0039 (kararlar/20). Tablolara doğrudan yetki yok: izin, sahiplik ve eşikler DB işlevlerinde. */
export interface AranacaklarDeposu {
  listele(tx: AktorTx): Promise<Aranacak[]>;
  /** false: öğrenci yok. */
  isaretle(ogrenciId: string, sonuc: AramaSonucu | null, tx: AktorTx): Promise<boolean>;
  istekler(tx: AktorTx): Promise<PaketIstegi[]>;
  /** Açık isteğin zamanı; yoksa ya da yetki yoksa null. */
  istekAcik(ogrenciId: string, tx: AktorTx): Promise<string | null>;
  /** true: yeni istek; false: zaten açık istek var. */
  istekGonder(ogrenciId: string, tx: AktorTx): Promise<boolean>;
  istekKapat(ogrenciId: string, tx: AktorTx): Promise<boolean>;
}
