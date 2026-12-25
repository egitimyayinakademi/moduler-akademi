import type { AktorTx } from "../../cekirdek/db/aktor";
import type { HakDuzeltmeKaydi, IadeDeposu, IadePaketBilgisi, IadeTalebiKaydi, OgrenciPaketKaydi } from "./tipler";

interface TalepSatiri {
  id: string; ogrenci_paketi_id: string; ogrenci_id: string; istenen_ders: number; hesap_kurus: string; formul_surumu: number; durum: string; kaynak: "ogrenci" | "personel";
  gerekce: string | null; talep_eden_id: string; onaylayan_id: string | null; onay_at: Date | null; karar_veren_id: string | null; karar_at: Date | null; ret_nedeni: string | null;
  banka_referansi: string | null; tamamlayan_id: string | null; tamamlanma_at: Date | null; olusma_at: Date;
}
const talep = (r: TalepSatiri): IadeTalebiKaydi => ({
  id: r.id, ogrenciPaketiId: r.ogrenci_paketi_id, ogrenciId: r.ogrenci_id, istenenDers: r.istenen_ders, hesapKurus: Number(r.hesap_kurus), formulSurumu: r.formul_surumu,
  durum: r.durum, kaynak: r.kaynak, gerekce: r.gerekce, talepEdenId: r.talep_eden_id, onaylayanId: r.onaylayan_id, onayAt: r.onay_at, kararVerenId: r.karar_veren_id,
  kararAt: r.karar_at, retNedeni: r.ret_nedeni, bankaReferansi: r.banka_referansi, tamamlayanId: r.tamamlayan_id, tamamlanmaAt: r.tamamlanma_at, olusmaAt: r.olusma_at,
});
const TALEP_ALANLARI = `id, ogrenci_paketi_id, ogrenci_id, istenen_ders, hesap_kurus::text AS hesap_kurus, formul_surumu, durum, kaynak, gerekce, talep_eden_id, onaylayan_id, onay_at,
  karar_veren_id, karar_at, ret_nedeni, banka_referansi, tamamlayan_id, tamamlanma_at, olusma_at`;

interface DuzeltmeSatiri {
  id: string; ogrenci_paketi_id: string; ogrenci_id: string; adet: number; gerekce: string; durum: string; talep_eden_id: string; onaylayan_id: string | null; onay_at: Date | null;
  karar_veren_id: string | null; karar_at: Date | null; ret_nedeni: string | null; olusma_at: Date;
}
const duzeltme = (r: DuzeltmeSatiri): HakDuzeltmeKaydi => ({
  id: r.id, ogrenciPaketiId: r.ogrenci_paketi_id, ogrenciId: r.ogrenci_id, adet: r.adet, gerekce: r.gerekce, durum: r.durum, talepEdenId: r.talep_eden_id, onaylayanId: r.onaylayan_id,
  onayAt: r.onay_at, kararVerenId: r.karar_veren_id, kararAt: r.karar_at, retNedeni: r.ret_nedeni, olusmaAt: r.olusma_at,
});
const DUZELTME_ALANLARI = "id, ogrenci_paketi_id, ogrenci_id, adet, gerekce, durum, talep_eden_id, onaylayan_id, onay_at, karar_veren_id, karar_at, ret_nedeni, olusma_at";

/**
 * Tüm yöntemler zorunlu `AktorTx` alır (L-3). Hak ve para satırı burada YAZILMAZ: talep/karar/tamamlama SQL'de DEFINER işlevlerdedir (0024); işlevler yetkiyi, durumu,
 * talep eden ≠ onaylayan kuralını ve hesabı kendi içinde doğrular. Okumalar RLS altında (öğrenci yalnız kendi talebini görür).
 */
