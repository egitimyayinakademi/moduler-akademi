import type { EtiketTonu } from "../ui/Etiket";

/**
 * PLAN 6 durum sözlüğü + `faz1/03` bölüm 0 eşlemesi. Tek kaynak: ekran kendi durum metnini yazmaz; renk + simge + metin birlikte, mavi yok.
 * Kod sunucudan gelir (L-18). Bilinmeyen kod genel metne düşer, kod kullanıcıya gösterilmez.
 */
export interface DurumBilgisi {
  metin: string;
  ton: EtiketTonu;
  simge: string;
}

const d = (metin: string, ton: EtiketTonu, simge: string): DurumBilgisi => ({ metin, ton, simge });

export const RANDEVU_DURUMLARI = {
  onay_bekliyor: d("Onay bekliyor", "uyari", "◔"), // Faz 1'de üretilmez (karar 25), yalnız sözlükte.
  onaylandi: d("Onaylandı", "ok", "✓"),
  iptal: d("İptal edildi", "notr", "✕"),
  tamamlandi: d("Tamamlandı", "ok", "✓"),
  katilmadi: d("Katılmadı", "sorun", "✕"),
  telafi_bekliyor: d("Telafi bekliyor", "uyari", "↻"),
} as const;

export const KATILIM_DURUMLARI = {
  katildi: d("Katıldı", "ok", "✓"),
  gec_katildi: d("Geç katıldı", "uyari", "◔"),
  katilmadi: d("Katılmadı", "sorun", "✕"),
  ogretmen_yapamadi: d("Öğretmen yapamadı", "uyari", "↻"),
  akademi_iptal: d("Akademi iptal etti", "uyari", "↻"),
  ogrenci_iptal: d("Öğrenci önceden iptal etti", "notr", "✕"),
} as const;

export const ODEME_DURUMLARI = {
  bekleniyor: d("Ödeme bekleniyor", "uyari", "◔"),
  kontrol: d("Ödeme kontrol ediliyor", "uyari", "◔"),
  basarili: d("Başarılı", "ok", "✓"),
  basarisiz: d("Başarısız", "sorun", "✕"),
  kismi: d("Kısmi ödeme", "uyari", "◔"),
  iade_bekliyor: d("İade bekliyor", "uyari", "↻"),
  kismi_iade: d("Kısmi iade", "notr", "↻"),
  tam_iade: d("Tam iade", "notr", "↻"),
  reddedildi: d("Reddedildi", "sorun", "✕"),
} as const;

export const PAKET_DURUMLARI = {
  aktif: d("Aktif", "ok", "✓"),
  baslamadi: d("Henüz başlamadı", "notr", "◔"),
  kullanimda: d("Kullanımda", "ok", "●"),
  suresi_doldu: d("Süresi doldu", "notr", "✕"),
  tukendi: d("Hakları tükendi", "notr", "■"),
  askida: d("Askıya alındı", "uyari", "!"),
  iptal: d("İptal edildi", "notr", "✕"),
} as const;

/** Takvim bloğu ve `DersDurumu` zemini ayrıca CSS'te: `.ders-durumu-<kod>`. Planlama değişti ek rozettir. */
export const DERS_DURUMLARI = {
  taslak: d("Taslak", "notr", "✎"),
  rezervasyona_acik: d("Rezervasyona açık", "notr", "●"),
  min_eksik: d("Min eksik", "uyari", "▲"),
  kesinlesti: d("Kesinleşti", "ok", "✓"),
  kontenjan_doldu: d("Kontenjan doldu", "ok", "■"),
  devam_ediyor: d("Devam ediyor", "notr", "▶"),
  tamamlandi: d("Tamamlandı", "notr", "✓"),
  iptal: d("İptal edildi", "sorun", "✕"),
} as const;

export const PLANLAMA_DEGISTI = d("Planlama değişti", "uyari", "↻");

const BILINMEYEN = d("Bilinmiyor", "notr", "•");

export function durumBul(sozluk: Record<string, DurumBilgisi>, kod: string): DurumBilgisi {
  return Object.prototype.hasOwnProperty.call(sozluk, kod) ? sozluk[kod]! : BILINMEYEN;
}
