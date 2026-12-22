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
  "oturum.davet_basarisiz": { metin: "Davet kullanılamadı", ton: "sorun" },
};

export const eylemBilgisi = (kod: string) => EYLEMLER[kod] ?? { metin: "Diğer işlem", ton: "notr" as EtiketTonu };

export const NESNE_TURLERI: Record<string, string> = {
  ayar: "Ayar",
  ice_aktarim: "İçe aktarma",
  kullanici: "Kullanıcı",
  oturum: "Giriş oturumu",
};

export const nesneTurMetni = (kod: string | null) => (kod ? NESNE_TURLERI[kod] ?? "Diğer kayıt" : "");

export const EYLEM_SECENEKLERI = [
  { deger: "", metin: "Tüm işlemler" },
  ...Object.entries(EYLEMLER).map(([deger, e]) => ({ deger, metin: e.metin })),
];

export const NESNE_SECENEKLERI = [
  { deger: "", metin: "Tüm kayıtlar" },
  ...Object.entries(NESNE_TURLERI).map(([deger, metin]) => ({ deger, metin })),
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
