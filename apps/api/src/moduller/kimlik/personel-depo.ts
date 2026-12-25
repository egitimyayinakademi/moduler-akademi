import { SISTEM_AKTOR_ID, telefonNormalize } from "@akademi/shared";
import type { Baglam, Sql } from "../../cekirdek/db/baglanti";
import type { DavetDurumu, DavetGirdisi, HesapDurumu, PersonelDeposu, PersonelKaydi, YeniPersonelGirdisi } from "./tipler";

interface Satir {
  id: string;
  ad: string;
  soyad: string;
  eposta: string | null;
  telefon: string | null;
  roller: string[];
  durum: HesapDurumu;
  surum: number;
  parola_var: boolean;
}

const kayit = (r: Satir): PersonelKaydi => ({
  id: r.id, ad: r.ad, soyad: r.soyad, eposta: r.eposta, telefon: r.telefon, roller: r.roller,
  durum: r.durum, surum: r.surum, parolaVar: r.parola_var,
});

export class PgPersonelDeposu implements PersonelDeposu {
  constructor(private readonly sql: Sql) {}

  // Parola özeti seçilmez: yalnız var/yok.
  // Rol süresi clock_timestamp() ile okunur, now() ile değil: now() işlem başlangıcıdır. Kilidi beklerken başka işlemin kapattığı rol
  // (bitis_at > bu işlemin now()) now() ile hâlâ geçerli görünür ve son Süper sayımı yarışta delinirdi. Bu dosyanın dışındaki görünüm değişmedi.
  async listele(baglam?: Baglam): Promise<PersonelKaydi[]> {
    const rows = await (baglam ?? this.sql)<Satir[]>`
      SELECT * FROM (
        SELECT k.id, k.ad, k.soyad, k.eposta, k.telefon, k.durum, k.surum, k.parola_hash IS NOT NULL AS parola_var,
               ARRAY(SELECT r.kod FROM kimlik.kullanici_rol kr JOIN kimlik.rol r ON r.kod = kr.rol_kod
                      WHERE kr.kullanici_id = k.id AND (kr.bitis_at IS NULL OR kr.bitis_at > clock_timestamp()) AND r.personel
                      ORDER BY r.kod) AS roller
        FROM kimlik.kullanici k
        WHERE k.silindi_at IS NULL AND k.id <> ${SISTEM_AKTOR_ID}
      ) p
      WHERE cardinality(p.roller) > 0
      ORDER BY p.ad, p.soyad, p.id`;
    return rows.map(kayit);
  }

  async yazmaKilidiAl(tx: Baglam): Promise<void> {
    await tx`SELECT pg_advisory_xact_lock(hashtextextended('kimlik.personel_yazma', 0))`;
  }

  async aktorIzniVar(aktorId: string, izin: string, tx: Baglam): Promise<boolean> {
    const r = await tx`
      SELECT 1
      FROM kimlik.kullanici k
      JOIN kimlik.kullanici_rol kr ON kr.kullanici_id = k.id AND (kr.bitis_at IS NULL OR kr.bitis_at > clock_timestamp())
      JOIN kimlik.rol_izin ri ON ri.rol_kod = kr.rol_kod AND ri.izin_kod = ${izin}
      WHERE k.id = ${aktorId} AND k.durum = 'aktif' AND k.silindi_at IS NULL
      LIMIT 1`;
    return r.length > 0;
  }

  async kilitleVeOku(id: string, tx: Baglam): Promise<PersonelKaydi | null> {
    // Otomatik işlerin aktörü (0027) personel değildir: rolü ya da durumu değiştirilirse otomatik ders iptali durur.
    if (id.toLowerCase() === SISTEM_AKTOR_ID) return null;
    // İki adım: READ COMMITTED'da kilit beklenirse tek sorgunun alt seçimi eski görüntüyü okurdu.
    const [kilit] = await tx`SELECT id FROM kimlik.kullanici WHERE id = ${id} AND silindi_at IS NULL FOR NO KEY UPDATE`;
    if (!kilit) return null;
    const [r] = await tx<Satir[]>`
      SELECT k.id, k.ad, k.soyad, k.eposta, k.telefon, k.durum, k.surum, k.parola_hash IS NOT NULL AS parola_var,
             ARRAY(SELECT r.kod FROM kimlik.kullanici_rol kr JOIN kimlik.rol r ON r.kod = kr.rol_kod
                    WHERE kr.kullanici_id = k.id AND (kr.bitis_at IS NULL OR kr.bitis_at > clock_timestamp()) AND r.personel
                    ORDER BY r.kod) AS roller
      FROM kimlik.kullanici k WHERE k.id = ${id}`;
    return r && r.roller.length > 0 ? kayit(r) : null;
  }

  async digerAktifSuperSayisi(haricId: string, tx: Baglam): Promise<number> {
    const satirlar = await tx<{ telefon: string | null }[]>`
      SELECT k.telefon
      FROM kimlik.kullanici k
      JOIN kimlik.kullanici_rol kr ON kr.kullanici_id = k.id AND kr.rol_kod = 'super_yonetici'
       AND (kr.bitis_at IS NULL OR kr.bitis_at > clock_timestamp())
      WHERE k.id <> ${haricId} AND k.durum = 'aktif' AND k.silindi_at IS NULL AND k.parola_hash IS NOT NULL AND k.eposta IS NOT NULL`;
    // Girişle aynı kural: giriş e-postayla yapılır (B-56), kod gidemeyen numara (sabit hat) girişi engeller (B-42). Böyle hesap "aktif Süper" sayılmaz.
    return satirlar.filter((s) => telefonNormalize(s.telefon) !== null).length;
  }

