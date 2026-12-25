import { ODEME_ACIK_DURUMLARI, type CocukOdemesi, type CocukOzeti } from "@akademi/shared";
import type { AktorTx } from "../../cekirdek/db/aktor";
import type { CocukDeposu } from "./tipler";

/**
 * Veli paneli okumaları. Bağ koşulu her sorguda: aktif bağlantı + veli silinmemiş + çocuk silinmemiş + 18 yaş altı (yaş Europe/Istanbul gününe göre).
 * Ödeme okuması RLS'e (`odeme_oku`: veli bağlısı) ek olarak bağ koşuluyla süzülür; dekontun kendisi, ret nedeni ve personel kimliği seçilmez.
 * Eşleştirme kodu ve finans notu yalnız ödeme açıkken döner: veli ödemeyi yapacak kişidir (kararlar/17).
 */
export class PgCocukDeposu implements CocukDeposu {
  async cocuklar(aktorId: string, tx: AktorTx): Promise<CocukOzeti[]> {
    return tx<CocukOzeti[]>`
      SELECT op.id, op.ad, ders.rls_veli_randevu(op.id) AS "randevuAlabilir", ders.rls_veli_odeme(op.id) AS "odemeYapabilir",
             (SELECT COALESCE(sum(h.bakiye), 0)::int FROM paket.kullanilabilir_hak h WHERE h.ogrenci_id = op.id) AS "kalanHak",
             (SELECT to_char(min(h.bitis_at) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') FROM paket.kullanilabilir_hak h WHERE h.ogrenci_id = op.id) AS "hakBitisAt",
             (SELECT COALESCE(sum(h.bakiye), 0)::int FROM paket.kullanilabilir_hak h WHERE h.ogrenci_id = op.id
                AND (h.bitis_at AT TIME ZONE 'Europe/Istanbul')::date = (SELECT (min(x.bitis_at) AT TIME ZONE 'Europe/Istanbul')::date FROM paket.kullanilabilir_hak x WHERE x.ogrenci_id = op.id)) AS "bitenHak",
             (SELECT COALESCE(jsonb_agg(jsonb_build_object('bransAd', g.ad, 'dersTuru', g.ders_turu, 'adet', g.adet, 'bitisAt', to_char(g.bitis AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')) ORDER BY g.bitis, g.ad, g.ders_turu), '[]'::jsonb)
                FROM (SELECT b.ad, h.ders_turu, sum(h.bakiye)::int AS adet, min(h.bitis_at) AS bitis FROM paket.kullanilabilir_hak h LEFT JOIN ders.brans b ON b.id = h.brans_id
                       WHERE h.ogrenci_id = op.id GROUP BY h.brans_id, b.ad, h.ders_turu) g) AS haklar
        FROM kisi.veli v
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

  async randevuAlabilir(ogrenciId: string, tx: AktorTx): Promise<boolean> {
    const [r] = await tx<{ v: boolean }[]>`SELECT ders.rls_veli_randevu(${ogrenciId}) AS v`;
    return r!.v;
  }

  async odemeYapabilir(ogrenciId: string, tx: AktorTx): Promise<boolean> {
    const [r] = await tx<{ v: boolean }[]>`SELECT ders.rls_veli_odeme(${ogrenciId}) AS v`;
    return r!.v;
  }

  async odemeler(ogrenciId: string, limit: number, tx: AktorTx): Promise<CocukOdemesi[]> {
    const rows = await tx<{ id: string; ders_sayisi: number; ders_turu: "bireysel" | "grup"; tutar_kurus: string; yontem: "havale" | "elden" | "kart"; durum: string; olusma_at: Date; eslestirme_kodu: string | null; ara_not: string | null; dekont_var: boolean }[]>`
      SELECT o.eslestirme_kodu, o.ara_not, EXISTS (SELECT 1 FROM paket.dekont d WHERE d.odeme_id = o.id) AS dekont_var, o.id, s.ders_sayisi_anlik AS ders_sayisi, s.ders_turu, o.tutar_kurus, o.yontem, o.durum, o.olusma_at
        FROM paket.odeme o JOIN paket.satis s ON s.id = o.satis_id
       WHERE o.ogrenci_id = ${ogrenciId}
       ORDER BY o.olusma_at DESC, o.id LIMIT ${limit}`;
    const acik = (d: string) => ODEME_ACIK_DURUMLARI.includes(d as never);
    return rows.map((r) => ({
      eslestirmeKodu: acik(r.durum) ? r.eslestirme_kodu : null, araNot: acik(r.durum) ? r.ara_not : null, dekontVar: r.dekont_var, kartlaOdenebilir: false,
      id: r.id, dersSayisi: r.ders_sayisi, dersTuru: r.ders_turu, tutarKurus: Number(r.tutar_kurus), yontem: r.yontem, durum: r.durum, olusmaAt: r.olusma_at.toISOString(),
    }));
  }
}
