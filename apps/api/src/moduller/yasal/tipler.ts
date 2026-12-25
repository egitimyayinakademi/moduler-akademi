import type { KayitIzniKisisi, YasalMetin, YasalMetinTuru } from "@akademi/shared";
import type { AktorTx } from "../../cekirdek/db/aktor";

export interface KayitDurumuKaydi {
  katilimci: number; izinEksik: number; metinVar: boolean; kayitVar: boolean; bitisAt: string; basladi: boolean; sureGecti: boolean; uygunDurum: boolean;
}

/** Yasal metinler, okundu/izin kayıtları ve ders kaydı bağlantısı (0033). */
export interface YasalDeposu {
  metin(tur: YasalMetinTuru, tx?: AktorTx): Promise<YasalMetin | null>;
  metinEkle(g: { tur: YasalMetinTuru; surum: number; metin: string; ekleyenId: string }, tx: AktorTx): Promise<YasalMetin>;
  okundu(kullaniciId: string, surum: number, tx: AktorTx): Promise<boolean>;
  izinKisileri(aktorId: string, surum: number, tx: AktorTx): Promise<KayitIzniKisisi[]>;
  /** false: aynı karar zaten geçerli, satır yazılmadı. */
  onayla(g: { tur: YasalMetinTuru; surum: number; ogrenciId: string | null; karar: "okudum" | "verildi" | "geri_alindi" }, tx: AktorTx): Promise<boolean>;
  /** Yetkisiz ya da olmayan ders: null. */
  kayitDurumu(oturumId: string, tx: AktorTx): Promise<KayitDurumuKaydi | null>;
  kayitYaz(oturumId: string, baglanti: string, tx: AktorTx): Promise<void>;
  kayitKaldir(oturumId: string, tx: AktorTx): Promise<boolean>;
  kayitAc(randevuId: string, tx: AktorTx): Promise<string | null>;
}
