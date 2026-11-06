import type { Baglam, Sql } from "../db/baglanti";
import type { IceAktarimDeposu, IceAktarimGirdisi } from "./arayuzler";

/** Yalnız sayılar ve dosya özeti; satır verisi bu arayüze hiç girmez (KVKK). */
export class PgIceAktarimDeposu implements IceAktarimDeposu {
  constructor(private readonly sql: Sql) {}

  async ekle(g: IceAktarimGirdisi, baglam?: Baglam): Promise<{ id: string }> {
    const [r] = await (baglam ?? this.sql)<{ id: string }[]>`
      INSERT INTO sistem.ice_aktarim_kaydi (tur, asama, dosya_ozet, dosya_bayt, toplam, gecerli, hatali, olusturan_id)
      VALUES (${g.tur}, ${g.asama}, ${g.dosyaOzet}, ${g.dosyaBayt}, ${g.toplam}, ${g.gecerli}, ${g.hatali}, ${g.olusturanId})
      RETURNING id`;
    return { id: r!.id };
  }
}
