import { cocukProgramSuzgecSemasi, UygulamaHatasi, type CocukListesi, type CocukOdemeleri, type CocukProgrami } from "@akademi/shared";
import { aktorIslemiKur, type AktorIslemi, type AktorTx } from "../db/aktor";
import type { Sql } from "../db/baglanti";
import type { Depolar } from "../depo";
import type { IslemBaglami } from "./baglam";
import { kimlikCoz } from "./personel";

const LISTE_SINIRI = 200;

/**
 * Veli paneli (Faz 3 dilim 4). Yalnız okuma; yetki rotada (`cocuk.goruntule`, `cocuk.randevu.goruntule`, `odeme.cocuk.goruntule`), sahiplik burada VE RLS'te:
 * başkasının çocuğu, 18 yaşını doldurmuş çocuk, biten bağlantı ve biçimsiz kimlik aynı 404 (varlık sızmaz). Yanıtta öğrenci soyadı, doğum tarihi, telefon, not,
 * dekont ve ret gerekçesi yoktur; program satırı öğrenci görünümünün yalnız okunur alt kümesidir (iptal/itiraz eylemi yok).
 */
export class CocukServisi {
  private readonly islem: AktorIslemi;
  constructor(sql: Sql, private readonly d: Pick<Depolar, "cocuk" | "randevu" | "dersOturumu">) {
    this.islem = aktorIslemiKur(sql);
  }

  private async bagliCocuk(idHam: string, b: IslemBaglami, tx: AktorTx): Promise<string> {
    const id = kimlikCoz(idHam);
    if (!(await this.d.cocuk.bagli(b.aktorId, id, tx))) throw new UygulamaHatasi("BULUNAMADI", {});
    return id;
  }

  async cocuklar(b: IslemBaglami): Promise<CocukListesi> {
    return this.islem(b, async (tx) => ({ cocuklar: await this.d.cocuk.cocuklar(b.aktorId, tx) }));
  }

  async program(idHam: string, sorgu: unknown, b: IslemBaglami): Promise<CocukProgrami> {
    const s = cocukProgramSuzgecSemasi.parse(sorgu);
    return this.islem(b, async (tx) => {
      const id = await this.bagliCocuk(idHam, b, tx);
      const liste = await this.d.randevu.ogrenciListesi(id, s.kapsam, LISTE_SINIRI, tx);
      return {
        dersler: liste.map((k) => ({ id: k.id, kursAd: k.kursAd, ogretmenAd: k.ogretmenAd, baslangicAt: k.baslangicAt, bitisAt: k.bitisAt, sureDk: k.sureDk, tur: k.tur, durum: k.durum, katilim: k.katilim })),
        sunucuSaati: (await this.d.dersOturumu.simdi(tx)).toISOString(),
      };
    });
  }

  async odemeler(idHam: string, b: IslemBaglami): Promise<CocukOdemeleri> {
    return this.islem(b, async (tx) => {
      const id = await this.bagliCocuk(idHam, b, tx);
      return { odemeler: await this.d.cocuk.odemeler(id, LISTE_SINIRI, tx) };
    });
  }
}
