import { izinVarMi, type Kimlik } from "./yetki";

/**
 * Veli kaydı alan filtresi (karar 04/16; PLAN 3 ve 7: "öğretmen ve destek yalnız yaş sınıfını görür").
 * Veli veri ucu Faz 1'de gelir; uç yanıtı bu işlevden geçmeden dönmez. Karar izin anahtarıyla verilir, rol adıyla değil.
 *
 * | Yetki                                   | Rol (bugünkü matris)     | Telefon, e-posta | Çocuğun doğum tarihi |
 * | veli.goruntule + veli.baglanti          | Süper, Yönetici, Destek  | açık             | ogrenci.tam ister    |
 * | veli.goruntule, veli.baglanti yok       | Finans                   | maskeli          | yok                  |
 * | veli.goruntule yok                      | Planlama, diğer türler   | kayıt dönmez     | -                    |
 *
 * Doğum tarihi yalnız `ogrenci.tam` (Süper, Yönetici): Destek ve Finans yalnız yaş sınıfını görür.
 * Finans'ın maskesi veri asgarisi için varsayılandır; kararda alan ayrıntısı yok (bkz. ekip/kararlar/09).
 */
export interface VeliCocugu {
  id: string;
  adSoyad: string;
  yasSinifi: string;
  dogumTarihi: string | null;
}

export interface VeliKaydi {
  id: string;
  adSoyad: string;
  telefon: string | null;
  eposta: string | null;
  cocuklar: readonly VeliCocugu[];
}

export interface VeliGorunumu extends VeliKaydi {
  /** true: telefon ve e-posta maskelidir; arayüz arama ve kopyalama sunmaz. */
  iletisimMaskeli: boolean;
}

/** "+905551234567" -> "+90*******67". */
export function telefonMaskele(telefon: string): string {
  const k = [...telefon];
  if (k.length <= 5) return "*".repeat(k.length);
  return `${k.slice(0, 3).join("")}${"*".repeat(k.length - 5)}${k.slice(-2).join("")}`;
}

/** "ayse@ornek.test" -> "a***@***". Alan adı da gizlenir: kurum adresi kişiyi ele verebilir. */
export function epostaMaskele(eposta: string): string {
  const ilk = [...eposta][0] ?? "";
  return `${ilk}***@***`;
}

/** İzin listesi yaklaşımı: çıktı yeni nesnedir, girdideki beklenmeyen alan (not, adres) hiçbir koşulda geçmez. */
export function veliKaydiniFiltrele(kimlik: Kimlik | null | undefined, kayit: VeliKaydi): VeliGorunumu | null {
  if (!izinVarMi(kimlik, "veli.goruntule")) return null;
  const acik = izinVarMi(kimlik, "veli.baglanti");
  const dogumAcik = izinVarMi(kimlik, "ogrenci.tam");
  return {
    id: kayit.id,
    adSoyad: kayit.adSoyad,
    telefon: kayit.telefon === null ? null : acik ? kayit.telefon : telefonMaskele(kayit.telefon),
    eposta: kayit.eposta === null ? null : acik ? kayit.eposta : epostaMaskele(kayit.eposta),
    iletisimMaskeli: !acik,
    cocuklar: kayit.cocuklar.map((c) => ({
      id: c.id,
      adSoyad: c.adSoyad,
      yasSinifi: c.yasSinifi,
      dogumTarihi: dogumAcik ? c.dogumTarihi : null,
    })),
  };
}
