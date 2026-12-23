import { OTURUM_IPTAL_KAYNAGI_MIN_KATILIMCI, SISTEM_AKTOR_ID } from "@akademi/shared";
import { aktorIslemiKur, type AktorIslemi } from "../db/aktor";
import type { Sql } from "../db/baglanti";
import { gunlukHatasi } from "../db/pg-hata";
import type { Depolar } from "../depo";
import { randevulariTelafiyeAl, ayarSayisi, telafiGunSayisi } from "./telafi";

/** Bir turda en çok bu kadar ders iptal edilir: yanlış ayar/veri felaketi bir turda tüm takvimi silmesin (kalanı sonraki tur alır). */
/** Fastify günlüğü de worker günlüğü de bu şekle uyar. */
export interface IsGunlugu { error(o: object, m: string): void; info(o: object, m: string): void }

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
    const [r] = await this.sql<{ n: number }[]>`SELECT bildirim.ders_hatirlatmalari_uret() AS n`;
    return r?.n ?? 0;
  }

  /** Hak bitiş uyarıları (`hak.bitis_bildirim_gun`). */
  async hakBitisUyarilariniUret(): Promise<number> {
    const [r] = await this.sql<{ n: number }[]>`SELECT bildirim.hak_bitis_uyarilari_uret() AS n`;
    return r?.n ?? 0;
  }

  /** Süre sonu (karar 40): süresi dolan paketin kalan hakkı `sure_sonu` satırıyla düşülür; iş tamamen DB işlevinde (0029). Dönüş: işlenen paket sayısı. */
  async sureSonuIsle(): Promise<number> {
    const [r] = await this.sql<{ n: number }[]>`SELECT paket.sure_sonu_isle() AS n`;
    return r?.n ?? 0;
  }

  /** Beklenen derste yer açıldıysa bekleyenlere haber verir, biten bekleme kayıtlarını siler (0035). Dönüş: yeni bildirim sayısı. */
  async beklemeBildir(): Promise<number> {
    const [r] = await this.sql<{ n: number }[]>`SELECT bildirim.bekleme_bildir() AS n`;
    return r?.n ?? 0;
  }

  /** Süresi dolan (ders bitiminden 30 gün sonra) ders kaydı bağlantılarını siler (0033). Dönüş: silinen sayısı. */
  async dersKayitlariniTemizle(): Promise<number> {
    const [r] = await this.sql<{ n: number }[]>`SELECT ders.ders_kayitlarini_temizle() AS n`;
    return r?.n ?? 0;
  }

  /**
   * Asgari katılımcı kontrolü. Aday: yayındaki GRUP dersi, başlamamış, `min_katilimci.kontrol_saat` penceresine girmiş, o saatte zaten yayında olan
   * (yayınlanma <= başlangıç - kontrol saati: öğrencilere kontrol anına kadar yer tutma şansı verilmiş), yer tutan sayısı asgarinin altında.
   * Geç yayınlanan ders otomatik iptal EDİLMEZ; iş listesinde "min altı" olarak kalır (elle karar). Her ders ayrı işlemde: biri hata verirse diğerleri sürer.
   */
  async minKatilimciKontrol(): Promise<MinKatilimciSonucu> {
    const adaylar = await this.islem(SISTEM, async (tx) => {
      const saat = await ayarSayisi(this.d, "min_katilimci.kontrol_saat", tx);
      return tx<{ id: string }[]>`
        SELECT o.id FROM ders.ders_oturumu o
         WHERE o.durum = 'yayinda' AND o.tur = 'grup' AND o.baslangic_at > clock_timestamp()
           AND o.baslangic_at <= clock_timestamp() + make_interval(hours => ${saat}::int)
           AND o.yayinlanma_at <= o.baslangic_at - make_interval(hours => ${saat}::int)
           AND ders.yer_tutan_sayisi(o.id) < o.min_kontenjan
         ORDER BY o.baslangic_at, o.id LIMIT ${MIN_IPTAL_TUR_SINIRI}`;
    });
    const sonuc: MinKatilimciSonucu = { aday: adaylar.length, iptal: 0, atlanan: 0 };
    for (const { id } of adaylar) {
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
