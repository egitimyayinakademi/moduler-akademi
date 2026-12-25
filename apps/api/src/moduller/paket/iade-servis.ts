import {
  hakDuzeltmeIptalIstegiSemasi, hakDuzeltmeOnaylaIstegiSemasi, hakDuzeltmeReddetIstegiSemasi, hakDuzeltmeSuzgecSemasi, hakDuzeltmeTalebiEkleIstegiSemasi,
  iadeIptalIstegiSemasi, iadeOnaylaIstegiSemasi, iadeOnizlemeSuzgecSemasi, iadeReddetIstegiSemasi, iadeSuzgecSemasi, iadeTalebiEkleIstegiSemasi, iadeTamamlaIstegiSemasi,
  ogrenciIadeOnizlemeSuzgecSemasi, ogrenciIadeTalebiIstegiSemasi, IADE_KURALLARI, UygulamaHatasi,
  type HakDuzeltmeDurumu, type HakDuzeltmeGorunumu, type IadeDurumu, type IadeOnizlemeGorunumu, type IadeTalebiGorunumu, type OgrenciIadeTalebiGorunumu,
  type OgrenciPaketGorunumu,
} from "@akademi/shared";
import type { IslemBaglami } from "../../cekirdek/baglam";
import { type AktorIslemi, aktorIslemiKur, type AktorTx } from "../../cekirdek/db/aktor";
import type { Sql } from "../../cekirdek/db/baglanti";
import { kimlikCoz } from "../../cekirdek/kimlik-coz";
import type { Depolar } from "../../depolar";
import type { HakDuzeltmeKaydi, IadeTalebiKaydi } from "./tipler";

const iso = (d: Date | null): string | null => (d ? d.toISOString() : null);

const talepGorunumu = (k: IadeTalebiKaydi): IadeTalebiGorunumu => ({
  id: k.id, ogrenciPaketiId: k.ogrenciPaketiId, ogrenciId: k.ogrenciId, istenenDers: k.istenenDers, hesapKurus: k.hesapKurus, formulSurumu: k.formulSurumu,
  durum: k.durum as IadeDurumu, kaynak: k.kaynak, gerekce: k.gerekce, talepEdenId: k.talepEdenId, onaylayanId: k.onaylayanId, onayAt: iso(k.onayAt),
  karar: k.kararVerenId && k.kararAt ? { veren: k.kararVerenId, at: k.kararAt.toISOString(), neden: k.retNedeni } : null,
  bankaReferansi: k.bankaReferansi, tamamlayanId: k.tamamlayanId, tamamlanmaAt: iso(k.tamamlanmaAt), olusmaAt: k.olusmaAt.toISOString(),
});
const ogrenciTalepGorunumu = (k: IadeTalebiKaydi): OgrenciIadeTalebiGorunumu => ({
  id: k.id, ogrenciPaketiId: k.ogrenciPaketiId, istenenDers: k.istenenDers, hesapKurus: k.hesapKurus, durum: k.durum as IadeDurumu, retNedeni: k.durum === "reddedildi" ? k.retNedeni : null,
  olusmaAt: k.olusmaAt.toISOString(), tamamlanmaAt: iso(k.tamamlanmaAt),
});
const duzeltmeGorunumu = (k: HakDuzeltmeKaydi): HakDuzeltmeGorunumu => ({
  id: k.id, ogrenciPaketiId: k.ogrenciPaketiId, ogrenciId: k.ogrenciId, adet: k.adet, gerekce: k.gerekce, durum: k.durum as HakDuzeltmeDurumu, talepEdenId: k.talepEdenId,
  onaylayanId: k.onaylayanId, onayAt: iso(k.onayAt), karar: k.kararVerenId && k.kararAt ? { veren: k.kararVerenId, at: k.kararAt.toISOString(), neden: k.retNedeni } : null,
  olusmaAt: k.olusmaAt.toISOString(),
});

/**
 * Faz 2 dilim 4. Para ve hak yazımı SQL'de DEFINER işlevlerdedir (0024): yetki, durum, talep eden ≠ onaylayan, hesap yeniden hesaplanıp talepteki dondurulmuş önizlemeyle
 * karşılaştırma orada yapılır; bu servis girdiyi doğrular, işlevleri çağırır, denetime yazar. Denetime TUTAR YAZILMAZ (kapı 9): kimlik, durum, ders sayısı, gerekçe.
 * Öğrenci yalnız kendi paketinde talep açar (sahiplik burada ve işlevde); öğrenciye personel kimlikleri ve banka referansı dönmez.
 */
