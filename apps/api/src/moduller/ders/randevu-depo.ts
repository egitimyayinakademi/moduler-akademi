import { baglantiAcilisAni } from "@akademi/shared";
import type { AktorTx } from "../../cekirdek/db/aktor";
import type { DersBulKaydi, PlanRandevusu, RandevuDeposu, RandevuKaydi, RandevuOgrencisi, RandevuOzetKaydi, SecilenHak } from "./tipler";

const iso = (d: Date): string => d.toISOString();
/** `kisi.yas_sinifi` varsayılanı `current_date` (veritabanı saat dilimi) kullanır; Türkiye günü açıkça verilir (02/10). */
const BUGUN_TR = (tx: AktorTx) => tx`(clock_timestamp() AT TIME ZONE 'Europe/Istanbul')::date`;

interface OgrenciSatiri { id: string; kullanici_id: string | null; hesap_durumu: RandevuOgrencisi["hesapDurumu"]; yas_sinifi: RandevuOgrencisi["yasSinifi"] }
const ogrenci = (r: OgrenciSatiri): RandevuOgrencisi => ({ id: r.id, kullaniciId: r.kullanici_id, hesapDurumu: r.hesap_durumu, yasSinifi: r.yas_sinifi });

interface OzetSatiri {
  id: string; oturum_id: string; kurs_ad: string; ogretmen_ad: string; baslangic_at: Date; bitis_at: Date; sure_dk: number; tur: "bireysel" | "grup";
  durum: RandevuKaydi["durum"]; katilim: string | null; iptal_sonu_at: Date; iptal_edilebilir: boolean; olusma_at: Date;
  telafi_durum: "bekliyor" | "kullanildi" | "suresi_doldu" | null; telafi_bitis: Date | null; plan_itiraz: boolean; baglanti_verilir: boolean; kayit_bitis: Date | null; kayit_alinabilir: boolean; eksik_kisi: number | null;
  ogrenci_id: string; ogrenci_ad: string; yas_sinifi: RandevuOgrencisi["yasSinifi"];
  yt_bitis: Date | null; yt_donuk: boolean | null; yt_odeme: string | null;
}
const ozet = (r: OzetSatiri): RandevuOzetKaydi => ({
  id: r.id, oturumId: r.oturum_id, kursAd: r.kurs_ad, ogretmenAd: r.ogretmen_ad, baslangicAt: iso(r.baslangic_at), bitisAt: iso(r.bitis_at), sureDk: r.sure_dk,
  tur: r.tur, durum: r.durum, katilim: r.katilim, iptalSonuAt: iso(r.iptal_sonu_at), iptalEdilebilir: r.iptal_edilebilir, olusmaAt: iso(r.olusma_at),
  telafi: r.telafi_durum && r.telafi_bitis ? { durum: r.telafi_durum, bitisAt: iso(r.telafi_bitis) } : null, planItirazEdilebilir: r.plan_itiraz,
  baglantiAcilisAt: r.baglanti_verilir ? baglantiAcilisAni(iso(r.baslangic_at)) : null,
  kayitBitisAt: r.kayit_bitis ? iso(r.kayit_bitis) : null, kayitAlinabilir: r.kayit_alinabilir, eksikKisi: r.eksik_kisi,
  ogrenciId: r.ogrenci_id, ogrenciAd: r.ogrenci_ad, yasSinifi: r.yas_sinifi,
  yerTutma: r.yt_odeme && r.yt_bitis ? { bitisAt: iso(r.yt_bitis), donuk: r.yt_donuk === true, odemeId: r.yt_odeme } : null,
});

