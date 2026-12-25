import { aramaIsaretiSemasi, UygulamaHatasi, type AramaSonucu, type Aranacak, type PaketIstegi, type PaketIstegiDurumu } from "@akademi/shared";
import type { IslemBaglami } from "../../cekirdek/baglam";
import { type AktorIslemi, aktorIslemiKur, type AktorTx } from "../../cekirdek/db/aktor";
import type { Sql } from "../../cekirdek/db/baglanti";
import { kimlikCoz } from "../../cekirdek/kimlik-coz";
import type { Depolar } from "../../depolar";

/**
 * Aranacaklar ve paket isteği (0039; kararlar/20). Liste her istekte anlık hesaplanır; telefon bu uçlarda hiç yok. Satış, ödeme ve hak burada YAZILMAZ:
 * istek yalnız personelin iş listesine düşer, satışı personel açar.
 */
export class AranacaklarServisi {
  private readonly islem: AktorIslemi;
  constructor(sql: Sql, private readonly d: Pick<Depolar, "aranacaklar" | "randevu" | "cocuk" | "denetim">) {
    this.islem = aktorIslemiKur(sql);
  }

  private denetle(eylem: string, ogrenciId: string, b: IslemBaglami, tx: AktorTx) {
    return this.d.denetim.ekle({ eylem, aktorId: b.aktorId, aktorRol: b.aktorRol, nesneTur: "ogrenci", nesneId: ogrenciId, sonra: undefined, gerekce: null, ip: b.ip, cihaz: b.cihaz, istekId: b.istekId }, tx);
  }

  async listele(b: IslemBaglami): Promise<{ aranacaklar: Aranacak[] }> {
    return this.islem(b, async (tx) => ({ aranacaklar: await this.d.aranacaklar.listele(tx) }));
  }

  async isaretle(idHam: string, govde: unknown, b: IslemBaglami): Promise<{ sonuc: AramaSonucu | null }> {
    const id = kimlikCoz(idHam);
    const { sonuc } = aramaIsaretiSemasi.parse(govde);
    return this.islem(b, async (tx) => {
      if (!(await this.d.aranacaklar.isaretle(id, sonuc, tx))) throw new UygulamaHatasi("BULUNAMADI", {});
      await this.denetle(sonuc === null ? "ogrenci.arama_geri_alindi" : sonuc === "gorusuldu" ? "ogrenci.arandi" : "ogrenci.ulasilamadi", id, b, tx);
      return { sonuc };
    });
  }

  async istekler(b: IslemBaglami): Promise<{ istekler: PaketIstegi[] }> {
    return this.islem(b, async (tx) => ({ istekler: await this.d.aranacaklar.istekler(tx) }));
  }

  async istekKapat(idHam: string, b: IslemBaglami): Promise<{ kapandi: boolean }> {
    const id = kimlikCoz(idHam);
    return this.islem(b, async (tx) => {
      const kapandi = await this.d.aranacaklar.istekKapat(id, tx);
      if (kapandi) await this.denetle("paket_istegi.kapatildi", id, b, tx);
      return { kapandi };
    });
  }

  /** `cocukIdHam` yoksa oturumdaki öğrenci, varsa aktörün ödeme yetkili olduğu 18 yaş altı çocuk; ikisi de değilse 404. */
  private async ogrenciId(b: IslemBaglami, cocukIdHam: string | undefined, tx: AktorTx): Promise<string> {
    let id: string | undefined;
    if (cocukIdHam === undefined) id = (await this.d.randevu.ogrenciOkuKendi(b.aktorId, tx))?.id;
    else {
      const c = kimlikCoz(cocukIdHam);
      if (await this.d.cocuk.odemeYapabilir(c, tx)) id = c;
    }
    if (!id) throw new UygulamaHatasi("BULUNAMADI", {});
    return id;
  }

  async istekDurumu(b: IslemBaglami, cocukIdHam?: string): Promise<PaketIstegiDurumu> {
    return this.islem(b, async (tx) => ({ istekAt: await this.d.aranacaklar.istekAcik(await this.ogrenciId(b, cocukIdHam, tx), tx) }));
  }

  /** Yinelenebilir: açık istek varken tekrar basmak yeni kayıt ya da bildirim üretmez. */
  async istekGonder(b: IslemBaglami, cocukIdHam?: string): Promise<PaketIstegiDurumu> {
    return this.islem(b, async (tx) => {
      const id = await this.ogrenciId(b, cocukIdHam, tx);
      if (await this.d.aranacaklar.istekGonder(id, tx)) await this.denetle("paket_istegi.gonderildi", id, b, tx);
      return { istekAt: await this.d.aranacaklar.istekAcik(id, tx) };
    });
  }
}
