import { duyuruGonderIstegiSemasi, duyuruHedefiSemasi, type DuyuruGorunumu } from "@akademi/shared";
import type { IslemBaglami } from "../../cekirdek/baglam";
import { type AktorIslemi, aktorIslemiKur } from "../../cekirdek/db/aktor";
import type { Sql } from "../../cekirdek/db/baglanti";
import type { Depolar } from "../../depolar";

const GECMIS_SINIRI = 50;

/** Duyuru (0036; kararlar/18): uygulama içi toplu bildirim. Yetki rotada ve DB işlevinde; alıcı listesi hiçbir yanıta girmez. */
export class DuyuruServisi {
  private readonly islem: AktorIslemi;
  constructor(sql: Sql, private readonly d: Pick<Depolar, "duyuru" | "denetim">) {
    this.islem = aktorIslemiKur(sql);
  }

  async gecmis(b: IslemBaglami): Promise<{ duyurular: DuyuruGorunumu[] }> {
    return this.islem(b, async (tx) => ({ duyurular: await this.d.duyuru.listele(GECMIS_SINIRI, tx) }));
  }

  /** Onay özetindeki sayı. Gönderimde yeniden hesaplanır. */
  async aliciSayisi(govde: unknown, b: IslemBaglami): Promise<{ aliciSayisi: number }> {
    const g = duyuruHedefiSemasi.parse(govde);
    return this.islem(b, async (tx) => ({ aliciSayisi: await this.d.duyuru.aliciSayisi(g.hedef, g.kursId, tx) }));
  }

  async gonder(govde: unknown, b: IslemBaglami): Promise<{ duyuru: DuyuruGorunumu }> {
    const g = duyuruGonderIstegiSemasi.parse(govde);
    return this.islem(b, async (tx) => {
      const id = await this.d.duyuru.gonder(g, tx);
      const duyuru = (await this.d.duyuru.listele(GECMIS_SINIRI, tx)).find((x) => x.id === id)!;
      await this.d.denetim.ekle({
        eylem: "duyuru.gonderildi", aktorId: b.aktorId, aktorRol: b.aktorRol, nesneTur: "duyuru", nesneId: id, sonra: { hedef: g.hedef, kursId: g.kursId, aliciSayisi: duyuru.aliciSayisi },
        gerekce: null, ip: b.ip, cihaz: b.cihaz, istekId: b.istekId,
      }, tx);
      return { duyuru };
    });
  }
}
