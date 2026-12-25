import type { CocukOdemesi, CocukOzeti, HakKirilimi, OgrenciSuzgeci } from "@akademi/shared";
import type { AktorTx } from "../../cekirdek/db/aktor";
import type { Baglam } from "../../cekirdek/db/baglanti";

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
