import type { DersOdevi, OgrenciOdevi } from "@akademi/shared";
import type { AktorTx } from "../../cekirdek/db/aktor";

/** Tablolara doğrudan yetki yok: sahiplik ve durum kuralları DB işlevlerinde. */
export interface OdevDeposu {
  /** Yetkisiz ya da olmayan ders: null. */
  oku(oturumId: string, tx: AktorTx): Promise<DersOdevi | null>;
  /** true: yeni ödev, false: var olan değişti. */
  yaz(oturumId: string, metin: string, sonTarih: string | null, tx: AktorTx): Promise<boolean>;
  kaldir(oturumId: string, tx: AktorTx): Promise<boolean>;
  /** Yetkisiz öğrenci: boş liste. */
  ogrenciOdevleri(ogrenciId: string, limit: number, tx: AktorTx): Promise<OgrenciOdevi[]>;
  isaretle(oturumId: string, ogrenciId: string, yapildi: boolean, tx: AktorTx): Promise<void>;
}
