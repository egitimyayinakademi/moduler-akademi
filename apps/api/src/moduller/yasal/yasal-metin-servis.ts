import {
  kayitIzniIstegiSemasi, okudumIstegiSemasi, UygulamaHatasi, YASAL_METIN_TURLERI, yasalMetinYazIstegiSemasi,
  type AydinlatmaYaniti, type YasalMetin, type YasalMetinDurumu, type YasalMetinTuru, type YasalMetinYonetimi,
} from "@akademi/shared";
import type { IslemBaglami } from "../../cekirdek/baglam";
import { type AktorIslemi, aktorIslemiKur, type AktorTx } from "../../cekirdek/db/aktor";
import type { Sql } from "../../cekirdek/db/baglanti";
import type { Depolar } from "../../depolar";

const AYAR_IZNI = "ayar.duzenle";

/**
 * KVKK aydınlatma metni ve ders kaydı izni (0033; kararlar/17). Aydınlatma bir bilgilendirmedir: "okudum" kaydı tutulur, onay sayılmaz ve hiçbir ucu kapatmaz.
 * Kayıt izni açık rızadır: istenince geri alınır, güncel metin değişince yeniden istenir. Kimin kimin adına verebildiğini DB işlevi denetler.
 */
export class YasalMetinServisi {
  private readonly islem: AktorIslemi;
  constructor(sql: Sql, private readonly d: Pick<Depolar, "yasal" | "personel" | "denetim">) {
    this.islem = aktorIslemiKur(sql);
  }

  private denetle(eylem: string, nesneTur: string, nesneId: string, b: IslemBaglami, tx: AktorTx, sonra: unknown, gerekce: string | null = null) {
    return this.d.denetim.ekle({ eylem, aktorId: b.aktorId, aktorRol: b.aktorRol, nesneTur, nesneId, sonra, gerekce, ip: b.ip, cihaz: b.cihaz, istekId: b.istekId }, tx);
  }

  /** Girişsiz sayfa. */
  async aydinlatma(): Promise<AydinlatmaYaniti> {
    return { metin: await this.d.yasal.metin("aydinlatma") };
  }

  async yonetim(b: IslemBaglami): Promise<YasalMetinYonetimi> {
    return this.islem(b, async (tx) => ({
      metinler: { aydinlatma: await this.d.yasal.metin("aydinlatma", tx), ders_kaydi_rizasi: await this.d.yasal.metin("ders_kaydi_rizasi", tx) },
    }));
  }

  /** Yeni sürüm ekler; eski sürüm silinmez (kimin neyi okuduğunun kanıtı). Metnin kendisi denetime yazılmaz. */
  async yaz(turHam: string, govde: unknown, b: IslemBaglami): Promise<YasalMetin> {
    const tur = YASAL_METIN_TURLERI.find((t) => t === turHam) as YasalMetinTuru | undefined;
    if (!tur) throw new UygulamaHatasi("BULUNAMADI", {});
    const g = yasalMetinYazIstegiSemasi.parse(govde);
    return this.islem(b, async (tx) => {
      if (!(await this.d.personel.aktorIzniVar(b.aktorId, AYAR_IZNI, tx))) throw new UygulamaHatasi("YETKISIZ", {});
      const once = await this.d.yasal.metin(tur, tx);
      if ((once?.surum ?? 0) !== g.surum) throw new UygulamaHatasi("CAKISMA", { guncelSurum: once?.surum ?? 0 });
      if (once?.metin === g.metin) return once;
      // Paralel iki kayıt aynı sürümü alırsa birincil anahtar ikincisini 409 yapar.
      const y = await this.d.yasal.metinEkle({ tur, surum: g.surum + 1, metin: g.metin, ekleyenId: b.aktorId }, tx);
      await this.denetle("yasal_metin.guncellendi", "yasal_metin", tur, b, tx, { surum: y.surum, uzunluk: y.metin.length }, g.gerekce);
      return y;
    });
  }

  async durumum(b: IslemBaglami, okuyacakMi: boolean): Promise<YasalMetinDurumu> {
    return this.islem(b, async (tx) => {
      const ay = okuyacakMi ? await this.d.yasal.metin("aydinlatma", tx) : null;
      const riza = await this.d.yasal.metin("ders_kaydi_rizasi", tx);
      const kisiler = riza ? await this.d.yasal.izinKisileri(b.aktorId, riza.surum, tx) : [];
      return {
        aydinlatmaBekliyor: ay !== null && !(await this.d.yasal.okundu(b.aktorId, ay.surum, tx)),
        kayitIzni: riza && kisiler.length > 0 ? { metin: riza, kisiler } : null,
      };
    });
  }

  async okudum(govde: unknown, b: IslemBaglami): Promise<{ tamam: true }> {
    const g = okudumIstegiSemasi.parse(govde);
    await this.islem(b, (tx) => this.d.yasal.onayla({ tur: "aydinlatma", surum: g.surum, ogrenciId: null, karar: "okudum" }, tx));
    return { tamam: true };
  }

  async kayitIzni(govde: unknown, b: IslemBaglami): Promise<{ izin: boolean }> {
    const g = kayitIzniIstegiSemasi.parse(govde);
    return this.islem(b, async (tx) => {
      const degisti = await this.d.yasal.onayla({ tur: "ders_kaydi_rizasi", surum: g.surum, ogrenciId: g.ogrenciId, karar: g.izin ? "verildi" : "geri_alindi" }, tx);
      if (degisti) await this.denetle(g.izin ? "kayit_izni.verildi" : "kayit_izni.geri_alindi", "ogrenci", g.ogrenciId, b, tx, { surum: g.surum });
      return { izin: g.izin };
    });
  }
}