export class PgIadeDeposu implements IadeDeposu {
  async onizle(ogrenciPaketiId: string, istenenDers: number | null, tx: AktorTx): Promise<IadePaketBilgisi | null> {
    const [r] = await tx<{
      ogrenci_id: string; net: string; ders_sayisi_anlik: number; bitis_at: Date; telafi: boolean; odeme_id: string | null; odeme_durum: string | null;
      kullanilmayan: number; iade_ders: number | null; iade_kurus: string | null; kalan_iade_ders: number | null; kalan_kurus: string | null;
    }[]>`
      SELECT p.ogrenci_id, p.net_tutar_kurus::text AS net, p.ders_sayisi_anlik, p.bitis_at, (p.kaynak_randevu_id IS NOT NULL) AS telafi, o.id AS odeme_id, o.durum AS odeme_durum,
        greatest(0, COALESCE((SELECT sum(x.adet) FROM paket.hak_defteri x WHERE x.ogrenci_paketi_id = p.id), 0)
                  - COALESCE((SELECT sum(x.adet) FROM paket.hak_defteri x WHERE x.ogrenci_paketi_id = p.id AND x.tur IN ('telafi', 'acilis')), 0))::int AS kullanilmayan,
        h.iade_ders, h.iade_kurus::text AS iade_kurus, h.kalan_iade_ders, h.kalan_kurus::text AS kalan_kurus
      FROM paket.ogrenci_paketi p
      LEFT JOIN paket.odeme o ON o.ogrenci_paketi_id = p.id
      LEFT JOIN LATERAL paket.iade_hesapla(p.id, ${istenenDers}::integer) h ON true
      WHERE p.id = ${ogrenciPaketiId}`;
    if (!r) return null;
    return {
      ogrenciId: r.ogrenci_id, netKurus: Number(r.net), dersSayisi: r.ders_sayisi_anlik, bitisAt: r.bitis_at, telafi: r.telafi, odemeId: r.odeme_id, odemeDurumu: r.odeme_durum,
      kullanilmayanDers: r.kullanilmayan, iadeDers: r.iade_ders ?? 0, iadeKurus: Number(r.iade_kurus ?? 0), kalanIadeDers: r.kalan_iade_ders ?? 0, kalanIadeKurus: Number(r.kalan_kurus ?? 0),
    };
  }

  async istisnaHaklari(ogrenciPaketiId: string, tx: AktorTx): Promise<{ sayi: number; verenler: string[] }> {
    const rows = await tx<{ ad: string | null; n: number }[]>`
      SELECT NULLIF(btrim(k.ad || ' ' || k.soyad), '') AS ad, count(*)::int AS n
      FROM paket.hak_defteri h LEFT JOIN kimlik.kullanici k ON k.id = h.olusturan_id
      WHERE h.ogrenci_paketi_id = ${ogrenciPaketiId} AND h.tur = 'iade' AND h.neden = 'istisna'
      GROUP BY 1 ORDER BY 1`;
    return { sayi: rows.reduce((t, x) => t + x.n, 0), verenler: rows.map((x) => x.ad).filter((x): x is string => x !== null) };
  }

  async ogrenciKendisiMi(aktorId: string, ogrenciId: string, tx: AktorTx): Promise<boolean> {
    const [r] = await tx<{ v: boolean }[]>`SELECT EXISTS (SELECT 1 FROM kisi.ogrenci_profili WHERE id = ${ogrenciId} AND kullanici_id = ${aktorId} AND silindi_at IS NULL) AS v`;
    return r!.v;
  }

  async talepEt(ogrenciPaketiId: string, istenenDers: number | null, gerekce: string | null, tx: AktorTx): Promise<string> {
    const [r] = await tx<{ id: string }[]>`SELECT paket.iade_talep_et(${ogrenciPaketiId}::uuid, ${istenenDers}::integer, ${gerekce}::text) AS id`;
    return r!.id;
  }

  async kararVer(talepId: string, karar: "onayla" | "reddet" | "iptal", neden: string | null, tx: AktorTx): Promise<void> {
    await tx`SELECT paket.iade_karar_ver(${talepId}::uuid, ${karar}::text, ${neden}::text)`;
  }

  async tamamla(talepId: string, bankaReferansi: string, tx: AktorTx): Promise<void> {
    await tx`SELECT paket.iade_tamamla(${talepId}::uuid, ${bankaReferansi}::text)`;
  }

  async talepBul(id: string, tx: AktorTx): Promise<IadeTalebiKaydi | null> {
    const [r] = await tx<TalepSatiri[]>`SELECT ${tx.unsafe(TALEP_ALANLARI)} FROM paket.iade_talebi WHERE id = ${id}`;
    return r ? talep(r) : null;
  }

  async talepler(durum: string | undefined, tx: AktorTx): Promise<IadeTalebiKaydi[]> {
    const rows = await tx<TalepSatiri[]>`
      SELECT ${tx.unsafe(TALEP_ALANLARI)} FROM paket.iade_talebi WHERE (${durum ?? null}::text IS NULL OR durum = ${durum ?? null}::text)
      ORDER BY olusma_at DESC, id LIMIT 200`;
    return rows.map(talep);
  }

