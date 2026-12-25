import { createHash } from "node:crypto";
import type { FastifyBaseLogger, FastifyInstance } from "fastify";
import { UygulamaHatasi } from "@akademi/shared";
import { gunlukHatasi } from "./db/pg-hata";

export const IDEMPOTENCY_BASLIGI = "idempotency-key";

export interface KayitliYanit {
  parmakIzi: string;
  durum: number;
  govde: string | Buffer;
  icerikTuru: string | undefined;
  /** Saklanan gövde çözülemedi (anahtar değişti): durum yeniden oynatılır, gövde boştur. Yalnız okumada dolar. */
  govdeKayip?: boolean;
}

export type KapmaSonucu =
  /** Bu istek işleyecek. `kilit` sahiplik belirtecidir: tamamla/birak bununla çağrılır. */
  | { durum: "kapildi"; kilit: string }
  /** Başka istek işliyor. */
  | { durum: "isleniyor"; parmakIzi: string }
  | { durum: "tamamlandi"; yanit: KayitliYanit };

/** Depo arayüzü; üretimde PostgreSQL (cekirdek/idempotency-depo.ts), testlerde bellek içi. */
export interface IdempotencyDeposu {
  /** Sahipsiz uçuş kilidinin ömrü; canlı istek kilidi bu sürenin üçte birinde bir uzatır. */
  readonly kilitSuresiMs: number;
  /**
   * Anahtarı atomik kapar. Aynı anda yalnız BİR istek "kapildi" alır. Süresi dolmuş (sahipsiz) kilit ya da süresi dolmuş
   * kayıt, yalnız AYNI parmak iziyle yeniden kapılabilir.
   */
  kap(anahtar: string, parmakIzi: string): Promise<KapmaSonucu>;
  /**
   * Canlı işleyicinin kilidini uzatır (B-20). Yeni belirteci döner; kilit başkasına geçtiyse ya da istek tamamlandıysa null.
   * Bundan sonra tamamla/birak yeni belirteçle çağrılır.
   */
  uzat(anahtar: string, kilit: string): Promise<string | null>;
  /** Yanıtı yazar. Kilit artık bu isteğin değilse (süresi dolup başkası kaptıysa) dokunmaz, false döner. */
  tamamla(anahtar: string, kilit: string, yanit: KayitliYanit): Promise<boolean>;
  /** Kaydetmeden bırakır (5xx): aynı istek hemen yeniden denenebilir. Kilit başkasına geçtiyse dokunmaz. */
  birak(anahtar: string, kilit: string): Promise<void>;
}

/** Sahipsiz kalan (örn. süreç ortasında kesilen) uçuş kilidinin en uzun ömrü. */
export const UCUS_KILIDI_SURESI_MS = 60_000;
/** Takılı kalan işleyicinin kilidi sonsuza dek tutmaması için uzatmanın üst sınırı. */
export const UCUS_KILIDI_EN_UZUN_MS = 15 * 60_000;
/** Tamamlanmış yanıtın yeniden oynatılacağı süre. */
export const TAMAMLANMIS_KAYIT_SURESI_MS = 24 * 3600 * 1000;

interface BellekKaydi {
  parmakIzi: string;
  bitis: number;
  kilit?: string | undefined;
  yanit?: KayitliYanit | undefined;
}

