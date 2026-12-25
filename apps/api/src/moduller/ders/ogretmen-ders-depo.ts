import type { OgretmenDersKaydi, YoklamaDurumu } from "@akademi/shared";
import type { AktorTx } from "../../cekirdek/db/aktor";
import type { OgretmenDersDeposu, OgretmenDersSatiri } from "./tipler";

const iso = (d: Date): string => d.toISOString();
/** `kisi.yas_sinifi` varsayılanı veritabanı saat dilimini kullanır; Türkiye günü açıkça verilir (02/10). */
const BUGUN_TR = (tx: AktorTx) => tx`(clock_timestamp() AT TIME ZONE 'Europe/Istanbul')::date`;

interface Satir {
  id: string; ogretmen_id: string; kurs_id: string; brans_id: string; kurs_ad: string; baslangic_at: Date; bitis_at: Date; sure_dk: number; tur: "bireysel" | "grup";
  durum: OgretmenDersSatiri["durum"]; iptal_kaynak: string | null; kayit_sayisi: number; yoklama_eksik: number;
}
const satir = (r: Satir): OgretmenDersSatiri => ({
  id: r.id, ogretmenId: r.ogretmen_id, kursId: r.kurs_id, bransId: r.brans_id, kursAd: r.kurs_ad, baslangicAt: iso(r.baslangic_at), bitisAt: iso(r.bitis_at),
  sureDk: r.sure_dk, tur: r.tur, durum: r.durum, iptalKaynak: r.iptal_kaynak, kayitSayisi: r.kayit_sayisi, yoklamaEksik: r.yoklama_eksik,
});

/** Öğretmene bağlantı, ödeme, iletişim ve öğrenci kimliği taşınmaz: yalnız ders alanları ve sayılar. */
const SECIM = (tx: AktorTx) => tx`
  o.id, o.ogretmen_id, o.kurs_id, k.brans_id, k.ad AS kurs_ad, o.baslangic_at, o.bitis_at, o.sure_dk, o.tur, o.durum, o.iptal_kaynak,
  (SELECT count(*)::int FROM ders.randevu r WHERE r.oturum_id = o.id AND r.durum IN ('onay_bekliyor','onaylandi','tamamlandi','katilmadi')) AS kayit_sayisi,
  (SELECT count(*)::int FROM ders.randevu r WHERE r.oturum_id = o.id AND r.durum IN ('onay_bekliyor','onaylandi')
     AND NOT EXISTS (SELECT 1 FROM ders.yoklama y WHERE y.randevu_id = r.id)) AS yoklama_eksik`;
const KAYNAK = (tx: AktorTx) => tx`FROM ders.ders_oturumu o JOIN ders.kurs k ON k.id = o.kurs_id`;

export class PgOgretmenDersDeposu implements OgretmenDersDeposu {
  async ogretmenKimligi(kullaniciId: string, tx: AktorTx, yalnizAktif = false): Promise<string | null> {
    const [r] = await tx<{ id: string }[]>`
      SELECT id FROM kisi.ogretmen_profili WHERE kullanici_id = ${kullaniciId} AND silindi_at IS NULL AND (NOT ${yalnizAktif}::boolean OR durum = 'aktif')`;
    return r ? r.id : null;
  }

  async oturumOgrenciIdleri(oturumId: string, tx: AktorTx): Promise<string[]> {
    const rows = await tx<{ ogrenci_id: string }[]>`
      SELECT DISTINCT ogrenci_id FROM ders.randevu WHERE oturum_id = ${oturumId} AND durum IN ('onay_bekliyor','onaylandi','tamamlandi','katilmadi')`;
    return rows.map((r) => r.ogrenci_id);
  }

  async bugun(tx: AktorTx): Promise<string> {
    const [r] = await tx<{ g: string }[]>`SELECT to_char((clock_timestamp() AT TIME ZONE 'Europe/Istanbul')::date, 'YYYY-MM-DD') AS g`;
    return r!.g;
  }

  /** Öğretmenin taslak olmayan dersleri (taslak yayınlanmamış plandır, öğretmene görünmez). */
  async program(g: { ogretmenId: string; bas: string; bit: string }, limit: number, tx: AktorTx): Promise<OgretmenDersSatiri[]> {
    const rows = await tx<Satir[]>`
      SELECT ${SECIM(tx)} ${KAYNAK(tx)}
      WHERE o.ogretmen_id = ${g.ogretmenId} AND o.durum <> 'taslak'
        AND o.baslangic_at >= ${g.bas}::timestamptz AND o.baslangic_at < ${g.bit}::timestamptz
      ORDER BY o.baslangic_at, o.id LIMIT ${limit}`;
    return rows.map(satir);
  }

  async oku(id: string, tx: AktorTx): Promise<OgretmenDersSatiri | null> {
    const [r] = await tx<Satir[]>`SELECT ${SECIM(tx)} ${KAYNAK(tx)} WHERE o.id = ${id}`;
    return r ? satir(r) : null;
  }

