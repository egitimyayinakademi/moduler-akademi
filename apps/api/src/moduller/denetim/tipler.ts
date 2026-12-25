import type { Baglam } from "../../cekirdek/db/baglanti";

export interface DenetimGirdisi {
  aktorId?: string | null;
  aktorRol?: string | null;
  eylem: string;
  nesneTur?: string | null;
  nesneId?: string | null;
  once?: unknown;
  sonra?: unknown;
  gerekce?: string | null;
  ip?: string | null;
  cihaz?: string | null;
  istekId?: string | null;
}

export interface DenetimKaydi {
  id: string;
  zaman: Date;
  aktorId: string | null;
  eylem: string;
  nesneTur: string | null;
  nesneId: string | null;
  gerekce: string | null;
  istekId: string | null;
}

export interface DenetimSuzgeci {
  eylem?: string | undefined;
  nesneTur?: string | undefined;
  aktorId?: string | undefined;
  /** Dahil. */
  baslangic?: Date | undefined;
  /** Hariç. */
  bitis?: Date | undefined;
  /** İmleç: yalnız bu id'den küçükler (en yeniden eskiye). */
  onceId?: string | undefined;
  adet: number;
}

/** Depo içi satır. `ip`, `cihaz`, `gerekce` bilerek seçilmez; once/sonra servis izin listesinden geçmeden dışarı çıkmaz. */
export interface DenetimOkumaKaydi {
  id: string;
  zaman: Date;
  eylem: string;
  aktorAd: string | null;
  nesneTur: string | null;
  nesneId: string | null;
  once: unknown;
  sonra: unknown;
}

export interface DenetimAyrintiKaydi extends DenetimOkumaKaydi {
  gerekce: string | null;
}

/** Yalnız ekleme ve okuma; güncelleme/silme yöntemi bilerek yok. */
export interface DenetimDeposu {
  ekle(girdi: DenetimGirdisi, baglam?: Baglam): Promise<{ id: string }>;
  nesneyeGore(nesneTur: string, nesneId: string, baglam?: Baglam): Promise<DenetimKaydi[]>;
  listele(suzgec: DenetimSuzgeci, baglam?: Baglam): Promise<DenetimOkumaKaydi[]>;
  /** Tek kayıt ayrıntısı. Gerekçe yalnız buradan okunur (karar 04/13); ip ve cihaz yine seçilmez. */
  bul(id: string, baglam?: Baglam): Promise<DenetimAyrintiKaydi | null>;
}
