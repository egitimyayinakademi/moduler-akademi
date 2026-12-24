import type { EtiketTonu } from "../../ui";
import { ayarTanimi, birimMetni } from "../ayarlar/katalog";
import { durumBilgisi, rollerMetni } from "../personel/katalog";

/** Sunucu yalnız kod döner; okunan metin burada. Bilinmeyen kod ham gösterilmez. */
export const EYLEMLER: Record<string, { metin: string; ton: EtiketTonu }> = {
  "ayar.guncellendi": { metin: "Ayar değiştirildi", ton: "uyari" },
  "personel.olusturuldu": { metin: "Personel eklendi", ton: "uyari" },
  "personel.roller_degisti": { metin: "Personel rolleri değişti", ton: "uyari" },
  "personel.pasiflestirildi": { metin: "Personel pasifleştirildi", ton: "uyari" },
  "personel.aktiflestirildi": { metin: "Personel aktifleştirildi", ton: "uyari" },
  "personel.davet_yenilendi": { metin: "Davet yenilendi", ton: "notr" },
  "personel.davet_kabul": { metin: "Davet kabul edildi", ton: "ok" },
  "ice_aktarim.on_izleme": { metin: "İçe aktarma ön izlemesi", ton: "notr" },
  "ice_aktarim.uygulandi": { metin: "Veri içe aktarıldı", ton: "uyari" },
  "ice_aktarim.iptal": { metin: "İçe aktarma geri alındı", ton: "uyari" },
  "oturum.giris_basarili": { metin: "Giriş yapıldı", ton: "ok" },
  "oturum.giris_basarisiz": { metin: "Giriş denemesi başarısız", ton: "sorun" },
  "oturum.kod_gonderildi": { metin: "Doğrulama kodu gönderildi", ton: "notr" },
  "oturum.kod_gonderilemedi": { metin: "Doğrulama kodu gönderilemedi", ton: "sorun" },
  "oturum.kod_atlandi": { metin: "Kod adımı atlandı (giriş kodu kapalı)", ton: "uyari" },
  "oturum.kod_hatasi": { metin: "Doğrulama kodu yanlış", ton: "sorun" },
  "oturum.kod_kilitlendi": { metin: "Kod girişi kilitlendi", ton: "sorun" },
  "oturum.cikis": { metin: "Çıkış yapıldı", ton: "notr" },
  "oturum.yeniden_dogrulama_basarili": { metin: "Güvenlik onayı verildi", ton: "ok" },
  "oturum.yeniden_dogrulama_basarisiz": { metin: "Güvenlik onayı başarısız", ton: "sorun" },
  "oturum.sinir_asildi": { metin: "Deneme sınırı aşıldı", ton: "sorun" },
  "oturum.parola_kodu_gonderildi": { metin: "Şifre yenileme kodu gönderildi", ton: "notr" },
  "oturum.parola_kodu_gonderilmedi": { metin: "Şifre yenileme kodu gönderilmedi", ton: "uyari" },
  "oturum.parola_yenilendi": { metin: "Şifre yenilendi", ton: "uyari" },
  "oturum.parola_yenileme_basarisiz": { metin: "Şifre yenileme başarısız", ton: "sorun" },
  "oturum.parola_degisti": { metin: "Şifre değiştirildi", ton: "uyari" },
  "oturum.parola_degistirme_basarisiz": { metin: "Şifre değiştirme başarısız", ton: "sorun" },
  "hesap.parola_baglantisi_olusturuldu": { metin: "Şifre yenileme bağlantısı oluşturuldu", ton: "uyari" },
  "banka_bilgisi.guncellendi": { metin: "Havale bilgileri değişti", ton: "uyari" },
  "randevu.baglanti_goruntulendi": { metin: "Ders bağlantısı alındı", ton: "notr" },
  "oturum.davet_basarisiz": { metin: "Davet kullanılamadı", ton: "sorun" },
  "oturum.digerleri_kapatildi": { metin: "Diğer oturumlar kapatıldı", ton: "uyari" },
  "personel.iletisim_duzeltildi": { metin: "Personel iletişimi düzeltildi", ton: "uyari" },
  "ogrenci.olusturuldu": { metin: "Öğrenci eklendi", ton: "notr" },
  "ogrenci.ayrinti_goruntulendi": { metin: "Öğrenci ayrıntısı görüntülendi", ton: "notr" },
  "ogrenci.hesap_acildi": { metin: "Öğrenciye giriş hesabı açıldı", ton: "uyari" },
  "ogrenci.davet_yenilendi": { metin: "Öğrenci daveti yenilendi", ton: "notr" },
  "ogrenci.dogum_tarihi_duzeltildi": { metin: "Doğum tarihi düzeltildi", ton: "uyari" },
  "ogrenci.iletisim_duzeltildi": { metin: "Öğrenci iletişimi düzeltildi", ton: "uyari" },
  "veli.arandi": { metin: "Veli numarayla arandı", ton: "notr" },
  "veli.baglandi": { metin: "Veli bağlandı", ton: "uyari" },
  "veli.davet_olusturuldu": { metin: "Veliye davet bağlantısı oluşturuldu", ton: "uyari" },
  "veli.bag_kapandi": { metin: "Veli bağı kapatıldı", ton: "uyari" },
  "veli.birincil_degisti": { metin: "Birincil veli değişti", ton: "uyari" },
  "veli.numara_goruntulendi": { metin: "Veli numarası görüntülendi", ton: "notr" },
  "veli.telefon_duzeltildi": { metin: "Veli numarası düzeltildi", ton: "uyari" },
  "ogretmen.olusturuldu": { metin: "Öğretmen eklendi", ton: "notr" },
  "ogretmen.ayrinti_goruntulendi": { metin: "Öğretmen ayrıntısı görüntülendi", ton: "notr" },
  "ogretmen.branslar_degisti": { metin: "Öğretmen branşları değişti", ton: "uyari" },
  "ogretmen.davet_yenilendi": { metin: "Öğretmen daveti yenilendi", ton: "notr" },
  "ogretmen.guncellendi": { metin: "Öğretmen bilgisi değişti", ton: "uyari" },
  "ogretmen.pasiflestirildi": { metin: "Öğretmen pasifleştirildi", ton: "uyari" },
  "ogretmen.rol_eklendi": { metin: "Öğretmen rolü eklendi", ton: "uyari" },
  "ogretmen_ucreti.eklendi": { metin: "Öğretmen saat ücreti girildi", ton: "uyari" },
  "brans.olusturuldu": { metin: "Branş eklendi", ton: "notr" },
  "brans.guncellendi": { metin: "Branş değiştirildi", ton: "uyari" },
  "brans.pasiflestirildi": { metin: "Branş pasifleştirildi", ton: "uyari" },
  "kurs.olusturuldu": { metin: "Kurs eklendi", ton: "notr" },
  "kurs.guncellendi": { metin: "Kurs değiştirildi", ton: "uyari" },
  "kurs.pasiflestirildi": { metin: "Kurs pasifleştirildi", ton: "uyari" },
  "ders_serisi.olusturuldu": { metin: "Ders serisi oluşturuldu", ton: "notr" },
  "ders_oturumu.olusturuldu": { metin: "Ders oluşturuldu", ton: "notr" },
  "ders_oturumu.guncellendi": { metin: "Ders planı değişti", ton: "uyari" },
  "ders_oturumu.yayinlandi": { metin: "Ders yayınlandı", ton: "notr" },
  "ders_oturumu.yayindan_alindi": { metin: "Ders yayından alındı", ton: "uyari" },
  "ders_oturumu.iptal_edildi": { metin: "Ders iptal edildi", ton: "uyari" },
  "ders_oturumu.otomatik_iptal": { metin: "Ders katılımcı azlığından iptal edildi", ton: "uyari" },
  "ders_oturumu.yapamadi": { metin: "Öğretmen dersi yapamadı", ton: "uyari" },
  "ders_oturumu.tamamlandi": { metin: "Ders tamamlandı", ton: "ok" },
  "ders_oturumu.yoklama_duzeltildi": { metin: "Yoklama düzeltildi", ton: "uyari" },
  "ders_oturumu.baglanti_goruntulendi": { metin: "Öğretmen ders bağlantısını aldı", ton: "notr" },
  "ders_oturumu.etkilenenler_goruntulendi": { metin: "Etkilenen öğrenciler görüntülendi", ton: "notr" },
  "ders_kaydi.eklendi": { metin: "Ders kaydı eklendi", ton: "notr" },
  "ders_kaydi.degistirildi": { metin: "Ders kaydı değiştirildi", ton: "uyari" },
  "ders_kaydi.kaldirildi": { metin: "Ders kaydı kaldırıldı", ton: "uyari" },
  "ders_kaydi.goruntulendi": { metin: "Ders kaydı açıldı", ton: "notr" },
  "odev.verildi": { metin: "Ödev verildi", ton: "notr" },
  "odev.degistirildi": { metin: "Ödev değiştirildi", ton: "notr" },
  "odev.kaldirildi": { metin: "Ödev kaldırıldı", ton: "uyari" },
  "randevu.olusturuldu": { metin: "Randevu alındı", ton: "notr" },
  "randevu.iptal_edildi": { metin: "Randevu iptal edildi", ton: "uyari" },
  "randevu.yer_tutuldu": { metin: "Ödeme beklenirken yer ayrıldı", ton: "notr" },
  "randevu.yer_tutma_iptal_edildi": { metin: "Ayrılan yer bırakıldı", ton: "notr" },
  "randevu.plan_itirazi": { metin: "Plan değişikliği kabul edilmedi", ton: "uyari" },
  "randevu.istisna_iade": { metin: "İstisna ile ders hakkı geri verildi", ton: "uyari" },
  "bekleme.girildi": { metin: "Yer bekleme listesine girildi", ton: "notr" },
  "bekleme.cikildi": { metin: "Bekleme listesinden çıkıldı", ton: "notr" },
  "paket.tanimi.olusturuldu": { metin: "Paket eklendi", ton: "uyari" },
  "paket.tanimi.guncellendi": { metin: "Paket değiştirildi", ton: "uyari" },
  "paket.tanimi.pasiflestirildi": { metin: "Paket pasifleştirildi", ton: "uyari" },
  "satis.olusturuldu": { metin: "Satış yapıldı", ton: "uyari" },
  "dekont.yuklendi": { metin: "Dekont yüklendi", ton: "notr" },
  "dekont.goruntulendi": { metin: "Dekont görüntülendi", ton: "notr" },
  "odeme.onaylandi": { metin: "Ödeme onaylandı", ton: "ok" },
  "odeme.reddedildi": { metin: "Ödeme reddedildi", ton: "sorun" },
  "odeme.incelendi": { metin: "Ödeme için ek bilgi istendi", ton: "uyari" },
  "odeme.kart_baslatildi": { metin: "Kartla ödeme başlatıldı", ton: "notr" },
  "odeme.kart_onaylandi": { metin: "Kart ödemesi onaylandı", ton: "ok" },
  "odeme.kart_basarisiz": { metin: "Kart ödemesi başarısız", ton: "sorun" },
  "odeme.kart_tutar_uyusmazligi": { metin: "Kart ödemesinde tutar uyuşmadı", ton: "sorun" },
  "odeme.kart_cakisma": { metin: "Kart ödemesi başka bir ödemeyle çakıştı", ton: "sorun" },
  "iade.talep_edildi": { metin: "İade istendi", ton: "uyari" },
  "iade.onaylandi": { metin: "İade onaylandı", ton: "ok" },
  "iade.reddedildi": { metin: "İade reddedildi", ton: "sorun" },
  "iade.iptal_edildi": { metin: "İade isteği geri çekildi", ton: "notr" },
  "iade.tamamlandi": { metin: "İade ödendi", ton: "uyari" },
  "hak_duzeltme.talep_edildi": { metin: "Ders hakkı düzeltmesi istendi", ton: "uyari" },
  "hak_duzeltme.onaylandi": { metin: "Ders hakkı düzeltmesi onaylandı", ton: "ok" },
  "hak_duzeltme.reddedildi": { metin: "Ders hakkı düzeltmesi reddedildi", ton: "sorun" },
  "hak_duzeltme.iptal_edildi": { metin: "Ders hakkı düzeltmesi geri çekildi", ton: "notr" },
  "finans_ayar.guncellendi": { metin: "Finans ayarı değiştirildi", ton: "uyari" },
  "ogrenci.arandi": { metin: "Öğrenci arandı, görüşüldü", ton: "notr" },
  "ogrenci.ulasilamadi": { metin: "Öğrenci arandı, ulaşılamadı", ton: "notr" },
  "ogrenci.arama_geri_alindi": { metin: "Arama işareti geri alındı", ton: "notr" },
  "paket_istegi.gonderildi": { metin: "Paket istendi", ton: "notr" },
  "paket_istegi.kapatildi": { metin: "Paket isteği satış açılmadan kapatıldı", ton: "notr" },
  "duyuru.gonderildi": { metin: "Duyuru gönderildi", ton: "notr" },
  "yasal_metin.guncellendi": { metin: "Yasal metin değiştirildi", ton: "uyari" },
  "kayit_izni.verildi": { metin: "Ders kaydı izni verildi", ton: "ok" },
  "kayit_izni.geri_alindi": { metin: "Ders kaydı izni geri alındı", ton: "uyari" },
};

