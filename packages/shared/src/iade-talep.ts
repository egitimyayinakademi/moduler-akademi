import { z } from "zod";
import { gerekceSemasi } from "./ayar";
import { kimlikSemasi } from "./ders";

/**
 * İade ve hak düzeltme talepleri (Faz 2 dilim 4; ekip/faz2/03_iade_duzeltme.md; kararlar/04 madde 7, 15, 21). İki kişi onayı: talep eden ≠ onaylayan (DB'de de).
 * Para ve ders API'de tamsayı (kuruş/ders). Hesap sunucuda (SQL `paket.iade_hesapla`, shared `iadeHesapla` ile birebir); istemci tutar göndermez.
 */

export const IADE_DURUMLARI = ["bekliyor", "onaylandi", "tamamlandi", "reddedildi", "iptal"] as const;
export type IadeDurumu = (typeof IADE_DURUMLARI)[number];
export const HAK_DUZELTME_DURUMLARI = ["bekliyor", "onaylandi", "reddedildi", "iptal"] as const;
export type HakDuzeltmeDurumu = (typeof HAK_DUZELTME_DURUMLARI)[number];

/** `DOGRULAMA_HATASI` / `CAKISMA` için `parametreler.kural` değerleri. */
export const IADE_KURALLARI = {
  durumUygunDegil: "IADE_DURUMU_UYGUN_DEGIL",
  iadeyeUygunDegil: "IADE_UYGUN_DEGIL",
  dersAsimi: "IADE_DERS_ASIMI",
  acikTalep: "IADE_ACIK_TALEP",
  hesapDegisti: "IADE_HESABI_DEGISTI",
} as const;

const KONTROL = /[\p{Cc}\p{Cf}\p{Cs}\p{Co}]/u;
const metin = (enAz: number, enCok: number) => z.string().trim().min(enAz).max(enCok).refine((a) => !KONTROL.test(a)).transform((a) => a.replace(/\s+/g, " "));
const dersSayisi = z.number().int().min(1).max(200);
const bosIseYok = (v: unknown) => (v === "" ? undefined : v);

/** GET /iadeler/onizleme?ogrenciPaketiId=&istenenDers= */
export const iadeOnizlemeSuzgecSemasi = z.strictObject({
  ogrenciPaketiId: kimlikSemasi,
  istenenDers: z.preprocess((v) => (v === "" || v === undefined ? undefined : Number(v)), dersSayisi.optional()),
});
/** GET /paketlerim/:id/iade-onizleme?istenenDers= */
export const ogrenciIadeOnizlemeSuzgecSemasi = z.strictObject({
  istenenDers: z.preprocess((v) => (v === "" || v === undefined ? undefined : Number(v)), dersSayisi.optional()),
});

export const iadeTalebiEkleIstegiSemasi = z.strictObject({ ogrenciPaketiId: kimlikSemasi, istenenDers: dersSayisi.optional(), gerekce: gerekceSemasi });
export const ogrenciIadeTalebiIstegiSemasi = z.strictObject({ istenenDers: dersSayisi.optional(), gerekce: metin(3, 500).optional() });
export const iadeOnaylaIstegiSemasi = z.strictObject({});
export const iadeReddetIstegiSemasi = z.strictObject({ gerekce: gerekceSemasi });
export const iadeIptalIstegiSemasi = z.strictObject({ gerekce: gerekceSemasi.optional() });
export const iadeTamamlaIstegiSemasi = z.strictObject({ bankaReferansi: metin(3, 80) });
export const iadeSuzgecSemasi = z.strictObject({
  durum: z.preprocess(bosIseYok, z.enum(IADE_DURUMLARI).optional()),
});

export const hakDuzeltmeTalebiEkleIstegiSemasi = z.strictObject({
  ogrenciPaketiId: kimlikSemasi,
  adet: z.number().int().min(-200).max(200).refine((a) => a !== 0, "adet_sifir_olamaz"),
  gerekce: gerekceSemasi,
});
export const hakDuzeltmeOnaylaIstegiSemasi = z.strictObject({});
export const hakDuzeltmeReddetIstegiSemasi = z.strictObject({ gerekce: gerekceSemasi });
export const hakDuzeltmeIptalIstegiSemasi = z.strictObject({ gerekce: gerekceSemasi.optional() });
export const hakDuzeltmeSuzgecSemasi = z.strictObject({
  durum: z.preprocess(bosIseYok, z.enum(HAK_DUZELTME_DURUMLARI).optional()),
});

/** İade önizlemesi: formül sürümü sabit, tutarlar kuruş. Karar 21: istisna nedeniyle verilmiş hak iadeleri ve verenler (verenler yalnız personel önizlemesinde). */
/* `kalanIadeDers` BU talepten SONRA kalandır: istenen ders boşken (tamamı) her zaman 0'dır. Paketin üst sınırı için `iadeEdilebilirDers` kullanın. */
export interface IadeOnizlemeGorunumu {
  ogrenciPaketiId: string; odenenNetKurus: number; paketDersSayisi: number; kullanilmayanDers: number; iadeDers: number; iadeKurus: number;
  kalanIadeDers: number; kalanIadeKurus: number; formulSurumu: number; istisnaHakSayisi: number; istisnaVerenler?: string[];
}
/** Pakette şu an iade edilebilecek toplam ders; istenen sayıdan bağımsızdır. */
export const iadeEdilebilirDers = (o: Pick<IadeOnizlemeGorunumu, "iadeDers" | "kalanIadeDers">): number => o.iadeDers + o.kalanIadeDers;
export interface IadeTalebiGorunumu {
  id: string; ogrenciPaketiId: string; ogrenciId: string; istenenDers: number; hesapKurus: number; formulSurumu: number; durum: IadeDurumu; kaynak: "ogrenci" | "personel";
  gerekce: string | null; talepEdenId: string; onaylayanId: string | null; onayAt: string | null; karar: { veren: string; at: string; neden: string | null } | null;
  bankaReferansi: string | null; tamamlayanId: string | null; tamamlanmaAt: string | null; olusmaAt: string;
}
/** Öğrencinin kendi görünümü: personel kimlikleri ve banka referansı yok. */
export interface OgrenciIadeTalebiGorunumu {
  id: string; ogrenciPaketiId: string; istenenDers: number; hesapKurus: number; durum: IadeDurumu; retNedeni: string | null; olusmaAt: string; tamamlanmaAt: string | null;
}
export interface HakDuzeltmeGorunumu {
  id: string; ogrenciPaketiId: string; ogrenciId: string; adet: number; gerekce: string; durum: HakDuzeltmeDurumu; talepEdenId: string; onaylayanId: string | null; onayAt: string | null;
  karar: { veren: string; at: string; neden: string | null } | null; olusmaAt: string;
}
/** Öğrencinin paketi (Paketlerim): kalan hak, bitiş, iade edilebilirlik. */
export interface OgrenciPaketGorunumu {
  id: string; dersTuru: "bireysel" | "grup" | null; dersSayisi: number; bakiye: number; baslangicAt: string; bitisAt: string; durum: string; telafi: boolean;
  /** Hakkın geçtiği branş; null = bütün branşlar. */
  bransAd: string | null;
  odemeDurumu: string | null; iadeEdilebilir: boolean; acikIadeTalebiId: string | null;
}
