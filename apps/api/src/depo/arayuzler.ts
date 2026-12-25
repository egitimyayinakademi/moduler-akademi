import type { AramaSonucu, Aranacak, BankaBilgisi, Bekleyen, CocukOdemesi, CocukOzeti, DersRaporuGun, DersOdevi, DersRaporuOgretmen, DuyuruGonderIstegi, DuyuruGorunumu, DuyuruHedefi, EtkilenenOgrenci, FinansRaporu, FinansRaporuGun, FinansRaporuYontem, HakedisSatiri, HakKirilimi, HakSatirTuru, HesapProfili, IsKalemi, IsKalemiTuru, KayitIzniKisisi, OgrenciOdevi, OgrenciSuzgeci, OgretmenDersKaydi, PaketIstegi, OgretmenUcretiEkle, YasalMetin, YasalMetinTuru, YasSinifi, YoklamaDurumu } from "@akademi/shared";
import type { AktorTx } from "../db/aktor";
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
  /** Ham satır ekleme (yalnız ekleme). Kural ihlali: HAK_YOK / CAKISMA / DOGRULAMA_HATASI. */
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

export interface IceAktarimGirdisi {
  tur: "ogrenci" | "ogrenci_paket";
  asama: "on_izleme" | "uygulandi";
  dosyaOzet: string;
  dosyaBayt: number;
  toplam: number;
  gecerli: number;
  hatali: number;
  olusturanId: string;
}

export interface IceAktarimGecmisKaydi {
  id: string;
  asama: "uygulandi" | "iptal";
  toplam: number;
  olusmaAt: Date;
  iptalEdildi: boolean;
}