/** Listeler için ortak gövde. Telafi durumu telafi paketinden türer (L-7): bakiye, bitiş. Başka öğrencinin verisi yalnız personel listesinde (ad, yaş sınıfı). */
const OZET_SECIM = (tx: AktorTx) => tx`
  r.id, r.oturum_id, k.ad AS kurs_ad, btrim(ou.ad || ' ' || ou.soyad) AS ogretmen_ad, o.baslangic_at, o.bitis_at, o.sure_dk, o.tur, r.durum, kg.katilim,
  r.iptal_sonu_at, (r.durum = 'onaylandi' AND r.iptal_sonu_at > clock_timestamp()) AS iptal_edilebilir, r.olusma_at,
  CASE WHEN tp.id IS NULL THEN NULL WHEN tp.bakiye >= 1 AND tp.bitis_at <= clock_timestamp() THEN 'suresi_doldu' WHEN tp.bakiye >= 1 THEN 'bekliyor' ELSE 'kullanildi' END AS telafi_durum,
  tp.bitis_at AS telafi_bitis,
  (r.durum = 'onaylandi' AND o.durum = 'yayinda' AND o.plan_degisti_at IS NOT NULL AND r.olusma_at < o.plan_degisti_at AND o.baslangic_at > clock_timestamp()
    AND r.baglanti_alindi_at IS NULL) AS plan_itiraz,
  (r.durum = 'onaylandi' AND o.durum = 'yayinda' AND o.bitis_at > clock_timestamp()) AS baglanti_verilir,
  -- Ders kaydı (0033): yalnız öğrencinin kendisine ve velisine dolu; personel listesinde daima boş.
  ders.ders_kaydi_bitisi(r.id) AS kayit_bitis, ders.kayit_alinabilir(r.id) AS kayit_alinabilir,
  -- Yalnız yaklaşan grup dersinde sayılır (başka satırda işlev çağrılmaz); dışarı yalnız eksik sayı çıkar.
  CASE WHEN o.tur = 'grup' AND o.durum = 'yayinda' AND o.baslangic_at > clock_timestamp() AND r.durum IN ('onay_bekliyor','onaylandi')
    THEN NULLIF(greatest(0, o.min_kontenjan - ders.yer_tutan_sayisi(o.id)), 0)::int END AS eksik_kisi,
  r.ogrenci_id, btrim(op.ad || ' ' || op.soyad) AS ogrenci_ad, kisi.yas_sinifi(op.dogum_tarihi, ${BUGUN_TR(tx)}) AS yas_sinifi,
  yt.bitis_at AS yt_bitis, yt.donuk AS yt_donuk, yt.odeme_id AS yt_odeme`;
const OZET_KAYNAK = (tx: AktorTx) => tx`
  FROM ders.randevu r
  JOIN ders.ders_oturumu o ON o.id = r.oturum_id
  JOIN ders.kurs k ON k.id = o.kurs_id
  JOIN kisi.ogretmen_profili ogp ON ogp.id = o.ogretmen_id
  JOIN kimlik.kullanici ou ON ou.id = ogp.kullanici_id
  JOIN kisi.ogrenci_profili op ON op.id = r.ogrenci_id
  LEFT JOIN ders.katilim_gorunumu kg ON kg.randevu_id = r.id
  LEFT JOIN ders.yer_tutma_durumu yt ON yt.randevu_id = r.id AND yt.durum = 'acik'
  LEFT JOIN LATERAL (
    SELECT p.id, p.bitis_at, COALESCE((SELECT sum(h.adet) FROM paket.hak_defteri h WHERE h.ogrenci_paketi_id = p.id), 0)::int AS bakiye
    FROM paket.ogrenci_paketi p WHERE p.kaynak_randevu_id = r.id ORDER BY p.olusma_at DESC, p.id DESC LIMIT 1
  ) tp ON r.durum = 'telafi_bekliyor'`;

/**
 * Zorunlu `AktorTx` (L-3). Hak yazımı (`kullanildi`, `iade`, `telafi`) hak defteri deposundan geçer; burada yalnız randevu tabloları, telafi paketi ve okumalar var.
 * Kilit sırası (L-8, 02/6): öğrenci profili -> oturum/randevu -> öğrenci paketi -> ekleme tabloları.
 */
export class PgRandevuDeposu implements RandevuDeposu {
  async ogrenciKilitleKendi(kullaniciId: string, tx: AktorTx): Promise<RandevuOgrencisi | null> {
    const [r] = await tx<OgrenciSatiri[]>`
      SELECT id, kullanici_id, hesap_durumu, kisi.yas_sinifi(dogum_tarihi, ${BUGUN_TR(tx)}) AS yas_sinifi
      FROM kisi.ogrenci_profili WHERE kullanici_id = ${kullaniciId} AND silindi_at IS NULL FOR NO KEY UPDATE`;
    return r ? ogrenci(r) : null;
  }

  async ogrenciKilitle(ogrenciId: string, tx: AktorTx): Promise<RandevuOgrencisi | null> {
    const [r] = await tx<OgrenciSatiri[]>`
      SELECT id, kullanici_id, hesap_durumu, kisi.yas_sinifi(dogum_tarihi, ${BUGUN_TR(tx)}) AS yas_sinifi
      FROM kisi.ogrenci_profili WHERE id = ${ogrenciId} AND silindi_at IS NULL FOR NO KEY UPDATE`;
    return r ? ogrenci(r) : null;
  }