  async ekle(g: YeniPersonelGirdisi, tx: Baglam): Promise<string> {
    const [k] = await tx<{ id: string }[]>`
      INSERT INTO kimlik.kullanici (eposta, telefon, ad, soyad, durum)
      VALUES (${g.eposta}, ${g.telefon}, ${g.ad}, ${g.soyad}, 'davet_bekliyor') RETURNING id`;
    for (const rol of g.roller) {
      await tx`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod, veren_id) VALUES (${k!.id}, ${rol}, ${g.verenId})`;
    }
    return k!.id;
  }

  async rolleriDegistir(g: { kullaniciId: string; eklenecek: readonly string[]; kaldirilacak: readonly string[]; verenId: string }, tx: Baglam): Promise<void> {
    for (const rol of g.eklenecek) {
      await tx`
        INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod, veren_id) VALUES (${g.kullaniciId}, ${rol}, ${g.verenId})
        ON CONFLICT (kullanici_id, rol_kod) DO UPDATE SET bitis_at = NULL, veren_id = EXCLUDED.veren_id, verildi_at = now()`;
    }
    for (const rol of g.kaldirilacak) {
      await tx`UPDATE kimlik.kullanici_rol SET bitis_at = now() WHERE kullanici_id = ${g.kullaniciId} AND rol_kod = ${rol}`;
    }
    await tx`UPDATE kimlik.kullanici SET surum = surum + 1, guncelleme_at = now() WHERE id = ${g.kullaniciId}`;
  }

  async durumYaz(id: string, durum: HesapDurumu, tx: Baglam): Promise<void> {
    await tx`UPDATE kimlik.kullanici SET durum = ${durum}, surum = surum + 1, guncelleme_at = now() WHERE id = ${id}`;
  }

  async iletisimYaz(id: string, g: { eposta?: string; telefon?: string }, tx: Baglam): Promise<void> {
    if (g.eposta !== undefined) await tx`UPDATE kimlik.kullanici SET eposta = ${g.eposta}, surum = surum + 1, guncelleme_at = now() WHERE id = ${id}`;
    if (g.telefon !== undefined) await tx`UPDATE kimlik.kullanici SET telefon = ${g.telefon}, surum = surum + 1, guncelleme_at = now() WHERE id = ${id}`;
  }

  async oturumVeKodlariKapat(id: string, tx: Baglam): Promise<void> {
    await tx`UPDATE kimlik.oturum SET iptal_at = now() WHERE kullanici_id = ${id} AND iptal_at IS NULL`;
    await tx`UPDATE kimlik.dogrulama_kodu SET bitis_at = now() WHERE kullanici_id = ${id} AND kullanildi_at IS NULL AND bitis_at > now()`;
  }

  async davetYaz(g: DavetGirdisi, tx: Baglam): Promise<Date> {
    await this.davetleriKapat(g.kullaniciId, tx);
    const [r] = await tx<{ bitis_at: Date }[]>`
      INSERT INTO kimlik.personel_davet (kullanici_id, belirtec_ozet, olusturan_id, bitis_at)
      VALUES (${g.kullaniciId}, ${g.belirtecOzet}, ${g.olusturanId}, now() + make_interval(secs => ${g.sureSn}))
      RETURNING bitis_at`;
    return r!.bitis_at;
  }

  async davetleriKapat(kullaniciId: string, tx: Baglam): Promise<void> {
    await tx`UPDATE kimlik.personel_davet SET bitis_at = clock_timestamp()
              WHERE kullanici_id = ${kullaniciId} AND kullanildi_at IS NULL AND bitis_at > clock_timestamp()`;
  }

  async davetOku(belirtecOzet: string, baglam?: Baglam): Promise<DavetDurumu | null> {
    const [r] = await (baglam ?? this.sql)<{
      kullanici_id: string; eposta: string | null; kullanildi: boolean; suresi_doldu: boolean; durum: HesapDurumu; silindi: boolean;
    }[]>`
      SELECT d.kullanici_id, k.eposta, d.kullanildi_at IS NOT NULL AS kullanildi, d.bitis_at <= now() AS suresi_doldu,
             k.durum, k.silindi_at IS NOT NULL AS silindi
      FROM kimlik.personel_davet d JOIN kimlik.kullanici k ON k.id = d.kullanici_id
      WHERE d.belirtec_ozet = ${belirtecOzet}`;
    return r ? {
      kullaniciId: r.kullanici_id, eposta: r.eposta, kullanildi: r.kullanildi, suresiDoldu: r.suresi_doldu,
      hesapDurumu: r.durum, hesapSilindi: r.silindi,
    } : null;
  }

  async hesapKilitle(id: string, tx: Baglam): Promise<{ durum: HesapDurumu; silindi: boolean } | null> {
    const [r] = await tx<{ durum: HesapDurumu; silindi: boolean }[]>`
      SELECT durum, silindi_at IS NOT NULL AS silindi FROM kimlik.kullanici WHERE id = ${id} FOR NO KEY UPDATE`;
    return r ?? null;
  }

  async davetTuket(belirtecOzet: string, tx: Baglam): Promise<boolean> {
    const r = await tx`
      UPDATE kimlik.personel_davet SET kullanildi_at = clock_timestamp()
      WHERE belirtec_ozet = ${belirtecOzet} AND kullanildi_at IS NULL AND bitis_at > clock_timestamp() RETURNING id`;
    return r.length === 1;
  }

  async davetKabulEt(kullaniciId: string, parolaOzeti: string, tx: Baglam): Promise<void> {
    await tx`UPDATE kimlik.kullanici
             SET parola_hash = ${parolaOzeti}, durum = 'aktif', surum = surum + 1, guncelleme_at = now()
             WHERE id = ${kullaniciId}`;
  }
}