export class IadeServisi {
  private readonly islem: AktorIslemi;
  constructor(sql: Sql, private readonly d: Pick<Depolar, "iade" | "denetim">) {
    this.islem = aktorIslemiKur(sql);
  }

  private denetle(eylem: string, tur: string, id: string, b: IslemBaglami, tx: AktorTx, ek: { once?: unknown; sonra?: unknown; gerekce?: string | null } = {}) {
    return this.d.denetim.ekle({
      eylem, aktorId: b.aktorId, aktorRol: b.aktorRol, nesneTur: tur, nesneId: id, once: ek.once, sonra: ek.sonra, gerekce: ek.gerekce ?? null,
      ip: b.ip, cihaz: b.cihaz, istekId: b.istekId,
    }, tx);
  }

  // ---- önizleme ---------------------------------------------------------------------------------------------------------------------------

  private async onizlemeOlustur(paketId: string, istenen: number | null, personel: boolean, tx: AktorTx): Promise<IadeOnizlemeGorunumuIc> {
    const bilgi = await this.d.iade.onizle(paketId, istenen, tx);
    if (!bilgi) throw new UygulamaHatasi("BULUNAMADI", {});
    const ist = await this.d.iade.istisnaHaklari(paketId, tx);
    const g: IadeOnizlemeGorunumu = {
      ogrenciPaketiId: paketId, odenenNetKurus: bilgi.netKurus, paketDersSayisi: bilgi.dersSayisi, kullanilmayanDers: bilgi.kullanilmayanDers, iadeDers: bilgi.iadeDers,
      iadeKurus: bilgi.iadeKurus, kalanIadeDers: bilgi.kalanIadeDers, kalanIadeKurus: bilgi.kalanIadeKurus, formulSurumu: 1, istisnaHakSayisi: ist.sayi,
      ...(personel ? { istisnaVerenler: ist.verenler } : {}),
    };
    return { gorunum: g, ogrenciId: bilgi.ogrenciId };
  }

  /** Personel önizlemesi: iade.talep. */
  async onizle(sorgu: unknown, b: IslemBaglami): Promise<IadeOnizlemeGorunumu> {
    const s = iadeOnizlemeSuzgecSemasi.parse(sorgu);
    return this.islem(b, async (tx) => (await this.onizlemeOlustur(s.ogrenciPaketiId, s.istenenDers ?? null, true, tx)).gorunum);
  }

  async ogrenciOnizle(paketIdHam: string, sorgu: unknown, b: IslemBaglami): Promise<IadeOnizlemeGorunumu> {
    const id = kimlikCoz(paketIdHam);
    const s = ogrenciIadeOnizlemeSuzgecSemasi.parse(sorgu);
    return this.islem(b, async (tx) => {
      const o = await this.onizlemeOlustur(id, s.istenenDers ?? null, false, tx);
      if (!(await this.d.iade.ogrenciKendisiMi(b.aktorId, o.ogrenciId, tx))) throw new UygulamaHatasi("BULUNAMADI", {});
      return o.gorunum;
    });
  }

  // ---- iade talebi ------------------------------------------------------------------------------------------------------------------------

  /** Personel talebi (iade.talep, yeniden doğrulama rotada). */
  async talepEt(govde: unknown, b: IslemBaglami): Promise<IadeTalebiGorunumu> {
    const g = iadeTalebiEkleIstegiSemasi.parse(govde);
    return this.islem(b, async (tx) => {
      const id = await this.d.iade.talepEt(g.ogrenciPaketiId, g.istenenDers ?? null, g.gerekce, tx);
      await this.denetle("iade.talep_edildi", "iade_talebi", id, b, tx, { sonra: { durum: "bekliyor", kaynak: "personel", istenenDers: g.istenenDers ?? null }, gerekce: g.gerekce });
      return talepGorunumu((await this.d.iade.talepBul(id, tx))!);
    });
  }

