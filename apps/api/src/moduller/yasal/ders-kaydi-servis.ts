import { dersKaydiYazIstegiSemasi, UygulamaHatasi, YASAL_KURALLAR, type DersBaglantisi, type DersKaydiDurumu } from "@akademi/shared";
import type { IslemBaglami } from "../../cekirdek/baglam";
import { type AktorIslemi, aktorIslemiKur, type AktorTx } from "../../cekirdek/db/aktor";
import type { Sql } from "../../cekirdek/db/baglanti";
import { kimlikCoz } from "../../cekirdek/kimlik-coz";
import type { Depolar } from "../../depolar";

/**
 * Ders kaydı bağlantısı (PLAN 13; 0033; kararlar/17). Video Zoom/Drive'da kalır, platform yalnız bağlantıyı ders bitiminden 30 gün sonrasına kadar tutar.
 * Sahiplik, katılım, süre ve "bütün katılımcıların izni var" koşulu DB işlevlerindedir. Bağlantının değeri denetime ve günlüğe yazılmaz.
 */
export class DersKaydiServisi {
  private readonly islem: AktorIslemi;
  constructor(sql: Sql, private readonly d: Pick<Depolar, "yasal" | "randevu" | "cocuk" | "denetim">) {
    this.islem = aktorIslemiKur(sql);
  }

  private denetle(eylem: string, nesneTur: string, nesneId: string, b: IslemBaglami, tx: AktorTx, sonra?: unknown) {
    return this.d.denetim.ekle({ eylem, aktorId: b.aktorId, aktorRol: b.aktorRol, nesneTur, nesneId, sonra, gerekce: null, ip: b.ip, cihaz: b.cihaz, istekId: b.istekId }, tx);
  }

  private async oku(id: string, tx: AktorTx): Promise<DersKaydiDurumu> {
    const k = await this.d.yasal.kayitDurumu(id, tx);
    if (!k) throw new UygulamaHatasi("BULUNAMADI", {});
    return {
      acik: k.metinVar, katilimci: k.katilimci, izinEksik: k.izinEksik, kayitVar: k.kayitVar, bitisAt: k.bitisAt,
      eklenebilir: k.metinVar && k.uygunDurum && k.basladi && !k.sureGecti && k.katilimci > 0 && k.izinEksik === 0,
    };
  }

  /** Öğretmenin kendi dersi ya da yönetim; diğerleri 404. */
  async durum(idHam: string, b: IslemBaglami): Promise<DersKaydiDurumu> {
    const id = kimlikCoz(idHam);
    return this.islem(b, (tx) => this.oku(id, tx));
  }

  async yaz(idHam: string, govde: unknown, b: IslemBaglami): Promise<DersKaydiDurumu> {
    const id = kimlikCoz(idHam);
    const g = dersKaydiYazIstegiSemasi.parse(govde);
    return this.islem(b, async (tx) => {
      const once = await this.oku(id, tx);
      await this.d.yasal.kayitYaz(id, g.baglanti, tx);
      await this.denetle(once.kayitVar ? "ders_kaydi.degistirildi" : "ders_kaydi.eklendi", "ders_oturumu", id, b, tx, { alan: new URL(g.baglanti).hostname.endsWith("zoom.us") ? "zoom" : "drive" });
      return this.oku(id, tx);
    });
  }

  async kaldir(idHam: string, b: IslemBaglami): Promise<DersKaydiDurumu> {
    const id = kimlikCoz(idHam);
    return this.islem(b, async (tx) => {
      if (await this.d.yasal.kayitKaldir(id, tx)) await this.denetle("ders_kaydi.kaldirildi", "ders_oturumu", id, b, tx);
      return this.oku(id, tx);
    });
  }

  /** Öğrenci kendi dersinin, veli 18 yaş altı çocuğunun dersinin kaydını açar. `cocukIdHam` verildiyse randevu o çocuğun olmalı. */
  async izle(randevuIdHam: string, b: IslemBaglami, cocukIdHam?: string): Promise<DersBaglantisi> {
    const id = kimlikCoz(randevuIdHam);
    return this.islem(b, async (tx) => {
      let ogrenciId: string | null;
      if (cocukIdHam === undefined) ogrenciId = (await this.d.randevu.ogrenciOkuKendi(b.aktorId, tx))?.id ?? null;
      else {
        const c = kimlikCoz(cocukIdHam);
        ogrenciId = (await this.d.cocuk.bagli(b.aktorId, c, tx)) ? c : null;
      }
      if (!ogrenciId || (await this.d.randevu.ogrenciKimligi(id, tx)) !== ogrenciId) throw new UygulamaHatasi("BULUNAMADI", {});
      const baglanti = await this.d.yasal.kayitAc(id, tx);
      if (!baglanti) throw new UygulamaHatasi("DOGRULAMA_HATASI", { kural: YASAL_KURALLAR.kayitYok });
      await this.denetle("ders_kaydi.goruntulendi", "randevu", id, b, tx, { kaynak: cocukIdHam === undefined ? "ogrenci" : "veli" });
      return { baglanti };
    });
  }
}
