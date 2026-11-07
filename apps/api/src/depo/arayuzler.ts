import type { HakSatirTuru } from "@akademi/shared";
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
  tur: "ogrenci";
  asama: "on_izleme";
  dosyaOzet: string;
  dosyaBayt: number;
  toplam: number;
  gecerli: number;
  hatali: number;
  olusturanId: string;
}

export interface IceAktarimDeposu {
  ekle(g: IceAktarimGirdisi, baglam?: Baglam): Promise<{ id: string }>;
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

export type SinirKapsami = "giris_hesap" | "giris_hesap_ip" | "giris_ip" | "kod_ip" | "yeniden_hesap" | "on_izleme_kullanici" | "davet_ip";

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
}
