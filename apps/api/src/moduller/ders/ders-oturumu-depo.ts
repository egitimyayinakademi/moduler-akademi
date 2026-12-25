import type { AktorTx } from "../../cekirdek/db/aktor";
import type { DersOturumuDeposu, DersOturumuGirdisi, OturumAyrintiKaydi, OturumCakismasi, OturumDegisikligi, OturumKaydi, OturumListeSuzgeci, OturumOgretmeni, SeriTarihiKaydi } from "./tipler";
import type { KursKaydi } from "../kurs";

interface Satir {
  id: string; kurs_id: string; kurs_ad: string; brans_id: string; ogretmen_id: string; ogretmen_ad: string; seri_id: string | null; seri_sira: number | null;
  seriden_ayrildi: boolean; baslangic_at: Date; bitis_at: Date; sure_dk: number; tur: OturumKaydi["tur"]; min_kontenjan: number; max_kontenjan: number;
  rezervasyon_kapanis_at: Date; durum: OturumKaydi["durum"]; plan_degisti_at: Date | null; link_modu: OturumKaydi["linkModu"]; baglanti_var: boolean; surum: number; randevu_sayisi: number;
}
interface AyrintiSatiri extends Satir {
  ozel_link: string | null; sabit_link: string | null; iptal_kaynak: string | null; iptal_gerekce: string | null; yayinlanma_at: Date | null;
}

const iso = (d: Date): string => d.toISOString();
const kayit = (r: Satir): OturumKaydi => ({
  id: r.id, kursId: r.kurs_id, kursAd: r.kurs_ad, bransId: r.brans_id, ogretmenId: r.ogretmen_id, ogretmenAd: r.ogretmen_ad, seriId: r.seri_id, seriSira: r.seri_sira,
  seridenAyrildi: r.seriden_ayrildi, baslangicAt: iso(r.baslangic_at), bitisAt: iso(r.bitis_at), sureDk: r.sure_dk, tur: r.tur, min: r.min_kontenjan, max: r.max_kontenjan,
  rezervasyonKapanisAt: iso(r.rezervasyon_kapanis_at), durum: r.durum, planDegistiAt: r.plan_degisti_at ? iso(r.plan_degisti_at) : null, linkModu: r.link_modu,
  baglantiVar: r.baglanti_var, surum: r.surum, randevuSayisi: r.randevu_sayisi,
});
const ayrinti = (r: AyrintiSatiri): OturumAyrintiKaydi => ({
  ...kayit(r), ozelLink: r.ozel_link, sabitLink: r.sabit_link, iptalKaynak: r.iptal_kaynak, iptalGerekce: r.iptal_gerekce,
  yayinlanmaAt: r.yayinlanma_at ? iso(r.yayinlanma_at) : null,
});

/**
 * Ortak SELECT listesi (liste, ayrıntı, kilitli okuma). Bağlantı değerleri yalnız ayrıntı sürümünde.
 * `randevu_sayisi` doluluk işleviyle (0019, DEFINER, yalnız sayı) alınır: ham `ders.randevu` sayımı her randevu satırında RLS işlevi çağırır (haftalık takvimde ~1000 çağrı).
 */
const SECIM = (tx: AktorTx) => tx`
  o.id, o.kurs_id, k.ad AS kurs_ad, k.brans_id, o.ogretmen_id, btrim(ku.ad || ' ' || ku.soyad) AS ogretmen_ad, o.seri_id, o.seri_sira,
  o.seriden_ayrildi_at IS NOT NULL AS seriden_ayrildi, o.baslangic_at, o.bitis_at, o.sure_dk, o.tur, o.min_kontenjan, o.max_kontenjan,
  o.rezervasyon_kapanis_at, o.durum, o.plan_degisti_at, o.link_modu, (o.link_modu = 'derse_ozel' OR p.sabit_link IS NOT NULL) AS baglanti_var, o.surum,
  ders.yer_tutan_sayisi(o.id) AS randevu_sayisi`;
const AYRINTI_SECIM = (tx: AktorTx) => tx`${SECIM(tx)}, o.ozel_link, p.sabit_link, o.iptal_kaynak, o.iptal_gerekce, o.yayinlanma_at`;
const KAYNAK = (tx: AktorTx) => tx`
  FROM ders.ders_oturumu o
  JOIN ders.kurs k ON k.id = o.kurs_id
  JOIN kisi.ogretmen_profili p ON p.id = o.ogretmen_id
  JOIN kimlik.kullanici ku ON ku.id = p.kullanici_id`;

