import type { DersRaporuGun, DersRaporuOgretmen, FinansRaporu, FinansRaporuGun, FinansRaporuYontem, HakedisSatiri, OgretmenUcretiEkle } from "@akademi/shared";
import type { AktorTx } from "../../cekirdek/db/aktor";
import type { RaporDeposu } from "./tipler";

const TR = "Europe/Istanbul";
/** Tahsilat sayılan durumlar: onay verilmiş ödeme (sonradan iade sürecine girmiş olsa da brüt tahsilattır). */
const TAHSIL_DURUMLARI = ["basarili", "iade_bekliyor", "kismi_iade", "tam_iade"];
const ACIK_DURUMLAR = ["bekleniyor", "kontrol", "eksik_bilgi", "tutar_uyusmazligi", "yanlis_hesap"];

/** Temel raporlar. Salt okuma toplulaştırmaları; kişisel veri yok (öğretmen adı hariç). Aralık [bas, bit] gün, uçlar dahil. */
export class PgRaporDeposu implements RaporDeposu {
  async bugun(tx: AktorTx): Promise<string> {
    const [r] = await tx<{ g: string }[]>`SELECT to_char((clock_timestamp() AT TIME ZONE ${TR})::date, 'YYYY-MM-DD') AS g`;
    return r!.g;
  }

  async dersGunleri(bas: string, bit: string, tx: AktorTx): Promise<DersRaporuGun[]> {
    const rows = await tx<{ gun: string; planli: number; tamamlanan: number; iptal: number; randevu: number }[]>`
      WITH g AS (SELECT d::date AS gun FROM generate_series(${bas}::date, ${bit}::date, interval '1 day') AS d),
           o AS (
             SELECT (baslangic_at AT TIME ZONE ${TR})::date AS gun, id, durum FROM ders.ders_oturumu
              WHERE baslangic_at >= (${bas}::date)::timestamp AT TIME ZONE ${TR} AND baslangic_at < (${bit}::date + 1)::timestamp AT TIME ZONE ${TR}),
           r AS (
             SELECT o.gun, count(*)::int AS n FROM o JOIN ders.randevu rd ON rd.oturum_id = o.id
              WHERE o.durum <> 'iptal' AND rd.durum IN ('onay_bekliyor','onaylandi','tamamlandi','katilmadi') GROUP BY o.gun)
      SELECT to_char(g.gun, 'YYYY-MM-DD') AS gun,
             count(*) FILTER (WHERE o.durum = 'yayinda')::int AS planli,
             count(*) FILTER (WHERE o.durum = 'tamamlandi')::int AS tamamlanan,
             count(*) FILTER (WHERE o.durum = 'iptal')::int AS iptal,
             coalesce(max(r.n), 0)::int AS randevu
        FROM g LEFT JOIN o ON o.gun = g.gun LEFT JOIN r ON r.gun = g.gun
       GROUP BY g.gun ORDER BY g.gun`;
    return rows;
  }

  async dersOgretmenleri(bas: string, bit: string, tx: AktorTx): Promise<DersRaporuOgretmen[]> {
    const rows = await tx<{ ogretmen_id: string; ad: string; planli: number; tamamlanan: number; iptal: number }[]>`
      SELECT o.ogretmen_id, k.ad || ' ' || k.soyad AS ad,
             count(*) FILTER (WHERE o.durum = 'yayinda')::int AS planli,
             count(*) FILTER (WHERE o.durum = 'tamamlandi')::int AS tamamlanan,
             count(*) FILTER (WHERE o.durum = 'iptal')::int AS iptal
        FROM ders.ders_oturumu o
        JOIN kisi.ogretmen_profili p ON p.id = o.ogretmen_id
        JOIN kimlik.kullanici k ON k.id = p.kullanici_id
       WHERE o.durum IN ('yayinda','tamamlandi','iptal')
         AND o.baslangic_at >= (${bas}::date)::timestamp AT TIME ZONE ${TR} AND o.baslangic_at < (${bit}::date + 1)::timestamp AT TIME ZONE ${TR}
       GROUP BY o.ogretmen_id, k.ad, k.soyad ORDER BY k.ad, k.soyad, o.ogretmen_id`;
    return rows.map((r) => ({ ogretmenId: r.ogretmen_id, ad: r.ad, planli: r.planli, tamamlanan: r.tamamlanan, iptal: r.iptal }));
  }

