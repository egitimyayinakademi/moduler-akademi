import type { AktorTx } from "../../cekirdek/db/aktor";

export interface BransKaydi {
  id: string;
  ad: string;
  aktif: boolean;
  surum: number;
}

export interface KursGirdisi {
  ad: string;
  varsayilanTur: "bireysel" | "grup";
  varsayilanSureDk: number;
  varsayilanMin: number;
  varsayilanMax: number;
}

export interface KursKaydi extends KursGirdisi {
  id: string;
  bransId: string;
  aktif: boolean;
  surum: number;
}

export interface KursSuzgeci {
  bransId?: string | undefined;
  aktif?: boolean | undefined;
}

/** Faz 1 deposu: her yöntem zorunlu `AktorTx` alır (L-3). */
export interface KursDeposu {
  branslar(tx: AktorTx): Promise<BransKaydi[]>;
  bransKilitle(id: string, tx: AktorTx): Promise<BransKaydi | null>;
  bransEkle(ad: string, tx: AktorTx): Promise<BransKaydi>;
  bransGuncelle(id: string, ad: string, tx: AktorTx): Promise<BransKaydi>;
  bransPasiflestir(id: string, tx: AktorTx): Promise<BransKaydi>;
  bransAktifKursSayisi(id: string, tx: AktorTx): Promise<number>;
  /** Verilenlerden aktif olanları paylaşımlı kilitler; dönen kimlikler. */
  aktifBranslariKilitle(ids: readonly string[], tx: AktorTx): Promise<string[]>;
  kurslar(s: KursSuzgeci, tx: AktorTx): Promise<KursKaydi[]>;
  kursKilitle(id: string, tx: AktorTx): Promise<KursKaydi | null>;
  kursEkle(bransId: string, g: KursGirdisi, tx: AktorTx): Promise<KursKaydi>;
  kursGuncelle(id: string, g: KursGirdisi, tx: AktorTx): Promise<KursKaydi>;
  kursPasiflestir(id: string, tx: AktorTx): Promise<KursKaydi>;
}