export interface IceAktarimDeposu {
  ekle(g: IceAktarimGirdisi, baglam?: Baglam): Promise<{ id: string }>;
  /** Aktif ve branşı olan paket tanımları (kod küçük harf anahtar). Satılamayan tanım aktarılamaz. */
  paketTanimlari(baglam?: Baglam): Promise<Array<{ id: string; kod: string; dersSayisi: number }>>;
  nesneEkle(kayitId: string, ogrenciId: string, baglam?: Baglam): Promise<void>;
  /** DEFINER: paket + 'acilis' hak (0025). */
  paketAc(g: { kayitId: string; ogrenciId: string; tanimId: string; kalan: number; bitis: string }, baglam?: Baglam): Promise<string>;
  /** DEFINER: toplu iptal; iptal kaydının kimliği ve etkilenen öğrenci sayısı. */
  iptalEt(kayitId: string, baglam?: Baglam): Promise<{ id: string; ogrenciSayisi: number }>;
  gecmis(baglam?: Baglam): Promise<IceAktarimGecmisKaydi[]>;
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

export interface BransKaydi {
  id: string;
  ad: string;
  aktif: boolean;
  surum: number;
}

export interface KursGirdisi {
  ad: string;
  varsayilanTur: "bireysel" | "grup";
  varsayilanSureDk: number;
  varsayilanMin: number;
  varsayilanMax: number;
}

export interface KursKaydi extends KursGirdisi {
  id: string;
  bransId: string;
  aktif: boolean;
  surum: number;
}

export interface KursSuzgeci {
  bransId?: string | undefined;
  aktif?: boolean | undefined;
}

/** Faz 1 deposu: her yöntem zorunlu `AktorTx` alır (L-3). */
export interface KursDeposu {
  branslar(tx: AktorTx): Promise<BransKaydi[]>;
  bransKilitle(id: string, tx: AktorTx): Promise<BransKaydi | null>;
  bransEkle(ad: string, tx: AktorTx): Promise<BransKaydi>;
  bransGuncelle(id: string, ad: string, tx: AktorTx): Promise<BransKaydi>;
  bransPasiflestir(id: string, tx: AktorTx): Promise<BransKaydi>;
  bransAktifKursSayisi(id: string, tx: AktorTx): Promise<number>;
  /** Verilenlerden aktif olanları paylaşımlı kilitler; dönen kimlikler. */
  aktifBranslariKilitle(ids: readonly string[], tx: AktorTx): Promise<string[]>;
  kurslar(s: KursSuzgeci, tx: AktorTx): Promise<KursKaydi[]>;
  kursKilitle(id: string, tx: AktorTx): Promise<KursKaydi | null>;
  kursEkle(bransId: string, g: KursGirdisi, tx: AktorTx): Promise<KursKaydi>;
  kursGuncelle(id: string, g: KursGirdisi, tx: AktorTx): Promise<KursKaydi>;
  kursPasiflestir(id: string, tx: AktorTx): Promise<KursKaydi>;
}

export interface OgretmenKaydi {
  /** Profil kimliği: ders_oturumu.ogretmen_id bunu tutar. */
  id: string;
  kullaniciId: string;
  ad: string;
  soyad: string;
  durum: "aktif" | "pasif";
  hesapDurumu: HesapDurumu;
  surum: number;
  baglantiVar: boolean;
  branslar: { id: string; ad: string }[];
}

export interface OgretmenAyrintiKaydi extends OgretmenKaydi {
  eposta: string | null;
  telefon: string | null;
  sabitLink: string | null;
}

export interface OgretmenHedefi extends OgretmenAyrintiKaydi {
  /** Kilit altında okunmuş, öğretmen dışı geçerli personel rolleri (L-11). */
  personelRoller: string[];
}

export interface OgretmenSuzgeci {
  bransId?: string | undefined;
  aktif?: boolean | undefined;
}

export interface YeniOgretmenGirdisi {
  ad: string;
  soyad: string;
  eposta: string;
  telefon: string;
  verenId: string;
}

/** Faz 1 deposu: her yöntem zorunlu `AktorTx` alır (L-3). */
export interface OgretmenDeposu {
  listele(s: OgretmenSuzgeci, tx: AktorTx): Promise<OgretmenKaydi[]>;
  ayrinti(id: string, tx: AktorTx): Promise<OgretmenAyrintiKaydi | null>;
  /** Hesap ve profil satırını kilitler. Silinmiş ya da bilinmeyen: null. */
  kilitleVeOku(id: string, tx: AktorTx): Promise<OgretmenHedefi | null>;
  /** Davet bekleyen hesap + öğretmen rolü; hesap kimliği döner. */
  hesapAc(g: YeniOgretmenGirdisi, tx: AktorTx): Promise<string>;
  rolEkle(kullaniciId: string, verenId: string, tx: AktorTx): Promise<void>;
  rolBitir(kullaniciId: string, tx: AktorTx): Promise<void>;
  profilVarMi(kullaniciId: string, tx: AktorTx): Promise<boolean>;
  profilEkle(kullaniciId: string, sabitLink: string | null, tx: AktorTx): Promise<string>;
  profilPasiflestir(id: string, tx: AktorTx): Promise<void>;
  sabitLinkYaz(id: string, sabitLink: string | null, tx: AktorTx): Promise<void>;
  branslariDegistir(g: { ogretmenId: string; eklenecek: readonly string[]; kaldirilacak: readonly string[]; verenId: string }, tx: AktorTx): Promise<void>;
  /** Yalnız verilen alanları yazar. Sürüm ayrı artar. */
  hesapGuncelle(g: { kullaniciId: string; ad?: string | undefined; soyad?: string | undefined; eposta?: string | undefined; telefon?: string | undefined }, tx: AktorTx): Promise<void>;
  surumArtir(kullaniciId: string, tx: AktorTx): Promise<void>;
  /** B-43: açık oturumları ve kullanılmamış kodları kapatır. */
  oturumVeKodlariKapat(kullaniciId: string, tx: AktorTx): Promise<void>;
}

/** Ders oturumu satırı (liste görünümü). Bağlantı değeri yok: yalnız çözülmüş bağlantı var mı. */
export interface OturumKaydi {
  id: string;
  kursId: string;
  kursAd: string;
  bransId: string;
  /** Profil kimliği. */
  ogretmenId: string;
  ogretmenAd: string;
  seriId: string | null;
  seriSira: number | null;
  seridenAyrildi: boolean;
  /** ISO 8601, UTC. */
  baslangicAt: string;
  bitisAt: string;
  sureDk: number;
  tur: "bireysel" | "grup";
  min: number;
  max: number;
  rezervasyonKapanisAt: string;
  durum: "taslak" | "yayinda" | "tamamlandi" | "iptal";
  planDegistiAt: string | null;
  linkModu: "ogretmen_sabit" | "derse_ozel";
  baglantiVar: boolean;
  surum: number;
  /** Yer tutan randevu sayısı (onay bekliyor, onaylandı, tamamlandı, katılmadı). */
  randevuSayisi: number;
}

/** Ayrıntı: bağlantı değerleri burada, yalnız servis çözer ve yetkiye göre verir. Günlüğe ve denetime yazılmaz. */
export interface OturumAyrintiKaydi extends OturumKaydi {
  ozelLink: string | null;
  sabitLink: string | null;
  iptalKaynak: string | null;
  iptalGerekce: string | null;
  yayinlanmaAt: string | null;
}

export interface OturumListeSuzgeci {
  /** ISO 8601 an; [bas, bit) içinde başlayan dersler. */
  bas: string;
  bit: string;
  ogretmenId?: string | undefined;
  kursId?: string | undefined;
  durum?: OturumKaydi["durum"] | undefined;
}

export interface DersOturumuGirdisi {
  kursId: string;
  ogretmenId: string;
  seriId?: string | null;
  seriSira?: number | null;
  baslangicAt: string;
  sureDk: number;
  tur: "bireysel" | "grup";
  min: number;
  max: number;
  rezervasyonKapanisAt: string;
  durum: "taslak" | "yayinda";
  linkModu: "ogretmen_sabit" | "derse_ozel";
  ozelLink: string | null;
  olusturanId: string;
}

/** Güncellemede yalnız verilen alanlar yazılır; sürüm her zaman bir artar. */
export interface OturumDegisikligi {
  baslangicAt?: string;
  ogretmenId?: string;
  min?: number;
  max?: number;
  rezervasyonKapanisAt?: string;
  linkModu?: "ogretmen_sabit" | "derse_ozel";
  ozelLink?: string | null;
  /** true: plan_degisti_at = şimdi (yayındaki dersin saati/öğretmeni değişti). */
  planDegisti?: boolean;
  /** true: seri bağı köken izi olarak kalır, seriden_ayrildi_at = şimdi. */
  seridenAyril?: boolean;
}

export interface OturumCakismasi {
  /** Girdideki sıra (0 tabanlı). */
  indeks: number;
  dersAd: string;
  baslangicAt: string;
  bitisAt: string;
}

export interface SeriTarihiKaydi {
  sira: number;
  baslangicAt: string;
  bitisAt: string;
}

export interface OturumOgretmeni {
  id: string;
  durum: "aktif" | "pasif";
  sabitLink: string | null;
}

/** Faz 1 deposu: her yöntem zorunlu `AktorTx` alır (L-3). Tüm "bugün/hafta" aralıkları [00:00 TR, ertesi 00:00 TR) ile kurulur, `::date` ile değil (02/10). */
export interface DersOturumuDeposu {
  /** Süre karşılaştırmaları için `clock_timestamp()`. */
  simdi(tx: AktorTx): Promise<Date>;
  /** Yerel günler (YYYY-MM-DD, bit hariç) -> mutlak anlar, Europe/Istanbul. */
  yerelAralik(basGun: string, bitGun: string, tx: AktorTx): Promise<{ bas: string; bit: string }>;
  listele(s: OturumListeSuzgeci, limit: number, tx: AktorTx): Promise<OturumKaydi[]>;
  ayrinti(id: string, tx: AktorTx): Promise<OturumAyrintiKaydi | null>;
  /** Satırı FOR NO KEY UPDATE kilitler. */
  kilitleVeOku(id: string, tx: AktorTx): Promise<OturumAyrintiKaydi | null>;
  /** Kursu paylaşımlı kilitler: pasifleştirmeyle sıralanır, aynı kursa ders açanlar birbirini beklemez. */
  kursPaylasimliOku(id: string, tx: AktorTx): Promise<KursKaydi | null>;
  /** Öğretmen profilini FOR NO KEY UPDATE kilitler: aynı öğretmene yazanlar ve pasifleştirme sıraya girer, EXCLUDE kilitlenmesi doğmaz (02/6). */
  ogretmenKilitle(id: string, tx: AktorTx): Promise<OturumOgretmeni | null>;
  ogretmenOku(id: string, tx: AktorTx): Promise<OturumOgretmeni | null>;
  /** Öğretmenin görünen adı (önizleme "önce/sonra"). */
  ogretmenAdi(id: string, tx: AktorTx): Promise<string | null>;
  /** Öğretmenin kursun branşında aktif yetkinliği var mı (G-04; tetikleyici ikinci kilit). */
  yetkinMi(ogretmenId: string, kursId: string, tx: AktorTx): Promise<boolean>;
  /** Aynı öğretmenin iptal edilmemiş (taslak dahil) dersleriyle kesişen aralıklar; EXCLUDE ile aynı `[)` ve WHERE. */
  cakismalar(ogretmenId: string, araliklar: readonly { bas: string; bit: string }[], haricOturumId: string | null, tx: AktorTx): Promise<OturumCakismasi[]>;
  /** Haftalık tarihleri veritabanında hesaplar (duvar saati + Europe/Istanbul). */
  seriTarihleri(g: { ilkGun: string; yerelSaat: string; haftaSayisi: number; sureDk: number }, tx: AktorTx): Promise<SeriTarihiKaydi[]>;
  seriEkle(g: { kursId: string; ogretmenId: string; haftaSayisi: number; yerelSaat: string; sureDk: number; olusturanId: string }, tx: AktorTx): Promise<string>;
  ekle(g: DersOturumuGirdisi, tx: AktorTx): Promise<OturumAyrintiKaydi>;
  guncelle(id: string, d: OturumDegisikligi, tx: AktorTx): Promise<OturumAyrintiKaydi>;
  yayinla(id: string, tx: AktorTx): Promise<OturumAyrintiKaydi>;
  iptalEt(id: string, kaynak: string, gerekce: string, tx: AktorTx): Promise<OturumAyrintiKaydi>;
  /** Yer tutan randevu sayısı (P7: gerçek sayım). Servis bu değerle max indirimini, saat/öğretmen değişimini ve yayından almayı sınırlar. */
  randevuSayisi(oturumId: string, tx: AktorTx): Promise<number>;
  /** Yayında -> taslak (G-07). Çağıran kilidi, durumu ve randevu sıfırlığını denetlemiştir. */
  yayindanAl(id: string, tx: AktorTx): Promise<OturumAyrintiKaydi>;
  /** G-11 önizleme (yan etkisiz): iptalde telafiye alınacak (onay_bekliyor, onaylandi) randevu ve farklı öğrenci sayısı. */
  iptalOnizleme(oturumId: string, tx: AktorTx): Promise<{ randevu: number; ogrenci: number }>;
  /** G-02: öğretmenin başlangıcı şimdiden sonra olan taslak/yayında dersleri (en yakın `limit` satır) ve toplam sayı. */
  ogretmenGelecekDersleri(ogretmenId: string, limit: number, tx: AktorTx): Promise<{ toplam: number; dersler: { id: string; baslangicAt: string; kursAd: string }[] }>;
  /** P4-B1: bağlantısı yalnız öğretmenin sabit odasına dayanan (link_modu='ogretmen_sabit') yayındaki gelecek dersler. */
  ogretmenSabitOdayaBagliDersler(ogretmenId: string, limit: number, tx: AktorTx): Promise<{ toplam: number; dersler: { id: string; baslangicAt: string; kursAd: string }[] }>;
}

/** Öğrenci profili (randevu kuralları için): yaş sınıfı Europe/Istanbul gününe göre veritabanında hesaplanır. */
export interface RandevuOgrencisi {
  id: string;
  kullaniciId: string | null;
  hesapDurumu: "aktif" | "pasif" | "girissiz" | "arsiv";
  yasSinifi: "yas_13_alti" | "yas_13_17" | "yas_18_ustu";
}

/** Kilitli randevu satırı + dersinin kuralları için gereken alanlar. */
export interface RandevuKaydi {
  id: string;
  oturumId: string;
  ogrenciId: string;
  durum: "onay_bekliyor" | "onaylandi" | "iptal" | "tamamlandi" | "katilmadi" | "telafi_bekliyor";
  iptalSonuAt: string;
  baslangicAt: string;
  tur: "bireysel" | "grup";
  bransId: string;
}

export interface RandevuOzetKaydi {
  id: string; oturumId: string; kursAd: string; ogretmenAd: string; baslangicAt: string; bitisAt: string; sureDk: number; tur: "bireysel" | "grup";
  durum: RandevuKaydi["durum"]; katilim: string | null; iptalSonuAt: string; iptalEdilebilir: boolean; olusmaAt: string;
  telafi: { durum: "bekliyor" | "kullanildi" | "suresi_doldu"; bitisAt: string } | null;
  planItirazEdilebilir: boolean;
  /** Bağlantının açılacağı an (dersten 30 dk önce); bağlantı verilemez randevuda null. */
  baglantiAcilisAt: string | null;
  /** Ders kaydı (0033): izlenebiliyorsa son izleme anı; "bu ders kaydedilebilir" uyarısı. Yalnız öğrencinin kendisi ve velisi için dolu. */
  kayitBitisAt: string | null; kayitAlinabilir: boolean;
  /** Yaklaşan grup dersinde asgari sayıya eksik kişi; eksik yoksa null. */
  eksikKisi: number | null;
  /** Açık yer tutma (ödeme beklenirken): bitiş hesaplanır, ödeme kontrol altındaysa donuk. */
  yerTutma: { bitisAt: string; donuk: boolean; odemeId: string } | null;
  /** Yalnız personel listesinde dolu. */
  ogrenciId: string; ogrenciAd: string; yasSinifi: RandevuOgrencisi["yasSinifi"];
}

export interface DersBulKaydi {
  haftalik: boolean;
  oturumId: string; kursId: string; kursAd: string; ogretmenAd: string; baslangicAt: string; bitisAt: string; sureDk: number; tur: "bireysel" | "grup";
  min: number; max: number; kalanYer: number; rezervasyonKapanisAt: string; benimRandevum: boolean; cakisiyor: boolean; beklemede: boolean;
  hakBitisAt: string | null; hakTelafi: boolean; iptalSonuAt: string;
}

export interface SecilenHak {
  ogrenciPaketiId: string;
  bitisAt: string;
  telafi: boolean;
}

export interface PlanRandevusu { id: string; ogrenciId: string; ogrenciAd: string; yasSinifi: YasSinifi; cakisiyor: boolean }

export interface RandevuDeposu {
  /** Öğrencinin kendi profili (kullanıcı kimliğiyle), FOR NO KEY UPDATE: öğrenci başına randevu yazmaları serileşir (02/6, 1. adım). */
  ogrenciKilitleKendi(kullaniciId: string, tx: AktorTx): Promise<RandevuOgrencisi | null>;
  ogrenciKilitle(ogrenciId: string, tx: AktorTx): Promise<RandevuOgrencisi | null>;
  ogrenciOkuKendi(kullaniciId: string, tx: AktorTx): Promise<RandevuOgrencisi | null>;
  /** Kilitsiz, kimlikle. Sahiplik çağıranda (veli ekranı). */
  ogrenciOku(ogrenciId: string, tx: AktorTx): Promise<RandevuOgrencisi | null>;
  /** Öğrencinin bu derste yer tutan randevusu var mı. */
  yerTutanVarMi(ogrenciId: string, oturumId: string, tx: AktorTx): Promise<boolean>;
  /** Öğrencinin yer tutan randevularıyla kesişen ilk ders (ad ve saat; yalnız o öğrencinin kendi dersi). */
  ogrenciCakismasi(ogrenciId: string, bas: string, bit: string, tx: AktorTx): Promise<{ dersAd: string; baslangicAt: string; bitisAt: string } | null>;
  yerTutanSayisi(oturumId: string, tx: AktorTx): Promise<number>;
  /**
   * Hak seçimi (karar 04/23, L-15): öğrencinin aktif paketleri `id` sırasıyla FOR UPDATE kilitlenir (02/6, 4. adım); branş ve tür uyar, ders başlangıcı
   * paket bitişinden önce, bakiye >= 1; bitişi en yakın, eşitlikte `id`. Yoksa null.
   */
  /** Bu derse uyan, bakiyesi olan paketler (kilitsiz, yalnız önizleme). */
  kullanilabilirHaklar(g: { ogrenciId: string; oturumId: string }, tx: AktorTx): Promise<{ bitisAt: string; kalan: number }[]>;
  hakSec(g: { ogrenciId: string; tur: "bireysel" | "grup"; bransId: string; dersBaslangicAt: string }, tx: AktorTx): Promise<SecilenHak | null>;
  /** Randevu satırı (onaylandı). `iptalSonuAt = baslangic - saat`. Kontenjan ve çakışma tetikleyici/EXCLUDE ile. */
  ekle(g: { oturumId: string; ogrenciId: string; dersBaslangicAt: string; iptalSaat: number; olusturanId: string }, tx: AktorTx): Promise<string>;
  /** Randevuyu (profil kilidinden sonra) FOR NO KEY UPDATE kilitler; `ogrenciId` verilirse yalnız o öğrencinin randevusu. */
  kilitleVeOku(id: string, ogrenciId: string | null, tx: AktorTx): Promise<RandevuKaydi | null>;
  /** Aktör bu öğrencinin kendisi ya da bağı açık velisi mi (karar 04/21: istisna kendi kaydına ya da velisi olduğu öğrenciye verilemez). */
  ogrenciyleIliskili(aktorId: string, ogrenciId: string, tx: AktorTx): Promise<boolean>;
  /** Kilitsiz: yalnız öğrenci kimliğini bulmak için (personel akışı, profil kilidi önce). */
  ogrenciKimligi(id: string, tx: AktorTx): Promise<string | null>;
  durumDegistir(id: string, durum: RandevuKaydi["durum"], tx: AktorTx): Promise<void>;
  iptalOlayiEkle(g: { randevuId: string; oturumId: string; olusturanId: string; kaynak: string; gerekce: string | null }, tx: AktorTx): Promise<string>;
  /** Randevuda harcanmış (net -1) hakkın paketi; harcanmamışsa ya da zaten dönmüşse null. */
  harcananPaket(randevuId: string, tx: AktorTx): Promise<string | null>;
  /** Telafi paketi (0 TL, tek hak, `kaynak_randevu_id`): bitiş şimdi + `gunSayisi`. */
  telafiPaketiEkle(g: { ogrenciId: string; tur: "bireysel" | "grup"; bransId: string; randevuId: string; gunSayisi: number }, tx: AktorTx): Promise<{ id: string; bitisAt: Date }>;
  /** Dersin yer tutan randevuları `id` sırasıyla FOR NO KEY UPDATE kilitli (02/6: oturum -> randevular). Yalnız onaylı/onay bekleyen. */
  oturumRandevulariniKilitle(oturumId: string, tx: AktorTx): Promise<{ id: string; ogrenciId: string }[]>;
  /**
   * G-07: dersin yer tutan (onay_bekliyor, onaylandi) randevuları, öğrenci adı + yaş sınıfı ve `cakisiyor`: öğrencinin başka bir dersteki yer tutan randevusu
   * verilen yeni aralıkla kesişiyor. Kilitsiz okuma; yazan akış oturum ve randevuları kilitledikten sonra çağırır.
   */
  planRandevulari(oturumId: string, yeniBas: string, yeniBit: string, tx: AktorTx): Promise<PlanRandevusu[]>;
  /** G-07: yer tutan randevuların `iptal_sonu_at` değerini ders saati kadar kaydırır (öğrencinin gördüğü süre korunur). Telafiye alınanlar zaten yer tutmaz. */
  iptalSonlariniKaydir(oturumId: string, eskiBas: string, yeniBas: string, tx: AktorTx): Promise<void>;
  /** Plan itirazı koşulları için dersin (kilitsiz) okunan alanları. */
  planBilgisi(randevuId: string, tx: AktorTx): Promise<{ oturumDurumu: string; baslangicAt: string; planDegistiAt: string | null; randevuOlusmaAt: string; baglantiAlindi: boolean } | null>;
  /** Randevunun ders bağlantısı ve kapısı (G-16). `ogrenciId` randevunun sahibi değilse null (varlık sızmaz). */
  baglantiBilgisi(randevuId: string, ogrenciId: string, tx: AktorTx): Promise<{ durum: string; oturumDurumu: string; baslangicAt: string; bitisAt: string; baglanti: string | null } | null>;
  /** Bağlantı alındı izi (L-32): DEFINER `ders.baglanti_alindi`. false: kapı bu arada kapandı. */
  baglantiAlindi(randevuId: string, tx: AktorTx): Promise<boolean>;
  oku(id: string, tx: AktorTx): Promise<RandevuOzetKaydi | null>;
  ogrenciListesi(ogrenciId: string, kapsam: "yaklasan" | "gecmis", limit: number, tx: AktorTx): Promise<RandevuOzetKaydi[]>;
  oturumListesi(oturumId: string, limit: number, tx: AktorTx): Promise<RandevuOzetKaydi[]>;
  /** `seriden`: yalnız bu dersin kendisi ve aynı serinin sonraki tarihleri. */
  dersBul(g: { ogrenciId: string; bas: string; bit: string; kursId?: string | undefined; seriden?: string | undefined; iptalSaat: number }, limit: number, tx: AktorTx): Promise<DersBulKaydi[]>;
  /** Yer tutma (Faz 2 dilim 3): ders türü + branşla eşleşen, kapasitesi olan en eski açık ödeme; yoksa null. */
  yerTutmaOdemesi(g: { ogrenciId: string; tur: "bireysel" | "grup"; bransId: string }, tx: AktorTx): Promise<string | null>;
  acikYerTutmaSayisi(ogrenciId: string, tx: AktorTx): Promise<number>;
  /** Randevu (onay_bekliyor, hak harcanmaz) + yer tutma kaydı, tek işlemde. */
  yerTutmaEkle(g: { oturumId: string; ogrenciId: string; odemeId: string; dersBaslangicAt: string; iptalSaat: number; olusturanId: string }, tx: AktorTx): Promise<string>;
  yerTutmaAcikMi(randevuId: string, tx: AktorTx): Promise<boolean>;
  /** acik -> iptal (uygulama rolünün yapabildiği tek geçiş). */
  yerTutmaIptalEt(randevuId: string, tx: AktorTx): Promise<void>;
  /** Süpürücü (DEFINER işlev): süresi dolmuş ve ödemesi kontrol altında olmayanları kapatır; sayı döner. */
  yerTutmaSureleriniKapat(tx: AktorTx): Promise<number>;
}

/** Öğretmen ders satırı (G-17): yalnız öğretmene gösterilecek alanlar; bağlantı, ödeme, iletişim yok. */
export interface OgretmenDersSatiri {
  id: string; ogretmenId: string; kursId: string; bransId: string; kursAd: string; baslangicAt: string; bitisAt: string; sureDk: number; tur: "bireysel" | "grup";
  durum: "taslak" | "yayinda" | "tamamlandi" | "iptal"; iptalKaynak: string | null; kayitSayisi: number; yoklamaEksik: number;
}

/** Öğretmenin kendi dersi: okuma + yoklama/tamamlama yazmaları. Zorunlu `AktorTx` (L-3). Kilit sırası oturum -> randevular (id) (L-8). */
export interface OgretmenDersDeposu {
  /** Kullanıcının öğretmen profili (silinmemiş) ya da null. */
  ogretmenKimligi(kullaniciId: string, tx: AktorTx, yalnizAktif?: boolean): Promise<string | null>;
  /** Dersin yer tutan/tamamlanmış randevularındaki öğrenci profil kimlikleri (yönetim "kendi kaydı" kontrolü, N2). */
  oturumOgrenciIdleri(oturumId: string, tx: AktorTx): Promise<string[]>;
  /** Europe/Istanbul bugün (YYYY-MM-DD). */
  bugun(tx: AktorTx): Promise<string>;
  program(g: { ogretmenId: string; bas: string; bit: string }, limit: number, tx: AktorTx): Promise<OgretmenDersSatiri[]>;
  /** Kilitsiz okuma; sahiplik kararı serviste. */
  oku(id: string, tx: AktorTx): Promise<OgretmenDersSatiri | null>;
  /** Yer tutan randevular: ad + yaş sınıfı + güncel yoklama. */
  kayitlar(oturumId: string, tx: AktorTx): Promise<OgretmenDersKaydi[]>;
  /** Aktif (onay_bekliyor, onaylandi) randevuları `id` sırasıyla FOR NO KEY UPDATE kilitler; `ogrenciAd` yalnız KATILIM_EKSIK adları için. */
  aktifRandevulariKilitle(oturumId: string, tx: AktorTx): Promise<{ id: string; ogrenciAd: string }[]>;
  /** Yalnız ekleme (`ders.yoklama`); sürümü tetikleyici atar (ilk kayıt 1). Hak defteri YAZMAZ. */
  yoklamaEkle(g: { randevuId: string; durum: YoklamaDurumu; girenId: string }, tx: AktorTx): Promise<void>;
  /**
   * G-21: dersin yoklama ile ilgili tüm randevuları (onay_bekliyor, onaylandi, tamamlandi, katilmadi) `id` sırasıyla FOR NO KEY UPDATE kilitli;
   * `yoklama`: güncel (en büyük sürüm) yoklama durumu ya da null.
   */
  yoklamaRandevulariniKilitle(oturumId: string, tx: AktorTx): Promise<{ id: string; ogrenciAd: string; durum: "onay_bekliyor" | "onaylandi" | "tamamlandi" | "katilmadi"; yoklama: YoklamaDurumu | null }[]>;
  /** G-21: yeni sürüm (`duzeltme = true`, gerekçe zorunlu); sürümü tetikleyici atar. Hak defteri YAZMAZ. */
  yoklamaDuzeltmeEkle(g: { randevuId: string; durum: YoklamaDurumu; girenId: string; gerekce: string }, tx: AktorTx): Promise<void>;
  /** Yayında -> tamamlandı (tamamlanma_at, sürüm +1). Yoklamasız aktif randevu varsa tetikleyici `oturum_yoklama_eksik` ile reddeder. */
  tamamla(oturumId: string, tx: AktorTx): Promise<void>;
}

/** G-22 ve G-11/G-07 etkilenenler: yalnız okuma (sorgu tabanlı, worker yok). */
export interface IsListesiDeposu {
  /** İstenen türlerin kalemleri; her tür en çok `limit` + 1 satır (taşma `kesildi` için). Ders düzeyi veri: öğrenci adı yok. */
  kalemler(g: { turler: readonly IsKalemiTuru[]; girmeSaat: number; minKontrolSaat: number; geriGun: number; yoklamaGeriGun: number; limit: number }, tx: AktorTx): Promise<IsKalemi[]>;
  /** Dersin etkilenen öğrencileri (iptalle telafiye alınanlar, planı değişenler). `telefonlu`: iletişim izni var, telefon eklenir. */
  etkilenenler(oturumId: string, telefonlu: boolean, tx: AktorTx): Promise<EtkilenenOgrenci[]>;
}

/** G-22 ve G-11/G-07 etkilenenler: yalnız okuma (sorgu tabanlı, worker yok). */
export interface IsListesiDeposu {
  /** İstenen türlerin kalemleri; her tür en çok `limit` + 1 satır (taşma `kesildi` için). Ders düzeyi veri: öğrenci adı yok. */
  kalemler(g: { turler: readonly IsKalemiTuru[]; girmeSaat: number; minKontrolSaat: number; geriGun: number; yoklamaGeriGun: number; limit: number }, tx: AktorTx): Promise<IsKalemi[]>;
  /** Dersin etkilenen öğrencileri (iptalle telafiye alınanlar, planı değişenler). `telefonlu`: iletişim izni var, telefon eklenir. */
  etkilenenler(oturumId: string, telefonlu: boolean, tx: AktorTx): Promise<EtkilenenOgrenci[]>;
}

export interface Depolar {
  hakDefteri: HakDefteriDeposu;
  denetim: DenetimDeposu;
  kullanici: KullaniciDeposu;
  oturum: OturumDeposu;
  ayar: AyarDeposu;
  iceAktarim: IceAktarimDeposu;
  personel: PersonelDeposu;
  kurs: KursDeposu;
  ogretmen: OgretmenDeposu;
  dersOturumu: DersOturumuDeposu;
  randevu: RandevuDeposu;
  ogretmenDers: OgretmenDersDeposu;
  isListesi: IsListesiDeposu;
  ogrenci: OgrenciDeposu;
  paket: PaketDeposu;
  dekontDosya: DekontDosyaDeposu;
  iade: IadeDeposu;
  bildirim: BildirimDeposu;
  rapor: RaporDeposu;
  cocuk: CocukDeposu;
  yasal: YasalDeposu;
  odev: OdevDeposu;
  bekleme: BeklemeDeposu;
  duyuru: DuyuruDeposu;
  aranacaklar: AranacaklarDeposu;
}

// ---- P6-2: öğrenci ve veli kaydı (G-24..G-26) -------------------------------------------------------------------------------------------------

export interface OgrenciSatirKaydi {
  id: string; ad: string; soyad: string; dogumTarihi: string; hesapDurumu: string; yaklasanDers: string | null;
}
export interface OgrenciListeKaydi extends OgrenciSatirKaydi { kalanHak: number; hakBitisAt: string | null; bitenHak: number; bekleyenOdeme: number | null }
export interface OgrenciAyrintiKaydi extends OgrenciSatirKaydi {
  kullaniciId: string | null; eposta: string | null; telefon: string | null; kvkkOnayTarihi: string | null; davetBekliyor: boolean;
}
export interface OgrenciHedefi { id: string; dogumTarihi: string; hesapDurumu: string; kullaniciId: string | null }
export interface OgrenciVeliKaydi { veliId: string; ad: string; soyad: string; iliski: string; birincil: boolean; davetBekliyor: boolean; epostaVar: boolean }
export interface OgrenciRandevuKaydi { id: string; baslangic: string; durum: string; dersAd: string }
export interface VeliBulgusu { veliId: string; ad: string; soyad: string }
export interface VeliListeKaydi {
  id: string; ad: string; soyad: string; telefon: string | null; eposta: string | null;
  cocuklar: { id: string; ad: string; soyad: string; dogumTarihi: string }[];
}
/** `uygun`: velinin etkin bağlı, 18 yaşını geçmemiş en az bir çocuğu var (veli hesabı yalnız 18 yaş altı içindir; aksi halde numara açılmaz). */
export interface VeliIletisimKaydi { telefon: string | null; eposta: string | null; uygun: boolean }

export interface OgrenciDeposu {
  /** `odemeAcik` false ise ödeme tablosuna hiç bakılmaz, `bekleyenOdeme` null döner. */
  listele(s: { ara?: string | undefined; suzgec?: OgrenciSuzgeci | undefined; limit: number; sayfa: number }, odemeAcik: boolean, tx: AktorTx): Promise<OgrenciListeKaydi[]>;
  ayrinti(id: string, tx: AktorTx): Promise<OgrenciAyrintiKaydi | null>;
  veliler(ogrenciId: string, tx: AktorTx): Promise<OgrenciVeliKaydi[]>;
  randevular(ogrenciId: string, tx: AktorTx): Promise<OgrenciRandevuKaydi[]>;
  /** Kullanılabilir haklar branş ve türe göre; toplamı kalan haktır. */
  haklar(ogrenciId: string, tx: AktorTx): Promise<HakKirilimi[]>;
  /** Satırı kilitler (veli sayısı yarışı). Silinmiş ya da bilinmeyen: null. */
  kilitle(id: string, tx: AktorTx): Promise<OgrenciHedefi | null>;
  yinelenenVarMi(ad: string, soyad: string, dogumTarihi: string, tx: AktorTx): Promise<boolean>;
  /** Davet bekleyen hesap + öğrenci rolü; hesap kimliği döner. */
  hesapAc(g: { ad: string; soyad: string; eposta: string; telefon: string | null; verenId: string }, tx: AktorTx): Promise<string>;
  profilEkle(g: { kullaniciId: string | null; ad: string; soyad: string; dogumTarihi: string; hesapDurumu: string; kvkkOnayTarihi: string | null }, tx: AktorTx): Promise<string>;
  /** Girişsiz profile yeni hesabı bağlar; KVKK onayı boşsa yazar. */
  hesapBagla(ogrenciId: string, kullaniciId: string, kvkkOnayTarihi: string, tx: AktorTx): Promise<void>;
  /** Telefonu tam eşleşen (normalize) silinmemiş veli. Veli olmayan hesap: null. */
  veliBulTelefon(telefon: string, tx: AktorTx): Promise<VeliBulgusu | null>;
  veliKilitle(veliId: string, tx: AktorTx): Promise<VeliBulgusu | null>;
  /** Davet bekleyen hesap + veli rolü + veli satırı; davet üretilmez. Veli kimliği döner. */
  veliHesapAc(g: { ad: string; soyad: string; eposta: string | null; telefon: string; verenId: string }, tx: AktorTx): Promise<string>;
  aktifBagSayisi(ogrenciId: string, tx: AktorTx): Promise<number>;
  bagVarMi(veliId: string, ogrenciId: string, tx: AktorTx): Promise<boolean>;
  bagEkle(g: { veliId: string; ogrenciId: string; iliski: string; birincil: boolean; gerekce: string | null; ekleyenId: string }, tx: AktorTx): Promise<void>;
  veliListele(s: { ara?: string | undefined; limit: number; sayfa: number }, tx: AktorTx): Promise<VeliListeKaydi[]>;
  /** Veli hesabının açık telefon ve e-postası (yalnız numara açma ucu). Silinmiş ya da bilinmeyen: null. */
  veliIletisim(veliId: string, tx: AktorTx): Promise<VeliIletisimKaydi | null>;