  async ogrenciOkuKendi(kullaniciId: string, tx: AktorTx): Promise<RandevuOgrencisi | null> {
    const [r] = await tx<OgrenciSatiri[]>`
      SELECT id, kullanici_id, hesap_durumu, kisi.yas_sinifi(dogum_tarihi, ${BUGUN_TR(tx)}) AS yas_sinifi
      FROM kisi.ogrenci_profili WHERE kullanici_id = ${kullaniciId} AND silindi_at IS NULL`;
    return r ? ogrenci(r) : null;
  }

  async ogrenciOku(ogrenciId: string, tx: AktorTx): Promise<RandevuOgrencisi | null> {
    const [r] = await tx<OgrenciSatiri[]>`
      SELECT id, kullanici_id, hesap_durumu, kisi.yas_sinifi(dogum_tarihi, ${BUGUN_TR(tx)}) AS yas_sinifi
      FROM kisi.ogrenci_profili WHERE id = ${ogrenciId} AND silindi_at IS NULL`;
    return r ? ogrenci(r) : null;
  }

  async yerTutanVarMi(ogrenciId: string, oturumId: string, tx: AktorTx): Promise<boolean> {
    const [r] = await tx<{ v: boolean }[]>`
      SELECT EXISTS (SELECT 1 FROM ders.randevu WHERE ogrenci_id = ${ogrenciId} AND oturum_id = ${oturumId}
        AND durum IN ('onay_bekliyor','onaylandi','tamamlandi','katilmadi')) AS v`;
    return r!.v;
  }

  async ogrenciCakismasi(ogrenciId: string, bas: string, bit: string, tx: AktorTx) {
    const [r] = await tx<{ ders_ad: string; baslangic_at: Date; bitis_at: Date }[]>`
      SELECT k.ad AS ders_ad, o.baslangic_at, o.bitis_at
      FROM ders.randevu r JOIN ders.ders_oturumu o ON o.id = r.oturum_id JOIN ders.kurs k ON k.id = o.kurs_id
      WHERE r.ogrenci_id = ${ogrenciId} AND r.durum IN ('onay_bekliyor','onaylandi','tamamlandi','katilmadi')
        AND r.zaman_araligi && tstzrange(${bas}::timestamptz, ${bit}::timestamptz, '[)')
      ORDER BY o.baslangic_at LIMIT 1`;
    return r ? { dersAd: r.ders_ad, baslangicAt: iso(r.baslangic_at), bitisAt: iso(r.bitis_at) } : null;
  }

  async yerTutanSayisi(oturumId: string, tx: AktorTx): Promise<number> {
    const [r] = await tx<{ n: number }[]>`
      SELECT ders.yer_tutan_sayisi(${oturumId}) AS n`;
    return r!.n;
  }

  async hakSec(g: { ogrenciId: string; tur: "bireysel" | "grup"; bransId: string; dersBaslangicAt: string }, tx: AktorTx): Promise<SecilenHak | null> {
    // 1) Uyan paketler `id` sırasıyla kilitlenir (aynı sıra: hak defteri tetikleyicisi, hakHarca). Kilit altında hesap: eşzamanlı yazan yok.
    const kilitli = await tx<{ id: string }[]>`
      SELECT p.id FROM paket.ogrenci_paketi p JOIN paket.paket_tanimi t ON t.id = p.paket_tanimi_id
      WHERE p.ogrenci_id = ${g.ogrenciId} AND p.durum = 'aktif'
        AND p.baslangic_at <= clock_timestamp() AND p.bitis_at > clock_timestamp() AND ${g.dersBaslangicAt}::timestamptz < p.bitis_at
        AND COALESCE(p.ders_turu, t.tur) = ${g.tur} AND (p.brans_id IS NULL OR p.brans_id = ${g.bransId})
      ORDER BY p.id FOR UPDATE OF p`;
    if (kilitli.length === 0) return null;
    const ids = kilitli.map((x) => x.id);
    // 2) Bakiyesi olanlar içinde bitişi en yakın (karar 04, [KARAR]); eşitlikte id.
    const [s] = await tx<{ id: string; bitis_at: Date; telafi: boolean }[]>`
      SELECT p.id, p.bitis_at, (p.kaynak_randevu_id IS NOT NULL) AS telafi
      FROM paket.ogrenci_paketi p
      WHERE p.id = ANY(${ids}::uuid[])
        AND COALESCE((SELECT sum(h.adet) FROM paket.hak_defteri h WHERE h.ogrenci_paketi_id = p.id), 0) >= 1
      ORDER BY p.bitis_at, p.id LIMIT 1`;
    return s ? { ogrenciPaketiId: s.id, bitisAt: iso(s.bitis_at), telafi: s.telafi } : null;
  }

