import type { CocukOdemesi, CocukOzeti } from "@akademi/shared";
import type { AktorTx } from "../db/aktor";
import type { CocukDeposu } from "./arayuzler";

/**
 * Veli paneli okumaları. Bağ koşulu her sorguda: aktif bağlantı + veli silinmemiş + çocuk silinmemiş + 18 yaş altı (yaş Europe/Istanbul gününe göre).
 * Ödeme okuması RLS'e (`odeme_oku`: veli bağlısı) ek olarak bağ koşuluyla süzülür; dekont, ret nedeni, referans ve banka alanı seçilmez.
 */
export class PgCocukDeposu implements CocukDeposu {
  async cocuklar(aktorId: string, tx: AktorTx): Promise<CocukOzeti[]> {
    return tx<CocukOzeti[]>`
      SELECT op.id, op.ad FROM kisi.veli v
        JOIN kisi.veli_ogrenci vo ON vo.veli_id = v.id AND vo.bitis_at IS NULL
        JOIN kisi.ogrenci_profili op ON op.id = vo.ogrenci_id AND op.silindi_at IS NULL
       WHERE v.kullanici_id = ${aktorId} AND v.silindi_at IS NULL
         AND kisi.yas_sinifi(op.dogum_tarihi, (clock_timestamp() AT TIME ZONE 'Europe/Istanbul')::date) <> 'yas_18_ustu'
       ORDER BY op.ad, op.id`;
  }

  async bagli(aktorId: string, ogrenciId: string, tx: AktorTx): Promise<boolean> {
    const [r] = await tx<{ v: boolean }[]>`
      SELECT EXISTS (
        SELECT 1 FROM kisi.veli v
          JOIN kisi.veli_ogrenci vo ON vo.veli_id = v.id AND vo.bitis_at IS NULL AND vo.ogrenci_id = ${ogrenciId}
          JOIN kisi.ogrenci_profili op ON op.id = vo.ogrenci_id AND op.silindi_at IS NULL
         WHERE v.kullanici_id = ${aktorId} AND v.silindi_at IS NULL
           AND kisi.yas_sinifi(op.dogum_tarihi, (clock_timestamp() AT TIME ZONE 'Europe/Istanbul')::date) <> 'yas_18_ustu') AS v`;
    return r!.v;
  }

  async odemeler(ogrenciId: string, limit: number, tx: AktorTx): Promise<CocukOdemesi[]> {
    const rows = await tx<{ id: string; ders_sayisi: number; ders_turu: "bireysel" | "grup"; tutar_kurus: string; yontem: "havale" | "elden" | "kart"; durum: string; olusma_at: Date }[]>`
      SELECT o.id, s.ders_sayisi_anlik AS ders_sayisi, s.ders_turu, o.tutar_kurus, o.yontem, o.durum, o.olusma_at
        FROM paket.odeme o JOIN paket.satis s ON s.id = o.satis_id
       WHERE o.ogrenci_id = ${ogrenciId}
       ORDER BY o.olusma_at DESC, o.id LIMIT ${limit}`;
    return rows.map((r) => ({ id: r.id, dersSayisi: r.ders_sayisi, dersTuru: r.ders_turu, tutarKurus: Number(r.tutar_kurus), yontem: r.yontem, durum: r.durum, olusmaAt: r.olusma_at.toISOString() }));
  }
}