/** Yalnız testler ve depolarsız kurulum için; süreç kapanınca kayıtlar gider. PG deposuyla aynı anlamlar. */
export class BellekIdempotencyDeposu implements IdempotencyDeposu {
  private readonly kayitlar = new Map<string, BellekKaydi>();
  private sayac = 0;
  constructor(
    readonly kilitSuresiMs = UCUS_KILIDI_SURESI_MS,
    private readonly simdi: () => number = Date.now,
  ) {}
  // Senkron gövde: tek iş parçacığında test-ve-ayarla atomiktir.
  async kap(anahtar: string, parmakIzi: string): Promise<KapmaSonucu> {
    const k = this.kayitlar.get(anahtar);
    if (!k || (k.bitis <= this.simdi() && k.parmakIzi === parmakIzi)) {
      const kilit = String(++this.sayac);
      this.kayitlar.set(anahtar, { parmakIzi, bitis: this.simdi() + this.kilitSuresiMs, kilit });
      return { durum: "kapildi", kilit };
    }
    if (k.yanit) return { durum: "tamamlandi", yanit: k.yanit };
    return { durum: "isleniyor", parmakIzi: k.parmakIzi };
  }
  async uzat(anahtar: string, kilit: string) {
    const k = this.kayitlar.get(anahtar);
    if (k?.kilit !== kilit || k.yanit) return null;
    k.kilit = String(++this.sayac);
    k.bitis = this.simdi() + this.kilitSuresiMs;
    return k.kilit;
  }
  async tamamla(anahtar: string, kilit: string, yanit: KayitliYanit) {
    const k = this.kayitlar.get(anahtar);
    if (k?.kilit !== kilit) return false;
    this.kayitlar.set(anahtar, { parmakIzi: k.parmakIzi, bitis: this.simdi() + TAMAMLANMIS_KAYIT_SURESI_MS, yanit });
    return true;
  }
  async birak(anahtar: string, kilit: string) {
    const k = this.kayitlar.get(anahtar);
    if (k?.kilit === kilit) k.bitis = this.simdi();
  }
}

const ANAHTAR_BICIMI = /^[A-Za-z0-9_-]{8,128}$/;

/** Geçici durumlar kaydedilmez, aynı anahtarla yeniden denenebilir (B-21): 5xx ve 408, 425, 429. */
const geciciDurumMu = (d: number) => d >= 500 || d === 408 || d === 425 || d === 429;

interface KilitTutucu {
  /** Uzatmayı durdurur, süren uzatmayı bekler, güncel belirteci döner. */
  bitir(): Promise<string>;
  durdur(): void;
}

/** İşleyici çalıştığı sürece kilidi uzatır: uzun iş sırasında aynı anahtar kapılamaz (B-20). Yöntem ve sınırları: karar 08. */
function kilitTut(depo: IdempotencyDeposu, anahtar: string, kilit: string, gunluk: FastifyBaseLogger): KilitTutucu {
  let guncel = kilit;
  let suren: Promise<void> = Promise.resolve();
  const baslangic = Date.now();
  const zamanlayici = setInterval(() => {
    if (Date.now() - baslangic > UCUS_KILIDI_EN_UZUN_MS) {
      clearInterval(zamanlayici);
      gunluk.error("idempotency kilidi en uzun sureyi asti, uzatma durdu");
      return;
    }
    suren = suren.then(async () => {
      try {
        const yeni = await depo.uzat(anahtar, guncel);
        if (yeni) guncel = yeni;
        else {
          clearInterval(zamanlayici);
          gunluk.warn("idempotency kilidi uzatilamadi: sahiplik kayboldu");
        }
      } catch (hata) {
        // Geçici depo hatası: sonraki turda yeniden denenir.
        gunluk.error(gunlukHatasi(hata), "idempotency kilidi uzatilamadi");
      }
    });
  }, Math.max(1, Math.floor(depo.kilitSuresiMs / 3)));
  zamanlayici.unref();
  return {
    async bitir() {
      clearInterval(zamanlayici);
      await suren;
      return guncel;
    },
    durdur() { clearInterval(zamanlayici); },
  };
}

/**
 * `config.idempotent: true` olan yazma rotalarında `Idempotency-Key` zorunlu.
 * Aynı anahtar + aynı istek (tamamlanmış): ilk yanıt tekrar döner (`Idempotency-Replayed: true`).
 * Aynı anahtar + farklı istek: 422 IDEMPOTENCY_CAKISMASI.
 * EŞZAMANLI (uçuştaki) aynı anahtar: ilk istek bitene kadar ikinci istek BEKLEMEZ, 409
 * IDEMPOTENCY_ISLENIYOR alır (istemci kısa süre sonra aynı anahtarla yeniden dener ve kayıtlı yanıtı görür).
 * Kilit yanıt gönderilirken (başarı, 4xx ve 5xx dahil) bırakılır; geçici yanıt (5xx, 408, 425, 429) kaydedilmez, yeniden denenebilir.
 * Kimliksiz istek 401 alır: anahtar alanı kullanıcıya özeldir, ortak anonim alan yoktur (B-22). `acik` + `idempotent` rota bu yüzden hep 401 döner.
 */
