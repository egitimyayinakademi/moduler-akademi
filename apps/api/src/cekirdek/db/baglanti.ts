import postgres, { type Sql, type TransactionSql } from "postgres";

/** Sorgu çalıştırılabilen bağlam: havuz ya da açık transaction. */
export type Baglam = Sql | TransactionSql;
export type { Sql, TransactionSql };

export interface HavuzSecenekleri {
  /** Yalnız test: bağlantı başlangıç parametreleri (örn. `app.aktor_id`). Üretim kodu kullanmaz. */
  baglantiAyarlari?: Record<string, string>;
  /** Bağlantı adresi; yoksa ortam değişkeni `DATABASE_URL`. Asla loglanmaz. */
  url?: string;
  enFazla?: number;
  bosKalmaSn?: number;
}

/** PostgreSQL havuzu. Adres yoksa adres içermeyen bir hata fırlatır. */
export function havuzOlustur(secenekler: HavuzSecenekleri = {}): Sql {
  const url = secenekler.url ?? process.env.DATABASE_URL;
  if (!url) throw new Error("Veritabanı adresi yok (DATABASE_URL tanımlı değil)");
  return postgres(url, {
    ...(secenekler.baglantiAyarlari ? { connection: secenekler.baglantiAyarlari } : {}),
    max: secenekler.enFazla ?? 10,
    idle_timeout: secenekler.bosKalmaSn ?? 30,
    onnotice: () => {},
  });
}

/**
 * Tek transaction: `fn` hata fırlatırsa ROLLBACK, yoksa COMMIT.
 * İçiçe çağrıda (tx içinden) savepoint açılır.
 */
export function withTransaction<T>(baglam: Baglam, fn: (tx: TransactionSql) => Promise<T>): Promise<T> {
  return baglam.begin(fn) as Promise<T>;
}
