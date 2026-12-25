import type { AktorTx } from "../../cekirdek/db/aktor";
import type { BransKaydi, KursDeposu, KursGirdisi, KursKaydi, KursSuzgeci } from "./tipler";

interface BransSatiri { id: string; ad: string; aktif: boolean; surum: number }
interface KursSatiri {
  id: string; brans_id: string; ad: string; varsayilan_tur: KursKaydi["varsayilanTur"]; varsayilan_sure_dk: number;
  varsayilan_min: number; varsayilan_max: number; aktif: boolean; surum: number;
}

const brans = (r: BransSatiri): BransKaydi => ({ id: r.id, ad: r.ad, aktif: r.aktif, surum: r.surum });
const kurs = (r: KursSatiri): KursKaydi => ({
  id: r.id, bransId: r.brans_id, ad: r.ad, varsayilanTur: r.varsayilan_tur, varsayilanSureDk: r.varsayilan_sure_dk,
  varsayilanMin: r.varsayilan_min, varsayilanMax: r.varsayilan_max, aktif: r.aktif, surum: r.surum,
});

/** Tüm yöntemler zorunlu `AktorTx` alır (L-3): aktörsüz sorgu derlenmez. Tekillik ve kontenjan kısıtları `aktorIslemi`nde çevrilir. */
export class PgKursDeposu implements KursDeposu {
  async branslar(tx: AktorTx): Promise<BransKaydi[]> {
    return (await tx<BransSatiri[]>`SELECT id, ad, aktif, surum FROM ders.brans ORDER BY lower(ad), id`).map(brans);
  }

  async bransKilitle(id: string, tx: AktorTx): Promise<BransKaydi | null> {
    const [r] = await tx<BransSatiri[]>`SELECT id, ad, aktif, surum FROM ders.brans WHERE id = ${id} FOR NO KEY UPDATE`;
    return r ? brans(r) : null;
  }

  async bransEkle(ad: string, tx: AktorTx): Promise<BransKaydi> {
    const [r] = await tx<BransSatiri[]>`INSERT INTO ders.brans (ad) VALUES (${ad}) RETURNING id, ad, aktif, surum`;
    return brans(r!);
  }

  async bransGuncelle(id: string, ad: string, tx: AktorTx): Promise<BransKaydi> {
    const [r] = await tx<BransSatiri[]>`
      UPDATE ders.brans SET ad = ${ad}, surum = surum + 1, guncelleme_at = now() WHERE id = ${id} RETURNING id, ad, aktif, surum`;
    return brans(r!);
  }

  async bransPasiflestir(id: string, tx: AktorTx): Promise<BransKaydi> {
    const [r] = await tx<BransSatiri[]>`
      UPDATE ders.brans SET aktif = false, surum = surum + 1, guncelleme_at = now() WHERE id = ${id} RETURNING id, ad, aktif, surum`;
    return brans(r!);
  }

  async bransAktifKursSayisi(id: string, tx: AktorTx): Promise<number> {
    const [r] = await tx<{ n: number }[]>`SELECT count(*)::int AS n FROM ders.kurs WHERE brans_id = ${id} AND aktif`;
    return r!.n;
  }

  async aktifBranslariKilitle(ids: readonly string[], tx: AktorTx): Promise<string[]> {
    if (ids.length === 0) return [];
    // Pasifleştirme ile sıralanır; `id` sırası kilitlenmeyi önler.
    const r = await tx<{ id: string }[]>`SELECT id FROM ders.brans WHERE id = ANY(${ids as string[]}::uuid[]) AND aktif ORDER BY id FOR SHARE`;
    return r.map((x) => x.id);
  }

  async kurslar(s: KursSuzgeci, tx: AktorTx): Promise<KursKaydi[]> {
    const rows = await tx<KursSatiri[]>`
      SELECT id, brans_id, ad, varsayilan_tur, varsayilan_sure_dk, varsayilan_min, varsayilan_max, aktif, surum
      FROM ders.kurs
      WHERE (${s.bransId ?? null}::uuid IS NULL OR brans_id = ${s.bransId ?? null}::uuid)
        AND (${s.aktif ?? null}::boolean IS NULL OR aktif = ${s.aktif ?? null}::boolean)
      ORDER BY lower(ad), id`;
    return rows.map(kurs);
  }

  async kursKilitle(id: string, tx: AktorTx): Promise<KursKaydi | null> {
    const [r] = await tx<KursSatiri[]>`
      SELECT id, brans_id, ad, varsayilan_tur, varsayilan_sure_dk, varsayilan_min, varsayilan_max, aktif, surum
      FROM ders.kurs WHERE id = ${id} FOR NO KEY UPDATE`;
    return r ? kurs(r) : null;
  }

  async kursEkle(bransId: string, g: KursGirdisi, tx: AktorTx): Promise<KursKaydi> {
    const [r] = await tx<KursSatiri[]>`
      INSERT INTO ders.kurs (brans_id, ad, varsayilan_tur, varsayilan_sure_dk, varsayilan_min, varsayilan_max)
      VALUES (${bransId}, ${g.ad}, ${g.varsayilanTur}, ${g.varsayilanSureDk}, ${g.varsayilanMin}, ${g.varsayilanMax})
      RETURNING id, brans_id, ad, varsayilan_tur, varsayilan_sure_dk, varsayilan_min, varsayilan_max, aktif, surum`;
    return kurs(r!);
  }

  async kursGuncelle(id: string, g: KursGirdisi, tx: AktorTx): Promise<KursKaydi> {
    const [r] = await tx<KursSatiri[]>`
      UPDATE ders.kurs SET ad = ${g.ad}, varsayilan_tur = ${g.varsayilanTur}, varsayilan_sure_dk = ${g.varsayilanSureDk},
             varsayilan_min = ${g.varsayilanMin}, varsayilan_max = ${g.varsayilanMax}, surum = surum + 1, guncelleme_at = now()
      WHERE id = ${id}
      RETURNING id, brans_id, ad, varsayilan_tur, varsayilan_sure_dk, varsayilan_min, varsayilan_max, aktif, surum`;
    return kurs(r!);
  }

  async kursPasiflestir(id: string, tx: AktorTx): Promise<KursKaydi> {
    const [r] = await tx<KursSatiri[]>`
      UPDATE ders.kurs SET aktif = false, surum = surum + 1, guncelleme_at = now() WHERE id = ${id}
      RETURNING id, brans_id, ad, varsayilan_tur, varsayilan_sure_dk, varsayilan_min, varsayilan_max, aktif, surum`;
    return kurs(r!);
  }
}
