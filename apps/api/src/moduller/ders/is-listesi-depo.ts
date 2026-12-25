import type { EtkilenenOgrenci, IsKalemi, IsKalemiTuru } from "@akademi/shared";
import type { AktorTx } from "../../cekirdek/db/aktor";
import type { IsListesiDeposu } from "./tipler";

const iso = (d: Date): string => d.toISOString();
const BUGUN_TR = (tx: AktorTx) => tx`(clock_timestamp() AT TIME ZONE 'Europe/Istanbul')::date`;
const YER_TUTAN = "('onay_bekliyor','onaylandi','tamamlandi','katilmadi')";

interface Satir {
  id: string; kurs_ad: string; ogretmen_ad: string; baslangic_at: Date; bitis_at: Date; durum: IsKalemi["durum"]; sayi: number; min: number | null;
  sure_gecti: boolean | null; olay_at: Date | null;
}

const kalem = (tur: IsKalemiTuru, r: Satir): IsKalemi => ({
  tur, oturumId: r.id, kursAd: r.kurs_ad, ogretmenAd: r.ogretmen_ad, baslangicAt: iso(r.baslangic_at), bitisAt: iso(r.bitis_at), durum: r.durum, sayi: r.sayi,
  min: r.min, sureGecti: r.sure_gecti, olayAt: r.olay_at ? iso(r.olay_at) : null,
});

/** Ortak gövde: kurs adı ve öğretmen adı (ders düzeyi veri). Öğrenci adı, telefon ve kimlik hiçbir kalemde yok. */
const GOVDE = (tx: AktorTx) => tx`
  o.id, k.ad AS kurs_ad, btrim(ku.ad || ' ' || ku.soyad) AS ogretmen_ad, o.baslangic_at, o.bitis_at, o.durum`;
const KAYNAK = (tx: AktorTx) => tx`
  FROM ders.ders_oturumu o JOIN ders.kurs k ON k.id = o.kurs_id
  JOIN kisi.ogretmen_profili p ON p.id = o.ogretmen_id JOIN kimlik.kullanici ku ON ku.id = p.kullanici_id`;

/**
 * Sorgu tabanlı iş listesi (G-22, worker yok). Eşikler çağıran tarafından ayarlardan okunup verilir; zaman `clock_timestamp()`.
 * Yoklaması eksik: yayında ve bitişi geçmiş (tamamlanmamış) ders; yoklama penceresi kapandıysa `sure_gecti` (öğretmen yazamaz, G-21).
 * Min altı: yalnız grup, başlangıca `min_katilimci.kontrol_saat` kala yer tutan sayı asgarinin altında (boş bireysel boşluk iş değildir).
 * Yapamadı: öğretmen iptali, telafiye alınan öğrenci var, son `geriGun` gün. Planı değişti: yayında, başlamamış, planı son `geriGun` günde değişti,
 * değişiklikten önce randevu alan ya da çakışma yüzünden telafiye alınan öğrenci var (etkilenenler listesiyle aynı küme).
 */
export class PgIsListesiDeposu implements IsListesiDeposu {
  async kalemler(g: { turler: readonly IsKalemiTuru[]; girmeSaat: number; minKontrolSaat: number; geriGun: number; yoklamaGeriGun: number; limit: number }, tx: AktorTx): Promise<IsKalemi[]> {
    const sonuc: IsKalemi[] = [];
    const lim = g.limit + 1;
    if (g.turler.includes("yoklama_eksik")) {
      const rows = await tx<Satir[]>`
        SELECT ${GOVDE(tx)},
          (SELECT count(*)::int FROM ders.randevu r WHERE r.oturum_id = o.id AND r.durum IN ('onay_bekliyor','onaylandi')
             AND NOT EXISTS (SELECT 1 FROM ders.yoklama y WHERE y.randevu_id = r.id)) AS sayi,
          NULL::int AS min, (clock_timestamp() > o.bitis_at + make_interval(hours => ${g.girmeSaat}::int)) AS sure_gecti, NULL::timestamptz AS olay_at
        ${KAYNAK(tx)}
        WHERE o.durum = 'yayinda' AND o.bitis_at <= clock_timestamp() AND o.bitis_at >= clock_timestamp() - make_interval(days => ${g.yoklamaGeriGun}::int)
          AND EXISTS (SELECT 1 FROM ders.randevu r WHERE r.oturum_id = o.id AND r.durum IN ('onay_bekliyor','onaylandi')
                        AND NOT EXISTS (SELECT 1 FROM ders.yoklama y WHERE y.randevu_id = r.id))
        ORDER BY o.bitis_at DESC, o.id LIMIT ${lim}`;
      sonuc.push(...rows.map((r) => kalem("yoklama_eksik", r)));
    }
    if (g.turler.includes("min_alti")) {
      const rows = await tx<Satir[]>`
        SELECT ${GOVDE(tx)}, s.n AS sayi, o.min_kontenjan::int AS min, NULL::boolean AS sure_gecti, NULL::timestamptz AS olay_at
        ${KAYNAK(tx)}
        CROSS JOIN LATERAL (SELECT count(*)::int AS n FROM ders.randevu r WHERE r.oturum_id = o.id AND r.durum IN ${tx.unsafe(YER_TUTAN)}) s
        WHERE o.durum = 'yayinda' AND o.tur = 'grup' AND o.baslangic_at > clock_timestamp()
          AND o.baslangic_at <= clock_timestamp() + make_interval(hours => ${g.minKontrolSaat}::int) AND s.n < o.min_kontenjan
        ORDER BY o.baslangic_at, o.id LIMIT ${lim}`;
      sonuc.push(...rows.map((r) => kalem("min_alti", r)));
    }
    if (g.turler.includes("yapamadi")) {
      const rows = await tx<Satir[]>`
        SELECT ${GOVDE(tx)}, s.n AS sayi, NULL::int AS min, NULL::boolean AS sure_gecti, o.guncelleme_at AS olay_at
        ${KAYNAK(tx)}
        CROSS JOIN LATERAL (SELECT count(*)::int AS n FROM ders.iptal_olayi i WHERE i.oturum_id = o.id AND i.kaynak = 'ogretmen_yapamadi') s
        WHERE o.durum = 'iptal' AND o.iptal_kaynak = 'ogretmen' AND s.n > 0 AND o.guncelleme_at >= clock_timestamp() - make_interval(days => ${g.geriGun}::int)
        ORDER BY o.guncelleme_at DESC, o.id LIMIT ${lim}`;
      sonuc.push(...rows.map((r) => kalem("yapamadi", r)));
    }
    if (g.turler.includes("plan_degisti")) {
      const rows = await tx<Satir[]>`
        SELECT ${GOVDE(tx)}, s.n AS sayi, NULL::int AS min, NULL::boolean AS sure_gecti, o.plan_degisti_at AS olay_at
        ${KAYNAK(tx)}
        CROSS JOIN LATERAL (
          SELECT count(*)::int AS n FROM ders.randevu r
          LEFT JOIN ders.iptal_olayi io ON io.randevu_id = r.id
          WHERE r.oturum_id = o.id AND ((r.durum IN ('onay_bekliyor','onaylandi') AND r.olusma_at < o.plan_degisti_at) OR (r.durum = 'telafi_bekliyor' AND io.kaynak = 'akademi'))
        ) s
        WHERE o.durum = 'yayinda' AND o.plan_degisti_at IS NOT NULL AND o.baslangic_at > clock_timestamp() AND s.n > 0
          AND o.plan_degisti_at >= clock_timestamp() - make_interval(days => ${g.geriGun}::int)
        ORDER BY o.baslangic_at, o.id LIMIT ${lim}`;
      sonuc.push(...rows.map((r) => kalem("plan_degisti", r)));
    }
    return sonuc;
  }

