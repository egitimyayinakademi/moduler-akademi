import type { PgBoss } from "pg-boss";
import { gunlukHatasi } from "../../cekirdek/db/pg-hata";
import type { IsGunlugu } from "../../cekirdek/gunluk";
import type { OtomatikIsServisi } from "./otomatik-is-servis";

/** Kuyruk adları ve cron çizelgesi (UTC dakika sınırı; iş mantığı "şimdi"ye göre pencere hesaplar, cron aralığına bağlı değildir). */
export const ISLER = {
  hatirlatma: { kuyruk: "ders-hatirlatma", cron: "* * * * *" },
  hakBitis: { kuyruk: "hak-bitis-uyari", cron: "*/10 * * * *" },
  minKatilimci: { kuyruk: "min-katilimci-kontrol", cron: "*/5 * * * *" },
  /** Günlük; Türkiye saatiyle 03:05 (UTC 00:05). Kaçan tur bir sonraki gün telafi edilir (iş "şimdi"ye göre süresi geçmiş tüm paketleri işler). */
  sureSonu: { kuyruk: "sure-sonu", cron: "5 0 * * *" },
  /** Geri dönüşü hiç gelmemiş kart denemelerini iyzico'ya sorar (0030). Yalnız iyzico anahtarları varken. */
  kartMutabakat: { kuyruk: "kart-mutabakat", cron: "*/5 * * * *" },
} as const;

export interface IsSecenekleri {
  /** Varsayılan AÇIK (pilot kararı); `OTOMATIK_MIN_IPTAL=0` kapatır. Kapalıyken min katılımcı kontrolü zamanlanmaz (iş listesindeki "min altı" elle karar olarak kalır). */
  otomatikMinIptal: boolean;
  /** Tarayıcı bildirimi ve e-posta (0040); verilmez ya da kapalıysa iletim yapılmaz. */
  iletim?: { acik: boolean; calistir: () => Promise<unknown>; temizle: () => Promise<number> };
  /** Kartla ödeme mutabakatı; verilmez ya da kapalıysa zamanlanmaz. */
  kart?: { acik: boolean; mutabakat: () => Promise<number> };
}

/** Kuyrukları kurar (yoksa), çizelgeleri yazar, çalışanları bağlar. Kapalı özelliğin eski çizelgesi kaldırılır. Dönüş: bağlanan kuyruk adları. */
export async function isleriKur(boss: PgBoss, servis: OtomatikIsServisi, gunluk: IsGunlugu, sec: IsSecenekleri): Promise<string[]> {
  const tanim: { is: (typeof ISLER)[keyof typeof ISLER]; calis: () => Promise<unknown>; etkin: boolean }[] = [
    { is: ISLER.hatirlatma, calis: async () => {
      // Bekleme listesi aynı turda (yeni kuyruk ve sunucuda ek kurulum gerekmez). İkisi de idempotent.
      const hatirlatma = await servis.hatirlatmalariUret();
      const n = hatirlatma + (await servis.beklemeBildir());
      // Dış iletim de aynı turda, üretimden sonra. Hatası hatırlatma turunu düşürmez: bekleyen satır sonraki turda yeniden denenir.
      if (sec.iletim?.acik) await sec.iletim.calistir().catch((e: unknown) => gunluk.error(gunlukHatasi(e), "dis bildirim turu basarisiz"));
      return n;
    }, etkin: true },
    { is: ISLER.hakBitis, calis: () => servis.hakBitisUyarilariniUret(), etkin: true },
    { is: ISLER.minKatilimci, calis: () => servis.minKatilimciKontrol(), etkin: sec.otomatikMinIptal },
    { is: ISLER.sureSonu, calis: async () => {
      // Günlük temizlik aynı turda (yeni kuyruk ve sunucuda ek kurulum gerekmez). İkisi de idempotent: hata olursa tur yeniden denenir.
      const paket = await servis.sureSonuIsle();
      return paket + (await servis.dersKayitlariniTemizle()) + ((await sec.iletim?.temizle()) ?? 0);
    }, etkin: true },
    { is: ISLER.kartMutabakat, calis: () => sec.kart?.mutabakat() ?? Promise.resolve(0), etkin: sec.kart?.acik === true },
  ];
  const bagli: string[] = [];
  for (const { is, calis, etkin } of tanim) {
    await boss.createQueue(is.kuyruk, { retryLimit: 1, expireInSeconds: 300 });
    if (!etkin) { await boss.unschedule(is.kuyruk); continue; }
    await boss.schedule(is.kuyruk, is.cron);
    await boss.work(is.kuyruk, async () => {
      try {
        const sonuc = await calis();
        if (sonuc && (typeof sonuc === "number" ? sonuc > 0 : (sonuc as { iptal?: number }).iptal)) gunluk.info({ is: is.kuyruk, sonuc }, "zamanli is tamamlandi");
      } catch (e) {
        gunluk.error({ ...gunlukHatasi(e), is: is.kuyruk }, "zamanli is basarisiz");
        throw e; // pg-boss yeniden dener (retryLimit); işler idempotent
      }
    });
    bagli.push(is.kuyruk);
  }
  return bagli;
}
