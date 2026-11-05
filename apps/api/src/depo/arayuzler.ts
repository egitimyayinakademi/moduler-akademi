import type { HakSatirTuru } from "@akademi/shared";
import type { Baglam } from "../db/baglanti";

export interface HakSatiriKaydi {
  id: string;
  ogrenciPaketiId: string;
  tur: HakSatirTuru;
  /** İşaretli: (+) hak ekler, (-) düşürür (veritabanındaki sütunla aynı). */
  adet: number;
  neden: string | null;
  randevuId: string | null;
}

export interface HakSatiriGirdisi {
  ogrenciPaketiId: string;
  tur: HakSatirTuru;
  adet: number;
  tutarKurus?: number | null;
  neden?: string | null;
  randevuId?: string | null;
  odemeId?: string | null;
  iptalId?: string | null;
  gecerlilikBitis?: Date | null;
  olusturanId?: string | null;
  idemAnahtari?: string | null;
}

export interface HakHarcamaGirdisi {
  ogrenciPaketiId: string;
  randevuId: string;
  olusturanId?: string | null;
}

export interface HakHarcamaSonucu {
  satirId: string;
  kalanBakiye: number;
}

export interface HakDefteriDeposu {
  /** Paket bakiyesi (satırlardan). Paket yoksa BULUNAMADI. */
  bakiye(ogrenciPaketiId: string, baglam?: Baglam): Promise<number>;
  /** Ham satır ekleme (yalnız ekleme). Kural ihlali: BAKIYE_YETERSIZ / CAKISMA / DOGRULAMA_HATASI. */
  satirEkle(girdi: HakSatiriGirdisi, baglam?: Baglam): Promise<HakSatiriKaydi>;
  /** Paketi kilitleyip bakiyeyi denetler, 1 hak düşer; tek transaction. */
  hakHarca(girdi: HakHarcamaGirdisi, baglam?: Baglam): Promise<HakHarcamaSonucu>;
  /** Öğrencinin geçerli paketleri arasında bitişi en yakın ve bakiyesi olandan harcar. */
  ogrenciIcinHakHarca(
    girdi: { ogrenciId: string; randevuId: string; simdi?: Date; olusturanId?: string | null },
    baglam?: Baglam,
  ): Promise<HakHarcamaSonucu & { ogrenciPaketiId: string }>;
  satirlar(ogrenciPaketiId: string, baglam?: Baglam): Promise<HakSatiriKaydi[]>;
}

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

/** Yalnız ekleme ve okuma; güncelleme/silme yöntemi bilerek yok. */
export interface DenetimDeposu {
  ekle(girdi: DenetimGirdisi, baglam?: Baglam): Promise<{ id: string }>;
  nesneyeGore(nesneTur: string, nesneId: string, baglam?: Baglam): Promise<DenetimKaydi[]>;
}

export interface KullaniciKaydi {
  id: string;
  eposta: string | null;
  ad: string;
  soyad: string;
  durum: "davet_bekliyor" | "aktif" | "pasif" | "kilitli";
  parolaHash: string | null;
  roller: string[];
}

export interface KullaniciDeposu {
  /** E-posta NFC + küçük harfe normalize edilip `lower(eposta)` ile aranır. */
  epostaIleBul(eposta: string, baglam?: Baglam): Promise<KullaniciKaydi | null>;
}

export interface Depolar {
  hakDefteri: HakDefteriDeposu;
  denetim: DenetimDeposu;
  kullanici: KullaniciDeposu;
}