  async etkilenenler(oturumId: string, telefonlu: boolean, tx: AktorTx): Promise<EtkilenenOgrenci[]> {
    // Telefon tabloları yalnız izin varsa birleştirilir; yetkisiz istekte sorgu telefona hiç dokunmaz.
    const telefonSecim = telefonlu
      ? tx`CASE WHEN ys.y <> 'yas_18_ustu' AND vt.telefon IS NOT NULL THEN vt.telefon ELSE ok.telefon END AS telefon,
           CASE WHEN ys.y <> 'yas_18_ustu' AND vt.telefon IS NOT NULL THEN 'veli' WHEN ok.telefon IS NOT NULL THEN 'ogrenci' END AS telefon_kaynagi`
      : tx`NULL::text AS telefon, NULL::text AS telefon_kaynagi`;
    const telefonBirlesim = telefonlu
      ? tx`LEFT JOIN kimlik.kullanici ok ON ok.id = op.kullanici_id
           LEFT JOIN LATERAL (
             SELECT vk.telefon FROM kisi.veli_ogrenci vo JOIN kisi.veli v ON v.id = vo.veli_id AND v.silindi_at IS NULL JOIN kimlik.kullanici vk ON vk.id = v.kullanici_id
             WHERE vo.ogrenci_id = op.id AND vo.bitis_at IS NULL ORDER BY vo.birincil DESC, vo.eklenme_at, vo.id LIMIT 1) vt ON true`
      : tx``;
    const rows = await tx<{
      id: string; ogrenci_ad: string; yas_sinifi: EtkilenenOgrenci["yasSinifi"]; durum: EtkilenenOgrenci["durum"]; kaynak: string | null;
      telefon: string | null; telefon_kaynagi: "ogrenci" | "veli" | null;
    }[]>`
      SELECT r.id, btrim(op.ad || ' ' || op.soyad) AS ogrenci_ad, ys.y AS yas_sinifi, r.durum, io.kaynak, ${telefonSecim}
      FROM ders.randevu r
      JOIN ders.ders_oturumu o ON o.id = r.oturum_id
      JOIN kisi.ogrenci_profili op ON op.id = r.ogrenci_id
      CROSS JOIN LATERAL (SELECT kisi.yas_sinifi(op.dogum_tarihi, ${BUGUN_TR(tx)}) AS y) ys
      LEFT JOIN ders.iptal_olayi io ON io.randevu_id = r.id
      ${telefonBirlesim}
      WHERE r.oturum_id = ${oturumId}
        AND (io.kaynak IN ('akademi','ogretmen_yapamadi','plan_itirazi')
             OR (r.durum IN ('onay_bekliyor','onaylandi') AND o.durum = 'yayinda' AND o.plan_degisti_at IS NOT NULL AND r.olusma_at < o.plan_degisti_at))
      ORDER BY op.ad, op.soyad, r.id`;
    return rows.map((r) => ({
      randevuId: r.id, ogrenciAd: r.ogrenci_ad, yasSinifi: r.yas_sinifi, durum: r.durum, kaynak: r.kaynak,
      ...(telefonlu ? { telefon: r.telefon, telefonKaynagi: r.telefon_kaynagi } : {}),
    }));
  }
}