  async ogrenciTalepleri(tx: AktorTx): Promise<IadeTalebiKaydi[]> {
    // RLS: öğrenci yalnız kendi talebini görür; personel kimlikleri servis görünümünde atılır.
    const rows = await tx<TalepSatiri[]>`SELECT ${tx.unsafe(TALEP_ALANLARI)} FROM paket.iade_talebi ORDER BY olusma_at DESC, id LIMIT 200`;
    return rows.map(talep);
  }

  async duzeltmeEt(ogrenciPaketiId: string, adet: number, gerekce: string, tx: AktorTx): Promise<string> {
    const [r] = await tx<{ id: string }[]>`SELECT paket.hak_duzeltme_talep_et(${ogrenciPaketiId}::uuid, ${adet}::integer, ${gerekce}::text) AS id`;
    return r!.id;
  }

  async duzeltmeKarar(id: string, karar: "onayla" | "reddet" | "iptal", neden: string | null, tx: AktorTx): Promise<void> {
    await tx`SELECT paket.hak_duzeltme_karar_ver(${id}::uuid, ${karar}::text, ${neden}::text)`;
  }

  async duzeltmeBul(id: string, tx: AktorTx): Promise<HakDuzeltmeKaydi | null> {
    const [r] = await tx<DuzeltmeSatiri[]>`SELECT ${tx.unsafe(DUZELTME_ALANLARI)} FROM paket.hak_duzeltme_talebi WHERE id = ${id}`;
    return r ? duzeltme(r) : null;
  }

  async duzeltmeler(durum: string | undefined, tx: AktorTx): Promise<HakDuzeltmeKaydi[]> {
    const rows = await tx<DuzeltmeSatiri[]>`
      SELECT ${tx.unsafe(DUZELTME_ALANLARI)} FROM paket.hak_duzeltme_talebi WHERE (${durum ?? null}::text IS NULL OR durum = ${durum ?? null}::text)
      ORDER BY olusma_at DESC, id LIMIT 200`;
    return rows.map(duzeltme);
  }

  async ogrenciPaketleri(aktorId: string, tx: AktorTx): Promise<OgrenciPaketKaydi[]> {
    const rows = await tx<{
      id: string; tur: "bireysel" | "grup" | null; ders_sayisi_anlik: number; bakiye: number; baslangic_at: Date; bitis_at: Date; durum: string; telafi: boolean; brans_ad: string | null;
      odeme_durum: string | null; kalan_iade_ders: number | null; acik: string | null;
    }[]>`
      SELECT p.id, COALESCE(p.ders_turu, t.tur) AS tur, p.ders_sayisi_anlik, b.bakiye::int AS bakiye, p.baslangic_at, p.bitis_at, p.durum, (p.kaynak_randevu_id IS NOT NULL) AS telafi, br.ad AS brans_ad,
             o.durum AS odeme_durum, h.iade_ders AS kalan_iade_ders,
             (SELECT it.id FROM paket.iade_talebi it WHERE it.ogrenci_paketi_id = p.id AND it.durum IN ('bekliyor', 'onaylandi')) AS acik
      FROM paket.ogrenci_paketi p
      JOIN kisi.ogrenci_profili op ON op.id = p.ogrenci_id AND op.kullanici_id = ${aktorId} AND op.silindi_at IS NULL
      JOIN paket.paket_tanimi t ON t.id = p.paket_tanimi_id
      JOIN paket.hak_bakiye b ON b.ogrenci_paketi_id = p.id
      LEFT JOIN ders.brans br ON br.id = p.brans_id
      LEFT JOIN paket.odeme o ON o.ogrenci_paketi_id = p.id
      LEFT JOIN LATERAL paket.iade_hesapla(p.id, NULL) h ON true
      ORDER BY p.bitis_at DESC, p.id`;
    return rows.map((r) => ({
      id: r.id, dersTuru: r.tur, dersSayisi: r.ders_sayisi_anlik, bakiye: r.bakiye, baslangicAt: r.baslangic_at, bitisAt: r.bitis_at, durum: r.durum, telafi: r.telafi, bransAd: r.brans_ad,
      odemeDurumu: r.odeme_durum, acikIadeTalebiId: r.acik,
      iadeEdilebilir: !r.telafi && (r.odeme_durum === "basarili" || r.odeme_durum === "kismi_iade") && r.bitis_at.getTime() > Date.now() && (r.kalan_iade_ders ?? 0) > 0 && r.acik === null,
    }));
  }
}