export const eylemBilgisi = (kod: string) => EYLEMLER[kod] ?? { metin: "Diğer işlem", ton: "notr" as EtiketTonu };

export const NESNE_TURLERI: Record<string, string> = {
  ayar: "Ayar",
  ice_aktarim: "İçe aktarma",
  kullanici: "Kullanıcı",
  oturum: "Giriş oturumu",
  banka_bilgisi: "Havale bilgileri",
  ogrenci: "Öğrenci",
  veli: "Veli",
  ogretmen: "Öğretmen",
  brans: "Branş",
  kurs: "Kurs",
  ders_oturumu: "Ders",
  ders_serisi: "Ders serisi",
  randevu: "Randevu",
  paket_tanimi: "Paket",
  satis: "Satış",
  odeme: "Ödeme",
  iade_talebi: "İade",
  hak_duzeltme: "Ders hakkı düzeltmesi",
  finans_ayar: "Finans ayarı",
  duyuru: "Duyuru",
  yasal_metin: "Yasal metin",
};

export const nesneTurMetni = (kod: string | null) => (kod ? NESNE_TURLERI[kod] ?? "Diğer kayıt" : "");

export const EYLEM_SECENEKLERI = [
  { deger: "", metin: "Tüm işlemler" },
  ...Object.entries(EYLEMLER).map(([deger, e]) => ({ deger, metin: e.metin })).sort((a, b) => a.metin.localeCompare(b.metin, "tr")),
];

