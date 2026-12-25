import type { DersRaporuGun, DersRaporuOgretmen, FinansRaporu, FinansRaporuGun, FinansRaporuYontem, HakedisSatiri, OgretmenUcretiEkle } from "@akademi/shared";
import type { AktorTx } from "../../cekirdek/db/aktor";

/** Tüm sorgular aktörün işleminde koşar: RLS satır görünürlüğünü belirler (izin eksikse boş sonuç). Gün sınırı Europe/Istanbul. */
export interface RaporDeposu {
  bugun(tx: AktorTx): Promise<string>;
  dersGunleri(bas: string, bit: string, tx: AktorTx): Promise<DersRaporuGun[]>;
  dersOgretmenleri(bas: string, bit: string, tx: AktorTx): Promise<DersRaporuOgretmen[]>;
  minKatilimciIptali(bas: string, bit: string, tx: AktorTx): Promise<number>;
  tahsilatGunleri(bas: string, bit: string, tx: AktorTx): Promise<FinansRaporuGun[]>;
  tahsilatYontemleri(bas: string, bit: string, tx: AktorTx): Promise<FinansRaporuYontem[]>;
  bekleyenOdemeler(tx: AktorTx): Promise<FinansRaporu["bekleyen"]>;
  /** Tamamlanan derslerden öğretmen hakedişi (0037). Aralıkta dersi olan ya da etkin olan öğretmenler. */
  hakedis(bas: string, bit: string, tx: AktorTx): Promise<HakedisSatiri[]>;
  /** Öğretmen yoksa false. */
  ucretEkle(g: OgretmenUcretiEkle & { ekleyenId: string }, tx: AktorTx): Promise<boolean>;
}
