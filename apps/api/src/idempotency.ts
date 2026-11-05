import { createHash } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { UygulamaHatasi } from "@akademi/shared";

export const IDEMPOTENCY_BASLIGI = "idempotency-key";

export interface KayitliYanit {
  parmakIzi: string;
  durum: number;
  govde: string;
  icerikTuru: string | undefined;
}

/** Depo arayüzü; üretimde PostgreSQL uygulaması gelir (bu fazda yalnız bellek içi). */
export interface IdempotencyDeposu {
  al(anahtar: string): Promise<KayitliYanit | undefined>;
  koy(anahtar: string, yanit: KayitliYanit): Promise<void>;
  /**
   * Uçuş kilidi: aynı anahtar için yalnız BİR istek işlenebilir. Kilit alındıysa true, anahtar
   * başka bir istek tarafından işleniyorsa false döner. PostgreSQL uygulaması atomik olmalıdır
   * (örn. INSERT ... ON CONFLICT DO NOTHING / advisory lock) ve sahipsiz kilitleri süreyle düşürmelidir.
   */
  kilitle(anahtar: string): Promise<boolean>;
  /** Kilidi bırakır (yanıt kaydedildikten veya istek hata ile bittikten sonra). */
  kilidiBirak(anahtar: string): Promise<void>;
}

/** Sahipsiz kalan (örn. süreç ortasında kesilen) uçuş kilidinin en uzun ömrü. */
export const UCUS_KILIDI_SURESI_MS = 60_000;

export class BellekIdempotencyDeposu implements IdempotencyDeposu {
  private readonly harita = new Map<string, KayitliYanit>();
  private readonly kilitler = new Map<string, number>();
  constructor(
    private readonly kilitSuresiMs = UCUS_KILIDI_SURESI_MS,
    private readonly simdi: () => number = Date.now,
  ) {}
  async al(anahtar: string) {
    return this.harita.get(anahtar);
  }
  async koy(anahtar: string, yanit: KayitliYanit) {
    this.harita.set(anahtar, yanit);
  }
  // Senkron gövde: tek iş parçacığında test-ve-ayarla atomiktir.
  async kilitle(anahtar: string) {
    const bitis = this.kilitler.get(anahtar);
    if (bitis !== undefined && bitis > this.simdi()) return false;
    this.kilitler.set(anahtar, this.simdi() + this.kilitSuresiMs);
    return true;
  }
  async kilidiBirak(anahtar: string) {
    this.kilitler.delete(anahtar);
  }
}

const ANAHTAR_BICIMI = /^[A-Za-z0-9_-]{8,128}$/;

/**
 * `config.idempotent: true` olan yazma rotalarında `Idempotency-Key` zorunlu.
 * Aynı anahtar + aynı istek (tamamlanmış): ilk yanıt tekrar döner (`Idempotency-Replayed: true`).
 * Aynı anahtar + farklı istek: 422 IDEMPOTENCY_CAKISMASI.
 * EŞZAMANLI (uçuştaki) aynı anahtar: ilk istek bitene kadar ikinci istek BEKLEMEZ, 409
 * IDEMPOTENCY_ISLENIYOR alır (istemci kısa süre sonra aynı anahtarla yeniden dener ve kayıtlı yanıtı görür).
 * Kilit yanıt gönderilirken (başarı, 4xx ve 5xx dahil) bırakılır; 5xx yanıt kaydedilmez, yeniden denenebilir.
 */
export function idempotencyKaydet(app: FastifyInstance, depo: IdempotencyDeposu): void {
  const anahtarlar = new WeakMap<object, { depoAnahtari: string; parmakIzi: string }>();

  app.addHook("preHandler", async (istek, cevap) => {
    if (istek.routeOptions.config?.idempotent !== true) return;
    const ham = istek.headers[IDEMPOTENCY_BASLIGI];
    const anahtar = Array.isArray(ham) ? ham[0] : ham;
    if (!anahtar || !ANAHTAR_BICIMI.test(anahtar)) {
      throw new UygulamaHatasi("IDEMPOTENCY_ANAHTARI_GEREKLI", {});
    }
    const parmakIzi = createHash("sha256")
      .update(`${istek.method} ${istek.url}\n${JSON.stringify(istek.body ?? null)}`)
      .digest("hex");
    const depoAnahtari = `${istek.kimlik?.kullaniciId ?? "-"}:${anahtar}`;

    const tekrarla = (onceki: KayitliYanit) => {
      if (onceki.parmakIzi !== parmakIzi) throw new UygulamaHatasi("IDEMPOTENCY_CAKISMASI", {});
      cevap.header("Idempotency-Replayed", "true");
      if (onceki.icerikTuru) cevap.header("content-type", onceki.icerikTuru);
      return cevap.status(onceki.durum).send(onceki.govde);
    };

    const onceki = await depo.al(depoAnahtari);
    if (onceki) return tekrarla(onceki);
    if (!(await depo.kilitle(depoAnahtari))) throw new UygulamaHatasi("IDEMPOTENCY_ISLENIYOR", {});
    // Çift kontrol: al() ile kilitle() arasında önceki istek bitmiş olabilir.
    const sonraki = await depo.al(depoAnahtari);
    if (sonraki) {
      await depo.kilidiBirak(depoAnahtari);
      return tekrarla(sonraki);
    }
    anahtarlar.set(istek, { depoAnahtari, parmakIzi });
  });

  app.addHook("onSend", async (istek, cevap, yuk) => {
    const k = anahtarlar.get(istek);
    if (!k) return yuk;
    anahtarlar.delete(istek);
    try {
      if (cevap.statusCode < 500 && typeof yuk === "string") {
        await depo.koy(k.depoAnahtari, {
          parmakIzi: k.parmakIzi,
          durum: cevap.statusCode,
          govde: yuk,
          icerikTuru: cevap.getHeader("content-type")?.toString(),
        });
      }
    } finally {
      await depo.kilidiBirak(k.depoAnahtari);
    }
    return yuk;
  });
}