export const NESNE_SECENEKLERI = [
  { deger: "", metin: "Tüm kayıtlar" },
  ...Object.entries(NESNE_TURLERI).map(([deger, metin]) => ({ deger, metin })).sort((a, b) => a.metin.localeCompare(b.metin, "tr")),
];

const NEDEN_METNI: Record<string, string> = {
  kod_yarisi: "paralel denemede geride kaldı",
  hesap_durumu: "hesap durumu uygun değil",
  kod_hata_hesap: "hesap başına kod hatası sınırı",
  giris_hesap: "hesap başına giriş sınırı",
  giris_hesap_ip: "hesap ve adres başına giriş sınırı",
  giris_ip: "adres başına giriş sınırı",
  kod_ip: "adres başına kod sınırı",
  yeniden_hesap: "hesap başına güvenlik onayı sınırı",
  parola_ip: "adres başına şifre yenileme sınırı",
  parola_hesap: "hesap başına şifre yenileme sınırı",
  bilinmeyen_eposta: "e-posta kayıtlı değil",
  rolsuz: "hesabın rolü yok",
  kod_hedefi_yok: "kod gönderilecek kendi numarası ya da adresi yok",
  telefon_yok: "telefon kayıtlı değil",
  eposta_yok: "e-posta kayıtlı değil",
  kod_kilidi: "çok fazla yanlış kod girilmiş",
  gonderim_hatasi: "gönderim başarısız",
  kod: "kod yanlış",
  personel_hesabi: "personel hesabı",
  davet_ip: "adres başına davet sınırı",
  giris_kodu_kapali: "giriş kodu geçici olarak kapalı",
  bilinmeyen: "bağlantı tanınmadı",
  kullanilmis: "bağlantı daha önce kullanılmış",
  suresi_dolmus: "bağlantının süresi dolmuş",
};

