import { SISTEM_AKTOR_ID, UygulamaHatasi, type KartOdemeBaslatYaniti, type KartSonucu } from "@akademi/shared";
import type { IslemBaglami } from "../../cekirdek/baglam";
import { type AktorIslemi, aktorIslemiKur, type AktorTx } from "../../cekirdek/db/aktor";
import type { Sql } from "../../cekirdek/db/baglanti";
import { kimlikCoz } from "../../cekirdek/kimlik-coz";
import type { Depolar } from "../../depolar";
import type { KartOdemeSaglayici } from "./iyzico";
import { kartBelirsizleriBildir, type KartDenemeDurumu, kartDenemesiBaslat, kartDenemesiBul, kartMutabakatAdaylari, kartSonuclandir, kartTokenYaz, odemeOgrencininMi } from "./kart-odeme-depo";

/** iyzico token biçimi (veritabanı CHECK ile aynı). */
export const KART_TOKEN = /^[A-Za-z0-9_-]{8,200}$/;

export interface KartGunlugu { error: (o: object, m: string) => void; info?: (o: object, m: string) => void }

const sonucCevir = (d: KartDenemeDurumu): KartSonucu => (d === "basarili" ? "basarili" : d === "basarisiz" ? "basarisiz" : "inceleniyor");

/**
 * Kartla ödeme (0030; ekip/faz3/06_kart_odeme.md). Akış: öğrenci ya da velisi başlatır (DB denemeyi açar) -> iyzico formu açılır -> öğrenci iyzico sayfasında öder ->
 * iyzico tarayıcıyı geri dönüş ucuna POST eder (token) -> sunucu sonucu iyzico'dan SUNUCUDAN SUNUCUYA çeker, imzayı ve tutarı doğrular -> DB işlevi tek işlemde
 * ödemeyi onaylar ve hakkı yazar. Geri dönüş isteğinin gövdesindeki hiçbir şeye (token dışında) güvenilmez. Geri dönüş hiç gelmezse worker mutabakatı yapar.
 */
export class KartOdemeServisi {
  private readonly islem: AktorIslemi;
  constructor(sql: Sql, private readonly d: Pick<Depolar, "denetim">, private readonly saglayici: KartOdemeSaglayici | undefined, private readonly gunluk?: KartGunlugu) {
    this.islem = aktorIslemiKur(sql);
  }

  get acik(): boolean { return this.saglayici !== undefined; }

  private sistem(ip: string, istekId: string): IslemBaglami {
    return { aktorId: SISTEM_AKTOR_ID, aktorRol: null, ip, cihaz: "iyzico", istekId };
  }

  private denetle(eylem: string, id: string, b: IslemBaglami, tx: AktorTx, sonra: unknown) {
    return this.d.denetim.ekle({ eylem, aktorId: b.aktorId, aktorRol: b.aktorRol, nesneTur: "odeme", nesneId: id, once: undefined, sonra, gerekce: null, ip: b.ip, cihaz: b.cihaz, istekId: b.istekId }, tx);
  }

