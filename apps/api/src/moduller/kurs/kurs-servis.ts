import {
  bransEkleIstegiSemasi, bransGuncelleIstegiSemasi, DERS_KURALLARI, dersGerekceIstegiSemasi, dersSuzgecSemasi, kursEkleIstegiSemasi, kursGuncelleIstegiSemasi,
  UygulamaHatasi, type BransGorunumu, type KursGorunumu,
} from "@akademi/shared";
import type { IslemBaglami } from "../../cekirdek/baglam";
import { type AktorIslemi, aktorIslemiKur, type AktorTx } from "../../cekirdek/db/aktor";
import type { Sql } from "../../cekirdek/db/baglanti";
import { kimlikCoz } from "../../cekirdek/kimlik-coz";
import type { Depolar } from "../../depolar";
import type { BransKaydi, KursGirdisi, KursKaydi } from "./tipler";

const YAZMA_IZNI = "kurs.duzenle";

const bransGorunumu = (k: BransKaydi): BransGorunumu => ({ id: k.id, ad: k.ad, aktif: k.aktif, surum: k.surum });
const kursGorunumu = (k: KursKaydi): KursGorunumu => ({
  id: k.id, bransId: k.bransId, ad: k.ad, varsayilanTur: k.varsayilanTur, varsayilanSureDk: k.varsayilanSureDk,
  varsayilanMin: k.varsayilanMin, varsayilanMax: k.varsayilanMax, aktif: k.aktif, surum: k.surum,
});

/** G-01. Silme yok. Değişiklik ve denetim aynı işlemde. Değişmeyen istek sürüm artırmaz, denetim yazmaz. */
export class KursServisi {
  private readonly islem: AktorIslemi;
  constructor(sql: Sql, private readonly d: Pick<Depolar, "kurs" | "personel" | "denetim">) {
    this.islem = aktorIslemiKur(sql);
  }

  private yazim<T>(b: IslemBaglami, fn: (tx: AktorTx) => Promise<T>): Promise<T> {
    return this.islem(b, async (tx) => {
      // Kanca isteğin başında bakar; işlem açılırken aktörün izni alınmış olabilir.
      if (!(await this.d.personel.aktorIzniVar(b.aktorId, YAZMA_IZNI, tx))) throw new UygulamaHatasi("YETKISIZ", {});
      return fn(tx);
    });
  }

  private denetle(eylem: string, tur: "brans" | "kurs", id: string, b: IslemBaglami, tx: AktorTx, ek: { sonra?: unknown; gerekce?: string } = {}) {
    return this.d.denetim.ekle({
      eylem, aktorId: b.aktorId, aktorRol: b.aktorRol, nesneTur: tur, nesneId: id, sonra: ek.sonra, gerekce: ek.gerekce ?? null, ip: b.ip, cihaz: b.cihaz, istekId: b.istekId,
    }, tx);
  }

  async branslar(b: IslemBaglami): Promise<BransGorunumu[]> {
    return (await this.islem(b, (tx) => this.d.kurs.branslar(tx))).map(bransGorunumu);
  }

  async bransEkle(govde: unknown, b: IslemBaglami): Promise<BransGorunumu> {
    const g = bransEkleIstegiSemasi.parse(govde);
    return this.yazim(b, async (tx) => {
      const k = await this.d.kurs.bransEkle(g.ad, tx);
      await this.denetle("brans.olusturuldu", "brans", k.id, b, tx, { sonra: { degisen: ["ad"] } });
      return bransGorunumu(k);
    });
  }

  async bransGuncelle(idHam: string, govde: unknown, b: IslemBaglami): Promise<BransGorunumu> {
    const id = kimlikCoz(idHam);
    const g = bransGuncelleIstegiSemasi.parse(govde);
    return this.yazim(b, async (tx) => {
      const k = await this.d.kurs.bransKilitle(id, tx);
      if (!k) throw new UygulamaHatasi("BULUNAMADI", {});
      if (k.surum !== g.surum) throw new UygulamaHatasi("CAKISMA", { guncelSurum: k.surum });
      if (k.ad === g.ad) return bransGorunumu(k);
      const y = await this.d.kurs.bransGuncelle(id, g.ad, tx);
      await this.denetle("brans.guncellendi", "brans", id, b, tx, { sonra: { degisen: ["ad"] } });
      return bransGorunumu(y);
    });
  }