export function idempotencyKaydet(app: FastifyInstance, depo: IdempotencyDeposu): void {
  const anahtarlar = new WeakMap<object, { depoAnahtari: string; parmakIzi: string; tutucu: KilitTutucu }>();
  const tutucular = new Set<KilitTutucu>();
  app.addHook("onClose", async () => { for (const t of tutucular) t.durdur(); });

  app.addHook("preHandler", async (istek, cevap) => {
    if (istek.routeOptions.config?.idempotent !== true) return;
    if (!istek.kimlik) throw new UygulamaHatasi("KIMLIK_GEREKLI", {});
    const ham = istek.headers[IDEMPOTENCY_BASLIGI];
    const anahtar = Array.isArray(ham) ? ham[0] : ham;
    if (!anahtar || !ANAHTAR_BICIMI.test(anahtar)) {
      throw new UygulamaHatasi("IDEMPOTENCY_ANAHTARI_GEREKLI", {});
    }
    const parmakIzi = createHash("sha256")
      .update(`${istek.method} ${istek.url}\n${JSON.stringify(istek.body ?? null)}`)
      .digest("hex");
    const depoAnahtari = `${istek.kimlik.kullaniciId}:${anahtar}`;

    const s = await depo.kap(depoAnahtari, parmakIzi);
    if (s.durum === "kapildi") {
      const tutucu = kilitTut(depo, depoAnahtari, s.kilit, istek.log);
      tutucular.add(tutucu);
      anahtarlar.set(istek, { depoAnahtari, parmakIzi, tutucu });
      return;
    }
    if ((s.durum === "tamamlandi" ? s.yanit.parmakIzi : s.parmakIzi) !== parmakIzi) throw new UygulamaHatasi("IDEMPOTENCY_CAKISMASI", {});
    if (s.durum === "isleniyor") throw new UygulamaHatasi("IDEMPOTENCY_ISLENIYOR", {});
    if (s.yanit.govdeKayip) istek.log.error("idempotency govdesi cozulemedi: yalniz durum yeniden oynatiliyor");
    cevap.header("Idempotency-Replayed", "true");
    if (s.yanit.icerikTuru) cevap.header("content-type", s.yanit.icerikTuru);
    return cevap.status(s.yanit.durum).send(s.yanit.govde);
  });

  app.addHook("onSend", async (istek, cevap, yuk) => {
    const k = anahtarlar.get(istek);
    if (!k) return yuk;
    anahtarlar.delete(istek);
    tutucular.delete(k.tutucu);
    // İş zaten bitti: depo hatası kullanıcıya 500 olarak dönmez (işlem yapılmadı sanıp tekrar etmesin). Kilit süreyle düşer.
    try {
      const kilit = await k.tutucu.bitir();
      if (geciciDurumMu(cevap.statusCode)) {
        await depo.birak(k.depoAnahtari, kilit);
        return yuk;
      }
      const yazilabilir = typeof yuk === "string" || Buffer.isBuffer(yuk);
      // Akış yanıtı saklanamaz: iş iki kez yapılmasın diye durum gövdesiz kaydedilir. Idempotent rota akış döndürmemeli.
      if (!yazilabilir && yuk !== undefined && yuk !== null) istek.log.error("idempotent rota akis dondurdu: govde kaydedilmedi");
      const yazildi = await depo.tamamla(k.depoAnahtari, kilit, {
        parmakIzi: k.parmakIzi,
        durum: cevap.statusCode,
        govde: yazilabilir ? yuk : "",
        icerikTuru: cevap.getHeader("content-type")?.toString(),
      });
      if (!yazildi) istek.log.warn("idempotency yaniti yazilamadi: kilit baskasina gecmis");
    } catch (hata) {
      istek.log.error(gunlukHatasi(hata), "idempotency kaydi yazilamadi");
    }
    return yuk;
  });
}
