import {
  AYAR_ANAHTARLARI, AYAR_TANIMLARI, ayarAnahtariMi, ayarGuncelleIstegiSemasi, ayarKuraliIhlali, UygulamaHatasi,
  type AyarAnahtari, type AyarGorunumu,
} from "@akademi/shared";
import type { IslemBaglami } from "../../cekirdek/baglam";
import { type Sql, withTransaction } from "../../cekirdek/db/baglanti";
import type { Depolar } from "../../depolar";
import type { AyarKaydi } from "./tipler";

function gorunum(k: AyarKaydi): AyarGorunumu {
  return {
    anahtar: k.anahtar as AyarAnahtari,
    deger: k.deger as AyarGorunumu["deger"],
    birim: k.birim as AyarGorunumu["birim"],
    surum: k.surum,
    guncellemeAt: k.guncellemeAt.toISOString(),
  };
}

export class AyarServisi {
  constructor(private readonly sql: Sql, private readonly d: Pick<Depolar, "ayar" | "denetim">) {}

  /** Yalnız sözleşmedeki anahtarlar, sözleşme sırasıyla. */
  async listele(): Promise<AyarGorunumu[]> {
    const kayitlar = new Map((await this.d.ayar.listele()).map((k) => [k.anahtar, k]));
    return AYAR_ANAHTARLARI.flatMap((a) => {
      const k = kayitlar.get(a);
      return k ? [gorunum(k)] : [];
    });
  }

  /**
   * Değişiklik ve denetim kaydı tek işlemde. Tüm ayar satırları kilitlenir: iki anahtarın paralel değişimi
   * birbirinin eski değerini görüp [KARAR] kuralını delemez (write skew). Denetim yazılamazsa değişiklik geri alınır.
   */
  async guncelle(anahtar: string, govde: unknown, b: IslemBaglami): Promise<AyarGorunumu> {
    if (!ayarAnahtariMi(anahtar)) throw new UygulamaHatasi("BULUNAMADI", {});
    const istek = ayarGuncelleIstegiSemasi.parse(govde);
    const dogrulanmis = AYAR_TANIMLARI[anahtar].sema.safeParse(istek.deger);
    if (!dogrulanmis.success) throw new UygulamaHatasi("DOGRULAMA_HATASI", { alanlar: ["deger"], anahtar });
    const yeni = dogrulanmis.data;

    return withTransaction(this.sql, async (tx) => {
      const tumu = await this.d.ayar.kilitleVeListele(tx);
      const mevcut = tumu.find((k) => k.anahtar === anahtar);
      if (!mevcut) throw new UygulamaHatasi("BULUNAMADI", {});
      if (mevcut.surum !== istek.surum) throw new UygulamaHatasi("CAKISMA", { guncelSurum: mevcut.surum });

      // Değişmeyen değer: sürüm artmaz, denetim şişmez (B-24). Şema listeyi sıralar, jsonb sayıları korur: karşılaştırma kararlı.
      if (JSON.stringify(mevcut.deger) === JSON.stringify(yeni)) return gorunum(mevcut);

      const degerler = Object.fromEntries(tumu.map((k) => [k.anahtar, k.deger]));
      const ihlal = ayarKuraliIhlali({ ...degerler, [anahtar]: yeni });
      if (ihlal) throw new UygulamaHatasi("DOGRULAMA_HATASI", { alanlar: ["deger"], anahtar, ...ihlal });

      const guncel = await this.d.ayar.guncelle({ anahtar, deger: yeni, guncelleyenId: b.aktorId }, tx);
      await this.d.denetim.ekle({
        eylem: "ayar.guncellendi", aktorId: b.aktorId, aktorRol: b.aktorRol, nesneTur: "ayar", nesneId: anahtar,
        once: { deger: mevcut.deger, surum: mevcut.surum }, sonra: { deger: guncel.deger, surum: guncel.surum },
        gerekce: istek.gerekce, ip: b.ip, cihaz: b.cihaz, istekId: b.istekId,
      }, tx);
      return gorunum(guncel);
    });
  }
}
