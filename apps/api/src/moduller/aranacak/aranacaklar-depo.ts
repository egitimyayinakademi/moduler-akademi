import type { Aranacak, AramaNedeni, AramaSonucu, PaketIstegi } from "@akademi/shared";
import type { AktorTx } from "../../cekirdek/db/aktor";
import type { AranacaklarDeposu } from "./tipler";

const iso = (d: Date | null): string | null => d?.toISOString() ?? null;

/** Aranacaklar ve paket isteği (0039). Tablolara yetki yok; izin ve sahiplik DB işlevlerinde. */
export class PgAranacaklarDeposu implements AranacaklarDeposu {
  async listele(tx: AktorTx): Promise<Aranacak[]> {
    const rows = await tx<{ ogrenci_id: string; ad: string; neden: AramaNedeni; hak: number; bitis_at: Date | null; son_ders_at: Date | null; son_arama_at: Date | null; son_arama_sonucu: AramaSonucu | null }[]>`
      SELECT ogrenci_id, ad, neden, hak, bitis_at, son_ders_at, son_arama_at, son_arama_sonucu FROM kisi.aranacaklar()`;
    return rows.map((r) => ({ ogrenciId: r.ogrenci_id, ad: r.ad, neden: r.neden, hak: r.hak, bitisAt: iso(r.bitis_at), sonDersAt: iso(r.son_ders_at), sonAramaAt: iso(r.son_arama_at), sonAramaSonucu: r.son_arama_sonucu }));
  }

  async isaretle(ogrenciId: string, sonuc: AramaSonucu | null, tx: AktorTx): Promise<boolean> {
    const [r] = await tx<{ v: boolean }[]>`SELECT kisi.arama_isaretle(${ogrenciId}::uuid, ${sonuc}::text) AS v`;
    return r!.v;
  }

  async istekler(tx: AktorTx): Promise<PaketIstegi[]> {
    const rows = await tx<{ ogrenci_id: string; ad: string; olusma_at: Date; veli_istedi: boolean; kalan_hak: number }[]>`SELECT ogrenci_id, ad, olusma_at, veli_istedi, kalan_hak FROM paket.istekler()`;
    return rows.map((r) => ({ ogrenciId: r.ogrenci_id, ad: r.ad, olusmaAt: r.olusma_at.toISOString(), veliIstedi: r.veli_istedi, kalanHak: r.kalan_hak }));
  }

  async istekAcik(ogrenciId: string, tx: AktorTx): Promise<string | null> {
    const [r] = await tx<{ v: Date | null }[]>`SELECT paket.istek_acik(${ogrenciId}::uuid) AS v`;
    return iso(r!.v);
  }

  async istekGonder(ogrenciId: string, tx: AktorTx): Promise<boolean> {
    const [r] = await tx<{ v: boolean }[]>`SELECT paket.istek_gonder(${ogrenciId}::uuid) AS v`;
    return r!.v;
  }

  async istekKapat(ogrenciId: string, tx: AktorTx): Promise<boolean> {
    const [r] = await tx<{ v: boolean }[]>`SELECT paket.istek_kapat(${ogrenciId}::uuid) AS v`;
    return r!.v;
  }
}
