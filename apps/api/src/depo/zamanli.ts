import type { Sql } from "../db/baglanti";

/** Zamanlanmış işlerin DB işlevleri: argümansız, idempotent, aktörsüz çağrılır. Dönüş: işlenen satır sayısı. */
const say = async (sorgu: Promise<readonly { n: number }[]>): Promise<number> => (await sorgu)[0]?.n ?? 0;

export const dersHatirlatmalariUret = (sql: Sql) => say(sql<{ n: number }[]>`SELECT bildirim.ders_hatirlatmalari_uret() AS n`);
export const hakBitisUyarilariUret = (sql: Sql) => say(sql<{ n: number }[]>`SELECT bildirim.hak_bitis_uyarilari_uret() AS n`);
export const sureSonuIsle = (sql: Sql) => say(sql<{ n: number }[]>`SELECT paket.sure_sonu_isle() AS n`);
export const beklemeBildir = (sql: Sql) => say(sql<{ n: number }[]>`SELECT bildirim.bekleme_bildir() AS n`);
export const dersKayitlariniTemizle = (sql: Sql) => say(sql<{ n: number }[]>`SELECT ders.ders_kayitlarini_temizle() AS n`);
export const yerTutmaSureleriKapat = (sql: Sql) => say(sql<{ n: number }[]>`SELECT ders.yer_tutma_sureleri_kapat() AS n`);