  /** Öğrencinin kendi talebi (Paketlerim, karar 15). Sahiplik burada ve DB işlevinde. */
  async ogrenciTalepEt(paketIdHam: string, govde: unknown, b: IslemBaglami): Promise<OgrenciIadeTalebiGorunumu> {
    const paketId = kimlikCoz(paketIdHam);
    const g = ogrenciIadeTalebiIstegiSemasi.parse(govde);
    return this.islem(b, async (tx) => {
      const bilgi = await this.d.iade.onizle(paketId, null, tx);
      if (!bilgi || !(await this.d.iade.ogrenciKendisiMi(b.aktorId, bilgi.ogrenciId, tx))) throw new UygulamaHatasi("BULUNAMADI", {});
      const id = await this.d.iade.talepEt(paketId, g.istenenDers ?? null, g.gerekce ?? null, tx);
      await this.denetle("iade.talep_edildi", "iade_talebi", id, b, tx, { sonra: { durum: "bekliyor", kaynak: "ogrenci", istenenDers: g.istenenDers ?? null }, gerekce: g.gerekce ?? null });
      return ogrenciTalepGorunumu((await this.d.iade.talepBul(id, tx))!);
    });
  }

  private async karar(idHam: string, karar: "onayla" | "reddet" | "iptal", neden: string | null, eylem: string, b: IslemBaglami): Promise<IadeTalebiGorunumu> {
    const id = kimlikCoz(idHam);
    return this.islem(b, async (tx) => {
      const once = await this.d.iade.talepBul(id, tx);
      if (!once) throw new UygulamaHatasi("BULUNAMADI", {});
      await this.d.iade.kararVer(id, karar, neden, tx);
      const sonra = (await this.d.iade.talepBul(id, tx))!;
      await this.denetle(eylem, "iade_talebi", id, b, tx, { once: { durum: once.durum }, sonra: { durum: sonra.durum }, gerekce: neden });
      return talepGorunumu(sonra);
    });
  }

  async onayla(idHam: string, govde: unknown, b: IslemBaglami): Promise<IadeTalebiGorunumu> {
    iadeOnaylaIstegiSemasi.parse(govde ?? {});
    return this.karar(idHam, "onayla", null, "iade.onaylandi", b);
  }

  async reddet(idHam: string, govde: unknown, b: IslemBaglami): Promise<IadeTalebiGorunumu> {
    const g = iadeReddetIstegiSemasi.parse(govde);
    return this.karar(idHam, "reddet", g.gerekce, "iade.reddedildi", b);
  }

  async iptal(idHam: string, govde: unknown, b: IslemBaglami): Promise<IadeTalebiGorunumu> {
    const g = iadeIptalIstegiSemasi.parse(govde ?? {});
    return this.karar(idHam, "iptal", g.gerekce ?? null, "iade.iptal_edildi", b);
  }

  /** Öğrencinin kendi bekleyen talebini iptali (sahiplik: RLS yalnız kendi talebini gösterir; DB işlevi talep edeni de doğrular). */
  async ogrenciIptal(idHam: string, govde: unknown, b: IslemBaglami): Promise<OgrenciIadeTalebiGorunumu> {
    iadeIptalIstegiSemasi.parse(govde ?? {});
    const id = kimlikCoz(idHam);
    return this.islem(b, async (tx) => {
      const once = await this.d.iade.talepBul(id, tx);
      if (!once) throw new UygulamaHatasi("BULUNAMADI", {});
      await this.d.iade.kararVer(id, "iptal", null, tx);
      await this.denetle("iade.iptal_edildi", "iade_talebi", id, b, tx, { once: { durum: once.durum }, sonra: { durum: "iptal" } });
      return ogrenciTalepGorunumu((await this.d.iade.talepBul(id, tx))!);
    });
  }

  /** Banka işlemi yapıldı: `para_iade` defter satırı + ödeme durumu (DB işlevi). Banka referansı denetime yazılmaz. */
  async tamamla(idHam: string, govde: unknown, b: IslemBaglami): Promise<IadeTalebiGorunumu> {
    const id = kimlikCoz(idHam);
    const g = iadeTamamlaIstegiSemasi.parse(govde);
    return this.islem(b, async (tx) => {
      const once = await this.d.iade.talepBul(id, tx);
      if (!once) throw new UygulamaHatasi("BULUNAMADI", {});
      await this.d.iade.tamamla(id, g.bankaReferansi, tx);
      await this.denetle("iade.tamamlandi", "iade_talebi", id, b, tx, { once: { durum: once.durum }, sonra: { durum: "tamamlandi", istenenDers: once.istenenDers } });
      return talepGorunumu((await this.d.iade.talepBul(id, tx))!);
    });
  }

  async listele(sorgu: unknown, b: IslemBaglami): Promise<IadeTalebiGorunumu[]> {
    const s = iadeSuzgecSemasi.parse(sorgu);
    return (await this.islem(b, (tx) => this.d.iade.talepler(s.durum, tx))).map(talepGorunumu);
  }