  async minKatilimciIptali(bas: string, bit: string, tx: AktorTx): Promise<number> {
    const [r] = await tx<{ n: number }[]>`
      SELECT count(*)::int AS n FROM ders.ders_oturumu
       WHERE durum = 'iptal' AND iptal_kaynak = 'min_katilimci'
         AND baslangic_at >= (${bas}::date)::timestamp AT TIME ZONE ${TR} AND baslangic_at < (${bit}::date + 1)::timestamp AT TIME ZONE ${TR}`;
    return r?.n ?? 0;
  }

  /** Gün gün brüt tahsilat ve tamamlanan iade. İade tutarı `hesap_kurus`: `paket.iade_tamamla` deftere aynı tutarı yazar, farklıysa tamamlamaz (0024). */
  async tahsilatGunleri(bas: string, bit: string, tx: AktorTx): Promise<FinansRaporuGun[]> {
    return tx<FinansRaporuGun[]>`
      WITH g AS (SELECT d::date AS gun FROM generate_series(${bas}::date, ${bit}::date, interval '1 day') AS d),
           o AS (
             SELECT (karar_at AT TIME ZONE ${TR})::date AS gun, tutar_kurus FROM paket.odeme
              WHERE durum = ANY (${TAHSIL_DURUMLARI}::text[])
                AND karar_at >= (${bas}::date)::timestamp AT TIME ZONE ${TR} AND karar_at < (${bit}::date + 1)::timestamp AT TIME ZONE ${TR}),
           ot AS (SELECT gun, count(*)::int AS adet, sum(tutar_kurus) AS kurus FROM o GROUP BY gun),
           it AS (
             SELECT (tamamlanma_at AT TIME ZONE ${TR})::date AS gun, count(*)::int AS adet, sum(hesap_kurus) AS kurus FROM paket.iade_talebi
              WHERE durum = 'tamamlandi'
                AND tamamlanma_at >= (${bas}::date)::timestamp AT TIME ZONE ${TR} AND tamamlanma_at < (${bit}::date + 1)::timestamp AT TIME ZONE ${TR}
              GROUP BY 1)
      SELECT to_char(g.gun, 'YYYY-MM-DD') AS gun, coalesce(ot.adet, 0) AS adet, coalesce(ot.kurus, 0)::float8 AS kurus,
             coalesce(it.adet, 0) AS "iadeAdet", coalesce(it.kurus, 0)::float8 AS "iadeKurus"
        FROM g LEFT JOIN ot ON ot.gun = g.gun LEFT JOIN it ON it.gun = g.gun ORDER BY g.gun`;
  }

  async tahsilatYontemleri(bas: string, bit: string, tx: AktorTx): Promise<FinansRaporuYontem[]> {
    return tx<FinansRaporuYontem[]>`
      SELECT yontem, count(*)::int AS adet, sum(tutar_kurus)::float8 AS kurus FROM paket.odeme
       WHERE durum = ANY (${TAHSIL_DURUMLARI}::text[])
         AND karar_at >= (${bas}::date)::timestamp AT TIME ZONE ${TR} AND karar_at < (${bit}::date + 1)::timestamp AT TIME ZONE ${TR}
       GROUP BY yontem ORDER BY yontem`;
  }

  async bekleyenOdemeler(tx: AktorTx): Promise<FinansRaporu["bekleyen"]> {
    const [r] = await tx<{ adet: number; kurus: number; en_eski: Date | null }[]>`
      SELECT count(*)::int AS adet, coalesce(sum(tutar_kurus), 0)::float8 AS kurus, min(olusma_at) AS en_eski FROM paket.odeme
       WHERE durum = ANY (${ACIK_DURUMLAR}::text[])`;
    return { adet: r?.adet ?? 0, kurus: r?.kurus ?? 0, enEskiAt: r?.en_eski ? r.en_eski.toISOString() : null };
  }

