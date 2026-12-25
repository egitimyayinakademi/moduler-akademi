import { resolve } from "node:path";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { UygulamaHatasi } from "@akademi/shared";
import { type AktorIslemi, aktorIslemiKur, havuzOlustur, type Sql } from "../src/cekirdek/db";
import { gunlukHatasi, pgHataCevir } from "../src/cekirdek/db/pg-hata";

const KOK = resolve(import.meta.dirname, "../../..");
if (!process.env.DATABASE_TEST_URL || !process.env.DATABASE_MIGRATE_URL) {
  try { process.loadEnvFile(resolve(KOK, ".env.local")); } catch { /* dosya yok */ }
}
const URL_ = process.env.DATABASE_TEST_URL;
function sahipUrl(): string | undefined {
  if (!URL_ || !process.env.DATABASE_MIGRATE_URL) return undefined;
  const u = new URL(process.env.DATABASE_MIGRATE_URL);
  u.pathname = new URL(URL_).pathname;
  return u.toString();
}
const SAHIP_URL = sahipUrl();
const AKTOR = "11111111-1111-4111-8111-111111111111";

describe.skipIf(!SAHIP_URL)("aktorIslemi (gerçek PostgreSQL, uygulama rolü)", () => {
  let sql: Sql;
  let tek: Sql;
  let sahip: postgres.Sql;
  let islem: AktorIslemi;

  const hesap = async () => {
    const [k] = await sql<{ id: string }[]>`INSERT INTO kimlik.kullanici (telefon, ad, soyad) VALUES ('+90' || (5000000000 + floor(random()*4e9))::bigint, 'Aktor', 'Test') RETURNING id`;
    return k!.id;
  };

  beforeAll(async () => {
    sql = havuzOlustur({ url: URL_!, enFazla: 6 });
    tek = havuzOlustur({ url: URL_!, enFazla: 1 });
    sahip = postgres(SAHIP_URL!, { max: 2, onnotice: () => {} });
    islem = aktorIslemiKur(sql);
  });
  afterAll(async () => {
    await sql?.end({ timeout: 5 });
    await tek?.end({ timeout: 5 });
    await sahip?.end({ timeout: 5 });
  });

  it("aktör ve lock_timeout işlem boyunca geçerli, işlem bitince havuza sızmaz; boşluk 22P02 üretmez", async () => {
    const tekIslem = aktorIslemiKur(tek);
    const ic = await tekIslem({ aktorId: AKTOR }, async (tx) => {
      const [r] = await tx<{ a: string; l: string; f: string | null }[]>`
        SELECT current_setting('app.aktor_id', true) AS a, current_setting('lock_timeout') AS l, sistem.aktor_id()::text AS f`;
      return r!;
    });
    expect(ic).toEqual({ a: AKTOR, l: "3s", f: AKTOR });
    const [d] = await tek<{ a: string | null; f: string | null; l: string }[]>`
      SELECT current_setting('app.aktor_id', true) AS a, sistem.aktor_id()::text AS f, current_setting('lock_timeout') AS l`;
    expect(d!.a).toBe(""); // işlem bitince boş metin kalır: ham ::uuid 22P02 verirdi
    expect(d!.f).toBeNull();
    expect(d!.l).toBe("0");
  });

  it("ardışık iki aktör aynı bağlantıda karışmaz", async () => {
    const tekIslem = aktorIslemiKur(tek);
    const a2 = "22222222-2222-4222-8222-222222222222";
    const oku = (id: string) => tekIslem({ aktorId: id }, async (tx) => (await tx<{ f: string }[]>`SELECT sistem.aktor_id()::text AS f`)[0]!.f);
    expect(await oku(AKTOR)).toBe(AKTOR);
    expect(await oku(a2)).toBe(a2);
  });

  it("gerçek kilitlenme (40P01): iki işlem ters sırada kilitler; yeniden denemeyle ikisi de biter, veri tutarlı", async () => {
    const [a, b] = [await hesap(), await hesap()];
    // Yalnız ilk denemelerde iki taraf birbirini bekler; sonraki deneme bariyere takılmaz.
    let coz!: () => void;
    const ikisiKilitli = new Promise<void>((c) => { coz = c; });
    let gelen = 0;
    let denemeler = 0;
    const is = (x: string, y: string) => islem({ aktorId: AKTOR }, async (tx) => {
      denemeler += 1;
      await tx`SELECT id FROM kimlik.kullanici WHERE id = ${x} FOR NO KEY UPDATE`;
      gelen += 1;
      if (gelen === 2) coz();
      await ikisiKilitli;
      await tx`SELECT id FROM kimlik.kullanici WHERE id = ${y} FOR NO KEY UPDATE`;
      await tx`UPDATE kimlik.kullanici SET surum = surum + 1 WHERE id = ${x}`;
    });
    const sonuc = await Promise.allSettled([is(a, b), is(b, a)]);
    expect(sonuc.map((s) => s.status)).toEqual(["fulfilled", "fulfilled"]);
    expect(denemeler).toBeGreaterThanOrEqual(3);
    const rows = await sql<{ surum: number }[]>`SELECT surum FROM kimlik.kullanici WHERE id IN (${a}, ${b}) ORDER BY id`;
    expect(rows.map((r) => r.surum)).toEqual([2, 2]);
  }, 20_000);

  it("40001 üç kez: SUNUCU_MESGUL; işlem yan etkisi kalmaz", async () => {
    const a = await hesap();
    let n = 0;
    const h = await aktorIslemiKur(sql, { bekle: async () => {} })({ aktorId: AKTOR }, async (tx) => {
      n += 1;
      await tx`UPDATE kimlik.kullanici SET surum = surum + 1 WHERE id = ${a}`;
      await tx`DO $$ BEGIN RAISE EXCEPTION 'dizgisel' USING ERRCODE = '40001'; END $$`;
    }).catch((e: unknown) => e) as UygulamaHatasi;
    expect(h.kod).toBe("SUNUCU_MESGUL");
    expect(n).toBe(3);
    expect((await sql<{ surum: number }[]>`SELECT surum FROM kimlik.kullanici WHERE id = ${a}`)[0]!.surum).toBe(1);
  });

  it("lock_timeout 55P03: yaklaşık 3 sn sonra SUNUCU_MESGUL, deneme tek", async () => {
    const a = await hesap();
    let biter!: () => void;
    const bekle = new Promise<void>((c) => { biter = c; });
    let kilitli!: () => void;
    const alindi = new Promise<void>((c) => { kilitli = c; });
    const tutucu = sahip.begin(async (tx) => {
      await tx`SELECT id FROM kimlik.kullanici WHERE id = ${a} FOR UPDATE`;
      kilitli();
      await bekle;
    });
    await alindi;
    let n = 0;
    const bas = Date.now();
    const h = await islem({ aktorId: AKTOR }, async (tx) => {
      n += 1;
      await tx`SELECT id FROM kimlik.kullanici WHERE id = ${a} FOR UPDATE`;
    }).catch((e: unknown) => e) as UygulamaHatasi;
    biter();
    await tutucu;
    expect(h.kod).toBe("SUNUCU_MESGUL");
    expect(n).toBe(1);
    expect(Date.now() - bas).toBeGreaterThanOrEqual(2500);
    expect(Date.now() - bas).toBeLessThan(6000);
  }, 15_000);

  it("gerçek 23P01: DETAIL öğrenci kimliği taşır ama yanıt ve günlük özetine geçmez (btree_gist)", async () => {
    const ogrenci = "99999999-9999-4999-8999-999999999999";
    const e = await sahip.begin(async (tx) => {
      await tx`CREATE TEMP TABLE gecici_cakisma (ogrenci_id uuid, aralik tstzrange, CONSTRAINT randevu_ogrenci_cakisma EXCLUDE USING gist (ogrenci_id WITH =, aralik WITH &&)) ON COMMIT DROP`;
      await tx`INSERT INTO gecici_cakisma VALUES (${ogrenci}, tstzrange('2026-11-07 10:00+00', '2026-11-07 11:00+00'))`;
      await tx`INSERT INTO gecici_cakisma VALUES (${ogrenci}, tstzrange('2026-11-07 10:30+00', '2026-11-07 11:30+00'))`;
    }).catch((x: unknown) => x) as postgres.PostgresError;
    expect(e.code).toBe("23P01");
    expect(e.detail).toContain(ogrenci);
    const h = pgHataCevir(e) as UygulamaHatasi;
    expect(h.govde()).toEqual({ kod: "OGRENCI_CAKISMA", parametreler: {} });
    const g = JSON.stringify(gunlukHatasi(e));
    expect(g).not.toContain(ogrenci);
    expect(g).toContain("23P01");
  });
});