  async ogrenciTalepleri(b: IslemBaglami): Promise<OgrenciIadeTalebiGorunumu[]> {
    return (await this.islem(b, (tx) => this.d.iade.ogrenciTalepleri(tx))).map(ogrenciTalepGorunumu);
  }

  async ogrenciPaketleri(b: IslemBaglami): Promise<OgrenciPaketGorunumu[]> {
    return (await this.islem(b, (tx) => this.d.iade.ogrenciPaketleri(b.aktorId, tx))).map((p) => ({
      id: p.id, dersTuru: p.dersTuru, dersSayisi: p.dersSayisi, bakiye: p.bakiye, baslangicAt: p.baslangicAt.toISOString(), bitisAt: p.bitisAt.toISOString(), durum: p.durum, telafi: p.telafi, bransAd: p.bransAd,
      odemeDurumu: p.odemeDurumu, iadeEdilebilir: p.iadeEdilebilir, acikIadeTalebiId: p.acikIadeTalebiId,
    }));
  }

  // ---- hak düzeltme (G8): yalnız adet, para etkisi yok, iki kişi ----------------------------------------------------------------------

  async duzeltmeEt(govde: unknown, b: IslemBaglami): Promise<HakDuzeltmeGorunumu> {
    const g = hakDuzeltmeTalebiEkleIstegiSemasi.parse(govde);
    return this.islem(b, async (tx) => {
      const id = await this.d.iade.duzeltmeEt(g.ogrenciPaketiId, g.adet, g.gerekce, tx);
      await this.denetle("hak_duzeltme.talep_edildi", "hak_duzeltme", id, b, tx, { sonra: { durum: "bekliyor", adet: g.adet }, gerekce: g.gerekce });
      return duzeltmeGorunumu((await this.d.iade.duzeltmeBul(id, tx))!);
    });
  }

  private async duzeltmeKarar(idHam: string, karar: "onayla" | "reddet" | "iptal", neden: string | null, eylem: string, b: IslemBaglami): Promise<HakDuzeltmeGorunumu> {
    const id = kimlikCoz(idHam);
    return this.islem(b, async (tx) => {
      const once = await this.d.iade.duzeltmeBul(id, tx);
      if (!once) throw new UygulamaHatasi("BULUNAMADI", {});
      await this.d.iade.duzeltmeKarar(id, karar, neden, tx);
      const sonra = (await this.d.iade.duzeltmeBul(id, tx))!;
      await this.denetle(eylem, "hak_duzeltme", id, b, tx, { once: { durum: once.durum }, sonra: { durum: sonra.durum, adet: sonra.adet }, gerekce: neden ?? once.gerekce });
      return duzeltmeGorunumu(sonra);
    });
  }

  async duzeltmeOnayla(idHam: string, govde: unknown, b: IslemBaglami): Promise<HakDuzeltmeGorunumu> {
    hakDuzeltmeOnaylaIstegiSemasi.parse(govde ?? {});
    return this.duzeltmeKarar(idHam, "onayla", null, "hak_duzeltme.onaylandi", b);
  }

  async duzeltmeReddet(idHam: string, govde: unknown, b: IslemBaglami): Promise<HakDuzeltmeGorunumu> {
    const g = hakDuzeltmeReddetIstegiSemasi.parse(govde);
    return this.duzeltmeKarar(idHam, "reddet", g.gerekce, "hak_duzeltme.reddedildi", b);
  }

  async duzeltmeIptal(idHam: string, govde: unknown, b: IslemBaglami): Promise<HakDuzeltmeGorunumu> {
    const g = hakDuzeltmeIptalIstegiSemasi.parse(govde ?? {});
    return this.duzeltmeKarar(idHam, "iptal", g.gerekce ?? null, "hak_duzeltme.iptal_edildi", b);
  }

  async duzeltmeListele(sorgu: unknown, b: IslemBaglami): Promise<HakDuzeltmeGorunumu[]> {
    const s = hakDuzeltmeSuzgecSemasi.parse(sorgu);
    return (await this.islem(b, (tx) => this.d.iade.duzeltmeler(s.durum, tx))).map(duzeltmeGorunumu);
  }
}

interface IadeOnizlemeGorunumuIc { gorunum: IadeOnizlemeGorunumu; ogrenciId: string }

export { IADE_KURALLARI };
