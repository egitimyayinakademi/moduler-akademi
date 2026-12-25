import type { FastifyBaseLogger } from "fastify";
import type { Sql } from "../../cekirdek/db/baglanti";
import { gunlukHatasi } from "../../cekirdek/db/pg-hata";
import { yerTutmaSureleriKapat } from "../../cekirdek/zamanli-depo";

export const YER_TUTMA_SUPURME_ARALIGI_MS = 60_000;

export interface YerTutmaSupurucusu {
  /** Tek tur: süresi dolmuş ve ödemesi kontrol altında olmayan açık yer tutmaları kapatır. Üst üste binmez (çalışıyorsa 0 döner). */
  calistir(): Promise<number>;
  durdur(): void;
}

/**
 * Süre sonu mekanizması (ekip/faz2/02_yer_tutma.md bölüm 3): pg-boss kurulana kadar API sürecinde dakikada bir. İş DB işlevindedir
 * (`ders.yer_tutma_sureleri_kapat`, DEFINER, idempotent, SKIP LOCKED): çoklu süreçte de çift iptal olmaz. pg-boss gelince aynı işlev iş olarak çağrılır.
 * Ayrıca randevu oluşturma yolu aynı işlevi çağırır (kontenjanı tutan ölü yer tutma görünmez). Hata günlüğe süzülmüş yazılır (kişi verisi yok), döngü sürer.
 */
export function yerTutmaSupurucusuBaslat(sql: Sql, gunluk: Pick<FastifyBaseLogger, "error" | "info">, aralikMs = YER_TUTMA_SUPURME_ARALIGI_MS): YerTutmaSupurucusu {
  let calisiyor = false;
  let durdu = false;
  const calistir = async (): Promise<number> => {
    if (calisiyor || durdu) return 0;
    calisiyor = true;
    try {
      const n = await yerTutmaSureleriKapat(sql);
      if (n > 0) gunluk.info({ kapatilan: n }, "yer tutma suresi dolanlar kapatildi");
      return n;
    } catch (e) {
      if (!durdu) gunluk.error(gunlukHatasi(e), "yer tutma supurucusu basarisiz");
      return 0;
    } finally {
      calisiyor = false;
    }
  };
  const zamanlayici = setInterval(() => { void calistir(); }, aralikMs);
  zamanlayici.unref();
  return { calistir, durdur: () => { durdu = true; clearInterval(zamanlayici); } };
}
