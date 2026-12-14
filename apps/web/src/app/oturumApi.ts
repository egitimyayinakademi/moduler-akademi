import { apiGet, apiPost } from "../shared/api";
import { ApiHata } from "../shared/hata";

/** Hesap türü (karar A-5): yönetici alt rolleri izin anahtarlarıyla ayrılır. */
export const HESAP_TURLERI = ["ogrenci", "ogretmen", "veli", "yonetici"] as const;
export type HesapTuru = (typeof HESAP_TURLERI)[number];

export interface Kullanici {
  id: string;
  adSoyad: string;
  hesapTuru: HesapTuru;
  roller: readonly string[];
  izinler: readonly string[];
}

/** Oturum uçları; testlerde sahtesi sağlayıcıya verilir. */
export interface OturumApi {
  ben(): Promise<Kullanici>;
  /** Giriş kodu sunucuda geçici kapalıysa oturum doğrudan açılır ve `kullanici` döner. */
  giris(eposta: string, parola: string): Promise<{ girisBileti: string } | { kullanici: Kullanici }>;
  kod(girisBileti: string, kod: string): Promise<Kullanici>;
  cikis(): Promise<void>;
  yenidenDogrula(parola: string): Promise<void>;
}

const metinDizisiMi = (d: unknown): d is string[] => Array.isArray(d) && d.every((x) => typeof x === "string");

/** Sunucu yanıtı beklenen biçimde değilse yetki varsaymak yerine hata verilir. */
function kullaniciAyikla(veri: unknown): Kullanici {
  const k = (veri as { kullanici?: Partial<Kullanici> } | undefined)?.kullanici;
  if (
    !k ||
    typeof k.id !== "string" ||
    typeof k.adSoyad !== "string" ||
    !HESAP_TURLERI.includes(k.hesapTuru as HesapTuru) ||
    !metinDizisiMi(k.roller) ||
    !metinDizisiMi(k.izinler)
  ) {
    throw new ApiHata("BILINMEYEN");
  }
  return k as Kullanici;
}

export const gercekOturumApi: OturumApi = {
  ben: async () => kullaniciAyikla(await apiGet<unknown>("/oturum/ben")),
  giris: async (eposta, parola) => {
    const y = await apiPost<{ durum?: unknown; girisBileti?: unknown }>("/oturum/giris", { eposta, parola });
    if (y?.durum === "tamam") return { kullanici: kullaniciAyikla(y) };
    if (y?.durum !== "kod_gerekli" || typeof y.girisBileti !== "string") throw new ApiHata("BILINMEYEN");
    return { girisBileti: y.girisBileti };
  },
  kod: async (girisBileti, kod) => kullaniciAyikla(await apiPost<unknown>("/oturum/kod", { girisBileti, kod })),
  cikis: () => apiPost("/oturum/cikis"),
  yenidenDogrula: (parola) => apiPost("/oturum/yeniden-dogrula", { parola }),
};
