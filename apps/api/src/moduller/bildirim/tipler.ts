import type { AktorTx } from "../../cekirdek/db/aktor";

export interface BildirimKaydi {
  id: string; olay: string; baslik: string; metin: string; hedefYol: string | null; olusmaAt: Date; okunduAt: Date | null;
}

/** Hepsi aktörün KENDİ satırı (RLS ikinci kilit; sorgu da alici_id ile süzer). */
/** Worker'ın iletmek için aldığı bildirim (0040). Push'ta abonelikler, e-postada adres dolu. */
export interface TeslimKaydi {
  bildirimId: string; baslik: string; metin: string; hedefYol: string | null;
  eposta: string | null; abonelikler: { id: string; adres: string; acikAnahtar: string; gizli: string }[];
}

export type TeslimKanali = "push" | "eposta";

export interface BildirimDeposu {
  /** Oturum aktörün değilse ya da kapandıysa DB reddeder (`abonelik_oturum`). */
  aboneOl(g: { oturumId: string; adres: string; acikAnahtar: string; gizli: string }, tx: AktorTx): Promise<void>;
  abonelikBirak(adres: string, tx: AktorTx): Promise<boolean>;
  epostaAcik(tx: AktorTx): Promise<boolean>;
  epostaYaz(acik: boolean, tx: AktorTx): Promise<void>;
  listele(g: { aliciId: string; yalnizOkunmamis: boolean; limit: number; oncesi: string | null }, tx: AktorTx): Promise<BildirimKaydi[]>;
  okunmamisSayisi(aliciId: string, tx: AktorTx): Promise<number>;
  /** Satır kendisinin ve okunmamışsa işaretler. Dönüş: satır bu aktöre ait mi (zaten okunmuş olsa da true). Başkasına ait/yok: false. */
  okunduYap(id: string, aliciId: string, tx: AktorTx): Promise<boolean>;
  tumunuOkunduYap(aliciId: string, tx: AktorTx): Promise<number>;
}
