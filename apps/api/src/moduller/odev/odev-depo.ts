import type { DersOdevi, OgrenciOdevi } from "@akademi/shared";
import type { AktorTx } from "../../cekirdek/db/aktor";
import type { OdevDeposu } from "./tipler";

/** Ödev (0034). Tablolara yetki yok; her çağrı aktörü denetleyen DEFINER işlevden geçer. */
export class PgOdevDeposu implements OdevDeposu {
  async oku(oturumId: string, tx: AktorTx): Promise<DersOdevi | null> {
    const [o] = await tx<{ verilebilir: boolean; metin: string | null; son_tarih: string | null; guncelleme_at: Date | null }[]>`
      SELECT verilebilir, metin, to_char(son_tarih, 'YYYY-MM-DD') AS son_tarih, guncelleme_at FROM ders.odev_oku(${oturumId})`;
    if (!o) return null;
    const yapan = o.metin === null ? [] : await tx<{ ogrenci_id: string; ad: string; yapildi_at: Date | null }[]>`SELECT ogrenci_id, ad, yapildi_at FROM ders.odev_yapanlar(${oturumId})`;
    return {
      verilebilir: o.verilebilir,
      odev: o.metin === null ? null : { metin: o.metin, sonTarih: o.son_tarih, guncellemeAt: o.guncelleme_at!.toISOString() },
      ogrenciler: yapan.map((y) => ({ ogrenciId: y.ogrenci_id, ad: y.ad, yapildiAt: y.yapildi_at?.toISOString() ?? null })),
    };
  }

  async yaz(oturumId: string, metin: string, sonTarih: string | null, tx: AktorTx): Promise<boolean> {
    const [r] = await tx<{ v: boolean }[]>`SELECT ders.odev_yaz(${oturumId}::uuid, ${metin}, ${sonTarih}::date) AS v`;
    return r!.v;
  }

  async kaldir(oturumId: string, tx: AktorTx): Promise<boolean> {
    const [r] = await tx<{ v: boolean }[]>`SELECT ders.odev_kaldir(${oturumId}::uuid) AS v`;
    return r!.v;
  }

  async ogrenciOdevleri(ogrenciId: string, limit: number, tx: AktorTx): Promise<OgrenciOdevi[]> {
    const rows = await tx<{ oturum_id: string; kurs_ad: string; ogretmen_ad: string; baslangic_at: Date; metin: string; son_tarih: string | null; yapildi_at: Date | null; isaretlenebilir: boolean }[]>`
      SELECT d.oturum_id, k.ad AS kurs_ad, btrim(ou.ad || ' ' || ou.soyad) AS ogretmen_ad, o.baslangic_at, d.metin, to_char(d.son_tarih, 'YYYY-MM-DD') AS son_tarih, d.yapildi_at, d.isaretlenebilir
        FROM ders.ogrenci_odevleri(${ogrenciId}) d
        JOIN ders.ders_oturumu o ON o.id = d.oturum_id JOIN ders.kurs k ON k.id = o.kurs_id
        JOIN kisi.ogretmen_profili p ON p.id = o.ogretmen_id JOIN kimlik.kullanici ou ON ou.id = p.kullanici_id
       ORDER BY o.baslangic_at DESC, d.oturum_id LIMIT ${limit}`;
    return rows.map((r) => ({
      oturumId: r.oturum_id, kursAd: r.kurs_ad, ogretmenAd: r.ogretmen_ad, dersAt: r.baslangic_at.toISOString(), metin: r.metin, sonTarih: r.son_tarih,
      yapildiAt: r.yapildi_at?.toISOString() ?? null, isaretlenebilir: r.isaretlenebilir,
    }));
  }

  async isaretle(oturumId: string, ogrenciId: string, yapildi: boolean, tx: AktorTx): Promise<void> {
    await tx`SELECT ders.odev_isaretle(${oturumId}::uuid, ${ogrenciId}::uuid, ${yapildi})`;
  }
}
