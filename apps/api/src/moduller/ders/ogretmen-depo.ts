import type { AktorTx } from "../../cekirdek/db/aktor";
import type { OgretmenAyrintiKaydi, OgretmenDeposu, OgretmenHedefi, OgretmenKaydi, OgretmenSuzgeci, YeniOgretmenGirdisi } from "./tipler";
import type { HesapDurumu } from "../kimlik";

interface Satir {
  id: string; kullanici_id: string; ad: string; soyad: string; durum: "aktif" | "pasif"; hesap_durumu: HesapDurumu;
  surum: number; baglanti_var: boolean; branslar: { id: string; ad: string }[];
}
interface AyrintiSatiri extends Satir { eposta: string | null; telefon: string | null; sabit_link: string | null }
interface HedefSatiri extends AyrintiSatiri { personel_roller: string[] }

const kayit = (r: Satir): OgretmenKaydi => ({
  id: r.id, kullaniciId: r.kullanici_id, ad: r.ad, soyad: r.soyad, durum: r.durum, hesapDurumu: r.hesap_durumu,
  surum: r.surum, baglantiVar: r.baglanti_var, branslar: r.branslar,
});
const ayrinti = (r: AyrintiSatiri): OgretmenAyrintiKaydi => ({ ...kayit(r), eposta: r.eposta, telefon: r.telefon, sabitLink: r.sabit_link });

/** Zorunlu `AktorTx` (L-3). Parola özeti seçilmez. Süre `clock_timestamp()`: kilit beklerken bitenler görünmesin (B-54 tuzağı). */
export class PgOgretmenDeposu implements OgretmenDeposu {
  async listele(s: OgretmenSuzgeci, tx: AktorTx): Promise<OgretmenKaydi[]> {
    const rows = await tx<Satir[]>`
      SELECT p.id, p.kullanici_id, k.ad, k.soyad, p.durum, k.durum AS hesap_durumu, k.surum, p.sabit_link IS NOT NULL AS baglanti_var,
             COALESCE((SELECT json_agg(json_build_object('id', b.id, 'ad', b.ad) ORDER BY lower(b.ad), b.id)
                       FROM ders.ogretmen_brans ob JOIN ders.brans b ON b.id = ob.brans_id
                       WHERE ob.ogretmen_id = p.id AND ob.bitis_at IS NULL), '[]'::json) AS branslar
      FROM kisi.ogretmen_profili p JOIN kimlik.kullanici k ON k.id = p.kullanici_id
      WHERE p.silindi_at IS NULL AND k.silindi_at IS NULL
        AND (${s.aktif ?? null}::boolean IS NULL OR (p.durum = 'aktif') = ${s.aktif ?? null}::boolean)
        AND (${s.bransId ?? null}::uuid IS NULL OR EXISTS (
              SELECT 1 FROM ders.ogretmen_brans ob WHERE ob.ogretmen_id = p.id AND ob.brans_id = ${s.bransId ?? null}::uuid AND ob.bitis_at IS NULL))
      ORDER BY k.ad, k.soyad, p.id`;
    return rows.map(kayit);
  }

  async ayrinti(id: string, tx: AktorTx): Promise<OgretmenAyrintiKaydi | null> {
    const [r] = await tx<AyrintiSatiri[]>`
      SELECT p.id, p.kullanici_id, k.ad, k.soyad, p.durum, k.durum AS hesap_durumu, k.surum, p.sabit_link IS NOT NULL AS baglanti_var,
             k.eposta, k.telefon, p.sabit_link,
             COALESCE((SELECT json_agg(json_build_object('id', b.id, 'ad', b.ad) ORDER BY lower(b.ad), b.id)
                       FROM ders.ogretmen_brans ob JOIN ders.brans b ON b.id = ob.brans_id
                       WHERE ob.ogretmen_id = p.id AND ob.bitis_at IS NULL), '[]'::json) AS branslar
      FROM kisi.ogretmen_profili p JOIN kimlik.kullanici k ON k.id = p.kullanici_id
      WHERE p.id = ${id} AND p.silindi_at IS NULL AND k.silindi_at IS NULL`;
    return r ? ayrinti(r) : null;
  }

  async kilitleVeOku(id: string, tx: AktorTx): Promise<OgretmenHedefi | null> {
    // İki adım, sıra hesap -> profil: READ COMMITTED'da kilit beklenirse tek sorgunun alt seçimi eski görüntüyü okurdu (pg-personel ile aynı).
    const [p] = await tx<{ kullanici_id: string }[]>`SELECT kullanici_id FROM kisi.ogretmen_profili WHERE id = ${id} AND silindi_at IS NULL`;
    if (!p) return null;
    const [k] = await tx<{ id: string }[]>`SELECT id FROM kimlik.kullanici WHERE id = ${p.kullanici_id} AND silindi_at IS NULL FOR NO KEY UPDATE`;
    if (!k) return null;
    await tx`SELECT id FROM kisi.ogretmen_profili WHERE id = ${id} FOR NO KEY UPDATE`;
    const [r] = await tx<HedefSatiri[]>`
      SELECT p.id, p.kullanici_id, k.ad, k.soyad, p.durum, k.durum AS hesap_durumu, k.surum, p.sabit_link IS NOT NULL AS baglanti_var,
             k.eposta, k.telefon, p.sabit_link,
             COALESCE((SELECT json_agg(json_build_object('id', b.id, 'ad', b.ad) ORDER BY lower(b.ad), b.id)
                       FROM ders.ogretmen_brans ob JOIN ders.brans b ON b.id = ob.brans_id
                       WHERE ob.ogretmen_id = p.id AND ob.bitis_at IS NULL), '[]'::json) AS branslar,
             ARRAY(SELECT ro.kod FROM kimlik.kullanici_rol kr JOIN kimlik.rol ro ON ro.kod = kr.rol_kod
                    WHERE kr.kullanici_id = k.id AND (kr.bitis_at IS NULL OR kr.bitis_at > clock_timestamp()) AND ro.personel
                    ORDER BY ro.kod) AS personel_roller
      FROM kisi.ogretmen_profili p JOIN kimlik.kullanici k ON k.id = p.kullanici_id
      WHERE p.id = ${id}`;
    return r ? { ...ayrinti(r), personelRoller: r.personel_roller } : null;
  }

