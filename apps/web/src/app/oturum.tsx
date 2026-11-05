import { createContext, useContext, type ReactNode } from "react";

/** Hesap türü (karar A-5): yönetici alt şablonları izin anahtarlarıyla ayrılır. */
export type Rol = "ogrenci" | "ogretmen" | "veli" | "yonetici";

export const ROL_ADI: Record<Rol, string> = {
  ogrenci: "Öğrenci",
  ogretmen: "Öğretmen",
  veli: "Veli",
  yonetici: "Yönetici",
};

/** Geçici izin tablosu; API gelince oturumdan okunur. */
const IZINLER: Record<Rol, readonly string[]> = {
  ogrenci: ["randevu.kendi", "hak.kendi", "odeme.kendi", "bildirim.kendi", "profil.kendi"],
  ogretmen: ["ders.kendi", "bildirim.kendi", "profil.kendi"],
  veli: ["cocuk.oku", "odeme.cocuk", "bildirim.kendi", "profil.kendi"],
  yonetici: ["randevu.hepsi", "ders.hepsi", "kisi.hepsi", "finans.hepsi", "sistem.hepsi", "bildirim.kendi", "profil.kendi"],
};

export interface Oturum {
  rol: Rol;
  ad: string;
}

const Baglam = createContext<Oturum | null>(null);

export function OturumSaglayici({ oturum, children }: { oturum: Oturum; children: ReactNode }) {
  return <Baglam.Provider value={oturum}>{children}</Baglam.Provider>;
}

export function useOturum(): Oturum {
  const o = useContext(Baglam);
  if (!o) throw new Error("OturumSaglayici eksik");
  return o;
}

export const izinVarMi = (rol: Rol, izin: string) => IZINLER[rol].includes(izin);