  async kayitlar(oturumId: string, tx: AktorTx): Promise<OgretmenDersKaydi[]> {
    const rows = await tx<{
      id: string; ogrenci_ad: string; yas_sinifi: OgretmenDersKaydi["yasSinifi"]; durum: OgretmenDersKaydi["durum"]; y_durum: YoklamaDurumu | null; y_surum: number | null;
    }[]>`
      SELECT r.id, btrim(op.ad || ' ' || op.soyad) AS ogrenci_ad, kisi.yas_sinifi(op.dogum_tarihi, ${BUGUN_TR(tx)}) AS yas_sinifi, r.durum,
             y.durum AS y_durum, y.surum AS y_surum
      FROM ders.randevu r
      JOIN kisi.ogrenci_profili op ON op.id = r.ogrenci_id
      LEFT JOIN LATERAL (SELECT yy.durum, yy.surum FROM ders.yoklama yy WHERE yy.randevu_id = r.id ORDER BY yy.surum DESC LIMIT 1) y ON true
      WHERE r.oturum_id = ${oturumId} AND r.durum IN ('onay_bekliyor','onaylandi','tamamlandi','katilmadi')
      ORDER BY op.ad, op.soyad, r.id`;
    return rows.map((r) => ({
      randevuId: r.id, ogrenciAd: r.ogrenci_ad, yasSinifi: r.yas_sinifi, durum: r.durum,
      yoklama: r.y_durum && r.y_surum !== null ? { durum: r.y_durum, surum: r.y_surum } : null,
    }));
  }

  async aktifRandevulariKilitle(oturumId: string, tx: AktorTx): Promise<{ id: string; ogrenciAd: string }[]> {
    // Kilit yalnız randevu satırında (OF r), ad için profil okunur; sıra `id` (02/6).
    const rows = await tx<{ id: string; ogrenci_ad: string }[]>`
      SELECT r.id, btrim(op.ad || ' ' || op.soyad) AS ogrenci_ad
      FROM ders.randevu r JOIN kisi.ogrenci_profili op ON op.id = r.ogrenci_id
      WHERE r.oturum_id = ${oturumId} AND r.durum IN ('onay_bekliyor','onaylandi')
      ORDER BY r.id FOR NO KEY UPDATE OF r`;
    return rows.map((r) => ({ id: r.id, ogrenciAd: r.ogrenci_ad }));
  }

  async yoklamaEkle(g: { randevuId: string; durum: YoklamaDurumu; girenId: string }, tx: AktorTx): Promise<void> {
    // surum 0: tetikleyici randevu kilidi altında gerçek sürümü atar (istemci değeri ezilir).
    await tx`INSERT INTO ders.yoklama (randevu_id, surum, durum, duzeltme, giren_id) VALUES (${g.randevuId}, 0, ${g.durum}, false, ${g.girenId})`;
  }

  async yoklamaRandevulariniKilitle(oturumId: string, tx: AktorTx) {
    // Kilit yalnız randevu satırında; sıra `id` (02/6). Güncel yoklama kilitsiz okunur (yoklama yalnız ekleme, sürümü randevu kilidi altında atanır).
    const rows = await tx<{ id: string; ogrenci_ad: string; durum: "onay_bekliyor" | "onaylandi" | "tamamlandi" | "katilmadi"; y_durum: YoklamaDurumu | null }[]>`
      SELECT r.id, btrim(op.ad || ' ' || op.soyad) AS ogrenci_ad, r.durum,
             (SELECT yy.durum FROM ders.yoklama yy WHERE yy.randevu_id = r.id ORDER BY yy.surum DESC LIMIT 1) AS y_durum
      FROM ders.randevu r JOIN kisi.ogrenci_profili op ON op.id = r.ogrenci_id
      WHERE r.oturum_id = ${oturumId} AND r.durum IN ('onay_bekliyor','onaylandi','tamamlandi','katilmadi')
      ORDER BY r.id FOR NO KEY UPDATE OF r`;
    return rows.map((r) => ({ id: r.id, ogrenciAd: r.ogrenci_ad, durum: r.durum, yoklama: r.y_durum }));
  }

  async yoklamaDuzeltmeEkle(g: { randevuId: string; durum: YoklamaDurumu; girenId: string; gerekce: string }, tx: AktorTx): Promise<void> {
    await tx`INSERT INTO ders.yoklama (randevu_id, surum, durum, duzeltme, gerekce, giren_id) VALUES (${g.randevuId}, 0, ${g.durum}, true, ${g.gerekce}, ${g.girenId})`;
  }

  async tamamla(oturumId: string, tx: AktorTx): Promise<void> {
    await tx`
      UPDATE ders.ders_oturumu SET durum = 'tamamlandi', tamamlanma_at = now(), surum = surum + 1, guncelleme_at = now() WHERE id = ${oturumId}`;
  }
}
