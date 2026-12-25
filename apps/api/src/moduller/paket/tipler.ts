import type { BankaBilgisi, HakSatirTuru } from "@akademi/shared";
import type { AktorTx } from "../../cekirdek/db/aktor";
import type { Baglam } from "../../cekirdek/db/baglanti";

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

// Para tamsayı kuruş (`number`, güvenli tamsayı; sınır shared/paket.ts KURUS_EN_COK). Hak yazma ve ödeme kararı yalnız DEFINER işlevlerdedir (0021).
// İade talep tabloları uygulama rolünden yalnız okunur; yazma ve hesap yalnız DEFINER işlevlerle (0024, SQL paket.iade_hesapla).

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
  /** Ayni dosya ozeti BASKA odemelerde de var mi (tekrar kullanim uyarisi). RLS ile yalniz gorunen kayitlar. */
  dekontBaskaOdemedeVarMi(ozet: string, haricOdemeId: string, tx: AktorTx): Promise<boolean>;
}

/** Dekont dosyalari (icerik DB disinda). Adlar depo tarafindan uretilir (rastgele); disaridan ad gelmez. */
export interface DekontDosyaDeposu {
  yaz(icerik: Uint8Array, tur: DekontKaydi["tur"]): Promise<string>;
  oku(dosyaAdi: string): Promise<Buffer>;
  sil(dosyaAdi: string): Promise<void>;
}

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
