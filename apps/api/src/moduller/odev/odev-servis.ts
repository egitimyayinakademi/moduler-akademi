import { odevIsaretleIstegiSemasi, odevYazIstegiSemasi, UygulamaHatasi, type DersOdevi, type OdevListesi } from "@akademi/shared";
import type { IslemBaglami } from "../../cekirdek/baglam";
import { type AktorIslemi, aktorIslemiKur, type AktorTx } from "../../cekirdek/db/aktor";
import type { Sql } from "../../cekirdek/db/baglanti";
import { kimlikCoz } from "../../cekirdek/kimlik-coz";
import type { Depolar } from "../../depolar";

const LISTE_SINIRI = 100;

/**
 * Ödev (0034; kararlar/18). Yazan: dersin öğretmeni ya da `takvim.duzenle`. Gören: dersin öğrencileri ve 18 yaş altı öğrencinin velisi. Sahiplik DB işlevlerinde;
 * yetkisiz ders, başkasının çocuğu ve biçimsiz kimlik aynı 404. Ödev metni denetime yazılmaz.
 */
export class OdevServisi {
  private readonly islem: AktorIslemi;
  constructor(sql: Sql, private readonly d: Pick<Depolar, "odev" | "randevu" | "cocuk" | "rapor" | "denetim">) {
    this.islem = aktorIslemiKur(sql);
  }

  private denetle(eylem: string, id: string, b: IslemBaglami, tx: AktorTx, sonra?: unknown) {
    return this.d.denetim.ekle({ eylem, aktorId: b.aktorId, aktorRol: b.aktorRol, nesneTur: "ders_oturumu", nesneId: id, sonra, gerekce: null, ip: b.ip, cihaz: b.cihaz, istekId: b.istekId }, tx);
  }

  private async okuZorunlu(id: string, tx: AktorTx): Promise<DersOdevi> {
    const o = await this.d.odev.oku(id, tx);
    if (!o) throw new UygulamaHatasi("BULUNAMADI", {});
    return o;
  }

  async oku(idHam: string, b: IslemBaglami): Promise<DersOdevi> {
    const id = kimlikCoz(idHam);
    return this.islem(b, (tx) => this.okuZorunlu(id, tx));
  }

  async yaz(idHam: string, govde: unknown, b: IslemBaglami): Promise<DersOdevi> {
    const id = kimlikCoz(idHam);
    const g = odevYazIstegiSemasi.parse(govde);
    return this.islem(b, async (tx) => {
      const yeni = await this.d.odev.yaz(id, g.metin, g.sonTarih, tx);
      await this.denetle(yeni ? "odev.verildi" : "odev.degistirildi", id, b, tx, { sonTarih: g.sonTarih });
      return this.okuZorunlu(id, tx);
    });
  }

  async kaldir(idHam: string, b: IslemBaglami): Promise<DersOdevi> {
    const id = kimlikCoz(idHam);
    return this.islem(b, async (tx) => {
      if (await this.d.odev.kaldir(id, tx)) await this.denetle("odev.kaldirildi", id, b, tx);
      return this.okuZorunlu(id, tx);
    });
  }

  /** `cocukIdHam` yoksa oturumdaki öğrenci, varsa aktörün 18 yaş altı bağlı çocuğu. */
  private async ogrenciId(b: IslemBaglami, cocukIdHam: string | undefined, tx: AktorTx): Promise<string> {
    let id: string | undefined;
    if (cocukIdHam === undefined) id = (await this.d.randevu.ogrenciOkuKendi(b.aktorId, tx))?.id;
    else {
      const c = kimlikCoz(cocukIdHam);
      if (await this.d.cocuk.bagli(b.aktorId, c, tx)) id = c;
    }
    if (!id) throw new UygulamaHatasi("BULUNAMADI", {});
    return id;
  }

  async liste(b: IslemBaglami, cocukIdHam?: string): Promise<OdevListesi> {
    return this.islem(b, async (tx) => ({ odevler: await this.d.odev.ogrenciOdevleri(await this.ogrenciId(b, cocukIdHam, tx), LISTE_SINIRI, tx), bugun: await this.d.rapor.bugun(tx) }));
  }

  /** Not ya da hak etkisi yok; yinelenebilir. İşaretin kendisi zaman ve kişiyle satırda durur, denetime ayrıca yazılmaz. */
  async isaretle(oturumIdHam: string, govde: unknown, b: IslemBaglami, cocukIdHam?: string): Promise<{ yapildi: boolean }> {
    const id = kimlikCoz(oturumIdHam);
    const { yapildi } = odevIsaretleIstegiSemasi.parse(govde);
    return this.islem(b, async (tx) => {
      await this.d.odev.isaretle(id, await this.ogrenciId(b, cocukIdHam, tx), yapildi, tx);
      return { yapildi };
    });
  }
}
