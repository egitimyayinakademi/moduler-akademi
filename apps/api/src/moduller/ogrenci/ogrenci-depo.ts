import { AZ_HAK, ODEME_ACIK_DURUMLARI, ON_SEKIZE_GIRIS_GUN, YAKIN_BITIS_GUN, type HakKirilimi, type OgrenciSuzgeci } from "@akademi/shared";
import type { AktorTx } from "../../cekirdek/db/aktor";
import type { OgrenciAyrintiKaydi, OgrenciDeposu, OgrenciHedefi, OgrenciListeKaydi, OgrenciRandevuKaydi, OgrenciSatirKaydi, OgrenciVeliKaydi, VeliBulgusu, VeliIletisimKaydi, VeliListeKaydi } from "./tipler";

/** LIKE joker karakterlerini kaçırır: arama metni kalıp olarak yorumlanmasın. */
const kalip = (ara: string | undefined): string | null => (ara ? `%${ara.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null);

interface SatirR { id: string; ad: string; soyad: string; dogum_tarihi: string; hesap_durumu: string; yaklasan: string | null }

const satir = (r: SatirR): OgrenciSatirKaydi => ({
  id: r.id, ad: r.ad, soyad: r.soyad, dogumTarihi: r.dogum_tarihi, hesapDurumu: r.hesap_durumu, yaklasanDers: r.yaklasan,
});

/** Zorunlu `AktorTx` (L-3). Parola özeti ve veli numarası hiçbir sorguda öğrenci görünümüne seçilmez. */
export class PgOgrenciDeposu implements OgrenciDeposu {
  async listele(s: { ara?: string | undefined; suzgec?: OgrenciSuzgeci | undefined; limit: number; sayfa: number }, odemeAcik: boolean, tx: AktorTx): Promise<OgrenciListeKaydi[]> {
    const k = kalip(s.ara);
    const odeme = odemeAcik
      ? tx`(SELECT count(*)::int FROM paket.odeme od WHERE od.ogrenci_id = o.id AND od.durum IN ${tx([...ODEME_ACIK_DURUMLARI])})`
      : tx`NULL::int`;
    const suzgec = s.suzgec === undefined ? tx`` : tx`AND o.hesap_durumu NOT IN ('pasif', 'arsiv') AND ${
      s.suzgec === "hakki_yok" ? tx`COALESCE(h.kalan, 0) <= 0`
      : s.suzgec === "azalan" ? tx`h.kalan > 0 AND (h.kalan <= ${AZ_HAK} OR (h.bitis AT TIME ZONE 'Europe/Istanbul')::date - (now() AT TIME ZONE 'Europe/Istanbul')::date <= ${YAKIN_BITIS_GUN})`
      : odemeAcik ? tx`EXISTS (SELECT 1 FROM paket.odeme od WHERE od.ogrenci_id = o.id AND od.durum IN ${tx([...ODEME_ACIK_DURUMLARI])})` : tx`false`}`;
    const rows = await tx<(SatirR & { kalan_hak: number; hak_bitis: Date | null; biten_hak: number; bekleyen_odeme: number | null })[]>`
      SELECT o.id, o.ad, o.soyad, o.dogum_tarihi::text AS dogum_tarihi, o.hesap_durumu,
             (SELECT min(lower(r.zaman_araligi)) FROM ders.randevu r
               WHERE r.ogrenci_id = o.id AND r.durum = 'onaylandi' AND lower(r.zaman_araligi) > now())::text AS yaklasan,
             COALESCE(h.kalan, 0)::int AS kalan_hak, h.bitis AS hak_bitis, COALESCE(h.biten, 0)::int AS biten_hak, ${odeme} AS bekleyen_odeme
      FROM kisi.ogrenci_profili o
      LEFT JOIN LATERAL (
        SELECT sum(k.bakiye) AS kalan, min(k.bitis_at) AS bitis, sum(k.bakiye) FILTER (WHERE (k.bitis_at AT TIME ZONE 'Europe/Istanbul')::date = k.ilk_gun) AS biten
          FROM (SELECT x.bakiye, x.bitis_at, (min(x.bitis_at) OVER () AT TIME ZONE 'Europe/Istanbul')::date AS ilk_gun FROM paket.kullanilabilir_hak x WHERE x.ogrenci_id = o.id) k) h ON true
      WHERE o.silindi_at IS NULL AND (${k}::text IS NULL OR (o.ad || ' ' || o.soyad) ILIKE ${k}::text) ${suzgec}
      ORDER BY o.ad, o.soyad, o.id
      LIMIT ${s.limit} OFFSET ${s.sayfa * s.limit}`;
    return rows.map((r) => ({ ...satir(r), kalanHak: r.kalan_hak, hakBitisAt: r.hak_bitis?.toISOString() ?? null, bitenHak: r.biten_hak, bekleyenOdeme: r.bekleyen_odeme }));
  }

  async ayrinti(id: string, tx: AktorTx): Promise<OgrenciAyrintiKaydi | null> {
    const [r] = await tx<(SatirR & { kullanici_id: string | null; eposta: string | null; telefon: string | null; kvkk: string | null; k_durum: string | null })[]>`
      SELECT o.id, o.ad, o.soyad, o.dogum_tarihi::text AS dogum_tarihi, o.hesap_durumu, o.kullanici_id, k.eposta, k.telefon, k.durum AS k_durum,
             o.kvkk_onay_at::text AS kvkk,
             (SELECT min(lower(r.zaman_araligi)) FROM ders.randevu r
               WHERE r.ogrenci_id = o.id AND r.durum = 'onaylandi' AND lower(r.zaman_araligi) > now())::text AS yaklasan
      FROM kisi.ogrenci_profili o LEFT JOIN kimlik.kullanici k ON k.id = o.kullanici_id
      WHERE o.id = ${id} AND o.silindi_at IS NULL`;
    return r ? { ...satir(r), kullaniciId: r.kullanici_id, eposta: r.eposta, telefon: r.telefon, kvkkOnayTarihi: r.kvkk, davetBekliyor: r.k_durum === "davet_bekliyor" } : null;
  }

  async veliler(ogrenciId: string, tx: AktorTx): Promise<OgrenciVeliKaydi[]> {
    const rows = await tx<{ veli_id: string; ad: string; soyad: string; iliski_turu: string; birincil: boolean; davet_bekliyor: boolean; eposta_var: boolean }[]>`
      SELECT v.id AS veli_id, k.ad, k.soyad, vo.iliski_turu, vo.birincil, k.durum = 'davet_bekliyor' AS davet_bekliyor, k.eposta IS NOT NULL AS eposta_var
      FROM kisi.veli_ogrenci vo JOIN kisi.veli v ON v.id = vo.veli_id JOIN kimlik.kullanici k ON k.id = v.kullanici_id
      WHERE vo.ogrenci_id = ${ogrenciId} AND vo.bitis_at IS NULL AND v.silindi_at IS NULL
      ORDER BY vo.birincil DESC, vo.eklenme_at, vo.id`;
    return rows.map((r) => ({ veliId: r.veli_id, ad: r.ad, soyad: r.soyad, iliski: r.iliski_turu, birincil: r.birincil, davetBekliyor: r.davet_bekliyor, epostaVar: r.eposta_var }));
  }

  async randevular(ogrenciId: string, tx: AktorTx): Promise<OgrenciRandevuKaydi[]> {
    const rows = await tx<{ id: string; baslangic: string; durum: string; ders_ad: string }[]>`
      SELECT r.id, lower(r.zaman_araligi)::text AS baslangic, r.durum, ku.ad AS ders_ad
      FROM ders.randevu r JOIN ders.ders_oturumu d ON d.id = r.oturum_id JOIN ders.kurs ku ON ku.id = d.kurs_id
      WHERE r.ogrenci_id = ${ogrenciId}
      ORDER BY lower(r.zaman_araligi) DESC, r.id LIMIT 20`;
    return rows.map((r) => ({ id: r.id, baslangic: r.baslangic, durum: r.durum, dersAd: r.ders_ad }));
  }

  async haklar(ogrenciId: string, tx: AktorTx): Promise<HakKirilimi[]> {
    const rows = await tx<{ brans_ad: string | null; ders_turu: "bireysel" | "grup"; adet: number; bitis: Date }[]>`
      SELECT b.ad AS brans_ad, h.ders_turu, sum(h.bakiye)::int AS adet, min(h.bitis_at) AS bitis
        FROM paket.kullanilabilir_hak h LEFT JOIN ders.brans b ON b.id = h.brans_id
       WHERE h.ogrenci_id = ${ogrenciId} GROUP BY h.brans_id, b.ad, h.ders_turu ORDER BY min(h.bitis_at), b.ad NULLS LAST, h.ders_turu`;
    return rows.map((r) => ({ bransAd: r.brans_ad, dersTuru: r.ders_turu, adet: r.adet, bitisAt: r.bitis.toISOString() }));
  }

  async kilitle(id: string, tx: AktorTx): Promise<OgrenciHedefi | null> {
    const [r] = await tx<{ id: string; dogum: string; hesap_durumu: string; kullanici_id: string | null }[]>`
      SELECT id, dogum_tarihi::text AS dogum, hesap_durumu, kullanici_id FROM kisi.ogrenci_profili WHERE id = ${id} AND silindi_at IS NULL FOR UPDATE`;
    return r ? { id: r.id, dogumTarihi: r.dogum, hesapDurumu: r.hesap_durumu, kullaniciId: r.kullanici_id } : null;
  }

  async yinelenenVarMi(ad: string, soyad: string, dogumTarihi: string, tx: AktorTx): Promise<boolean> {
    const rows = await tx`
      SELECT 1 FROM kisi.ogrenci_profili
      WHERE silindi_at IS NULL AND lower(ad) = lower(${ad}) AND lower(soyad) = lower(${soyad}) AND dogum_tarihi = ${dogumTarihi}::date LIMIT 1`;
    return rows.length > 0;
  }

  async hesapAc(g: { ad: string; soyad: string; eposta: string; telefon: string | null; verenId: string }, tx: AktorTx): Promise<string> {
    const [k] = await tx<{ id: string }[]>`
      INSERT INTO kimlik.kullanici (eposta, telefon, ad, soyad, durum) VALUES (${g.eposta}, ${g.telefon}, ${g.ad}, ${g.soyad}, 'davet_bekliyor') RETURNING id`;
    await tx`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod, veren_id) VALUES (${k!.id}, 'ogrenci', ${g.verenId})`;
    return k!.id;
  }

  async profilEkle(g: { kullaniciId: string | null; ad: string; soyad: string; dogumTarihi: string; hesapDurumu: string; kvkkOnayTarihi: string | null }, tx: AktorTx): Promise<string> {
    const [p] = await tx<{ id: string }[]>`
      INSERT INTO kisi.ogrenci_profili (kullanici_id, ad, soyad, dogum_tarihi, hesap_durumu, kvkk_onay_at)
      VALUES (${g.kullaniciId}, ${g.ad}, ${g.soyad}, ${g.dogumTarihi}::date, ${g.hesapDurumu}, ${g.kvkkOnayTarihi}::date) RETURNING id`;
    return p!.id;
  }

  async hesapBagla(ogrenciId: string, kullaniciId: string, kvkkOnayTarihi: string, tx: AktorTx): Promise<void> {
    await tx`
      UPDATE kisi.ogrenci_profili SET kullanici_id = ${kullaniciId}, hesap_durumu = 'aktif', kvkk_onay_at = COALESCE(kvkk_onay_at, ${kvkkOnayTarihi}::date)
       WHERE id = ${ogrenciId} AND kullanici_id IS NULL`;
  }

  async veliBulTelefon(telefon: string, tx: AktorTx): Promise<VeliBulgusu | null> {
    const [r] = await tx<{ veli_id: string; ad: string; soyad: string }[]>`
      SELECT v.id AS veli_id, k.ad, k.soyad
      FROM kimlik.kullanici k JOIN kisi.veli v ON v.kullanici_id = k.id
      WHERE kimlik.telefon_normalize(k.telefon) = kimlik.telefon_normalize(${telefon}) AND k.silindi_at IS NULL AND v.silindi_at IS NULL`;
    return r ? { veliId: r.veli_id, ad: r.ad, soyad: r.soyad } : null;
  }

  async veliKilitle(veliId: string, tx: AktorTx): Promise<VeliBulgusu | null> {
    const [r] = await tx<{ veli_id: string; ad: string; soyad: string }[]>`
      SELECT v.id AS veli_id, k.ad, k.soyad
      FROM kisi.veli v JOIN kimlik.kullanici k ON k.id = v.kullanici_id
      WHERE v.id = ${veliId} AND v.silindi_at IS NULL AND k.silindi_at IS NULL AND k.durum IN ('davet_bekliyor', 'aktif') FOR UPDATE OF v`;
    return r ? { veliId: r.veli_id, ad: r.ad, soyad: r.soyad } : null;
  }

  async veliHesapAc(g: { ad: string; soyad: string; eposta: string | null; telefon: string; verenId: string }, tx: AktorTx): Promise<string> {
    const [k] = await tx<{ id: string }[]>`
      INSERT INTO kimlik.kullanici (eposta, telefon, ad, soyad, durum) VALUES (${g.eposta}, ${g.telefon}, ${g.ad}, ${g.soyad}, 'davet_bekliyor') RETURNING id`;
    await tx`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod, veren_id) VALUES (${k!.id}, 'veli', ${g.verenId})`;
    const [v] = await tx<{ id: string }[]>`INSERT INTO kisi.veli (kullanici_id) VALUES (${k!.id}) RETURNING id`;
    return v!.id;
  }

  async aktifBagSayisi(ogrenciId: string, tx: AktorTx): Promise<number> {
    const [r] = await tx<{ n: number }[]>`SELECT count(*)::int AS n FROM kisi.veli_ogrenci WHERE ogrenci_id = ${ogrenciId} AND bitis_at IS NULL`;
    return r?.n ?? 0;
  }

  async bagVarMi(veliId: string, ogrenciId: string, tx: AktorTx): Promise<boolean> {
    return (await tx`SELECT 1 FROM kisi.veli_ogrenci WHERE veli_id = ${veliId} AND ogrenci_id = ${ogrenciId} AND bitis_at IS NULL`).length > 0;
  }

  async bagEkle(g: { veliId: string; ogrenciId: string; iliski: string; birincil: boolean; gerekce: string | null; ekleyenId: string }, tx: AktorTx): Promise<void> {
    await tx`
      INSERT INTO kisi.veli_ogrenci (veli_id, ogrenci_id, iliski_turu, birincil, gerekce, ekleyen_id)
      VALUES (${g.veliId}, ${g.ogrenciId}, ${g.iliski}, ${g.birincil}, ${g.gerekce}, ${g.ekleyenId})`;
  }

  async veliListele(s: { ara?: string | undefined; limit: number; sayfa: number }, tx: AktorTx): Promise<VeliListeKaydi[]> {
    const k = kalip(s.ara);
    const rows = await tx<{ id: string; ad: string; soyad: string; telefon: string | null; eposta: string | null; cocuklar: { id: string; ad: string; soyad: string; dogumTarihi: string }[] }[]>`
      SELECT v.id, k.ad, k.soyad, k.telefon, k.eposta,
             COALESCE((SELECT json_agg(json_build_object('id', o.id, 'ad', o.ad, 'soyad', o.soyad, 'dogumTarihi', o.dogum_tarihi::text) ORDER BY o.ad, o.id)
                       FROM kisi.veli_ogrenci vo JOIN kisi.ogrenci_profili o ON o.id = vo.ogrenci_id
                       WHERE vo.veli_id = v.id AND vo.bitis_at IS NULL AND o.silindi_at IS NULL), '[]'::json) AS cocuklar
      FROM kisi.veli v JOIN kimlik.kullanici k ON k.id = v.kullanici_id
      WHERE v.silindi_at IS NULL AND k.silindi_at IS NULL AND (${k}::text IS NULL OR (k.ad || ' ' || k.soyad) ILIKE ${k}::text)
      ORDER BY k.ad, k.soyad, v.id
      LIMIT ${s.limit} OFFSET ${s.sayfa * s.limit}`;
    return rows.map((r) => ({ id: r.id, ad: r.ad, soyad: r.soyad, telefon: r.telefon, eposta: r.eposta, cocuklar: r.cocuklar }));
  }

  async veliIletisim(veliId: string, tx: AktorTx): Promise<VeliIletisimKaydi | null> {
    const [r] = await tx<{ telefon: string | null; eposta: string | null; uygun: boolean }[]>`
      SELECT k.telefon, k.eposta,
             EXISTS (SELECT 1 FROM kisi.veli_ogrenci vo JOIN kisi.ogrenci_profili o ON o.id = vo.ogrenci_id
                      WHERE vo.veli_id = v.id AND vo.bitis_at IS NULL AND o.silindi_at IS NULL AND kisi.yas_sinifi(o.dogum_tarihi) <> 'yas_18_ustu') AS uygun
        FROM kisi.veli v JOIN kimlik.kullanici k ON k.id = v.kullanici_id
       WHERE v.id = ${veliId} AND v.silindi_at IS NULL AND k.silindi_at IS NULL`;
    return r ? { telefon: r.telefon, eposta: r.eposta, uygun: r.uygun } : null;
  }

  async bagKilitle(veliId: string, ogrenciId: string, tx: AktorTx): Promise<{ bagId: string; birincil: boolean } | null> {
    const [r] = await tx<{ id: string; birincil: boolean }[]>`
      SELECT id, birincil FROM kisi.veli_ogrenci WHERE veli_id = ${veliId} AND ogrenci_id = ${ogrenciId} AND bitis_at IS NULL FOR UPDATE`;
    return r ? { bagId: r.id, birincil: r.birincil } : null;
  }

  async bagKapat(bagId: string, tx: AktorTx): Promise<void> {
    await tx`UPDATE kisi.veli_ogrenci SET bitis_at = now() WHERE id = ${bagId} AND bitis_at IS NULL`;
  }

  async birincilDegistir(g: { eskiBagId: string; yeniBagId: string; gerekce: string }, tx: AktorTx): Promise<void> {
    await tx`UPDATE kisi.veli_ogrenci SET birincil = false, gerekce = ${g.gerekce} WHERE id = ${g.eskiBagId} AND bitis_at IS NULL`;
    await tx`UPDATE kisi.veli_ogrenci SET birincil = true WHERE id = ${g.yeniBagId} AND bitis_at IS NULL`;
  }

  async veliHedefiVarMi(ogrenciId: string, tx: AktorTx): Promise<boolean> {
    const [r] = await tx<{ var: boolean }[]>`
      SELECT EXISTS (
        SELECT 1 FROM kisi.ogrenci_profili o
          JOIN kisi.veli_ogrenci vo ON vo.ogrenci_id = o.id AND vo.bitis_at IS NULL AND vo.birincil
          JOIN kisi.veli v ON v.id = vo.veli_id AND v.silindi_at IS NULL
          JOIN kimlik.kullanici vk ON vk.id = v.kullanici_id AND vk.silindi_at IS NULL AND vk.durum IN ('davet_bekliyor','aktif')
         WHERE o.id = ${ogrenciId} AND o.silindi_at IS NULL
           AND kisi.yas_sinifi(o.dogum_tarihi, (now() AT TIME ZONE 'Europe/Istanbul')::date) = 'yas_13_17'
           AND kimlik.telefon_normalize(vk.telefon) IS NOT NULL) AS var`;
    return r!.var;
  }

  async veliHesabiKilitle(veliId: string, tx: AktorTx): Promise<{ kullaniciId: string; telefon: string | null } | null> {
    const [r] = await tx<{ kullanici_id: string; telefon: string | null }[]>`
      SELECT k.id AS kullanici_id, k.telefon FROM kisi.veli v JOIN kimlik.kullanici k ON k.id = v.kullanici_id
       WHERE v.id = ${veliId} AND v.silindi_at IS NULL AND k.silindi_at IS NULL FOR NO KEY UPDATE OF k`;
    return r ? { kullaniciId: r.kullanici_id, telefon: r.telefon } : null;
  }

  async telefonYaz(kullaniciId: string, telefon: string, tx: AktorTx): Promise<void> {
    await tx`UPDATE kimlik.kullanici SET telefon = ${telefon} WHERE id = ${kullaniciId}`;
  }

  async veliHedefOgrencileri(veliId: string, tx: AktorTx): Promise<string[]> {
    const rows = await tx<{ kullanici_id: string }[]>`
      SELECT ok.id AS kullanici_id
        FROM kisi.veli_ogrenci vo
        JOIN kisi.ogrenci_profili o ON o.id = vo.ogrenci_id AND o.silindi_at IS NULL AND o.kullanici_id IS NOT NULL
        JOIN kimlik.kullanici ok ON ok.id = o.kullanici_id
       WHERE vo.veli_id = ${veliId} AND vo.bitis_at IS NULL AND vo.birincil
         AND kimlik.telefon_normalize(ok.telefon) IS NULL`;
    return rows.map((r) => r.kullanici_id);
  }

  async iletisimYaz(kullaniciId: string, g: { eposta?: string; telefon?: string }, tx: AktorTx): Promise<void> {
    if (g.eposta !== undefined) await tx`UPDATE kimlik.kullanici SET eposta = ${g.eposta} WHERE id = ${kullaniciId}`;
    if (g.telefon !== undefined) await tx`UPDATE kimlik.kullanici SET telefon = ${g.telefon} WHERE id = ${kullaniciId}`;
  }

  async oturumVeKodlariKapat(kullaniciId: string, tx: AktorTx): Promise<void> {
    await tx`UPDATE kimlik.oturum SET iptal_at = now() WHERE kullanici_id = ${kullaniciId} AND iptal_at IS NULL`;
    await tx`UPDATE kimlik.dogrulama_kodu SET bitis_at = now() WHERE kullanici_id = ${kullaniciId} AND kullanildi_at IS NULL AND bitis_at > now()`;
  }

  async personelRoluVarMi(kullaniciId: string, tx: AktorTx): Promise<boolean> {
    const [r] = await tx<{ var: boolean }[]>`
      SELECT EXISTS (SELECT 1 FROM kimlik.kullanici_rol WHERE kullanici_id = ${kullaniciId} AND (bitis_at IS NULL OR bitis_at > now())
                       AND rol_kod IN ('super_yonetici','yonetici','planlama','finans','destek')) AS var`;
    return r!.var;
  }

  async dogumTarihiYaz(ogrenciId: string, dogumTarihi: string, tx: AktorTx): Promise<void> {
    await tx`UPDATE kisi.ogrenci_profili SET dogum_tarihi = ${dogumTarihi}::date, guncelleme_at = now() WHERE id = ${ogrenciId}`;
  }

  async isKalemleri(limit: number, tx: AktorTx): Promise<{ tur: string; ogrenciId: string; ad: string; soyad: string; kalanGun: number | null }[]> {
    const rows = await tx<{ tur: string; id: string; ad: string; soyad: string; kalan: number | null }[]>`
      WITH bugun AS (SELECT (now() AT TIME ZONE 'Europe/Istanbul')::date AS g),
      o AS (
        SELECT p.id, p.ad, p.soyad, p.dogum_tarihi, p.hesap_durumu, p.kullanici_id, k.telefon AS kendi, p.olusma_at,
               kisi.yas_sinifi(p.dogum_tarihi, (SELECT g FROM bugun)) AS sinif
          FROM kisi.ogrenci_profili p LEFT JOIN kimlik.kullanici k ON k.id = p.kullanici_id AND k.silindi_at IS NULL
         WHERE p.silindi_at IS NULL
      ),
      hedefli AS (
        SELECT DISTINCT vo.ogrenci_id AS id
          FROM kisi.veli_ogrenci vo
          JOIN kisi.veli v ON v.id = vo.veli_id AND v.silindi_at IS NULL
          JOIN kimlik.kullanici vk ON vk.id = v.kullanici_id AND vk.silindi_at IS NULL AND vk.durum IN ('davet_bekliyor','aktif')
         WHERE vo.bitis_at IS NULL AND vo.birincil AND kimlik.telefon_normalize(vk.telefon) IS NOT NULL
      ),
      kalemler AS (
        SELECT 'hesap_acilabilir' AS tur, id, ad, soyad, NULL::int AS kalan, olusma_at FROM o
         WHERE hesap_durumu = 'girissiz' AND kullanici_id IS NULL AND sinif <> 'yas_13_alti'
        UNION ALL
        SELECT 'on_sekize_giriyor', id, ad, soyad, ((dogum_tarihi + interval '18 years')::date - (SELECT g FROM bugun))::int, olusma_at FROM o
         WHERE kullanici_id IS NOT NULL AND sinif = 'yas_13_17' AND kimlik.telefon_normalize(kendi) IS NULL
           AND (dogum_tarihi + interval '18 years')::date - (SELECT g FROM bugun) <= ${ON_SEKIZE_GIRIS_GUN}
        UNION ALL
        SELECT 'kod_gonderilemiyor', id, ad, soyad, NULL, olusma_at FROM o
         WHERE kullanici_id IS NOT NULL AND hesap_durumu = 'aktif' AND kimlik.telefon_normalize(kendi) IS NULL
           AND NOT (sinif = 'yas_13_17' AND id IN (SELECT id FROM hedefli))
      )
      SELECT tur, id, ad, soyad, kalan FROM (
        SELECT *, row_number() OVER (PARTITION BY tur ORDER BY kalan NULLS LAST, olusma_at DESC, id) AS sira FROM kalemler
      ) x WHERE sira <= ${limit} ORDER BY tur, sira`;
    return rows.map((r) => ({ tur: r.tur, ogrenciId: r.id, ad: r.ad, soyad: r.soyad, kalanGun: r.kalan }));
  }
}
