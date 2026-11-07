import { randomInt } from "node:crypto";
import type { Sql, TransactionSql } from "./baglanti";
import { pgHataCevir, yenidenDenenirMi } from "./pg-hata";

declare const aktorMarkasi: unique symbol;
/**
 * Aktörü kurulmuş işlem. Yalnız `aktorIslemi` üretir: Faz 1 depoları bunu zorunlu alır (`baglam?` yok, düz `TransactionSql` geçmez),
 * RLS (0015) geldiğinde aktörsüz sorgu boş liste döndürmesin.
 */
export type AktorTx = TransactionSql & { readonly [aktorMarkasi]: true };

export interface AktorKimligi {
  aktorId: string;
}

export type AktorIslemi = <T>(b: AktorKimligi, fn: (tx: AktorTx) => Promise<T>) => Promise<T>;

export interface AktorIslemiSecenekleri {
  /** Testte zamanı kısaltmak için. */
  bekle?: (ms: number) => Promise<void>;
}

/** Karar L-9: en dışta 3 deneme. */
export const ISLEM_DENEME_SAYISI = 3;
const BEKLEME_EN_AZ_MS = 50;
const BEKLEME_EN_COK_MS = 300;

const uyu = (ms: number) => new Promise<void>((coz) => setTimeout(coz, ms));

/**
 * `sql.begin` + aktör (`set_config`, yalnız bu işlem) + `lock_timeout` 3 sn.
 * 40P01 ve 40001'de tüm işlem baştan denenir; `fn` bu yüzden tekrar çalışabilir olmalı: işlem dışı yan etki ve bellek birikimi yok,
 * denetim işlem içinde, yan etki commit sonrası. Tükenince ve 55P03'te `SUNUCU_MESGUL` (503, Retry-After). 5xx idempotency'de kaydedilmez.
 * Kısıt hataları tek yerde `pgHataCevir` ile çevrilir. İşlem içinden kurulamaz: `begin` savepoint açardı, yeniden deneme ölü işlemde koşardı.
 */
export function aktorIslemiKur(sql: Sql, sec: AktorIslemiSecenekleri = {}): AktorIslemi {
  if ("savepoint" in sql) throw new Error("aktorIslemi işlem içinden kurulamaz");
  const bekle = sec.bekle ?? uyu;
  return async function aktorIslemi<T>(b: AktorKimligi, fn: (tx: AktorTx) => Promise<T>): Promise<T> {
    for (let deneme = 1; ; deneme += 1) {
      try {
        return await (sql.begin(async (tx) => {
          await tx`SELECT set_config('app.aktor_id', ${b.aktorId}, true)`;
          await tx`SET LOCAL lock_timeout = '3s'`;
          return fn(tx as AktorTx);
        }) as unknown as Promise<T>);
      } catch (e) {
        if (deneme < ISLEM_DENEME_SAYISI && yenidenDenenirMi(e)) {
          await bekle(randomInt(BEKLEME_EN_AZ_MS, BEKLEME_EN_COK_MS + 1));
          continue;
        }
        throw pgHataCevir(e);
      }
    }
  };
}