  async hesapAc(g: YeniOgretmenGirdisi, tx: AktorTx): Promise<string> {
    const [k] = await tx<{ id: string }[]>`
      INSERT INTO kimlik.kullanici (eposta, telefon, ad, soyad, durum)
      VALUES (${g.eposta}, ${g.telefon}, ${g.ad}, ${g.soyad}, 'davet_bekliyor') RETURNING id`;
    await this.rolEkle(k!.id, g.verenId, tx);
    return k!.id;
  }

  async rolEkle(kullaniciId: string, verenId: string, tx: AktorTx): Promise<void> {
    // Rolü zaten geçerliyse satıra dokunulmaz: tetikleyici açık oturumu boşuna kapatmasın.
    await tx`
      INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod, veren_id) VALUES (${kullaniciId}, 'ogretmen', ${verenId})
      ON CONFLICT (kullanici_id, rol_kod) DO UPDATE SET bitis_at = NULL, veren_id = EXCLUDED.veren_id, verildi_at = now()
      WHERE kimlik.kullanici_rol.bitis_at IS NOT NULL`;
  }

  async rolBitir(kullaniciId: string, tx: AktorTx): Promise<void> {
    await tx`UPDATE kimlik.kullanici_rol SET bitis_at = clock_timestamp()
              WHERE kullanici_id = ${kullaniciId} AND rol_kod = 'ogretmen' AND (bitis_at IS NULL OR bitis_at > clock_timestamp())`;
  }

  async profilVarMi(kullaniciId: string, tx: AktorTx): Promise<boolean> {
    return (await tx`SELECT 1 FROM kisi.ogretmen_profili WHERE kullanici_id = ${kullaniciId}`).length > 0;
  }

  async profilEkle(kullaniciId: string, sabitLink: string | null, tx: AktorTx): Promise<string> {
    const [p] = await tx<{ id: string }[]>`INSERT INTO kisi.ogretmen_profili (kullanici_id, sabit_link) VALUES (${kullaniciId}, ${sabitLink}) RETURNING id`;
    return p!.id;
  }

  async profilPasiflestir(id: string, tx: AktorTx): Promise<void> {
    await tx`UPDATE kisi.ogretmen_profili SET durum = 'pasif' WHERE id = ${id}`;
  }

  async sabitLinkYaz(id: string, sabitLink: string | null, tx: AktorTx): Promise<void> {
    await tx`UPDATE kisi.ogretmen_profili SET sabit_link = ${sabitLink} WHERE id = ${id}`;
  }

  async branslariDegistir(g: { ogretmenId: string; eklenecek: readonly string[]; kaldirilacak: readonly string[]; verenId: string }, tx: AktorTx): Promise<void> {
    for (const b of g.eklenecek) {
      await tx`
        INSERT INTO ders.ogretmen_brans (ogretmen_id, brans_id, veren_id) VALUES (${g.ogretmenId}, ${b}, ${g.verenId})
        ON CONFLICT (ogretmen_id, brans_id) DO UPDATE SET bitis_at = NULL, veren_id = EXCLUDED.veren_id, verildi_at = now()`;
    }
    for (const b of g.kaldirilacak) {
      await tx`UPDATE ders.ogretmen_brans SET bitis_at = clock_timestamp() WHERE ogretmen_id = ${g.ogretmenId} AND brans_id = ${b} AND bitis_at IS NULL`;
    }
  }

  async hesapGuncelle(g: { kullaniciId: string; ad?: string | undefined; soyad?: string | undefined; eposta?: string | undefined; telefon?: string | undefined }, tx: AktorTx): Promise<void> {
    await tx`
      UPDATE kimlik.kullanici
      SET ad = COALESCE(${g.ad ?? null}::text, ad), soyad = COALESCE(${g.soyad ?? null}::text, soyad),
          eposta = COALESCE(${g.eposta ?? null}::text, eposta), telefon = COALESCE(${g.telefon ?? null}::text, telefon),
          guncelleme_at = now()
      WHERE id = ${g.kullaniciId}`;
  }

  async surumArtir(kullaniciId: string, tx: AktorTx): Promise<void> {
    await tx`UPDATE kimlik.kullanici SET surum = surum + 1, guncelleme_at = now() WHERE id = ${kullaniciId}`;
  }

  async oturumVeKodlariKapat(kullaniciId: string, tx: AktorTx): Promise<void> {
    await tx`UPDATE kimlik.oturum SET iptal_at = clock_timestamp() WHERE kullanici_id = ${kullaniciId} AND iptal_at IS NULL`;
    await tx`UPDATE kimlik.dogrulama_kodu SET bitis_at = clock_timestamp()
              WHERE kullanici_id = ${kullaniciId} AND kullanildi_at IS NULL AND bitis_at > clock_timestamp()`;
  }
}
