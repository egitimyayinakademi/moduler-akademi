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
  telefon: string | null;
  roller: string[];
}

export interface KullaniciDeposu {
  /** E-posta NFC + küçük harfe normalize edilip `lower(eposta)` ile aranır. */
  epostaIleBul(eposta: string, baglam?: Baglam): Promise<KullaniciKaydi | null>;
}

export type SinirKapsami = "giris_hesap" | "giris_hesap_ip" | "giris_ip" | "kod_ip" | "yeniden_hesap";

export interface KullaniciYetkisi {
  roller: string[];
  personelRoller: string[];
  turler: string[];
  izinler: string[];
}

export interface KullaniciOzeti extends KullaniciYetkisi {
  id: string;
  ad: string;
  soyad: string;
}

export interface CozulmusOturum extends KullaniciYetkisi {
  oturumId: string;
  kullaniciId: string;
  ad: string;
  soyad: string;
  yenidenDogrulamaGecerli: boolean;
}

export interface YeniKodGirdisi {
  kullaniciId: string;
  amac: "giris";
  biletOzet: string;
  kodOzet: string;
  sureSn: number;
}

export interface KodDenemesi {
  kodId: string;
  kullaniciId: string;
  kodOzet: string;
  denemeSayisi: number;
  eposta: string | null;
}

export interface OturumGirdisi {
  kullaniciId: string;
  belirtecOzet: string;
  istemci: "web" | "mobil";
  cihaz: string | null;
  ip: string;
  sureSn: number;
}

/** Yalnız özet saklar; düz belirteç/kod/bilet bu arayüze hiç girmez. Süre karşılaştırmaları DB saatiyle yapılır. */
export interface OturumDeposu {
  /** Önceki açık kodları geçersizler, yenisini yazar; bitiş zamanını döner. */
  kodOlustur(girdi: YeniKodGirdisi): Promise<Date>;
  /** Geçerli kodda deneme sayacını atomik artırır; geçersiz, süresi geçmiş veya tükenmişse null. */
  kodDenemesi(biletOzet: string, amac: "giris", denemeSiniri: number): Promise<KodDenemesi | null>;
  /** Tek kullanım: ilk çağıran true alır. */
  kodTuket(kodId: string, baglam?: Baglam): Promise<boolean>;
  oturumOlustur(girdi: OturumGirdisi, baglam?: Baglam): Promise<{ id: string }>;
  sonGirisIsaretle(kullaniciId: string, baglam?: Baglam): Promise<void>;
  oturumCoz(belirtecOzet: string, yenidenDogrulamaSn: number): Promise<CozulmusOturum | null>;
  oturumIptal(oturumId: string, baglam?: Baglam): Promise<void>;
  yenidenDogrulamaIsaretle(oturumId: string, baglam?: Baglam): Promise<void>;
  kullaniciOzeti(kullaniciId: string, baglam?: Baglam): Promise<KullaniciOzeti | null>;
  parolaOzeti(kullaniciId: string): Promise<string | null>;
  /**
   * Hesabın kayan pencerede yanlış kod sayısı (açık kodun denemeleri tam, kullanılmış kodun doğru denemesi hariç).
   * `kilitKalanSn`: sayı limite ulaştıysa kilidin çözülmesine kalan süre, değilse null.
   */
  kodHataDurumu(kullaniciId: string, amac: "giris", limit: number, pencereSn: number): Promise<{ hata: number; kilitKalanSn: number | null }>;
  sinirArtir(kapsam: SinirKapsami, anahtarOzet: string, pencereSn: number): Promise<{ sayac: number; kalanSn: number }>;
  sinirSifirla(kapsam: SinirKapsami, anahtarOzet: string, baglam?: Baglam): Promise<void>;
  sinirAzalt(kapsam: SinirKapsami, anahtarOzet: string, baglam?: Baglam): Promise<void>;
}

export interface Depolar {
  hakDefteri: HakDefteriDeposu;
  denetim: DenetimDeposu;
  kullanici: KullaniciDeposu;
  oturum: OturumDeposu;
}
