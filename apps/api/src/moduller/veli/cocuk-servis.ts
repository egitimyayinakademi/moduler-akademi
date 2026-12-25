import { cocukProgramSuzgecSemasi, UygulamaHatasi, type CocukListesi, type CocukOdemeleri, type CocukProgrami, type DersBaglantisi } from "@akademi/shared";
import type { IslemBaglami } from "../../cekirdek/baglam";
import { type AktorIslemi, aktorIslemiKur, type AktorTx } from "../../cekirdek/db/aktor";
import type { Sql } from "../../cekirdek/db/baglanti";
import { kimlikCoz } from "../../cekirdek/kimlik-coz";
import type { Depolar } from "../../depolar";
import { randevuBaglantisi } from "../ders";

const LISTE_SINIRI = 200;

/**
 * Veli paneli (Faz 3 dilim 4). Okumalar ve ders bağlantısı; randevu alma/iptal `RandevuServisi`nde, ödeme `PaketServisi` ve `KartOdemeServisi`ndedir (kararlar/17). Yetki rotada (`cocuk.goruntule`, `cocuk.randevu.goruntule`, `odeme.cocuk.goruntule`), sahiplik burada VE RLS'te:
 * başkasının çocuğu, 18 yaşını doldurmuş çocuk, biten bağlantı ve biçimsiz kimlik aynı 404 (varlık sızmaz). Yanıtta öğrenci soyadı, doğum tarihi, telefon, not,
 * dekontun kendisi ve ret gerekçesi yoktur. İptal/itiraz alanları yalnız velinin randevuyu yönettiği (13 yaş altı) çocukta doludur.
 */
export class CocukServisi {
  private readonly islem: AktorIslemi;
  constructor(sql: Sql, private readonly d: Pick<Depolar, "cocuk" | "randevu" | "dersOturumu" | "denetim" | "paket">) {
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
      const yonetir = await this.d.cocuk.randevuAlabilir(id, tx);
      const liste = await this.d.randevu.ogrenciListesi(id, s.kapsam, LISTE_SINIRI, tx);
      return {
        dersler: liste.map((k) => ({
          id: k.id, kursAd: k.kursAd, ogretmenAd: k.ogretmenAd, baslangicAt: k.baslangicAt, bitisAt: k.bitisAt, sureDk: k.sureDk, tur: k.tur, durum: k.durum, katilim: k.katilim, baglantiAcilisAt: k.baglantiAcilisAt, kayitBitisAt: k.kayitBitisAt, kayitAlinabilir: k.kayitAlinabilir, eksikKisi: k.eksikKisi,
          // Yer tutmada (onay_bekliyor) hak harcanmamıştır: süre sınırı olmadan vazgeçilir.
          iptalEdilebilir: yonetir && (k.iptalEdilebilir || k.yerTutma !== null), iptalSonuAt: yonetir && k.durum === "onaylandi" ? k.iptalSonuAt : null,
          planItirazEdilebilir: yonetir && k.planItirazEdilebilir,
        })),
        sunucuSaati: (await this.d.dersOturumu.simdi(tx)).toISOString(),
      };
    });
  }

  /** 13 yaş altı çocuğun girişi yoktur: derse velisinin ekranından katılır. Kapı öğrenciyle aynı (30 dk önce, ders bitene kadar). */
  async baglanti(idHam: string, randevuIdHam: string, b: IslemBaglami): Promise<DersBaglantisi> {
    const randevuId = kimlikCoz(randevuIdHam);
    return this.islem(b, async (tx) => randevuBaglantisi(this.d, randevuId, await this.bagliCocuk(idHam, b, tx), "veli", b, tx));
  }

  async odemeler(idHam: string, b: IslemBaglami, kartAcik = false): Promise<CocukOdemeleri> {
    return this.islem(b, async (tx) => {
      const id = await this.bagliCocuk(idHam, b, tx);
      const oder = await this.d.cocuk.odemeYapabilir(id, tx);
      const odemeler = await this.d.cocuk.odemeler(id, LISTE_SINIRI, tx);
      return {
        odemeler: odemeler.map((o) => ({ ...o, kartlaOdenebilir: oder && kartAcik && o.durum === "bekleniyor" && (o.yontem === "havale" || o.yontem === "kart") })),
        banka: oder ? (await this.d.paket.bankaBilgisi(tx)).banka : null,
      };
    });
  }
}