/**
 * Zorunlu `AktorTx` (L-3). Anlar `timestamptz`; yerel gün/saat çevirisi `Europe/Istanbul` adıyla veritabanında yapılır, `+03` yazılmaz (02/10).
 * Öğretmen çakışması EXCLUDE (`oturum_ogretmen_cakisma`) ile veritabanı düzeyinde; `cakismalar` yalnız servisin ayrıntılı yanıtı içindir.
 */
export class PgDersOturumuDeposu implements DersOturumuDeposu {
  async simdi(tx: AktorTx): Promise<Date> {
    const [r] = await tx<{ t: Date }[]>`SELECT clock_timestamp() AS t`;
    return r!.t;
  }

  async yerelAralik(basGun: string, bitGun: string, tx: AktorTx): Promise<{ bas: string; bit: string }> {
    const [r] = await tx<{ bas: Date; bit: Date }[]>`
      SELECT (${basGun}::date)::timestamp AT TIME ZONE 'Europe/Istanbul' AS bas, (${bitGun}::date)::timestamp AT TIME ZONE 'Europe/Istanbul' AS bit`;
    return { bas: iso(r!.bas), bit: iso(r!.bit) };
  }

  async listele(s: OturumListeSuzgeci, limit: number, tx: AktorTx): Promise<OturumKaydi[]> {
    const rows = await tx<Satir[]>`
      SELECT ${SECIM(tx)} ${KAYNAK(tx)}
      WHERE o.baslangic_at >= ${s.bas}::timestamptz AND o.baslangic_at < ${s.bit}::timestamptz
        AND (${s.ogretmenId ?? null}::uuid IS NULL OR o.ogretmen_id = ${s.ogretmenId ?? null}::uuid)
        AND (${s.kursId ?? null}::uuid IS NULL OR o.kurs_id = ${s.kursId ?? null}::uuid)
        AND (${s.durum ?? null}::text IS NULL OR o.durum = ${s.durum ?? null}::text)
      ORDER BY o.baslangic_at, o.id
      LIMIT ${limit}`;
    return rows.map(kayit);
  }

  async ayrinti(id: string, tx: AktorTx): Promise<OturumAyrintiKaydi | null> {
    const [r] = await tx<AyrintiSatiri[]>`SELECT ${AYRINTI_SECIM(tx)} ${KAYNAK(tx)} WHERE o.id = ${id}`;
    return r ? ayrinti(r) : null;
  }

  async kilitleVeOku(id: string, tx: AktorTx): Promise<OturumAyrintiKaydi | null> {
    const [r] = await tx<AyrintiSatiri[]>`SELECT ${AYRINTI_SECIM(tx)} ${KAYNAK(tx)} WHERE o.id = ${id} FOR NO KEY UPDATE OF o`;
    return r ? ayrinti(r) : null;
  }

  async kursPaylasimliOku(id: string, tx: AktorTx): Promise<KursKaydi | null> {
    const [r] = await tx<{
      id: string; brans_id: string; ad: string; varsayilan_tur: KursKaydi["varsayilanTur"]; varsayilan_sure_dk: number; varsayilan_min: number; varsayilan_max: number;
      aktif: boolean; surum: number;
    }[]>`
      SELECT id, brans_id, ad, varsayilan_tur, varsayilan_sure_dk, varsayilan_min, varsayilan_max, aktif, surum
      FROM ders.kurs WHERE id = ${id} FOR SHARE`;
    return r ? {
      id: r.id, bransId: r.brans_id, ad: r.ad, varsayilanTur: r.varsayilan_tur, varsayilanSureDk: r.varsayilan_sure_dk,
      varsayilanMin: r.varsayilan_min, varsayilanMax: r.varsayilan_max, aktif: r.aktif, surum: r.surum,
    } : null;
  }

  async ogretmenKilitle(id: string, tx: AktorTx): Promise<OturumOgretmeni | null> {
    const [r] = await tx<{ id: string; durum: "aktif" | "pasif"; sabit_link: string | null }[]>`
      SELECT id, durum, sabit_link FROM kisi.ogretmen_profili WHERE id = ${id} AND silindi_at IS NULL FOR NO KEY UPDATE`;
    return r ? { id: r.id, durum: r.durum, sabitLink: r.sabit_link } : null;
  }

