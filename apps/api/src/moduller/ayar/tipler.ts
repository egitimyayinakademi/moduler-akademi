import type { Baglam } from "../../cekirdek/db/baglanti";

export interface AyarKaydi {
  anahtar: string;
  deger: unknown;
  birim: string;
  surum: number;
  guncelleyenId: string | null;
  guncellemeAt: Date;
}

export interface AyarGuncellemesi {
  anahtar: string;
  deger: unknown;
  guncelleyenId: string;
}

/** Satır ekleme/silme yok: anahtar kümesi migrasyonla gelir. */
export interface AyarDeposu {
  listele(baglam?: Baglam): Promise<AyarKaydi[]>;
  /** Açık işlem içinde tüm genel ayarları sabit sırayla kilitler. */
  kilitleVeListele(baglam: Baglam): Promise<AyarKaydi[]>;
  /** Sürümü bir artırır. Sürüm denetimi çağıranın kilit altındaki işidir. */
  guncelle(g: AyarGuncellemesi, baglam: Baglam): Promise<AyarKaydi>;
}