  // ---- P6-3 ----
  /** Aktif bağı kilitler (veli + öğrenci). Yok ya da kapalı: null. */
  bagKilitle(veliId: string, ogrenciId: string, tx: AktorTx): Promise<{ bagId: string; birincil: boolean } | null>;
  bagKapat(bagId: string, tx: AktorTx): Promise<void>;
  /** Eski birincil ikinciye iner (gerekçe zorunlu kısıt), yeni birincil olur. Sıra: önce eski (tek birincil indeksi). */
  birincilDegistir(g: { eskiBagId: string; yeniBagId: string; gerekce: string }, tx: AktorTx): Promise<void>;
  /** Öğrencinin 13-17 yaşında ve geçerli birincil velisi (kod hedefi olabilecek) var mı? */
  veliHedefiVarMi(ogrenciId: string, tx: AktorTx): Promise<boolean>;
  /** Veli hesabını kilitler; telefonuyla birlikte. */
  veliHesabiKilitle(veliId: string, tx: AktorTx): Promise<{ kullaniciId: string; telefon: string | null } | null>;
  telefonYaz(kullaniciId: string, telefon: string, tx: AktorTx): Promise<void>;
  /** Bu velinin kod hedefi olduğu (birincil, kendi numarası yok) öğrencilerin hesap kimlikleri. */
  veliHedefOgrencileri(veliId: string, tx: AktorTx): Promise<string[]>;
  iletisimYaz(kullaniciId: string, g: { eposta?: string; telefon?: string }, tx: AktorTx): Promise<void>;
  /** Hesabın açık oturumlarını ve bekleyen doğrulama kodlarını kapatır. */
  oturumVeKodlariKapat(kullaniciId: string, tx: AktorTx): Promise<void>;
  dogumTarihiYaz(ogrenciId: string, dogumTarihi: string, tx: AktorTx): Promise<void>;
  /** Hesapta geçerli bir personel rolü var mı (öğrenci/veli olup aynı zamanda personel)? Giriş kimliğine dokunan işlemler bunu korur. */
  personelRoluVarMi(kullaniciId: string, tx: AktorTx): Promise<boolean>;
  /** Yaş sınıfına göre iş listesi kalemleri (hesap açılabilir, 18'e giriyor, giriş kodu gönderilemiyor). `limit` tür başınadır. */
  isKalemleri(limit: number, tx: AktorTx): Promise<{ tur: string; ogrenciId: string; ad: string; soyad: string; kalanGun: number | null }[]>;
}

// ---- Faz 2 dilim 1: paket tanımı, satış, ödeme (ekip/faz2/01_gereksinim_tasarim.md) --------------------------------------------------------------
// Para tamsayı kuruş (`number`, güvenli tamsayı; sınır shared/paket.ts KURUS_EN_COK). Hak yazma ve ödeme kararı yalnız DEFINER işlevlerdedir (0021).

export interface PaketTanimiKaydi {
  id: string; kod: string; ad: string; tur: "bireysel" | "grup"; bransId: string; dersSayisi: number; gecerlilikGun: number;
  fiyatKurus: number; aktif: boolean; surum: number;
}
export interface PaketTanimiGirdisi { ad: string; tur: "bireysel" | "grup"; bransId: string; dersSayisi: number; gecerlilikGun: number; fiyatKurus: number }
export interface PaketTanimiDegisimi { ad: string; dersSayisi: number; gecerlilikGun: number; fiyatKurus: number }

export interface OdemeKaydi {
  id: string; satisId: string; yontem: "havale" | "elden" | "kart"; tutarKurus: number; durum: string; eslestirmeKodu: string;
  referans: string | null; notMetni: string | null; retNedeni: string | null; kararVerenId: string | null; kararAt: Date | null;
  ogrenciPaketiId: string | null; araNot: string | null; dekont: DekontKaydi | null; olusmaAt: Date;
}
export interface DekontKaydi { id: string; odemeId: string; dosyaAdi: string; tur: "pdf" | "jpg" | "png"; bayt: number; olusmaAt: Date }
export interface SatisKaydi {
  id: string; ogrenciId: string; paketTanimiId: string; dersSayisi: number; gecerlilikGun: number; dersTuru: "bireysel" | "grup"; bransId: string;
  listeKurus: number; indirimKurus: number; netKurus: number; durum: string; olusturanId: string; olusmaAt: Date; odeme: OdemeKaydi | null;
  /** Bu ödemeye bağlı AÇIK yer tutma sayısı (Finans listesi: onayda kaç ders otomatik onaylanacak). */
  yerTutmaSayisi: number;
}
export interface SatisGirdisi {
  ogrenciId: string; paketTanimi: PaketTanimiKaydi; indirimKurus: number; indirimGerekce: string | null; olusturanId: string;
  yontem: "havale" | "elden"; referans: string | null; notMetni: string | null;
}
export interface BankaBilgisiKaydi { banka: BankaBilgisi | null; surum: number; guncellemeAt: Date }
export interface FinansAyarKaydi { anahtar: string; deger: number; surum: number; guncellemeAt: Date }
export interface SatisSuzgeci { durum?: string; ogrenciId?: string; odemeDurumu?: string }

export interface PaketDeposu {
  tanimlar(aktif: boolean | undefined, tx: AktorTx): Promise<PaketTanimiKaydi[]>;
  tanimBul(id: string, tx: AktorTx): Promise<PaketTanimiKaydi | null>;
  /** Satış ile pasifleştirme sıralanır: satış açılırken paylaşımlı, değişimde özel kilit. */
  tanimKilitle(id: string, ozel: boolean, tx: AktorTx): Promise<PaketTanimiKaydi | null>;
  tanimEkle(g: PaketTanimiGirdisi, tx: AktorTx): Promise<PaketTanimiKaydi>;
  tanimGuncelle(id: string, g: PaketTanimiDegisimi, tx: AktorTx): Promise<PaketTanimiKaydi>;
  tanimPasiflestir(id: string, neden: string, tx: AktorTx): Promise<PaketTanimiKaydi>;
  /** Satış açılabilir öğrenci: silinmemiş ve hesap durumu pasif/arşiv değil. */
  ogrenciSatisUygunMu(ogrenciId: string, tx: AktorTx): Promise<boolean>;
  finansAyarlari(tx: AktorTx): Promise<FinansAyarKaydi[]>;
  finansAyarKilitle(anahtar: string, tx: AktorTx): Promise<FinansAyarKaydi | null>;
  finansAyarGuncelle(anahtar: string, deger: number, aktorId: string, tx: AktorTx): Promise<FinansAyarKaydi>;
  bankaBilgisi(tx: AktorTx): Promise<BankaBilgisiKaydi>;
  bankaBilgisiKilitle(tx: AktorTx): Promise<BankaBilgisiKaydi>;
  bankaBilgisiYaz(banka: BankaBilgisi | null, aktorId: string, tx: AktorTx): Promise<BankaBilgisiKaydi>;
  satisEkle(g: SatisGirdisi, tx: AktorTx): Promise<SatisKaydi>;
  satislar(s: SatisSuzgeci, tx: AktorTx): Promise<SatisKaydi[]>;
  satisBulOdemeden(odemeId: string, tx: AktorTx): Promise<SatisKaydi | null>;
  /** DEFINER işlev: ödeme onayı + paket + hak, tek işlem. Dönüş: yeni öğrenci paketi kimliği. */
  odemeOnayla(odemeId: string, tx: AktorTx): Promise<string>;
  /** DEFINER işlev: ödeme reddi, satış iptal; hak yazılmaz. */
  odemeReddet(odemeId: string, neden: string, tx: AktorTx): Promise<void>;
  /** Yalniz acik durumlar arasi (0022 tetikleyicisi); basarili/reddedildi DEFINER islevlerle. araNot undefined ise degismez. */
  odemeDurumGuncelle(odemeId: string, durum: string, araNot: string | null | undefined, tx: AktorTx): Promise<void>;
  dekontEkle(g: { odemeId: string; ogrenciId: string; dosyaAdi: string; tur: DekontKaydi["tur"]; bayt: number; ozet: string; yukleyenId: string }, tx: AktorTx): Promise<DekontKaydi>;
  dekontOzetle(odemeId: string, ozet: string, tx: AktorTx): Promise<DekontKaydi | null>;
  /** Ödeme satırını kilitler ve yüklenmiş dekont sayısını döner: paralel yükleme sınırı aşamaz. */
  dekontSayKilitle(odemeId: string, tx: AktorTx): Promise<number>;
  dekontSon(odemeId: string, tx: AktorTx): Promise<DekontKaydi | null>;
  /** Ayni dosya ozeti BASKA odemelerde de var mi (tekrar kullanim uyarisi). RLS ile yalniz gorunen kayitlar. */
  dekontBaskaOdemedeVarMi(ozet: string, haricOdemeId: string, tx: AktorTx): Promise<boolean>;
}

/** Dekont dosyalari (icerik DB disinda). Adlar depo tarafindan uretilir (rastgele); disaridan ad gelmez. */
export interface DekontDosyaDeposu {
  yaz(icerik: Uint8Array, tur: DekontKaydi["tur"]): Promise<string>;
  oku(dosyaAdi: string): Promise<Buffer>;
  sil(dosyaAdi: string): Promise<void>;
}

// ---- Faz 2 dilim 4: para iadesi ve hak düzeltme (ekip/faz2/03_iade_duzeltme.md) -------------------------------------------------------------------
// Yazma yalnız DEFINER işlevlerle (0024); talep tabloları uygulama rolünden yalnız okunur. Para kuruş (`number`), hesap sunucuda (SQL paket.iade_hesapla).

export interface IadePaketBilgisi {
  ogrenciId: string; netKurus: number; dersSayisi: number; bitisAt: Date; telafi: boolean; odemeId: string | null; odemeDurumu: string | null;
  kullanilmayanDers: number; iadeDers: number; iadeKurus: number; kalanIadeDers: number; kalanIadeKurus: number;
}
export interface IadeTalebiKaydi {
  id: string; ogrenciPaketiId: string; ogrenciId: string; istenenDers: number; hesapKurus: number; formulSurumu: number; durum: string; kaynak: "ogrenci" | "personel";
  gerekce: string | null; talepEdenId: string; onaylayanId: string | null; onayAt: Date | null; kararVerenId: string | null; kararAt: Date | null; retNedeni: string | null;
  bankaReferansi: string | null; tamamlayanId: string | null; tamamlanmaAt: Date | null; olusmaAt: Date;
}
export interface HakDuzeltmeKaydi {
  id: string; ogrenciPaketiId: string; ogrenciId: string; adet: number; gerekce: string; durum: string; talepEdenId: string; onaylayanId: string | null; onayAt: Date | null;
  kararVerenId: string | null; kararAt: Date | null; retNedeni: string | null; olusmaAt: Date;
}
export interface OgrenciPaketKaydi {
  id: string; dersTuru: "bireysel" | "grup" | null; dersSayisi: number; bakiye: number; baslangicAt: Date; bitisAt: Date; durum: string; telafi: boolean; bransAd: string | null;
  odemeDurumu: string | null; iadeEdilebilir: boolean; acikIadeTalebiId: string | null;
}

export interface IadeDeposu {
  /** Paket + ödeme + SQL formül sonucu. İstenen ders iade edilebilir dersi aşarsa DB `iade_ders_asimi` (DOGRULAMA). Paket yoksa null. */
  onizle(ogrenciPaketiId: string, istenenDers: number | null, tx: AktorTx): Promise<IadePaketBilgisi | null>;
  /** Karar 21: istisna nedeniyle verilmiş hak iadeleri (`iade` satırı, neden `istisna`) ve veren personelin adı. */
  istisnaHaklari(ogrenciPaketiId: string, tx: AktorTx): Promise<{ sayi: number; verenler: string[] }>;
  ogrenciKendisiMi(aktorId: string, ogrenciId: string, tx: AktorTx): Promise<boolean>;
  talepEt(ogrenciPaketiId: string, istenenDers: number | null, gerekce: string | null, tx: AktorTx): Promise<string>;
  kararVer(talepId: string, karar: "onayla" | "reddet" | "iptal", neden: string | null, tx: AktorTx): Promise<void>;
  tamamla(talepId: string, bankaReferansi: string, tx: AktorTx): Promise<void>;
  talepBul(id: string, tx: AktorTx): Promise<IadeTalebiKaydi | null>;
  talepler(durum: string | undefined, tx: AktorTx): Promise<IadeTalebiKaydi[]>;
  ogrenciTalepleri(tx: AktorTx): Promise<IadeTalebiKaydi[]>;
  duzeltmeEt(ogrenciPaketiId: string, adet: number, gerekce: string, tx: AktorTx): Promise<string>;
  duzeltmeKarar(id: string, karar: "onayla" | "reddet" | "iptal", neden: string | null, tx: AktorTx): Promise<void>;
  duzeltmeBul(id: string, tx: AktorTx): Promise<HakDuzeltmeKaydi | null>;
  duzeltmeler(durum: string | undefined, tx: AktorTx): Promise<HakDuzeltmeKaydi[]>;
  ogrenciPaketleri(aktorId: string, tx: AktorTx): Promise<OgrenciPaketKaydi[]>;
}

// ---- Faz 3 dilim 1: uygulama içi bildirim merkezi -----------------------------------------------------------------------------------------------

export interface BildirimKaydi {
  id: string; olay: string; baslik: string; metin: string; hedefYol: string | null; olusmaAt: Date; okunduAt: Date | null;
}

/** Hepsi aktörün KENDİ satırı (RLS ikinci kilit; sorgu da alici_id ile süzer). */
/** Worker'ın iletmek için aldığı bildirim (0040). Push'ta abonelikler, e-postada adres dolu. */
export interface TeslimKaydi {
  bildirimId: string; baslik: string; metin: string; hedefYol: string | null;
  eposta: string | null; abonelikler: { id: string; adres: string; acikAnahtar: string; gizli: string }[];
}
export type TeslimKanali = "push" | "eposta";

export interface BildirimDeposu {
  /** Oturum aktörün değilse ya da kapandıysa DB reddeder (`abonelik_oturum`). */
  aboneOl(g: { oturumId: string; adres: string; acikAnahtar: string; gizli: string }, tx: AktorTx): Promise<void>;
  abonelikBirak(adres: string, tx: AktorTx): Promise<boolean>;
  epostaAcik(tx: AktorTx): Promise<boolean>;
  epostaYaz(acik: boolean, tx: AktorTx): Promise<void>;
  listele(g: { aliciId: string; yalnizOkunmamis: boolean; limit: number; oncesi: string | null }, tx: AktorTx): Promise<BildirimKaydi[]>;
  okunmamisSayisi(aliciId: string, tx: AktorTx): Promise<number>;
  /** Satır kendisinin ve okunmamışsa işaretler. Dönüş: satır bu aktöre ait mi (zaten okunmuş olsa da true). Başkasına ait/yok: false. */
  okunduYap(id: string, aliciId: string, tx: AktorTx): Promise<boolean>;
  tumunuOkunduYap(aliciId: string, tx: AktorTx): Promise<number>;
}

// ---- Faz 3 dilim 3: temel raporlar (yalnız okuma) -------------------------------------------------------------------------------------------------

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

// ---- Faz 3 dilim 4: veli paneli (yalnız okuma) ----------------------------------------------------------------------------------------------------

export interface CocukDeposu {
  /** Aktörün (veli) aktif bağlı, 18 yaş altı çocukları. */
  cocuklar(aktorId: string, tx: AktorTx): Promise<CocukOzeti[]>;
  /** Çocuk bu velinin aktif bağlısı ve 18 yaş altı mı. Hayır/yok: false (varlık sızmaz). */
  bagli(aktorId: string, ogrenciId: string, tx: AktorTx): Promise<boolean>;
  /** Aktör bu çocuk adına randevu alabilir mi (13 yaş altı ve bağlantının randevu yetkisi açık). DB işlevi: `ders.rls_veli_randevu`. */
  randevuAlabilir(ogrenciId: string, tx: AktorTx): Promise<boolean>;
  /** Aktör bu çocuğun ödemesini yapabilir mi (`ders.rls_veli_odeme`). */
  odemeYapabilir(ogrenciId: string, tx: AktorTx): Promise<boolean>;
  odemeler(ogrenciId: string, limit: number, tx: AktorTx): Promise<CocukOdemesi[]>;
}

export interface KayitDurumuKaydi {
  katilimci: number; izinEksik: number; metinVar: boolean; kayitVar: boolean; bitisAt: string; basladi: boolean; sureGecti: boolean; uygunDurum: boolean;
}

/** Yasal metinler, okundu/izin kayıtları ve ders kaydı bağlantısı (0033). */
export interface YasalDeposu {
  metin(tur: YasalMetinTuru, tx?: AktorTx): Promise<YasalMetin | null>;
  metinEkle(g: { tur: YasalMetinTuru; surum: number; metin: string; ekleyenId: string }, tx: AktorTx): Promise<YasalMetin>;
  okundu(kullaniciId: string, surum: number, tx: AktorTx): Promise<boolean>;
  izinKisileri(aktorId: string, surum: number, tx: AktorTx): Promise<KayitIzniKisisi[]>;
  /** false: aynı karar zaten geçerli, satır yazılmadı. */
  onayla(g: { tur: YasalMetinTuru; surum: number; ogrenciId: string | null; karar: "okudum" | "verildi" | "geri_alindi" }, tx: AktorTx): Promise<boolean>;
  /** Yetkisiz ya da olmayan ders: null. */
  kayitDurumu(oturumId: string, tx: AktorTx): Promise<KayitDurumuKaydi | null>;
  kayitYaz(oturumId: string, baglanti: string, tx: AktorTx): Promise<void>;
  kayitKaldir(oturumId: string, tx: AktorTx): Promise<boolean>;
  kayitAc(randevuId: string, tx: AktorTx): Promise<string | null>;
}

// ---- 0034-0036: ödev, bekleme listesi, duyuru (kararlar/18) ---------------------------------------------------------------------------------------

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
export interface BeklemeDeposu {
  gir(oturumId: string, ogrenciId: string, tx: AktorTx): Promise<void>;
  cik(oturumId: string, ogrenciId: string, tx: AktorTx): Promise<boolean>;
  bekleyenler(oturumId: string, tx: AktorTx): Promise<Bekleyen[]>;
}
export interface DuyuruDeposu {
  aliciSayisi(hedef: DuyuruHedefi, kursId: string | null, tx: AktorTx): Promise<number>;
  gonder(g: DuyuruGonderIstegi, tx: AktorTx): Promise<string>;
  listele(limit: number, tx: AktorTx): Promise<DuyuruGorunumu[]>;
}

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
