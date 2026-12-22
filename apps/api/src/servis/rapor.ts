import { raporAralikSemasi, type DersRaporu, type FinansRaporu } from "@akademi/shared";
import { aktorIslemiKur, type AktorIslemi } from "../db/aktor";
import type { Sql } from "../db/baglanti";
import type { Depolar, } from "../depo";
import type { IslemBaglami } from "./baglam";

/**
 * Temel raporlar (Faz 3 dilim 3). Yetki rotada (`rapor.ders.goruntule` / `rapor.finans.goruntule`); satır görünürlüğü RLS'te. Yalnız okuma: denetim kaydı yazılmaz.
 * Tek işlem = tutarlı anlık görüntü (aynı bakış açısıyla birden çok sorgu).
 */
export class RaporServisi {
  private readonly islem: AktorIslemi;
  constructor(sql: Sql, private readonly d: Pick<Depolar, "rapor">) {
    this.islem = aktorIslemiKur(sql);
  }

  private async aralik(sorgu: unknown, tx: Parameters<Parameters<AktorIslemi>[1]>[0]): Promise<{ bas: string; bit: string }> {
    const s = raporAralikSemasi.parse(sorgu);
    if (s.bas && s.bit) return { bas: s.bas, bit: s.bit };
    const gun = s.bas ?? s.bit ?? (await this.d.rapor.bugun(tx));
    return { bas: gun, bit: gun };
  }

  async ders(sorgu: unknown, b: IslemBaglami): Promise<DersRaporu> {
    return this.islem(b, async (tx) => {
      const { bas, bit } = await this.aralik(sorgu, tx);
      const [gunler, ogretmenler, minKatilimciIptali] = [await this.d.rapor.dersGunleri(bas, bit, tx), await this.d.rapor.dersOgretmenleri(bas, bit, tx), await this.d.rapor.minKatilimciIptali(bas, bit, tx)];
      const t = (a: (g: (typeof gunler)[number]) => number) => gunler.reduce((n, g) => n + a(g), 0);
      return { bas, bit, gunler, ogretmenler, toplam: { planli: t((g) => g.planli), tamamlanan: t((g) => g.tamamlanan), iptal: t((g) => g.iptal), randevu: t((g) => g.randevu), minKatilimciIptali } };
    });
  }

  async finans(sorgu: unknown, b: IslemBaglami): Promise<FinansRaporu> {
    return this.islem(b, async (tx) => {
      const { bas, bit } = await this.aralik(sorgu, tx);
      const gunler = await this.d.rapor.tahsilatGunleri(bas, bit, tx);
      const yontemler = await this.d.rapor.tahsilatYontemleri(bas, bit, tx);
      const bekleyen = await this.d.rapor.bekleyenOdemeler(tx);
      const t = (a: (g: (typeof gunler)[number]) => number) => gunler.reduce((n, g) => n + a(g), 0);
      const tahsilat = { adet: t((g) => g.adet), kurus: t((g) => g.kurus) };
      const iade = { adet: t((g) => g.iadeAdet), kurus: t((g) => g.iadeKurus) };
      return { bas, bit, gunler, yontemler, bekleyen, tahsilat, iade, netKurus: tahsilat.kurus - iade.kurus };
    });
  }
}
