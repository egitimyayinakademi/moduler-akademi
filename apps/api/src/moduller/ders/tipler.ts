import type { Bekleyen, EtkilenenOgrenci, IsKalemi, IsKalemiTuru, OgretmenDersKaydi, YasSinifi, YoklamaDurumu } from "@akademi/shared";
import type { AktorTx } from "../../cekirdek/db/aktor";
import type { HesapDurumu } from "../kimlik";
import type { KursKaydi } from "../kurs";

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
  /** Başlamasına `saat` kala asgariye ulaşmamış, o ana kadar yayında olan grup dersleri (otomatik iptal adayı; karar kilit altında yeniden verilir). */
  minKatilimciAdaylari(saat: number, sinir: number, tx: AktorTx): Promise<string[]>;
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

export interface BeklemeDeposu {
  gir(oturumId: string, ogrenciId: string, tx: AktorTx): Promise<void>;
  cik(oturumId: string, ogrenciId: string, tx: AktorTx): Promise<boolean>;
  bekleyenler(oturumId: string, tx: AktorTx): Promise<Bekleyen[]>;
}
