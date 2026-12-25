import { OTURUM_IPTAL_KAYNAGI_MIN_KATILIMCI, SISTEM_AKTOR_ID } from "@akademi/shared";
import { type AktorIslemi, aktorIslemiKur } from "../../cekirdek/db/aktor";
import type { Sql } from "../../cekirdek/db/baglanti";
import { gunlukHatasi } from "../../cekirdek/db/pg-hata";
import type { IsGunlugu } from "../../cekirdek/gunluk";
import { beklemeBildir, dersHatirlatmalariUret, dersKayitlariniTemizle, hakBitisUyarilariUret, sureSonuIsle } from "../../cekirdek/zamanli-depo";
import type { Depolar } from "../../depolar";
import { ayarSayisi, randevulariTelafiyeAl, telafiGunSayisi } from "../ders";

/** Bir turda en çok bu kadar ders iptal edilir: yanlış ayar/veri felaketi bir turda tüm takvimi silmesin (kalanı sonraki tur alır). */
export const MIN_IPTAL_TUR_SINIRI = 50;
const SISTEM = { aktorId: SISTEM_AKTOR_ID };

export interface MinKatilimciSonucu { aday: number; iptal: number; atlanan: number }

/**
 * Zamanlanmış işler (Faz 3 dilim 2). Bildirim üretimi veritabanı işlevlerindedir (0027, DEFINER, argümansız, idempotent); asıl iş mantığı
 * (hak iadesi/telafi) TS'te mevcut tek yoldan geçer. Tüm işler tekrar çalışmaya karşı güvenlidir: bildirim `tekrar_anahtari` UNIQUE; ders iptali satır kilidi
 * altında durumu yeniden okur (zaten iptalse dokunmaz); telafi `iptal_olayi` UNIQUE ile randevu başına tek.
 */
export class OtomatikIsServisi {
  private readonly islem: AktorIslemi;
  constructor(private readonly sql: Sql, private readonly d: Pick<Depolar, "dersOturumu" | "randevu" | "hakDefteri" | "ayar" | "denetim">, private readonly gunluk?: IsGunlugu) {
    this.islem = aktorIslemiKur(sql);
  }

  /** Ders hatırlatmaları (`hatirlatma.saat`). Dönüş: üretilen yeni bildirim sayısı. */
  async hatirlatmalariUret(): Promise<number> {
    return dersHatirlatmalariUret(this.sql);
  }

  /** Hak bitiş uyarıları (`hak.bitis_bildirim_gun`). */
  async hakBitisUyarilariniUret(): Promise<number> {
    return hakBitisUyarilariUret(this.sql);
  }

  /** Süre sonu (karar 40): süresi dolan paketin kalan hakkı `sure_sonu` satırıyla düşülür; iş tamamen DB işlevinde (0029). Dönüş: işlenen paket sayısı. */
  async sureSonuIsle(): Promise<number> {
    return sureSonuIsle(this.sql);
  }

  /** Beklenen derste yer açıldıysa bekleyenlere haber verir, biten bekleme kayıtlarını siler (0035). Dönüş: yeni bildirim sayısı. */
  async beklemeBildir(): Promise<number> {
    return beklemeBildir(this.sql);
  }

  /** Süresi dolan (ders bitiminden 30 gün sonra) ders kaydı bağlantılarını siler (0033). Dönüş: silinen sayısı. */
  async dersKayitlariniTemizle(): Promise<number> {
    return dersKayitlariniTemizle(this.sql);
  }

  /**
   * Asgari katılımcı kontrolü. Aday: yayındaki GRUP dersi, başlamamış, `min_katilimci.kontrol_saat` penceresine girmiş, o saatte zaten yayında olan
   * (yayınlanma <= başlangıç - kontrol saati: öğrencilere kontrol anına kadar yer tutma şansı verilmiş), yer tutan sayısı asgarinin altında.
   * Geç yayınlanan ders otomatik iptal EDİLMEZ; iş listesinde "min altı" olarak kalır (elle karar). Her ders ayrı işlemde: biri hata verirse diğerleri sürer.
   */
  async minKatilimciKontrol(): Promise<MinKatilimciSonucu> {
    const adaylar = await this.islem(SISTEM, async (tx) => {
      const saat = await ayarSayisi(this.d, "min_katilimci.kontrol_saat", tx);
      return this.d.dersOturumu.minKatilimciAdaylari(saat, MIN_IPTAL_TUR_SINIRI, tx);
    });
    const sonuc: MinKatilimciSonucu = { aday: adaylar.length, iptal: 0, atlanan: 0 };
    for (const id of adaylar) {
      try {
        if (await this.minIptal(id)) sonuc.iptal += 1; else sonuc.atlanan += 1;
      } catch (e) {
        sonuc.atlanan += 1;
        this.gunluk?.error({ ...gunlukHatasi(e), oturumId: id }, "otomatik min katilimci iptali basarisiz");
      }
    }
    return sonuc;
  }

  /** Tek ders: satır kilidi altında koşulları yeniden doğrular (ara yolda biri randevu aldı, ders iptal/yayından alındı/başladı olabilir). true: iptal edildi. */
  private async minIptal(id: string): Promise<boolean> {
    return this.islem(SISTEM, async (tx) => {
      const dep = this.d.dersOturumu;
      const o = await dep.kilitleVeOku(id, tx);
      if (!o || o.durum !== "yayinda" || o.tur !== "grup") return false;
      if (new Date(o.baslangicAt).getTime() <= (await dep.simdi(tx)).getTime()) return false;
      const dolu = await dep.randevuSayisi(id, tx);
      if (dolu >= o.min) return false;
      const randevular = await this.d.randevu.oturumRandevulariniKilitle(id, tx);
      const gerekce = `Asgari katılımcı sayısına ulaşılamadı (${dolu}/${o.min}).`;
      const gun = await telafiGunSayisi(this.d, tx);
      await dep.iptalEt(id, OTURUM_IPTAL_KAYNAGI_MIN_KATILIMCI, gerekce, tx);
      // Hak etkisi tek telafi yolundan: ödenmiş randevuya +1 telafi hakkı; yer tutma (ödenmemiş) randevuda hak doğmaz, yer tutma kapanır.
      const telafi = await randevulariTelafiyeAl(this.d, {
        oturumId: id, tur: o.tur, bransId: o.bransId, randevular, olayKaynagi: OTURUM_IPTAL_KAYNAGI_MIN_KATILIMCI, gerekce, gunSayisi: gun, aktorId: SISTEM_AKTOR_ID,
      }, tx);
      await this.d.denetim.ekle({
        eylem: "ders_oturumu.otomatik_iptal", aktorId: SISTEM_AKTOR_ID, aktorRol: "sistem", nesneTur: "ders_oturumu", nesneId: id,
        sonra: { durum: "iptal", kaynak: OTURUM_IPTAL_KAYNAGI_MIN_KATILIMCI, randevu: randevular.length, telafiSayisi: telafi, dolu, min: o.min }, gerekce, ip: null, cihaz: "worker", istekId: null,
      }, tx);
      return true;
    });
  }
}