  async kullanilabilirHaklar(g: { ogrenciId: string; oturumId: string }, tx: AktorTx): Promise<{ bitisAt: string; kalan: number }[]> {
    const rows = await tx<{ bitis_at: Date; kalan: number }[]>`
      SELECT p.bitis_at, b.kalan::int AS kalan
      FROM ders.ders_oturumu o JOIN ders.kurs k ON k.id = o.kurs_id
      JOIN paket.ogrenci_paketi p ON p.ogrenci_id = ${g.ogrenciId} AND p.durum = 'aktif' AND p.baslangic_at <= clock_timestamp() AND p.bitis_at > clock_timestamp()
        AND (p.brans_id IS NULL OR p.brans_id = k.brans_id)
      JOIN paket.paket_tanimi t ON t.id = p.paket_tanimi_id AND COALESCE(p.ders_turu, t.tur) = o.tur
      CROSS JOIN LATERAL (SELECT COALESCE(sum(x.adet), 0) AS kalan FROM paket.hak_defteri x WHERE x.ogrenci_paketi_id = p.id) b
      WHERE o.id = ${g.oturumId} AND b.kalan >= 1
      ORDER BY p.bitis_at, p.id`;
    return rows.map((r) => ({ bitisAt: iso(r.bitis_at), kalan: r.kalan }));
  }

  async ekle(g: { oturumId: string; ogrenciId: string; dersBaslangicAt: string; iptalSaat: number; olusturanId: string }, tx: AktorTx): Promise<string> {
    // zaman_araligi yer tutucu: BEFORE INSERT tetikleyicisi oturumdan kopyalar. iptal_sonu_at randevu anında yazılır (G-14): ayar sonradan değişse de eskisi etkilenmez.
    const [r] = await tx<{ id: string }[]>`
      INSERT INTO ders.randevu (oturum_id, ogrenci_id, zaman_araligi, durum, iptal_sonu_at, olusturan_id)
      VALUES (${g.oturumId}, ${g.ogrenciId}, 'empty'::tstzrange, 'onaylandi',
              ${g.dersBaslangicAt}::timestamptz - make_interval(hours => ${g.iptalSaat}::int), ${g.olusturanId})
      RETURNING id`;
    return r!.id;
  }

  async kilitleVeOku(id: string, ogrenciId: string | null, tx: AktorTx): Promise<RandevuKaydi | null> {
    const [r] = await tx<{
      id: string; oturum_id: string; ogrenci_id: string; durum: RandevuKaydi["durum"]; iptal_sonu_at: Date; baslangic_at: Date; tur: RandevuKaydi["tur"]; brans_id: string;
    }[]>`
      SELECT r.id, r.oturum_id, r.ogrenci_id, r.durum, r.iptal_sonu_at, o.baslangic_at, o.tur, k.brans_id
      FROM ders.randevu r JOIN ders.ders_oturumu o ON o.id = r.oturum_id JOIN ders.kurs k ON k.id = o.kurs_id
      WHERE r.id = ${id} AND (${ogrenciId}::uuid IS NULL OR r.ogrenci_id = ${ogrenciId}::uuid)
      FOR NO KEY UPDATE OF r`;
    return r ? {
      id: r.id, oturumId: r.oturum_id, ogrenciId: r.ogrenci_id, durum: r.durum, iptalSonuAt: iso(r.iptal_sonu_at), baslangicAt: iso(r.baslangic_at),
      tur: r.tur, bransId: r.brans_id,
    } : null;
  }

  async ogrenciKimligi(id: string, tx: AktorTx): Promise<string | null> {
    const [r] = await tx<{ ogrenci_id: string }[]>`SELECT ogrenci_id FROM ders.randevu WHERE id = ${id}`;
    return r ? r.ogrenci_id : null;
  }

