import { izinVarMi, type Kimlik } from "./yetki";

/**
 * Veli listesi alan filtresi (karar 04/16, 04/28, 04/30; ekran spec 20.2).
 * Liste hiçbir rolde doğum tarihi ve açık numara taşımaz: telefon ve e-posta her zaman maskeli döner.
 * Numara ayrı istekle açılır (`GET /veliler/:id/iletisim`, `veli.baglanti`), her açış denetime yazılır, değer yazılmaz.
 *
 * | Yetki                                   | Rol (bugünkü matris)     | Listede telefon, e-posta | Numarayı açabilir |
 * | veli.goruntule + veli.baglanti          | Süper, Yönetici, Destek  | maskeli                  | evet              |
 * | veli.goruntule, veli.baglanti yok       | Finans                   | maskeli                  | hayır             |
 * | veli.goruntule yok                      | Planlama, diğer türler   | kayıt dönmez             | -                 |
 *
 * Doğum tarihi hiçbir rolde yok: çocuk için yalnız yaş sınıfı döner. Kararda alan ayrıntısı yok (bkz. ekip/kararlar/09);
 * kullanıcı 2026-11-21'de ekran spec 20.2'ye uymayı seçti.
 */
export interface VeliCocugu {
  id: string;
  adSoyad: string;
  yasSinifi: string;
}

export interface VeliKaydi {
  id: string;
  adSoyad: string;
  telefon: string | null;
  eposta: string | null;
  cocuklar: readonly VeliCocugu[];
}

export interface VeliGorunumu {
  id: string;
  adSoyad: string;
  /** Her zaman maskeli. Açık değer yalnız `VeliIletisimi` ile gelir. */
  telefon: string | null;
  eposta: string | null;
  /** true: kullanıcı numarayı ayrı istekle açabilir (veli.baglanti). Finans'ta false: açma yok. */
  numaraAcilabilir: boolean;
  cocuklar: readonly VeliCocugu[];
}

/** `GET /veliler/:id/iletisim` yanıtı: açık değerler yalnız bu uçta ve yalnız `veli.baglanti` sahibine. */
export interface VeliIletisimi {
  telefon: string | null;
  eposta: string | null;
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

/** İzin listesi yaklaşımı: çıktı yeni nesnedir, girdideki beklenmeyen alan (not, adres, doğum tarihi) hiçbir koşulda geçmez. */
export function veliKaydiniFiltrele(kimlik: Kimlik | null | undefined, kayit: VeliKaydi): VeliGorunumu | null {
  if (!izinVarMi(kimlik, "veli.goruntule")) return null;
  return {
    id: kayit.id,
    adSoyad: kayit.adSoyad,
    telefon: kayit.telefon === null ? null : telefonMaskele(kayit.telefon),
    eposta: kayit.eposta === null ? null : epostaMaskele(kayit.eposta),
    numaraAcilabilir: izinVarMi(kimlik, "veli.baglanti") && kayit.cocuklar.some((c) => c.yasSinifi !== "yas_18_ustu"),
    cocuklar: kayit.cocuklar.map((c) => ({ id: c.id, adSoyad: c.adSoyad, yasSinifi: c.yasSinifi })),
  };
}