function birimli(k: { nesneId: string | null }): string {
  const t = k.nesneId ? ayarTanimi(k.nesneId) : undefined;
  if (!t) return "";
  return birimMetni(t.anahtar.endsWith("_gun") ? "gun" : "saat");
}

/**
 * Sunucunun kısa özet kodunu cümleye çevirir: "6 -> 12", "toplam=3 gecerli=2 hatali=1", "neden=x kapsam=y".
 * Tanınmayan biçim gösterilmez: arayüzde teknik metin çıkmaz.
 */
export function ozetMetni(k: { eylem: string; nesneId: string | null; ozet: string | null }): string {
  if (!k.ozet) return "";
  if (k.eylem === "ayar.guncellendi") {
    const m = /^(.+) -> (.+)$/.exec(k.ozet);
    if (!m) return "";
    const yaz = (s: string) => s.replace(/[[\]]/g, "").split(",").join(", ");
    const ad = k.nesneId ? ayarTanimi(k.nesneId)?.baslik : undefined;
    return `${ad ? `${ad}: ` : ""}${yaz(m[1]!)} → ${yaz(m[2]!)} ${birimli(k)}`.trim();
  }
  if (k.eylem === "ice_aktarim.on_izleme") {
    const m = /^toplam=(\d+) gecerli=(\d+) hatali=(\d+)$/.exec(k.ozet);
    return m ? `${m[1]} satır: ${m[2]} geçerli, ${m[3]} hatalı` : "";
  }
  if (k.eylem === "personel.roller_degisti") {
    const m = /^(\S*) -> (\S*)$/.exec(k.ozet);
    return m ? `${rollerMetni(m[1]!.split(",").filter(Boolean))} → ${rollerMetni(m[2]!.split(",").filter(Boolean))}` : "";
  }
  if (k.eylem.startsWith("personel.")) {
    const durum = /(?:^| )durum=([a-z_]+)/.exec(k.ozet)?.[1];
    const roller = /(?:^| )roller=([a-z_,]+)/.exec(k.ozet)?.[1];
    return [durum ? durumBilgisi(durum).metin : "", roller ? rollerMetni(roller.split(",")) : ""].filter(Boolean).join(" · ");
  }
  if (k.eylem.startsWith("oturum.")) {
    return [...k.ozet.matchAll(/(?:neden|kapsam)=([a-z0-9_]+)/g)].flatMap((m) => NEDEN_METNI[m[1]!] ?? []).join(", ");
  }
  return "";
}