  async ogrenciyleIliskili(aktorId: string, ogrenciId: string, tx: AktorTx): Promise<boolean> {
    const [r] = await tx<{ v: boolean }[]>`
      SELECT EXISTS (SELECT 1 FROM kisi.ogrenci_profili WHERE id = ${ogrenciId} AND kullanici_id = ${aktorId})
          OR EXISTS (SELECT 1 FROM kisi.veli v JOIN kisi.veli_ogrenci vo ON vo.veli_id = v.id
                     WHERE v.kullanici_id = ${aktorId} AND vo.ogrenci_id = ${ogrenciId} AND vo.bitis_at IS NULL) AS v`;
    return r!.v;
  }

  async durumDegistir(id: string, durum: RandevuKaydi["durum"], tx: AktorTx): Promise<void> {
    await tx`
      UPDATE ders.randevu SET durum = ${durum},
        iptal_at = CASE WHEN ${durum}::text IN ('iptal','telafi_bekliyor') THEN clock_timestamp() ELSE iptal_at END, guncelleme_at = now()
      WHERE id = ${id}`;
  }

  async iptalOlayiEkle(g: { randevuId: string; oturumId: string; olusturanId: string; kaynak: string; gerekce: string | null }, tx: AktorTx): Promise<string> {
    const [r] = await tx<{ id: string }[]>`
      INSERT INTO ders.iptal_olayi (randevu_id, oturum_id, olusturan_id, kaynak, gerekce)
      VALUES (${g.randevuId}, ${g.oturumId}, ${g.olusturanId}, ${g.kaynak}, ${g.gerekce}) RETURNING id`;
    return r!.id;
  }

  async harcananPaket(randevuId: string, tx: AktorTx): Promise<string | null> {
    const [r] = await tx<{ paket: string | null; neg: number; poz: number }[]>`
      SELECT (SELECT ogrenci_paketi_id FROM paket.hak_defteri WHERE randevu_id = ${randevuId} AND adet < 0 ORDER BY harcama_no DESC LIMIT 1) AS paket,
             count(*) FILTER (WHERE adet < 0)::int AS neg, count(*) FILTER (WHERE adet > 0)::int AS poz
      FROM paket.hak_defteri WHERE randevu_id = ${randevuId}`;
    return r && r.paket && r.neg > r.poz ? r.paket : null;
  }

  async telafiPaketiEkle(g: { ogrenciId: string; tur: "bireysel" | "grup"; bransId: string; randevuId: string; gunSayisi: number }, tx: AktorTx): Promise<{ id: string; bitisAt: Date }> {
    const kod = g.tur === "bireysel" ? "TELAFI_BIREYSEL" : "TELAFI_GRUP";
    const [r] = await tx<{ id: string; bitis_at: Date }[]>`
      INSERT INTO paket.ogrenci_paketi
        (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, net_tutar_kurus, baslangic_at, bitis_at, durum, ders_turu, brans_id, kaynak_randevu_id)
      SELECT ${g.ogrenciId}, t.id, 1, 0, now(), clock_timestamp() + make_interval(days => ${g.gunSayisi}::int), 'aktif', ${g.tur}, ${g.bransId}, ${g.randevuId}
      FROM paket.paket_tanimi t WHERE t.kod = ${kod}
      RETURNING id, bitis_at`;
    return { id: r!.id, bitisAt: r!.bitis_at };
  }

  async oturumRandevulariniKilitle(oturumId: string, tx: AktorTx): Promise<{ id: string; ogrenciId: string }[]> {
    const rows = await tx<{ id: string; ogrenci_id: string }[]>`
      SELECT id, ogrenci_id FROM ders.randevu WHERE oturum_id = ${oturumId} AND durum IN ('onay_bekliyor','onaylandi') ORDER BY id FOR NO KEY UPDATE`;
    return rows.map((x) => ({ id: x.id, ogrenciId: x.ogrenci_id }));
  }

  async planRandevulari(oturumId: string, yeniBas: string, yeniBit: string, tx: AktorTx): Promise<PlanRandevusu[]> {
    const rows = await tx<{ id: string; ogrenci_id: string; ogrenci_ad: string; yas_sinifi: PlanRandevusu["yasSinifi"]; cakisiyor: boolean }[]>`
      SELECT r.id, r.ogrenci_id, btrim(op.ad || ' ' || op.soyad) AS ogrenci_ad, kisi.yas_sinifi(op.dogum_tarihi, ${BUGUN_TR(tx)}) AS yas_sinifi,
        EXISTS (SELECT 1 FROM ders.randevu c WHERE c.ogrenci_id = r.ogrenci_id AND c.oturum_id <> r.oturum_id
          AND c.durum IN ('onay_bekliyor','onaylandi','tamamlandi','katilmadi') AND c.zaman_araligi && tstzrange(${yeniBas}::timestamptz, ${yeniBit}::timestamptz, '[)')) AS cakisiyor
      FROM ders.randevu r JOIN kisi.ogrenci_profili op ON op.id = r.ogrenci_id
      WHERE r.oturum_id = ${oturumId} AND r.durum IN ('onay_bekliyor','onaylandi')
      ORDER BY op.ad, op.soyad, r.id`;
    return rows.map((x) => ({ id: x.id, ogrenciId: x.ogrenci_id, ogrenciAd: x.ogrenci_ad, yasSinifi: x.yas_sinifi, cakisiyor: x.cakisiyor }));
  }

