import type { AktorTx } from "../db/aktor";
import type { OgrenciAyrintiKaydi, OgrenciDeposu, OgrenciHedefi, OgrenciRandevuKaydi, OgrenciSatirKaydi, OgrenciVeliKaydi, VeliBulgusu, VeliListeKaydi } from "./arayuzler";

/** LIKE joker karakterlerini kaçırır: arama metni kalıp olarak yorumlanmasın. */
const kalip = (ara: string | undefined): string | null => (ara ? `%${ara.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null);

interface SatirR { id: string; ad: string; soyad: string; dogum_tarihi: string; hesap_durumu: string; yaklasan: string | null }

const satir = (r: SatirR): OgrenciSatirKaydi => ({
  id: r.id, ad: r.ad, soyad: r.soyad, dogumTarihi: r.dogum_tarihi, hesapDurumu: r.hesap_durumu, yaklasanDers: r.yaklasan,
});

/** Zorunlu `AktorTx` (L-3). Parola özeti ve veli numarası hiçbir sorguda öğrenci görünümüne seçilmez. */
export class PgOgrenciDeposu implements OgrenciDeposu {
  async listele(s: { ara?: string | undefined; limit: number; sayfa: number }, tx: AktorTx): Promise<OgrenciSatirKaydi[]> {
    const k = kalip(s.ara);
    const rows = await tx<SatirR[]>`
      SELECT o.id, o.ad, o.soyad, o.dogum_tarihi::text AS dogum_tarihi, o.hesap_durumu,
             (SELECT min(lower(r.zaman_araligi)) FROM ders.randevu r
               WHERE r.ogrenci_id = o.id AND r.durum = 'onaylandi' AND lower(r.zaman_araligi) > now())::text AS yaklasan
      FROM kisi.ogrenci_profili o
      WHERE o.silindi_at IS NULL AND (${k}::text IS NULL OR (o.ad || ' ' || o.soyad) ILIKE ${k}::text)
      ORDER BY o.ad, o.soyad, o.id
      LIMIT ${s.limit} OFFSET ${s.sayfa * s.limit}`;
    return rows.map(satir);
  }

  async ayrinti(id: string, tx: AktorTx): Promise<OgrenciAyrintiKaydi | null> {
    const [r] = await tx<(SatirR & { kullanici_id: string | null; eposta: string | null; telefon: string | null; kvkk: string | null })[]>`
      SELECT o.id, o.ad, o.soyad, o.dogum_tarihi::text AS dogum_tarihi, o.hesap_durumu, o.kullanici_id, k.eposta, k.telefon,
             o.kvkk_onay_at::text AS kvkk,
             (SELECT min(lower(r.zaman_araligi)) FROM ders.randevu r
               WHERE r.ogrenci_id = o.id AND r.durum = 'onaylandi' AND lower(r.zaman_araligi) > now())::text AS yaklasan
      FROM kisi.ogrenci_profili o LEFT JOIN kimlik.kullanici k ON k.id = o.kullanici_id
      WHERE o.id = ${id} AND o.silindi_at IS NULL`;
    return r ? { ...satir(r), kullaniciId: r.kullanici_id, eposta: r.eposta, telefon: r.telefon, kvkkOnayTarihi: r.kvkk } : null;
  }

  async veliler(ogrenciId: string, tx: AktorTx): Promise<OgrenciVeliKaydi[]> {
    const rows = await tx<{ veli_id: string; ad: string; soyad: string; iliski_turu: string; birincil: boolean }[]>`
      SELECT v.id AS veli_id, k.ad, k.soyad, vo.iliski_turu, vo.birincil
      FROM kisi.veli_ogrenci vo JOIN kisi.veli v ON v.id = vo.veli_id JOIN kimlik.kullanici k ON k.id = v.kullanici_id
      WHERE vo.ogrenci_id = ${ogrenciId} AND vo.bitis_at IS NULL AND v.silindi_at IS NULL
      ORDER BY vo.birincil DESC, vo.eklenme_at, vo.id`;
    return rows.map((r) => ({ veliId: r.veli_id, ad: r.ad, soyad: r.soyad, iliski: r.iliski_turu, birincil: r.birincil }));
  }

  async randevular(ogrenciId: string, tx: AktorTx): Promise<OgrenciRandevuKaydi[]> {
    const rows = await tx<{ id: string; baslangic: string; durum: string; ders_ad: string }[]>`
      SELECT r.id, lower(r.zaman_araligi)::text AS baslangic, r.durum, ku.ad AS ders_ad
      FROM ders.randevu r JOIN ders.ders_oturumu d ON d.id = r.oturum_id JOIN ders.kurs ku ON ku.id = d.kurs_id
      WHERE r.ogrenci_id = ${ogrenciId}
      ORDER BY lower(r.zaman_araligi) DESC, r.id LIMIT 20`;
    return rows.map((r) => ({ id: r.id, baslangic: r.baslangic, durum: r.durum, dersAd: r.ders_ad }));
  }

  async kullanilabilirHak(ogrenciId: string, tx: AktorTx): Promise<number> {
    const [r] = await tx<{ n: string }[]>`SELECT COALESCE(sum(bakiye), 0)::text AS n FROM paket.kullanilabilir_hak WHERE ogrenci_id = ${ogrenciId}`;
    return Number(r?.n ?? 0);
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

  async profilEkle(g: { kullaniciId: string | null; ad: string; soyad: string; dogumTarihi: string; hesapDurumu: string; kvkkOnayTarihi: string }, tx: AktorTx): Promise<string> {
    const [p] = await tx<{ id: string }[]>`
      INSERT INTO kisi.ogrenci_profili (kullanici_id, ad, soyad, dogum_tarihi, hesap_durumu, kvkk_onay_at)
      VALUES (${g.kullaniciId}, ${g.ad}, ${g.soyad}, ${g.dogumTarihi}::date, ${g.hesapDurumu}, ${g.kvkkOnayTarihi}::date) RETURNING id`;
    return p!.id;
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
}
