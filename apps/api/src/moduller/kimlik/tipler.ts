import type { HesapProfili } from "@akademi/shared";
import type { Baglam } from "../../cekirdek/db/baglanti";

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
  /** Hesabın kendi ekranında gösterilen iletişim bilgisi. */
  profil(id: string): Promise<HesapProfili | null>;
}

export type SinirKapsami = "giris_hesap" | "giris_hesap_ip" | "giris_ip" | "kod_ip" | "yeniden_hesap" | "on_izleme_kullanici" | "davet_ip" | "kod_telefon" | "veli_ara" | "veli_numara" | "parola_ip" | "parola_hesap";

/** Doğrulama kodunun amacı: giriş ya da şifre yenileme (0031). Kodlar amaçlar arasında geçmez. */
export type KodAmaci = "giris" | "parola";

/** Doğrulama kodunun gideceği numara. `veli`: 13-17 öğrencinin kendi numarası yok, kod birincil velinin numarasına gider (karar 19). */
export interface KodHedefi {
  kanal: "kendi" | "veli";
  /** Yalnız sunucu içi: gönderici ve kota anahtarı. Hiçbir yanıta, günlüğe, denetime girmez. */
  telefon: string;
}

export type KodKanali = KodHedefi["kanal"];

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
  amac: KodAmaci;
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
  kodKanali?: KodKanali;
}

/** Yalnız özet saklar; düz belirteç/kod/bilet bu arayüze hiç girmez. Süre karşılaştırmaları DB saatiyle yapılır. */
export interface OturumDeposu {
  /** Önceki açık kodları geçersizler, yenisini yazar; bitiş zamanını döner. */
  kodOlustur(girdi: YeniKodGirdisi): Promise<Date>;
  /** Geçerli kodda deneme sayacını atomik artırır; geçersiz, süresi geçmiş veya tükenmişse null. */
  kodDenemesi(biletOzet: string, amac: KodAmaci, denemeSiniri: number): Promise<KodDenemesi | null>;
  /** Tek kullanım: ilk çağıran true alır. */
  kodTuket(kodId: string, baglam?: Baglam): Promise<boolean>;
  oturumOlustur(girdi: OturumGirdisi, baglam?: Baglam): Promise<{ id: string }>;
  sonGirisIsaretle(kullaniciId: string, baglam?: Baglam): Promise<void>;
  oturumCoz(belirtecOzet: string, yenidenDogrulamaSn: number): Promise<CozulmusOturum | null>;
  oturumIptal(oturumId: string, baglam?: Baglam): Promise<void>;
  /** Kullanıcının geçerli oturumları (en çok 50), son kullanım sırasıyla. */
  acikOturumlar(kullaniciId: string): Promise<{ id: string; istemci: "web" | "mobil"; cihaz: string | null; olusmaAt: string; sonKullanimAt: string }[]>;
  /** `haric` dışındaki bütün açık oturumları kapatır; kapatılan sayısını döner. */
  digerOturumlariIptal(kullaniciId: string, haric: string, baglam: Baglam): Promise<number>;
  yenidenDogrulamaIsaretle(oturumId: string, baglam?: Baglam): Promise<void>;
  kullaniciOzeti(kullaniciId: string, baglam?: Baglam): Promise<KullaniciOzeti | null>;
  parolaOzeti(kullaniciId: string): Promise<string | null>;
  /**
   * Yeni parolayı yazar (sürüm artar): yalnız etkin, silinmemiş hesap. `eskiOzet` verilirse yalnız kayıtlı özet hâlâ buysa (yarışta ikincisi yazamaz).
   * Yazıldıysa hesabın bekleyen kodları, yenileme bağlantıları ve `haricOturumId` dışındaki tüm oturumları kapanır.
   */
  parolaYaz(g: { kullaniciId: string; parolaOzeti: string; eskiOzet?: string; haricOturumId?: string }, tx: Baglam): Promise<boolean>;
  /**
   * Kodla şifre yenileme bu hesapta açık mı: etkin, parolası var ve iletişimi değiştiyse kişi o günden sonra kendi şifresiyle girmiş (0031).
   * Böylece e-postayı/telefonu değiştirebilen personel kodu kendine yönlendirip hesabı devralamaz.
   */
  parolaKoduAcikMi(kullaniciId: string, baglam?: Baglam): Promise<boolean>;
  /** Hesabın açık yenileme bağlantılarını kapatır, yenisini yazar. */
  parolaBaglantisiYaz(g: DavetGirdisi, tx: Baglam): Promise<void>;
  parolaBaglantisiOku(belirtecOzet: string): Promise<(DavetDurumu & { personelMi: boolean }) | null>;
  /** Tek kullanım: geçerli bağlantıda ilk çağıran true alır. */
  parolaBaglantisiTuket(belirtecOzet: string, tx: Baglam): Promise<boolean>;
  /**
   * Kodun gideceği numara (K-2). Önce hesabın kendi geçerli numarası. Yoksa YALNIZ 13-17 öğrenci için aktif birincil velinin
   * (silinmemiş, davet bekleyen/aktif, geçerli numaralı) numarası; ikinci veli asla. Hiçbiri yoksa null (çağıran aynı 401 verir).
   */
  kodHedefiCoz(kullaniciId: string, baglam?: Baglam): Promise<KodHedefi | null>;
  /**
   * Hesabın kayan pencerede yanlış kod sayısı (açık kodun denemeleri tam, kullanılmış kodun doğru denemesi hariç).
   * `kilitKalanSn`: sayı limite ulaştıysa kilidin çözülmesine kalan süre, değilse null.
   */
  kodHataDurumu(kullaniciId: string, amac: KodAmaci, limit: number, pencereSn: number): Promise<{ hata: number; kilitKalanSn: number | null }>;
  sinirArtir(kapsam: SinirKapsami, anahtarOzet: string, pencereSn: number): Promise<{ sayac: number; kalanSn: number }>;
  sinirSifirla(kapsam: SinirKapsami, anahtarOzet: string, baglam?: Baglam): Promise<void>;
  sinirAzalt(kapsam: SinirKapsami, anahtarOzet: string, baglam?: Baglam): Promise<void>;
}