  async iptalSonlariniKaydir(oturumId: string, eskiBas: string, yeniBas: string, tx: AktorTx): Promise<void> {
    await tx`
      UPDATE ders.randevu SET iptal_sonu_at = iptal_sonu_at + (${yeniBas}::timestamptz - ${eskiBas}::timestamptz), guncelleme_at = now()
      WHERE oturum_id = ${oturumId} AND durum IN ('onay_bekliyor','onaylandi')`;
  }

  async planBilgisi(randevuId: string, tx: AktorTx) {
    const [r] = await tx<{ durum: string; baslangic_at: Date; plan_degisti_at: Date | null; olusma_at: Date; alindi: boolean }[]>`
      SELECT o.durum, o.baslangic_at, o.plan_degisti_at, r.olusma_at, r.baglanti_alindi_at IS NOT NULL AS alindi FROM ders.randevu r JOIN ders.ders_oturumu o ON o.id = r.oturum_id WHERE r.id = ${randevuId}`;
    return r ? { oturumDurumu: r.durum, baslangicAt: iso(r.baslangic_at), planDegistiAt: r.plan_degisti_at ? iso(r.plan_degisti_at) : null, randevuOlusmaAt: iso(r.olusma_at), baglantiAlindi: r.alindi } : null;
  }

  async baglantiBilgisi(randevuId: string, ogrenciId: string, tx: AktorTx) {
    const [r] = await tx<{ durum: string; oturum_durumu: string; baslangic_at: Date; bitis_at: Date; baglanti: string | null }[]>`
      SELECT r.durum, o.durum AS oturum_durumu, o.baslangic_at, o.bitis_at, CASE WHEN o.link_modu = 'derse_ozel' THEN o.ozel_link ELSE p.sabit_link END AS baglanti
        FROM ders.randevu r JOIN ders.ders_oturumu o ON o.id = r.oturum_id JOIN kisi.ogretmen_profili p ON p.id = o.ogretmen_id
       WHERE r.id = ${randevuId} AND r.ogrenci_id = ${ogrenciId}`;
    return r ? { durum: r.durum, oturumDurumu: r.oturum_durumu, baslangicAt: iso(r.baslangic_at), bitisAt: iso(r.bitis_at), baglanti: r.baglanti } : null;
  }

  async baglantiAlindi(randevuId: string, tx: AktorTx): Promise<boolean> {
    const [r] = await tx<{ v: boolean }[]>`SELECT ders.baglanti_alindi(${randevuId}) AS v`;
    return r!.v;
  }

  async oku(id: string, tx: AktorTx): Promise<RandevuOzetKaydi | null> {
    const [r] = await tx<OzetSatiri[]>`SELECT ${OZET_SECIM(tx)} ${OZET_KAYNAK(tx)} WHERE r.id = ${id}`;
    return r ? ozet(r) : null;
  }

  async ogrenciListesi(ogrenciId: string, kapsam: "yaklasan" | "gecmis", limit: number, tx: AktorTx): Promise<RandevuOzetKaydi[]> {
    const rows = kapsam === "yaklasan"
      ? await tx<OzetSatiri[]>`
          SELECT ${OZET_SECIM(tx)} ${OZET_KAYNAK(tx)}
          WHERE r.ogrenci_id = ${ogrenciId} AND r.durum IN ('onaylandi', 'onay_bekliyor') AND o.bitis_at > clock_timestamp()
          ORDER BY o.baslangic_at, r.id LIMIT ${limit}`
      : await tx<OzetSatiri[]>`
          SELECT ${OZET_SECIM(tx)} ${OZET_KAYNAK(tx)}
          WHERE r.ogrenci_id = ${ogrenciId} AND NOT (r.durum IN ('onaylandi', 'onay_bekliyor') AND o.bitis_at > clock_timestamp())
          ORDER BY o.baslangic_at DESC, r.id LIMIT ${limit}`;
    return rows.map(ozet);
  }