  /** Aktif kursu olan branş pasifleşmez: kullanıcı neyin kapandığını görsün, sessiz toplu değişim olmasın. */
  async bransPasiflestir(idHam: string, govde: unknown, b: IslemBaglami): Promise<BransGorunumu> {
    const id = kimlikCoz(idHam);
    const { gerekce } = dersGerekceIstegiSemasi.parse(govde);
    return this.yazim(b, async (tx) => {
      const k = await this.d.kurs.bransKilitle(id, tx);
      if (!k) throw new UygulamaHatasi("BULUNAMADI", {});
      if (!k.aktif) return bransGorunumu(k);
      const n = await this.d.kurs.bransAktifKursSayisi(id, tx);
      if (n > 0) throw new UygulamaHatasi("DOGRULAMA_HATASI", { kural: DERS_KURALLARI.bransAktifKursVar, kursSayisi: n });
      const y = await this.d.kurs.bransPasiflestir(id, tx);
      await this.denetle("brans.pasiflestirildi", "brans", id, b, tx, { sonra: { durum: "pasif" }, gerekce });
      return bransGorunumu(y);
    });
  }

  async kurslar(sorgu: unknown, b: IslemBaglami): Promise<KursGorunumu[]> {
    const s = dersSuzgecSemasi.parse(sorgu);
    return (await this.islem(b, (tx) => this.d.kurs.kurslar(s, tx))).map(kursGorunumu);
  }

  async kursEkle(govde: unknown, b: IslemBaglami): Promise<KursGorunumu> {
    const { bransId, ...g } = kursEkleIstegiSemasi.parse(govde);
    return this.yazim(b, async (tx) => {
      // Branş kilidi pasifleştirmeyle sıralar: aktif kurs sayımı yarışta delinmez.
      const br = await this.d.kurs.bransKilitle(bransId, tx);
      if (!br) throw new UygulamaHatasi("BULUNAMADI", {});
      if (!br.aktif) throw new UygulamaHatasi("DOGRULAMA_HATASI", { alanlar: ["bransId"], kural: DERS_KURALLARI.bransPasif });
      const k = await this.d.kurs.kursEkle(bransId, g, tx);
      await this.denetle("kurs.olusturuldu", "kurs", k.id, b, tx, { sonra: { degisen: ["ad", "varsayilan"] } });
      return kursGorunumu(k);
    });
  }

  async kursGuncelle(idHam: string, govde: unknown, b: IslemBaglami): Promise<KursGorunumu> {
    const id = kimlikCoz(idHam);
    const { surum, ...g } = kursGuncelleIstegiSemasi.parse(govde);
    return this.yazim(b, async (tx) => {
      const k = await this.d.kurs.kursKilitle(id, tx);
      if (!k) throw new UygulamaHatasi("BULUNAMADI", {});
      if (k.surum !== surum) throw new UygulamaHatasi("CAKISMA", { guncelSurum: k.surum });
      const alanlar: (keyof KursGirdisi)[] = ["ad", "varsayilanTur", "varsayilanSureDk", "varsayilanMin", "varsayilanMax"];
      if (alanlar.every((a) => k[a] === g[a])) return kursGorunumu(k);
      const y = await this.d.kurs.kursGuncelle(id, g, tx);
      await this.denetle("kurs.guncellendi", "kurs", id, b, tx, { sonra: { degisen: [k.ad === g.ad ? "varsayilan" : "ad"] } });
      return kursGorunumu(y);
    });
  }

  /** Açılmış dersler sürer (G-01): ders tablosu P4'te, burada yalnız yeni ders kapısı kapanır. */
  async kursPasiflestir(idHam: string, govde: unknown, b: IslemBaglami): Promise<KursGorunumu> {
    const id = kimlikCoz(idHam);
    const { gerekce } = dersGerekceIstegiSemasi.parse(govde);
    return this.yazim(b, async (tx) => {
      const k = await this.d.kurs.kursKilitle(id, tx);
      if (!k) throw new UygulamaHatasi("BULUNAMADI", {});
      if (!k.aktif) return kursGorunumu(k);
      const y = await this.d.kurs.kursPasiflestir(id, tx);
      await this.denetle("kurs.pasiflestirildi", "kurs", id, b, tx, { sonra: { durum: "pasif" }, gerekce });
      return kursGorunumu(y);
    });
  }
}