export type HesapDurumu = KullaniciKaydi["durum"];

/** Yalnız personel rolü olan, silinmemiş hesap. Parola özeti bu tipe girmez; depodan yalnız var/yok bilgisi çıkar. */
export interface PersonelKaydi {
  id: string;
  ad: string;
  soyad: string;
  eposta: string | null;
  telefon: string | null;
  /** Yalnız geçerli personel rolleri; hesabın öğretmen/veli rolü buraya girmez. */
  roller: string[];
  durum: HesapDurumu;
  surum: number;
  parolaVar: boolean;
}

export interface YeniPersonelGirdisi {
  ad: string;
  soyad: string;
  eposta: string;
  telefon: string;
  roller: readonly string[];
  verenId: string;
}

export interface DavetGirdisi {
  kullaniciId: string;
  olusturanId: string;
  belirtecOzet: string;
  sureSn: number;
}

export interface DavetDurumu {
  kullaniciId: string;
  eposta: string | null;
  kullanildi: boolean;
  suresiDoldu: boolean;
  hesapDurumu: HesapDurumu;
  hesapSilindi: boolean;
}

/** Düz davet belirteci bu arayüze girmez. Yazma yöntemleri açık işlem ister: denetim ile aynı işlemde olsunlar diye. */
export interface PersonelDeposu {
  listele(baglam?: Baglam): Promise<PersonelKaydi[]>;
  /** Tüm personel yazımlarını sıraya sokar: son Süper yönetici denetimi yarışta delinmez. İşlem bitince kendiliğinden bırakılır. */
  yazmaKilidiAl(tx: Baglam): Promise<void>;
  /** İşlemin başında, kilit altında: istek kancadan geçtikten sonra aktör yetkisini yitirmiş olabilir. */
  aktorIzniVar(aktorId: string, izin: string, tx: Baglam): Promise<boolean>;
  /** Hesap satırını kilitler. Personel rolü olmayan, silinmiş ya da bilinmeyen hesap: null. */
  kilitleVeOku(id: string, tx: Baglam): Promise<PersonelKaydi | null>;
  /** Giriş yapabilen (aktif, parolalı, e-postalı, telefonlu, silinmemiş) Süper yönetici sayısı; verilen hesap hariç. */
  digerAktifSuperSayisi(haricId: string, tx: Baglam): Promise<number>;
  ekle(g: YeniPersonelGirdisi, tx: Baglam): Promise<string>;
  /** Önce ekler sonra kaldırır: hesap ara durumda rolsüz kalıp oturumu düşmez. Sürümü bir artırır. */
  rolleriDegistir(g: { kullaniciId: string; eklenecek: readonly string[]; kaldirilacak: readonly string[]; verenId: string }, tx: Baglam): Promise<void>;
  /** Sürümü bir artırır. Oturum iptali tetikleyiciyledir (0008). */
  durumYaz(id: string, durum: HesapDurumu, tx: Baglam): Promise<void>;
  /** E-posta ve/veya telefon yazar (sürüm artar). Çakışma 23505 olarak yükselir (pgHataCevir). */
  iletisimYaz(id: string, g: { eposta?: string; telefon?: string }, tx: Baglam): Promise<void>;
  /** Hesabın açık oturumlarını ve bekleyen doğrulama kodlarını kapatır (giriş kimliği değişti). */
  oturumVeKodlariKapat(id: string, tx: Baglam): Promise<void>;
  /** Hesabın açık davetlerini kapatır, yenisini yazar; bitişi döner. */
  davetYaz(g: DavetGirdisi, tx: Baglam): Promise<Date>;
  davetleriKapat(kullaniciId: string, tx: Baglam): Promise<void>;
  davetOku(belirtecOzet: string, baglam?: Baglam): Promise<DavetDurumu | null>;
  /** Hesap satırını kilitleyip durumunu döner; davet kabulü pasifleştirme ve yeni davetle bu kilitle sıralanır. */
  hesapKilitle(id: string, tx: Baglam): Promise<{ durum: HesapDurumu; silindi: boolean } | null>;
  /** Tek kullanım: geçerli davette ilk çağıran true alır. */
  davetTuket(belirtecOzet: string, tx: Baglam): Promise<boolean>;
  /** Parolayı yazar, hesabı etkinleştirir, sürümü artırır. */
  davetKabulEt(kullaniciId: string, parolaOzeti: string, tx: Baglam): Promise<void>;
}