  async oturumListesi(oturumId: string, limit: number, tx: AktorTx): Promise<RandevuOzetKaydi[]> {
    const rows = await tx<OzetSatiri[]>`
      SELECT ${OZET_SECIM(tx)} ${OZET_KAYNAK(tx)} WHERE r.oturum_id = ${oturumId} ORDER BY r.olusma_at, r.id LIMIT ${limit}`;
    return rows.map(ozet);
  }

  async yerTutmaOdemesi(g: { ogrenciId: string; tur: "bireysel" | "grup"; bransId: string }, tx: AktorTx): Promise<string | null> {
    // DEFINER işlev (0023): yalnız uygun açık ödemenin kimliği; Planlama gibi ödeme tablosunu göremeyen aktörler için RLS dışı dar yol. Aktör kontrolü işlevde.
    const [r] = await tx<{ id: string | null }[]>`SELECT ders.yer_tutma_odemesi(${g.ogrenciId}::uuid, ${g.tur}, ${g.bransId}::uuid) AS id`;
    return r?.id ?? null;
  }

  async acikYerTutmaSayisi(ogrenciId: string, tx: AktorTx): Promise<number> {
    const [r] = await tx<{ n: number }[]>`SELECT count(*)::int AS n FROM ders.yer_tutma WHERE ogrenci_id = ${ogrenciId} AND durum = 'acik'`;
    return r!.n;
  }

  async yerTutmaEkle(g: { oturumId: string; ogrenciId: string; odemeId: string; dersBaslangicAt: string; iptalSaat: number; olusturanId: string }, tx: AktorTx): Promise<string> {
    const [r] = await tx<{ id: string }[]>`
      INSERT INTO ders.randevu (oturum_id, ogrenci_id, zaman_araligi, durum, iptal_sonu_at, olusturan_id)
      VALUES (${g.oturumId}, ${g.ogrenciId}, 'empty'::tstzrange, 'onay_bekliyor',
              ${g.dersBaslangicAt}::timestamptz - make_interval(hours => ${g.iptalSaat}::int), ${g.olusturanId})
      RETURNING id`;
    await tx`INSERT INTO ders.yer_tutma (randevu_id, odeme_id, ogrenci_id) VALUES (${r!.id}, ${g.odemeId}, ${g.ogrenciId})`;
    return r!.id;
  }

  async yerTutmaAcikMi(randevuId: string, tx: AktorTx): Promise<boolean> {
    const [r] = await tx<{ v: boolean }[]>`SELECT EXISTS (SELECT 1 FROM ders.yer_tutma WHERE randevu_id = ${randevuId} AND durum = 'acik') AS v`;
    return r!.v;
  }

  async yerTutmaIptalEt(randevuId: string, tx: AktorTx): Promise<void> {
    await tx`UPDATE ders.yer_tutma SET durum = 'iptal', kapanma_at = clock_timestamp() WHERE randevu_id = ${randevuId} AND durum = 'acik'`;
  }

  async yerTutmaSureleriniKapat(tx: AktorTx): Promise<number> {
    const [r] = await tx<{ n: number }[]>`SELECT ders.yer_tutma_sureleri_kapat() AS n`;
    return r!.n;
  }

