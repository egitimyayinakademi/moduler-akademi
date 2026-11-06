import type { ComponentType, ReactNode } from "react";

/**
 * Ekran kayıt sistemi. Kural (MOBIL_PLAN 0): her ekran web ve mobil için AYRI görünüm verir.
 * `web` ve `mobile` zorunlu alanlardır; biri eksikse TypeScript derlemez, çalışma zamanında da hata atar.
 */
export interface EkranTanimi {
  /** Benzersiz kimlik, menü öğeleri buna bağlanır. */
  id: string;
  baslik: string;
  /** Rota yolu, "/" ile başlar. */
  yol: string;
  /** İzin anahtarı: rota korumasının kaynağı. null: izin aranmaz (Menü, Giriş). */
  izin: string | null;
  /** true: kabuğun (menünün) dışında çizilir ve rotaya eklenmez: Giriş, Davet. */
  kabuksuz?: boolean;
  /**
   * Yerleşim değişiminde (telefon yan çevrildi) yaşaması gereken ekran durumu. Görünümün üstünde kalır, web/mobil geçişinde sökülmez.
   * Tek seferlik bilgi taşıyan ekranlar (davet bağlantısı, davet belirteci) bunu kullanır.
   */
  saglayici?: ComponentType<{ children: ReactNode }>;
  web: ComponentType;
  mobile: ComponentType;
}

const kayit = new Map<string, EkranTanimi>();

export function defineScreen(tanim: EkranTanimi): EkranTanimi {
  // Tip sistemi atlatılsa bile (as any, JS) çalışma zamanında yakala.
  if (typeof tanim.web !== "function" && typeof tanim.web !== "object") {
    throw new Error(`Ekran "${tanim.id}": web görünümü eksik`);
  }
  if (typeof tanim.mobile !== "function" && typeof tanim.mobile !== "object") {
    throw new Error(`Ekran "${tanim.id}": mobil görünüm eksik`);
  }
  if (tanim.web === tanim.mobile) {
    throw new Error(`Ekran "${tanim.id}": web ve mobil aynı bileşen olamaz (ayrı tasarım kuralı)`);
  }
  if (kayit.has(tanim.id) && kayit.get(tanim.id) !== tanim) {
    throw new Error(`Ekran "${tanim.id}" zaten kayıtlı`);
  }
  kayit.set(tanim.id, tanim);
  return tanim;
}

export function kayitliEkranlar(): EkranTanimi[] {
  return [...kayit.values()];
}

export function ekranBul(id: string): EkranTanimi | undefined {
  return kayit.get(id);
}
