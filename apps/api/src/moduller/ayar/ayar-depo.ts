import type { Baglam, Sql } from "../../cekirdek/db/baglanti";
import type { AyarDeposu, AyarGuncellemesi, AyarKaydi } from "./tipler";

interface Satir {
  anahtar: string;
  deger: unknown;
  birim: string;
  surum: number;
  guncelleyen_id: string | null;
  guncelleme_at: Date;
}

const kayit = (r: Satir): AyarKaydi => ({
  anahtar: r.anahtar, deger: r.deger, birim: r.birim, surum: r.surum,
  guncelleyenId: r.guncelleyen_id, guncellemeAt: r.guncelleme_at,
});

export class PgAyarDeposu implements AyarDeposu {
  constructor(private readonly sql: Sql) {}

  async listele(baglam?: Baglam): Promise<AyarKaydi[]> {
    const rows = await (baglam ?? this.sql)<Satir[]>`
      SELECT anahtar, deger, birim, surum, guncelleyen_id, guncelleme_at
      FROM sistem.ayar WHERE kapsam = 'genel' ORDER BY anahtar`;
    return rows.map(kayit);
  }

  // Sabit sıra: paralel güncellemeler kilitlenme döngüsüne girmez.
  async kilitleVeListele(baglam: Baglam): Promise<AyarKaydi[]> {
    const rows = await baglam<Satir[]>`
      SELECT anahtar, deger, birim, surum, guncelleyen_id, guncelleme_at
      FROM sistem.ayar WHERE kapsam = 'genel' ORDER BY anahtar FOR UPDATE`;
    return rows.map(kayit);
  }

  async guncelle(g: AyarGuncellemesi, baglam: Baglam): Promise<AyarKaydi> {
    const [r] = await baglam<Satir[]>`
      UPDATE sistem.ayar
      SET deger = ${baglam.json(g.deger as never)}, surum = surum + 1, guncelleyen_id = ${g.guncelleyenId}, guncelleme_at = now()
      WHERE kapsam = 'genel' AND anahtar = ${g.anahtar}
      RETURNING anahtar, deger, birim, surum, guncelleyen_id, guncelleme_at`;
    return kayit(r!);
  }
}