  async ogretmenOku(id: string, tx: AktorTx): Promise<OturumOgretmeni | null> {
    const [r] = await tx<{ id: string; durum: "aktif" | "pasif"; sabit_link: string | null }[]>`
      SELECT id, durum, sabit_link FROM kisi.ogretmen_profili WHERE id = ${id} AND silindi_at IS NULL`;
    return r ? { id: r.id, durum: r.durum, sabitLink: r.sabit_link } : null;
  }

  async ogretmenAdi(id: string, tx: AktorTx): Promise<string | null> {
    const [r] = await tx<{ ad: string }[]>`
      SELECT btrim(ku.ad || ' ' || ku.soyad) AS ad FROM kisi.ogretmen_profili p JOIN kimlik.kullanici ku ON ku.id = p.kullanici_id WHERE p.id = ${id} AND p.silindi_at IS NULL`;
    return r ? r.ad : null;
  }

  async yetkinMi(ogretmenId: string, kursId: string, tx: AktorTx): Promise<boolean> {
    const [r] = await tx<{ v: boolean }[]>`
      SELECT EXISTS (
        SELECT 1 FROM ders.kurs k JOIN ders.ogretmen_brans ob ON ob.brans_id = k.brans_id
        WHERE k.id = ${kursId} AND ob.ogretmen_id = ${ogretmenId} AND ob.bitis_at IS NULL) AS v`;
    return r!.v;
  }

  async cakismalar(ogretmenId: string, araliklar: readonly { bas: string; bit: string }[], haricOturumId: string | null, tx: AktorTx): Promise<OturumCakismasi[]> {
    if (araliklar.length === 0) return [];
    const bas = araliklar.map((a) => a.bas);
    const bit = araliklar.map((a) => a.bit);
    const rows = await tx<{ indeks: number; ders_ad: string; baslangic_at: Date; bitis_at: Date }[]>`
      SELECT (a.ord - 1)::int AS indeks, k.ad AS ders_ad, o.baslangic_at, o.bitis_at
      FROM unnest(${bas}::timestamptz[], ${bit}::timestamptz[]) WITH ORDINALITY AS a(bas, bit, ord)
      JOIN ders.ders_oturumu o ON o.ogretmen_id = ${ogretmenId} AND o.durum <> 'iptal'
        AND o.zaman_araligi && tstzrange(a.bas, a.bit, '[)') AND (${haricOturumId}::uuid IS NULL OR o.id <> ${haricOturumId}::uuid)
      JOIN ders.kurs k ON k.id = o.kurs_id
      ORDER BY a.ord, o.baslangic_at`;
    return rows.map((r) => ({ indeks: r.indeks, dersAd: r.ders_ad, baslangicAt: iso(r.baslangic_at), bitisAt: iso(r.bitis_at) }));
  }

  async seriTarihleri(g: { ilkGun: string; yerelSaat: string; haftaSayisi: number; sureDk: number }, tx: AktorTx): Promise<SeriTarihiKaydi[]> {
    const rows = await tx<{ sira: number; bas: Date; bit: Date }[]>`
      SELECT (i + 1)::int AS sira, t.bas, t.bas + make_interval(mins => ${g.sureDk}::int) AS bit
      FROM generate_series(0, ${g.haftaSayisi}::int - 1) AS i
      CROSS JOIN LATERAL (SELECT ((${g.ilkGun}::date + (i * 7))::timestamp + ${g.yerelSaat}::time) AT TIME ZONE 'Europe/Istanbul' AS bas) AS t
      ORDER BY i`;
    return rows.map((r) => ({ sira: r.sira, baslangicAt: iso(r.bas), bitisAt: iso(r.bit) }));
  }

  async seriEkle(g: { kursId: string; ogretmenId: string; haftaSayisi: number; yerelSaat: string; sureDk: number; olusturanId: string }, tx: AktorTx): Promise<string> {
    const [r] = await tx<{ id: string }[]>`
      INSERT INTO ders.ders_serisi (kurs_id, ogretmen_id, hafta_sayisi, yerel_saat, sure_dk, olusturan_id)
      VALUES (${g.kursId}, ${g.ogretmenId}, ${g.haftaSayisi}, ${g.yerelSaat}::time, ${g.sureDk}, ${g.olusturanId}) RETURNING id`;
    return r!.id;
  }

