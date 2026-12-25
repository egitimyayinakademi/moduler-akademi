import { telefonNormalize } from "@akademi/shared";
import type { Baglam, Sql } from "../../cekirdek/db/baglanti";
import type { CozulmusOturum, DavetDurumu, DavetGirdisi, HesapDurumu, KodAmaci, KodDenemesi, KodHedefi, KullaniciOzeti, OturumDeposu, OturumGirdisi, SinirKapsami, YeniKodGirdisi } from "./tipler";

export class PgOturumDeposu implements OturumDeposu {
  constructor(private readonly sql: Sql) {}

  async kodOlustur(g: YeniKodGirdisi): Promise<Date> {
    // Aynı kullanıcının önceki açık kodları geçersizleşir: tek geçerli kod. Kullanıcı başına işlem kilidi paralel girişleri
    // sıraya sokar (READ COMMITTED'da sıradaki UPDATE öncekinin yazdığını görür); yarışı kaybeden hata almaz, sonraki kazanır.
    return this.sql.begin(async (tx) => {
      await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`kimlik.dogrulama_kodu:${g.kullaniciId}:${g.amac}`}, 0))`;
      await tx`UPDATE kimlik.dogrulama_kodu SET bitis_at = now()
                WHERE kullanici_id = ${g.kullaniciId} AND amac = ${g.amac} AND kullanildi_at IS NULL AND bitis_at > now()`;
      const [r] = await tx<{ bitis_at: Date }[]>`
        INSERT INTO kimlik.dogrulama_kodu (kullanici_id, amac, bilet_ozet, kod_ozet, bitis_at)
        VALUES (${g.kullaniciId}, ${g.amac}, ${g.biletOzet}, ${g.kodOzet}, now() + make_interval(secs => ${g.sureSn}))
        RETURNING bitis_at`;
      return r!.bitis_at;
    }) as Promise<Date>;
  }

  async kodDenemesi(biletOzet: string, amac: KodAmaci, denemeSiniri: number): Promise<KodDenemesi | null> {
    // Tek UPDATE: READ COMMITTED satır kilidi altında koşul yeniden değerlenir, paralel denemeler sınırı aşamaz.
    const [r] = await this.sql<{ id: string; kullanici_id: string; kod_ozet: string; deneme_sayisi: number; eposta: string | null }[]>`
      UPDATE kimlik.dogrulama_kodu d SET deneme_sayisi = d.deneme_sayisi + 1
      FROM kimlik.kullanici k
      WHERE k.id = d.kullanici_id AND d.bilet_ozet = ${biletOzet} AND d.amac = ${amac}
        AND d.kullanildi_at IS NULL AND d.bitis_at > now() AND d.deneme_sayisi < ${denemeSiniri}
      RETURNING d.id, d.kullanici_id, d.kod_ozet, d.deneme_sayisi, k.eposta`;
    return r ? { kodId: r.id, kullaniciId: r.kullanici_id, kodOzet: r.kod_ozet, denemeSayisi: r.deneme_sayisi, eposta: r.eposta } : null;
  }

  async kodTuket(kodId: string, baglam?: Baglam): Promise<boolean> {
    const r = await (baglam ?? this.sql)`
      UPDATE kimlik.dogrulama_kodu SET kullanildi_at = now() WHERE id = ${kodId} AND kullanildi_at IS NULL RETURNING id`;
    return r.length === 1;
  }

  async oturumOlustur(g: OturumGirdisi, baglam?: Baglam): Promise<{ id: string }> {
    const [r] = await (baglam ?? this.sql)<{ id: string }[]>`
      INSERT INTO kimlik.oturum (kullanici_id, belirtec_ozet, istemci, cihaz, ip, bitis_at, kod_kanali)
      VALUES (${g.kullaniciId}, ${g.belirtecOzet}, ${g.istemci}, ${g.cihaz}, ${g.ip}, now() + make_interval(secs => ${g.sureSn}), ${g.kodKanali ?? "kendi"})
      RETURNING id`;
    return { id: r!.id };
  }

  async sonGirisIsaretle(kullaniciId: string, baglam?: Baglam): Promise<void> {
    await (baglam ?? this.sql)`UPDATE kimlik.kullanici SET son_giris_at = now() WHERE id = ${kullaniciId}`;
  }

  async oturumCoz(belirtecOzet: string, yenidenDogrulamaSn: number): Promise<CozulmusOturum | null> {
    const [r] = await this.sql<{
      oturum_id: string; kullanici_id: string; ad: string; soyad: string; roller: string[]; personel_roller: string[];
      turler: string[]; izinler: string[]; yeniden_gecerli: boolean; kullanim_eski: boolean;
    }[]>`
      SELECT o.id AS oturum_id, o.kullanici_id, k.ad, k.soyad, y.roller, y.personel_roller, y.turler, y.izinler,
             COALESCE(o.yeniden_dogrulama_at > now() - make_interval(secs => ${yenidenDogrulamaSn}), false) AS yeniden_gecerli,
             o.son_kullanim_at < now() - interval '1 minute' AS kullanim_eski
      FROM kimlik.oturum o
      JOIN kimlik.kullanici k ON k.id = o.kullanici_id
      JOIN kimlik.kullanici_yetki y ON y.kullanici_id = k.id
      WHERE o.belirtec_ozet = ${belirtecOzet} AND o.iptal_at IS NULL AND o.bitis_at > now()
        AND k.durum = 'aktif' AND k.silindi_at IS NULL
        -- K-2: kodu veliye giden oturum öğrencinin 18. yaş gününde (Türkiye günü, 00:00) kendiliğinden geçersiz olur; worker beklenmez.
        AND (o.kod_kanali = 'kendi' OR EXISTS (
          SELECT 1 FROM kisi.ogrenci_profili p
           WHERE p.kullanici_id = k.id AND p.silindi_at IS NULL
             AND kisi.yas_sinifi(p.dogum_tarihi, (now() AT TIME ZONE 'Europe/Istanbul')::date) = 'yas_13_17'))`;
    if (!r) return null;
    // Her istekte yazmamak için en çok dakikada bir.
    if (r.kullanim_eski) await this.sql`UPDATE kimlik.oturum SET son_kullanim_at = now() WHERE id = ${r.oturum_id}`;
    return {
      oturumId: r.oturum_id, kullaniciId: r.kullanici_id, ad: r.ad, soyad: r.soyad, roller: r.roller,
      personelRoller: r.personel_roller, turler: r.turler, izinler: r.izinler, yenidenDogrulamaGecerli: r.yeniden_gecerli,
    };
  }

  async oturumIptal(oturumId: string, baglam?: Baglam): Promise<void> {
    await (baglam ?? this.sql)`UPDATE kimlik.oturum SET iptal_at = now() WHERE id = ${oturumId} AND iptal_at IS NULL`;
  }

  async acikOturumlar(kullaniciId: string) {
    const rows = await this.sql<{ id: string; istemci: "web" | "mobil"; cihaz: string | null; olusma_at: Date; son_kullanim_at: Date }[]>`
      SELECT id, istemci, cihaz, olusma_at, son_kullanim_at FROM kimlik.oturum
       WHERE kullanici_id = ${kullaniciId} AND iptal_at IS NULL AND bitis_at > now() ORDER BY son_kullanim_at DESC, id LIMIT 50`;
    return rows.map((r) => ({ id: r.id, istemci: r.istemci, cihaz: r.cihaz, olusmaAt: r.olusma_at.toISOString(), sonKullanimAt: r.son_kullanim_at.toISOString() }));
  }

  async digerOturumlariIptal(kullaniciId: string, haric: string, baglam: Baglam): Promise<number> {
    const rows = await baglam<{ id: string }[]>`
      UPDATE kimlik.oturum SET iptal_at = now() WHERE kullanici_id = ${kullaniciId} AND id <> ${haric} AND iptal_at IS NULL AND bitis_at > now() RETURNING id`;
    return rows.length;
  }

  async yenidenDogrulamaIsaretle(oturumId: string, baglam?: Baglam): Promise<void> {
    await (baglam ?? this.sql)`UPDATE kimlik.oturum SET yeniden_dogrulama_at = now() WHERE id = ${oturumId}`;
  }

  async kullaniciOzeti(kullaniciId: string, baglam?: Baglam): Promise<KullaniciOzeti | null> {
    const [r] = await (baglam ?? this.sql)<{ id: string; ad: string; soyad: string; roller: string[]; personel_roller: string[]; turler: string[]; izinler: string[] }[]>`
      SELECT k.id, k.ad, k.soyad, y.roller, y.personel_roller, y.turler, y.izinler
      FROM kimlik.kullanici k JOIN kimlik.kullanici_yetki y ON y.kullanici_id = k.id
      WHERE k.id = ${kullaniciId} AND k.durum = 'aktif' AND k.silindi_at IS NULL`;
    return r ? { id: r.id, ad: r.ad, soyad: r.soyad, roller: r.roller, personelRoller: r.personel_roller, turler: r.turler, izinler: r.izinler } : null;
  }

  async parolaOzeti(kullaniciId: string): Promise<string | null> {
    const [r] = await this.sql<{ parola_hash: string | null }[]>`
      SELECT parola_hash FROM kimlik.kullanici WHERE id = ${kullaniciId} AND durum = 'aktif' AND silindi_at IS NULL`;
    return r?.parola_hash ?? null;
  }

  async parolaYaz(g: { kullaniciId: string; parolaOzeti: string; eskiOzet?: string; haricOturumId?: string }, tx: Baglam): Promise<boolean> {
    const r = await tx`
      UPDATE kimlik.kullanici SET parola_hash = ${g.parolaOzeti}, surum = surum + 1, guncelleme_at = now()
       WHERE id = ${g.kullaniciId} AND durum = 'aktif' AND silindi_at IS NULL
         AND (${g.eskiOzet ?? null}::text IS NULL OR parola_hash = ${g.eskiOzet ?? null}) RETURNING id`;
    if (r.length !== 1) return false;
    await tx`UPDATE kimlik.oturum SET iptal_at = now()
              WHERE kullanici_id = ${g.kullaniciId} AND iptal_at IS NULL AND id IS DISTINCT FROM ${g.haricOturumId ?? null}::uuid`;
    await tx`UPDATE kimlik.dogrulama_kodu SET bitis_at = now() WHERE kullanici_id = ${g.kullaniciId} AND kullanildi_at IS NULL AND bitis_at > now()`;
    await this.parolaBaglantilariKapat(g.kullaniciId, tx);
    return true;
  }

  async parolaKoduAcikMi(kullaniciId: string, baglam?: Baglam): Promise<boolean> {
    const r = await (baglam ?? this.sql)`
      SELECT 1 FROM kimlik.kullanici WHERE id = ${kullaniciId} AND durum = 'aktif' AND silindi_at IS NULL AND parola_hash IS NOT NULL
         AND (iletisim_degisti_at IS NULL OR son_giris_at > iletisim_degisti_at)`;
    return r.length === 1;
  }

  private async parolaBaglantilariKapat(kullaniciId: string, tx: Baglam): Promise<void> {
    await tx`UPDATE kimlik.parola_baglantisi SET bitis_at = clock_timestamp()
              WHERE kullanici_id = ${kullaniciId} AND kullanildi_at IS NULL AND bitis_at > clock_timestamp()`;
  }

  async parolaBaglantisiYaz(g: DavetGirdisi, tx: Baglam): Promise<void> {
    await this.parolaBaglantilariKapat(g.kullaniciId, tx);
    await tx`INSERT INTO kimlik.parola_baglantisi (kullanici_id, belirtec_ozet, olusturan_id, bitis_at)
             VALUES (${g.kullaniciId}, ${g.belirtecOzet}, ${g.olusturanId}, now() + make_interval(secs => ${g.sureSn}))`;
  }

  async parolaBaglantisiOku(belirtecOzet: string): Promise<(DavetDurumu & { personelMi: boolean }) | null> {
    const [r] = await this.sql<{
      kullanici_id: string; eposta: string | null; kullanildi: boolean; suresi_doldu: boolean; durum: HesapDurumu; silindi: boolean; personel: boolean;
    }[]>`
      SELECT b.kullanici_id, k.eposta, b.kullanildi_at IS NOT NULL AS kullanildi, b.bitis_at <= now() AS suresi_doldu, k.durum, k.silindi_at IS NOT NULL AS silindi,
             COALESCE((SELECT cardinality(y.personel_roller) > 0 FROM kimlik.kullanici_yetki y WHERE y.kullanici_id = k.id), false) AS personel
        FROM kimlik.parola_baglantisi b JOIN kimlik.kullanici k ON k.id = b.kullanici_id
       WHERE b.belirtec_ozet = ${belirtecOzet}`;
    return r ? {
      kullaniciId: r.kullanici_id, eposta: r.eposta, kullanildi: r.kullanildi, suresiDoldu: r.suresi_doldu, hesapDurumu: r.durum, hesapSilindi: r.silindi, personelMi: r.personel,
    } : null;
  }

  async parolaBaglantisiTuket(belirtecOzet: string, tx: Baglam): Promise<boolean> {
    const r = await tx`
      UPDATE kimlik.parola_baglantisi SET kullanildi_at = clock_timestamp()
       WHERE belirtec_ozet = ${belirtecOzet} AND kullanildi_at IS NULL AND bitis_at > clock_timestamp() RETURNING id`;
    return r.length === 1;
  }

  async kodHedefiCoz(kullaniciId: string, baglam?: Baglam): Promise<KodHedefi | null> {
    const [r] = await (baglam ?? this.sql)<{ kendi: string | null; veli: string | null }[]>`
      SELECT k.telefon AS kendi,
        (SELECT vk.telefon
           FROM kisi.ogrenci_profili o
           JOIN kisi.veli_ogrenci vo ON vo.ogrenci_id = o.id AND vo.bitis_at IS NULL AND vo.birincil
           JOIN kisi.veli v ON v.id = vo.veli_id AND v.silindi_at IS NULL
           JOIN kimlik.kullanici vk ON vk.id = v.kullanici_id AND vk.silindi_at IS NULL AND vk.durum IN ('davet_bekliyor','aktif')
          WHERE o.kullanici_id = k.id AND o.silindi_at IS NULL
            AND kisi.yas_sinifi(o.dogum_tarihi, (now() AT TIME ZONE 'Europe/Istanbul')::date) = 'yas_13_17') AS veli
      FROM kimlik.kullanici k WHERE k.id = ${kullaniciId}`;
    if (!r) return null;
    const kendi = telefonNormalize(r.kendi);
    if (kendi) return { kanal: "kendi", telefon: r.kendi! };
    return telefonNormalize(r.veli) ? { kanal: "veli", telefon: r.veli! } : null;
  }

  async kodHataDurumu(kullaniciId: string, amac: KodAmaci, limit: number, pencereSn: number): Promise<{ hata: number; kilitKalanSn: number | null }> {
    // Kaynak dogrulama_kodu: ayrı sayaç yok, gerçek kayan pencere. Hatalar kodun oluşma zamanına yazılır (en çok 5 dk kayma).
    // Kilit, en yeniden eskiye toplam limite ulaştıran kod pencereden çıkınca çözülür.
    const [r] = await this.sql<{ hata: number; kalan_sn: number | null }[]>`
      WITH h AS (
        SELECT olusma_at, GREATEST(deneme_sayisi - CASE WHEN kullanildi_at IS NULL THEN 0 ELSE 1 END, 0) AS hata
        FROM kimlik.dogrulama_kodu
        WHERE kullanici_id = ${kullaniciId} AND amac = ${amac} AND olusma_at > now() - make_interval(secs => ${pencereSn})
      ), t AS (
        SELECT olusma_at, sum(hata) OVER (ORDER BY olusma_at DESC) AS toplam FROM h
      )
      SELECT (SELECT COALESCE(sum(hata), 0)::int FROM h) AS hata,
             (SELECT ceil(extract(epoch FROM t.olusma_at + make_interval(secs => ${pencereSn}) - now()))::int
                FROM t WHERE t.toplam >= ${limit} ORDER BY t.olusma_at DESC LIMIT 1) AS kalan_sn`;
    return { hata: r!.hata, kilitKalanSn: r!.kalan_sn };
  }

  async sinirArtir(kapsam: SinirKapsami, anahtarOzet: string, pencereSn: number): Promise<{ sayac: number; kalanSn: number }> {
    const [r] = await this.sql<{ sayac: number; kalan_sn: number }[]>`
      INSERT INTO kimlik.giris_siniri AS s (kapsam, anahtar_ozet, sayac, pencere_bitis)
      VALUES (${kapsam}, ${anahtarOzet}, 1, now() + make_interval(secs => ${pencereSn}))
      ON CONFLICT (kapsam, anahtar_ozet) DO UPDATE SET
        sayac = CASE WHEN s.pencere_bitis <= now() THEN 1 ELSE s.sayac + 1 END,
        pencere_bitis = CASE WHEN s.pencere_bitis <= now() THEN EXCLUDED.pencere_bitis ELSE s.pencere_bitis END
      RETURNING sayac, ceil(extract(epoch FROM pencere_bitis - now()))::int AS kalan_sn`;
    return { sayac: r!.sayac, kalanSn: r!.kalan_sn };
  }

  async sinirSifirla(kapsam: SinirKapsami, anahtarOzet: string, baglam?: Baglam): Promise<void> {
    await (baglam ?? this.sql)`UPDATE kimlik.giris_siniri SET sayac = 0 WHERE kapsam = ${kapsam} AND anahtar_ozet = ${anahtarOzet}`;
  }

  async sinirAzalt(kapsam: SinirKapsami, anahtarOzet: string, baglam?: Baglam): Promise<void> {
    await (baglam ?? this.sql)`UPDATE kimlik.giris_siniri SET sayac = GREATEST(sayac - 1, 0) WHERE kapsam = ${kapsam} AND anahtar_ozet = ${anahtarOzet}`;
  }
}