  async dersBul(g: { ogrenciId: string; bas: string; bit: string; kursId?: string | undefined; seriden?: string | undefined; iptalSaat: number }, limit: number, tx: AktorTx): Promise<DersBulKaydi[]> {
    const rows = await tx<{
      oturum_id: string; kurs_id: string; kurs_ad: string; ogretmen_ad: string; baslangic_at: Date; bitis_at: Date; sure_dk: number; tur: "bireysel" | "grup";
      min_kontenjan: number; max_kontenjan: number; kalan_yer: number; rezervasyon_kapanis_at: Date; benim: boolean; cakisiyor: boolean; beklemede: boolean; haftalik: boolean;
      hak_bitis: Date | null; hak_telafi: boolean | null; iptal_sonu: Date;
    }[]>`
      -- Öğrencinin yer tutan randevuları BİR kez okunur (RLS işlevi satır başına bir kez). Ders başına EXISTS ile okunursa her aday ders için
      -- öğrencinin tüm randevuları RLS işleviyle yeniden süzülür (50 randevu x 200 ders = 10.000 çağrı, ~1 sn; ekip/raporlar/10_p11_performans.md).
      WITH benim AS MATERIALIZED (
        SELECT b.oturum_id, b.zaman_araligi FROM ders.randevu b
        WHERE b.ogrenci_id = ${g.ogrenciId} AND b.durum IN ('onay_bekliyor','onaylandi','tamamlandi','katilmadi')
      )
      SELECT o.id AS oturum_id, o.kurs_id, k.ad AS kurs_ad, btrim(ou.ad || ' ' || ou.soyad) AS ogretmen_ad, o.baslangic_at, o.bitis_at, o.sure_dk, o.tur,
        o.min_kontenjan, o.max_kontenjan, greatest(0, o.max_kontenjan - sayi.n)::int AS kalan_yer, o.rezervasyon_kapanis_at,
        EXISTS (SELECT 1 FROM benim b WHERE b.oturum_id = o.id) AS benim,
        EXISTS (SELECT 1 FROM benim c WHERE c.oturum_id <> o.id AND c.zaman_araligi && o.zaman_araligi) AS cakisiyor,
        o.id IN (SELECT ders.beklenen_dersler(${g.ogrenciId})) AS beklemede,
        EXISTS (SELECT 1 FROM ders.ders_oturumu s WHERE s.seri_id = o.seri_id AND s.baslangic_at > o.baslangic_at AND s.durum = 'yayinda') AS haftalik,
        h.bitis_at AS hak_bitis, h.telafi AS hak_telafi,
        o.baslangic_at - make_interval(hours => ${g.iptalSaat}::int) AS iptal_sonu
      FROM ders.ders_oturumu o
      JOIN ders.kurs k ON k.id = o.kurs_id
      JOIN kisi.ogretmen_profili ogp ON ogp.id = o.ogretmen_id
      JOIN kimlik.kullanici ou ON ou.id = ogp.kullanici_id
      CROSS JOIN LATERAL (SELECT ders.yer_tutan_sayisi(o.id) AS n) sayi
      LEFT JOIN LATERAL (
        SELECT p.bitis_at, (p.kaynak_randevu_id IS NOT NULL) AS telafi
        FROM paket.ogrenci_paketi p JOIN paket.paket_tanimi t ON t.id = p.paket_tanimi_id
        WHERE p.ogrenci_id = ${g.ogrenciId} AND p.durum = 'aktif' AND p.baslangic_at <= clock_timestamp() AND p.bitis_at > clock_timestamp()
          AND o.baslangic_at < p.bitis_at AND COALESCE(p.ders_turu, t.tur) = o.tur AND (p.brans_id IS NULL OR p.brans_id = k.brans_id)
          AND COALESCE((SELECT sum(x.adet) FROM paket.hak_defteri x WHERE x.ogrenci_paketi_id = p.id), 0) >= 1
        ORDER BY p.bitis_at, p.id LIMIT 1
      ) h ON true
      WHERE o.durum = 'yayinda' AND o.baslangic_at > clock_timestamp() AND o.rezervasyon_kapanis_at > clock_timestamp()
        AND o.baslangic_at >= ${g.bas}::timestamptz AND o.baslangic_at < ${g.bit}::timestamptz
        AND (${g.kursId ?? null}::uuid IS NULL OR o.kurs_id = ${g.kursId ?? null}::uuid)
        AND (${g.seriden ?? null}::uuid IS NULL OR o.id = ${g.seriden ?? null}::uuid OR o.seri_id = (SELECT s.seri_id FROM ders.ders_oturumu s WHERE s.id = ${g.seriden ?? null}::uuid))
      ORDER BY o.baslangic_at, o.id LIMIT ${limit}`;
    return rows.map((r) => ({
      oturumId: r.oturum_id, kursId: r.kurs_id, kursAd: r.kurs_ad, ogretmenAd: r.ogretmen_ad, baslangicAt: iso(r.baslangic_at), bitisAt: iso(r.bitis_at), sureDk: r.sure_dk,
      tur: r.tur, min: r.min_kontenjan, max: r.max_kontenjan, kalanYer: r.kalan_yer, rezervasyonKapanisAt: iso(r.rezervasyon_kapanis_at), benimRandevum: r.benim,
      cakisiyor: r.cakisiyor, beklemede: r.beklemede, haftalik: r.haftalik, hakBitisAt: r.hak_bitis ? iso(r.hak_bitis) : null, hakTelafi: r.hak_telafi === true, iptalSonuAt: iso(r.iptal_sonu),
    }));
  }
}
