/** Kullanılabilir hakkın hangi derste geçtiği: tür ve branş (kararlar/22). `bransAd` null = bütün branşlarda geçer. */
export interface HakKirilimi {
  bransAd: string | null;
  dersTuru: "bireysel" | "grup";
  adet: number;
  /** Bu satırdaki en yakın bitiş. */
  bitisAt: string;
}

const TUR = { bireysel: "bireysel", grup: "grup" } as const;
/** "Matematik, grup" · "Bütün branşlar, bireysel". */
export const hakKirilimMetni = (h: Pick<HakKirilimi, "bransAd" | "dersTuru">): string => `${h.bransAd ?? "Bütün branşlar"}, ${TUR[h.dersTuru]}`;

/** "Azalan" hak eşikleri: bu sayı ve altı ya da bu kadar gün içinde biten. Web rengi ve öğrenci listesi süzgeci aynı değeri kullanır. */
export const AZ_HAK = 2;
export const YAKIN_BITIS_GUN = 10;