  /** Ders tutarı `dersHakedisi` (shared) ile aynı: her ders ayrı, kuruşa yarım yukarı. Ücretler RLS ile yalnız `rapor.finans.goruntule` sahibine görünür. */
  async hakedis(bas: string, bit: string, tx: AktorTx): Promise<HakedisSatiri[]> {
    type Ucret = { kurus: number | null; bas: string | null };
    const rows = await tx<{ ogretmen_id: string; ad: string; ders: number; dakika: number; kurus: number; ucretsiz: number; b_kurus: Ucret["kurus"]; b_bas: Ucret["bas"]; g_kurus: Ucret["kurus"]; g_bas: Ucret["bas"] }[]>`
      WITH d AS (
        SELECT o.ogretmen_id, o.sure_dk, u.saat_kurus
          FROM ders.ders_oturumu o
          LEFT JOIN LATERAL (
            SELECT x.saat_kurus FROM kisi.ogretmen_ucreti x
             WHERE x.ogretmen_id = o.ogretmen_id AND x.ders_turu = o.tur AND x.gecerli_bas <= (o.baslangic_at AT TIME ZONE ${TR})::date
             ORDER BY x.gecerli_bas DESC, x.id DESC LIMIT 1) u ON true
         WHERE o.durum = 'tamamlandi'
           AND o.baslangic_at >= (${bas}::date)::timestamp AT TIME ZONE ${TR} AND o.baslangic_at < (${bit}::date + 1)::timestamp AT TIME ZONE ${TR}),
      t AS (
        SELECT ogretmen_id, count(*)::int AS ders, sum(sure_dk)::int AS dakika,
               coalesce(sum((saat_kurus::bigint * sure_dk + 30) / 60), 0)::float8 AS kurus, count(*) FILTER (WHERE saat_kurus IS NULL)::int AS ucretsiz
          FROM d GROUP BY ogretmen_id),
      g AS (
        SELECT DISTINCT ON (ogretmen_id, ders_turu) ogretmen_id, ders_turu, saat_kurus, to_char(gecerli_bas, 'YYYY-MM-DD') AS bas
          FROM kisi.ogretmen_ucreti WHERE gecerli_bas <= (clock_timestamp() AT TIME ZONE ${TR})::date
         ORDER BY ogretmen_id, ders_turu, gecerli_bas DESC, id DESC)
      SELECT p.id AS ogretmen_id, btrim(k.ad || ' ' || k.soyad) AS ad, coalesce(t.ders, 0) AS ders, coalesce(t.dakika, 0) AS dakika, coalesce(t.kurus, 0) AS kurus,
             coalesce(t.ucretsiz, 0) AS ucretsiz, gb.saat_kurus AS b_kurus, gb.bas AS b_bas, gg.saat_kurus AS g_kurus, gg.bas AS g_bas
        FROM kisi.ogretmen_profili p JOIN kimlik.kullanici k ON k.id = p.kullanici_id
        LEFT JOIN t ON t.ogretmen_id = p.id
        LEFT JOIN g gb ON gb.ogretmen_id = p.id AND gb.ders_turu = 'bireysel'
        LEFT JOIN g gg ON gg.ogretmen_id = p.id AND gg.ders_turu = 'grup'
       WHERE t.ogretmen_id IS NOT NULL OR k.durum = 'aktif'
       ORDER BY k.ad, k.soyad, p.id`;
    const ucret = (kurus: number | null, b: string | null) => (kurus !== null && b !== null ? { saatKurus: kurus, gecerliBas: b } : null);
    return rows.map((r) => ({
      ogretmenId: r.ogretmen_id, ad: r.ad, dersSayisi: r.ders, dakika: r.dakika, kurus: r.kurus, ucretsizDers: r.ucretsiz,
      ucret: { bireysel: ucret(r.b_kurus, r.b_bas), grup: ucret(r.g_kurus, r.g_bas) },
    }));
  }

  async ucretEkle(g: OgretmenUcretiEkle & { ekleyenId: string }, tx: AktorTx): Promise<boolean> {
    const [v] = await tx<{ v: boolean }[]>`SELECT EXISTS (SELECT 1 FROM kisi.ogretmen_profili WHERE id = ${g.ogretmenId}) AS v`;
    if (!v!.v) return false;
    await tx`INSERT INTO kisi.ogretmen_ucreti (ogretmen_id, ders_turu, saat_kurus, gecerli_bas, ekleyen_id) VALUES (${g.ogretmenId}, ${g.tur}, ${g.saatKurus}, ${g.gecerliBas}::date, ${g.ekleyenId})`;
    return true;
  }
}