  async ekle(g: DersOturumuGirdisi, tx: AktorTx): Promise<OturumAyrintiKaydi> {
    const [r] = await tx<{ id: string }[]>`
      INSERT INTO ders.ders_oturumu
        (kurs_id, ogretmen_id, seri_id, seri_sira, baslangic_at, sure_dk, bitis_at, tur, min_kontenjan, max_kontenjan, rezervasyon_kapanis_at,
         durum, yayinlanma_at, link_modu, ozel_link, olusturan_id)
      VALUES (${g.kursId}, ${g.ogretmenId}, ${g.seriId ?? null}, ${g.seriSira ?? null}, ${g.baslangicAt}::timestamptz, ${g.sureDk},
              ${g.baslangicAt}::timestamptz + make_interval(mins => ${g.sureDk}::int), ${g.tur}, ${g.min}, ${g.max}, ${g.rezervasyonKapanisAt}::timestamptz,
              ${g.durum}, CASE WHEN ${g.durum}::text = 'yayinda' THEN now() END, ${g.linkModu}, ${g.ozelLink}, ${g.olusturanId})
      RETURNING id`;
    return (await this.ayrinti(r!.id, tx))!;
  }

  async guncelle(id: string, d: OturumDegisikligi, tx: AktorTx): Promise<OturumAyrintiKaydi> {
    await tx`
      UPDATE ders.ders_oturumu SET
        baslangic_at = COALESCE(${d.baslangicAt ?? null}::timestamptz, baslangic_at),
        bitis_at = COALESCE(${d.baslangicAt ?? null}::timestamptz, baslangic_at) + make_interval(mins => sure_dk::int),
        ogretmen_id = COALESCE(${d.ogretmenId ?? null}::uuid, ogretmen_id),
        min_kontenjan = COALESCE(${d.min ?? null}::smallint, min_kontenjan),
        max_kontenjan = COALESCE(${d.max ?? null}::smallint, max_kontenjan),
        rezervasyon_kapanis_at = COALESCE(${d.rezervasyonKapanisAt ?? null}::timestamptz, rezervasyon_kapanis_at),
        link_modu = COALESCE(${d.linkModu ?? null}::text, link_modu),
        ozel_link = CASE WHEN ${d.linkModu ?? null}::text IS NULL THEN ozel_link ELSE ${d.ozelLink ?? null}::text END,
        plan_degisti_at = CASE WHEN ${d.planDegisti === true}::boolean THEN now() ELSE plan_degisti_at END,
        seriden_ayrildi_at = CASE WHEN ${d.seridenAyril === true}::boolean AND seri_id IS NOT NULL AND seriden_ayrildi_at IS NULL THEN now() ELSE seriden_ayrildi_at END,
        surum = surum + 1, guncelleme_at = now()
      WHERE id = ${id}`;
    return (await this.ayrinti(id, tx))!;
  }

  async yayinla(id: string, tx: AktorTx): Promise<OturumAyrintiKaydi> {
    await tx`
      UPDATE ders.ders_oturumu SET durum = 'yayinda', yayinlanma_at = now(), surum = surum + 1, guncelleme_at = now() WHERE id = ${id}`;
    return (await this.ayrinti(id, tx))!;
  }

  async iptalEt(id: string, kaynak: string, gerekce: string, tx: AktorTx): Promise<OturumAyrintiKaydi> {
    await tx`
      UPDATE ders.ders_oturumu SET durum = 'iptal', iptal_kaynak = ${kaynak}, iptal_gerekce = ${gerekce}, surum = surum + 1, guncelleme_at = now() WHERE id = ${id}`;
    return (await this.ayrinti(id, tx))!;
  }

  /**
   * Yer tutan randevu sayısı: DB tetikleyicisi (kontenjan) ile aynı küme. Servis kuralları (yayından alma, max indirme) bu sayıya dayanır:
   * `yer_tutan_sayisi` (0019, DEFINER) RLS'ten bağımsız sayar; ham sayım `randevu.goruntule` izni olmayan bir role 0 gösterir ve kuralı atlatırdı.
   */
  async randevuSayisi(oturumId: string, tx: AktorTx): Promise<number> {
    const [r] = await tx<{ n: number }[]>`SELECT ders.yer_tutan_sayisi(${oturumId}) AS n`;
    return r!.n;
  }