  /** `cocukIdHam`: veli başlatıyorsa yoldaki çocuk; ödeme o çocuğun değilse 404. Yetki (öğrenci kendisi ya da ödeme yetkili velisi) DB işlevinde. */
  async baslat(odemeIdHam: string, b: IslemBaglami, donusAdresi: string, cocukIdHam?: string): Promise<KartOdemeBaslatYaniti> {
    const saglayici = this.saglayici;
    if (!saglayici) throw new UygulamaHatasi("DOGRULAMA_HATASI", { kural: "KART_ODEME_KAPALI" });
    const odemeId = kimlikCoz(odemeIdHam);
    const cocukId = cocukIdHam === undefined ? null : kimlikCoz(cocukIdHam);
    const deneme = await this.islem(b, async (tx) => {
      if (cocukId !== null) {
        if (!(await odemeOgrencininMi(odemeId, cocukId, tx))) throw new UygulamaHatasi("BULUNAMADI", {});
      }
      const r = await kartDenemesiBaslat(odemeId, tx);
      if (!r) throw new UygulamaHatasi("BULUNAMADI", {});
      await this.denetle("odeme.kart_baslatildi", odemeId, b, tx, { deneme: r.deneme_id, ...(cocukId === null ? {} : { kaynak: "veli" }) });
      return r;
    });
    // iyzico e-postayı zorunlu tutar; girişli öğrenci ve velinin e-postası vardır (karar 46: giriş kodu e-postayla).
    if (!deneme.eposta) throw new UygulamaHatasi("DOGRULAMA_HATASI", { kural: "KART_ODEME_EPOSTA_YOK" });
    let form;
    try {
      form = await saglayici.formBaslat({
        denemeId: deneme.deneme_id, tutarKurus: Number(deneme.tutar_kurus), paketAd: deneme.paket_ad, donusAdresi,
        alici: { id: b.aktorId, ad: deneme.ad, soyad: deneme.soyad, eposta: deneme.eposta, telefon: deneme.telefon, ip: b.ip },
      });
    } catch (e) {
      this.gunluk?.error({ ad: (e as Error).name, ileti: (e as Error).message.slice(0, 120) }, "iyzico form baslatilamadi");
      throw new UygulamaHatasi("SUNUCU_MESGUL", { retryAfter: 5 });
    }
    // Token yazılmadan deneme "sürüyor" sayılmaz (elle onay engeli yalnız token'lı denemede).
    await this.islem(b, (tx) => kartTokenYaz(deneme.deneme_id, form.token, tx));
    return { odemeSayfasiUrl: form.odemeSayfasiUrl };
  }

  /** iyzico geri dönüşü (kimliksiz uç). Sonucu her koşulda iyzico'dan yeniden çeker. Ağ hatasında deneme açık kalır: "inceleniyor" (mutabakat sonra bakar). */
  async donus(tokenHam: unknown, ip: string, istekId: string): Promise<KartSonucu> {
    if (!this.saglayici || typeof tokenHam !== "string" || !KART_TOKEN.test(tokenHam)) return "basarisiz";
    return this.sonuclandir(tokenHam, this.sistem(ip, istekId));
  }

  private async sonuclandir(token: string, b: IslemBaglami): Promise<KartSonucu> {
    const d = await this.islem(b, (tx) => kartDenemesiBul(token, tx));
    if (!d) return "basarisiz";
    if (d.durum !== "basladi" && d.durum !== "basarisiz") return sonucCevir(d.durum);
    let s;
    try {
      s = await this.saglayici!.sonucGetir(token, d.deneme_id);
    } catch (e) {
      this.gunluk?.error({ ad: (e as Error).name }, "iyzico sonucu alinamadi");
      return d.durum === "basarisiz" ? "basarisiz" : "inceleniyor";
    }
    const durum = await this.islem(b, async (tx) => {
      const yeni = await kartSonuclandir(token, s, tx);
      if (yeni !== d.durum) {
        await this.denetle(yeni === "basarili" ? "odeme.kart_onaylandi" : `odeme.kart_${yeni}`, d.odeme_id, b, tx, { deneme: d.deneme_id, durum: yeni, odenenKurus: s.odenenKurus });
      }
      return yeni;
    });
    if (s.guvenilmez) this.gunluk?.error({ deneme: d.deneme_id }, "iyzico sonucu dogrulanamadi");
    return sonucCevir(durum);
  }

  /** Worker: geri dönüşü hiç gelmemiş, formu süresi geçmiş denemeleri iyzico'ya sorup sonuçlandırır. Dönüş: bakılan deneme sayısı. */
  async mutabakat(): Promise<number> {
    if (!this.saglayici) return 0;
    const b = this.sistem("127.0.0.1", "mutabakat");
    const adaylar = await this.islem(b, (tx) => kartMutabakatAdaylari(tx));
    for (const token of adaylar) {
      try { await this.sonuclandir(token, b); } catch (e) { this.gunluk?.error({ ad: (e as Error).name }, "kart mutabakati basarisiz"); }
    }
    // 24 saattir sonuçlanamayanlar finansa bir kez bildirilir (para sessizce kaybolmasın).
    try {
      const sayi = await this.islem(b, (tx) => kartBelirsizleriBildir(tx));
      if (sayi > 0) this.gunluk?.error({ sayi }, "kart odemesi 24 saattir belirsiz; finansa bildirildi");
    } catch (e) { this.gunluk?.error({ ad: (e as Error).name }, "kart belirsiz bildirimi basarisiz"); }
    return adaylar.length;
  }
}
