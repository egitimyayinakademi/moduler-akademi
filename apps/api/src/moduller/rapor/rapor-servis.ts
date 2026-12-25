import { ogretmenUcretiEkleSemasi, raporAralikSemasi, UygulamaHatasi, type DersRaporu, type FinansRaporu, type HakedisRaporu } from "@akademi/shared";
import type { IslemBaglami } from "../../cekirdek/baglam";
import { type AktorIslemi, aktorIslemiKur } from "../../cekirdek/db/aktor";
import type { Sql } from "../../cekirdek/db/baglanti";
import type { Depolar } from "../../depolar";

/**
 * Temel raporlar (Faz 3 dilim 3). Yetki rotada (`rapor.ders.goruntule` / `rapor.finans.goruntule`); satır görünürlüğü RLS'te. Okumalar denetime yazılmaz; saat ücreti eklemek yazılır.
 * Tek işlem = tutarlı anlık görüntü (aynı bakış açısıyla birden çok sorgu).
 */
export class RaporServisi {
  private readonly islem: AktorIslemi;
  constructor(sql: Sql, private readonly d: Pick<Depolar, "rapor" | "denetim">) {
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

  /** Öğretmen hakedişi (0037): tamamlanan dersler x ders gününde geçerli saat ücreti. Ödeme kaydı değildir. */
  async hakedis(sorgu: unknown, b: IslemBaglami): Promise<HakedisRaporu> {
    return this.islem(b, async (tx) => {
      const { bas, bit } = await this.aralik(sorgu, tx);
      const ogretmenler = await this.d.rapor.hakedis(bas, bit, tx);
      const t = (a: (o: (typeof ogretmenler)[number]) => number) => ogretmenler.reduce((n, o) => n + a(o), 0);
      return { bas, bit, ogretmenler, toplam: { dersSayisi: t((o) => o.dersSayisi), dakika: t((o) => o.dakika), kurus: t((o) => o.kurus), ucretsizDers: t((o) => o.ucretsizDers) } };
    });
  }

  /** Ücret yalnız eklenir; aynı tarihle yeni satır eskisinin yerine geçer, eskisi iz olarak kalır. */
  async ucretEkle(govde: unknown, b: IslemBaglami): Promise<void> {
    const g = ogretmenUcretiEkleSemasi.parse(govde);
    await this.islem(b, async (tx) => {
      if (!(await this.d.rapor.ucretEkle({ ...g, ekleyenId: b.aktorId }, tx))) throw new UygulamaHatasi("BULUNAMADI", {});
      await this.d.denetim.ekle({
        eylem: "ogretmen_ucreti.eklendi", aktorId: b.aktorId, aktorRol: b.aktorRol, nesneTur: "ogretmen", nesneId: g.ogretmenId,
        sonra: { tur: g.tur, saatKurus: g.saatKurus, gecerliBas: g.gecerliBas }, gerekce: null, ip: b.ip, cihaz: b.cihaz, istekId: b.istekId,
      }, tx);
    });
  }
}