  async iptalOnizleme(oturumId: string, tx: AktorTx): Promise<{ randevu: number; ogrenci: number }> {
    const [r] = await tx<{ n: number; o: number }[]>`
      SELECT count(*)::int AS n, count(DISTINCT ogrenci_id)::int AS o FROM ders.randevu WHERE oturum_id = ${oturumId} AND durum IN ('onay_bekliyor','onaylandi')`;
    return { randevu: r!.n, ogrenci: r!.o };
  }

  async yayindanAl(id: string, tx: AktorTx): Promise<OturumAyrintiKaydi> {
    await tx`
      UPDATE ders.ders_oturumu SET durum = 'taslak', yayinlanma_at = NULL, surum = surum + 1, guncelleme_at = now() WHERE id = ${id}`;
    return (await this.ayrinti(id, tx))!;
  }

  async ogretmenGelecekDersleri(ogretmenId: string, limit: number, tx: AktorTx): Promise<{ toplam: number; dersler: { id: string; baslangicAt: string; kursAd: string }[] }> {
    const [n] = await tx<{ n: number }[]>`
      SELECT count(*)::int AS n FROM ders.ders_oturumu
      WHERE ogretmen_id = ${ogretmenId} AND durum IN ('taslak','yayinda') AND baslangic_at > clock_timestamp()`;
    const rows = await tx<{ id: string; baslangic_at: Date; kurs_ad: string }[]>`
      SELECT o.id, o.baslangic_at, k.ad AS kurs_ad FROM ders.ders_oturumu o JOIN ders.kurs k ON k.id = o.kurs_id
      WHERE o.ogretmen_id = ${ogretmenId} AND o.durum IN ('taslak','yayinda') AND o.baslangic_at > clock_timestamp()
      ORDER BY o.baslangic_at, o.id LIMIT ${limit}`;
    return { toplam: n!.n, dersler: rows.map((r) => ({ id: r.id, baslangicAt: iso(r.baslangic_at), kursAd: r.kurs_ad })) };
  }

  async ogretmenSabitOdayaBagliDersler(ogretmenId: string, limit: number, tx: AktorTx): Promise<{ toplam: number; dersler: { id: string; baslangicAt: string; kursAd: string }[] }> {
    const [n] = await tx<{ n: number }[]>`
      SELECT count(*)::int AS n FROM ders.ders_oturumu
      WHERE ogretmen_id = ${ogretmenId} AND durum = 'yayinda' AND link_modu = 'ogretmen_sabit' AND baslangic_at > clock_timestamp()`;
    const rows = await tx<{ id: string; baslangic_at: Date; kurs_ad: string }[]>`
      SELECT o.id, o.baslangic_at, k.ad AS kurs_ad FROM ders.ders_oturumu o JOIN ders.kurs k ON k.id = o.kurs_id
      WHERE o.ogretmen_id = ${ogretmenId} AND o.durum = 'yayinda' AND o.link_modu = 'ogretmen_sabit' AND o.baslangic_at > clock_timestamp()
      ORDER BY o.baslangic_at, o.id LIMIT ${limit}`;
    return { toplam: n!.n, dersler: rows.map((r) => ({ id: r.id, baslangicAt: iso(r.baslangic_at), kursAd: r.kurs_ad })) };
  }

  async minKatilimciAdaylari(saat: number, sinir: number, tx: AktorTx): Promise<string[]> {
    const r = await tx<{ id: string }[]>`
      SELECT o.id FROM ders.ders_oturumu o
       WHERE o.durum = 'yayinda' AND o.tur = 'grup' AND o.baslangic_at > clock_timestamp()
         AND o.baslangic_at <= clock_timestamp() + make_interval(hours => ${saat}::int)
         AND o.yayinlanma_at <= o.baslangic_at - make_interval(hours => ${saat}::int)
         AND ders.yer_tutan_sayisi(o.id) < o.min_kontenjan
       ORDER BY o.baslangic_at, o.id LIMIT ${sinir}`;
    return r.map((x) => x.id);
  }
}
