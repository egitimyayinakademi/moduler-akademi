import type { Baglam, Sql } from "../../cekirdek/db/baglanti";
import type { DenetimAyrintiKaydi, DenetimDeposu, DenetimGirdisi, DenetimKaydi, DenetimOkumaKaydi, DenetimSuzgeci } from "./tipler";

export class PgDenetimDeposu implements DenetimDeposu {
  constructor(private readonly sql: Sql) {}

  async ekle(g: DenetimGirdisi, baglam?: Baglam): Promise<{ id: string }> {
    const sql = baglam ?? this.sql;
    const json = (v: unknown) => (v === undefined || v === null ? null : sql.json(v as never));
    const [r] = await sql<{ id: string }[]>`
      INSERT INTO sistem.denetim_kaydi
        (aktor_id, aktor_rol, eylem, nesne_tur, nesne_id, once, sonra, gerekce, ip, cihaz, istek_id)
      VALUES (${g.aktorId ?? null}, ${g.aktorRol ?? null}, ${g.eylem}, ${g.nesneTur ?? null}, ${g.nesneId ?? null},
              ${json(g.once)}, ${json(g.sonra)}, ${g.gerekce ?? null}, ${g.ip ?? null}, ${g.cihaz ?? null}, ${g.istekId ?? null})
      RETURNING id::text AS id`;
    return { id: r!.id };
  }

  async nesneyeGore(nesneTur: string, nesneId: string, baglam?: Baglam): Promise<DenetimKaydi[]> {
    const rows = await (baglam ?? this.sql)<{
      id: string; zaman: Date; aktor_id: string | null; eylem: string; nesne_tur: string | null;
      nesne_id: string | null; gerekce: string | null; istek_id: string | null;
    }[]>`
      SELECT id::text AS id, zaman, aktor_id, eylem, nesne_tur, nesne_id, gerekce, istek_id
      FROM sistem.denetim_kaydi WHERE nesne_tur = ${nesneTur} AND nesne_id = ${nesneId} ORDER BY id`;
    return rows.map((r) => ({
      id: r.id, zaman: r.zaman, aktorId: r.aktor_id, eylem: r.eylem, nesneTur: r.nesne_tur,
      nesneId: r.nesne_id, gerekce: r.gerekce, istekId: r.istek_id,
    }));
  }

  async listele(f: DenetimSuzgeci, baglam?: Baglam): Promise<DenetimOkumaKaydi[]> {
    const sql = baglam ?? this.sql;
    const rows = await sql<{
      id: string; zaman: Date; eylem: string; aktor_ad: string | null; nesne_tur: string | null;
      nesne_id: string | null; once: unknown; sonra: unknown;
    }[]>`
      SELECT d.id::text AS id, d.zaman, d.eylem, NULLIF(btrim(k.ad || ' ' || k.soyad), '') AS aktor_ad,
             d.nesne_tur, d.nesne_id, d.once, d.sonra
      FROM sistem.denetim_kaydi d
      LEFT JOIN kimlik.kullanici k ON k.id = d.aktor_id
      WHERE true
        ${f.eylem !== undefined ? sql`AND d.eylem = ${f.eylem}` : sql``}
        ${f.nesneTur !== undefined ? sql`AND d.nesne_tur = ${f.nesneTur}` : sql``}
        ${f.aktorId !== undefined ? sql`AND d.aktor_id = ${f.aktorId}` : sql``}
        ${f.baslangic !== undefined ? sql`AND d.zaman >= ${f.baslangic}` : sql``}
        ${f.bitis !== undefined ? sql`AND d.zaman < ${f.bitis}` : sql``}
        ${f.onceId !== undefined ? sql`AND d.id < ${f.onceId}` : sql``}
      ORDER BY d.id DESC
      LIMIT ${f.adet}`;
    return rows.map((r) => ({
      id: r.id, zaman: r.zaman, eylem: r.eylem, aktorAd: r.aktor_ad, nesneTur: r.nesne_tur,
      nesneId: r.nesne_id, once: r.once, sonra: r.sonra,
    }));
  }

  async bul(id: string, baglam?: Baglam): Promise<DenetimAyrintiKaydi | null> {
    const [r] = await (baglam ?? this.sql)<{
      id: string; zaman: Date; eylem: string; aktor_ad: string | null; nesne_tur: string | null;
      nesne_id: string | null; once: unknown; sonra: unknown; gerekce: string | null;
    }[]>`
      SELECT d.id::text AS id, d.zaman, d.eylem, NULLIF(btrim(k.ad || ' ' || k.soyad), '') AS aktor_ad,
             d.nesne_tur, d.nesne_id, d.once, d.sonra, d.gerekce
      FROM sistem.denetim_kaydi d
      LEFT JOIN kimlik.kullanici k ON k.id = d.aktor_id
      WHERE d.id = ${id}`;
    return r ? {
      id: r.id, zaman: r.zaman, eylem: r.eylem, aktorAd: r.aktor_ad, nesneTur: r.nesne_tur,
      nesneId: r.nesne_id, once: r.once, sonra: r.sonra, gerekce: r.gerekce,
    } : null;
  }
}
