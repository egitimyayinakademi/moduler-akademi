import { describe, expect, it, vi } from "vitest";
import { UygulamaHatasi, type Kimlik } from "@akademi/shared";
import { aktorIslemiKur, type AktorTx, ISLEM_DENEME_SAYISI, type Sql, type TransactionSql } from "../src/cekirdek/db";
import { gunlukHatasi, pgHataCevir } from "../src/cekirdek/db/pg-hata";
import { BellekIdempotencyDeposu } from "../src/cekirdek/idempotency";
import { buildApp } from "../src/app";

const pgHatasi = (code: string, ek: Record<string, unknown> = {}) =>
  Object.assign(new Error("ham pg iletisi +905551112233"), { name: "PostgresError", code, severity: "ERROR", ...ek });

/** sql.begin sahtesi: `fn` tagged template tx alır, sorgu metinleri kaydedilir. */
function sahteSql() {
  const sorgular: { metin: string; degerler: unknown[] }[][] = [];
  const sql = {
    begin: async (fn: (tx: unknown) => Promise<unknown>) => {
      const bu: { metin: string; degerler: unknown[] }[] = [];
      sorgular.push(bu);
      const tx = (s: TemplateStringsArray, ...degerler: unknown[]) => { bu.push({ metin: s.join("?"), degerler }); return Promise.resolve([]); };
      return fn(tx);
    },
  };
  return { sql: sql as unknown as Sql, sorgular };
}

const BAGLAM = { aktorId: "11111111-1111-4111-8111-111111111111" };

describe("aktorIslemi", () => {
  it("her işlem aktörü ve lock_timeout'u kurar, fn'den önce", async () => {
    const { sql, sorgular } = sahteSql();
    const islem = aktorIslemiKur(sql);
    expect(await islem(BAGLAM, async () => "tamam")).toBe("tamam");
    expect(sorgular[0]![0]!.metin).toContain("set_config('app.aktor_id'");
    expect(sorgular[0]![0]!.degerler).toEqual([BAGLAM.aktorId]);
    expect(sorgular[0]![1]!.metin).toContain("SET LOCAL lock_timeout = '3s'");
  });

  it.each(["40P01", "40001"])("%s: tüm işlem baştan denenir, 50-300 ms rastgele bekler", async (kod) => {
    const { sql } = sahteSql();
    const beklemeler: number[] = [];
    const islem = aktorIslemiKur(sql, { bekle: async (ms) => { beklemeler.push(ms); } });
    let n = 0;
    const r = await islem(BAGLAM, async () => {
      n += 1;
      if (n < ISLEM_DENEME_SAYISI) throw pgHatasi(kod);
      return n;
    });
    expect(r).toBe(3);
    expect(ISLEM_DENEME_SAYISI).toBe(3);
    expect(beklemeler).toHaveLength(2);
    for (const b of beklemeler) { expect(b).toBeGreaterThanOrEqual(50); expect(b).toBeLessThanOrEqual(300); }
  });

  it("3 denemede bitmezse SUNUCU_MESGUL, Retry-After parametresi; dördüncü deneme yok", async () => {
    const { sql } = sahteSql();
    const islem = aktorIslemiKur(sql, { bekle: async () => {} });
    const fn = vi.fn(async () => { throw pgHatasi("40P01"); });
    const h = await islem(BAGLAM, fn).catch((e: unknown) => e) as UygulamaHatasi;
    expect(h).toBeInstanceOf(UygulamaHatasi);
    expect(h.kod).toBe("SUNUCU_MESGUL");
    expect(h.httpDurumu).toBe(503);
    expect(h.parametreler.retryAfter).toEqual(expect.any(Number));
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it("55P03 yeniden denenmez: kilit beklemek zaten 3 sn sürdü", async () => {
    const { sql } = sahteSql();
    const fn = vi.fn(async () => { throw pgHatasi("55P03"); });
    const h = await aktorIslemiKur(sql, { bekle: async () => {} })(BAGLAM, fn).catch((e: unknown) => e) as UygulamaHatasi;
    expect(h.kod).toBe("SUNUCU_MESGUL");
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("iş kuralı hatası yeniden denenmez, olduğu gibi çıkar; kısıt hatası çevrilir", async () => {
    const { sql } = sahteSql();
    const islem = aktorIslemiKur(sql, { bekle: async () => {} });
    const kural = new UygulamaHatasi("YETKISIZ", {});
    const fn = vi.fn(async () => { throw kural; });
    await expect(islem(BAGLAM, fn)).rejects.toBe(kural);
    expect(fn).toHaveBeenCalledTimes(1);
    const h = await islem(BAGLAM, async () => { throw pgHatasi("23505", { constraint_name: "kullanici_telefon_uq" }); }).catch((e: unknown) => e) as UygulamaHatasi;
    expect(h.govde()).toEqual({ kod: "CAKISMA", parametreler: { alan: "telefon" } });
  });

  it("işlem içinden kurulamaz: yeniden deneme yalnız en dışta", () => {
    const { sql } = sahteSql();
    const tx = Object.assign(() => {}, { savepoint: () => {}, begin: () => {} });
    expect(() => aktorIslemiKur(tx as unknown as Sql)).toThrow(/işlem içinden/);
    expect(aktorIslemiKur(sql)).toBeTypeOf("function");
  });

  it("AktorTx tür kapısı: düz TransactionSql AktorTx yerine geçmez (derleme denetimi)", () => {
    const istekli = (_tx: AktorTx) => undefined;
    const dene = (tx: TransactionSql, a: AktorTx) => {
      // @ts-expect-error aktorIslemi dışından gelen işlem bağlamı kabul edilmez
      istekli(tx);
      istekli(a);
    };
    expect(dene).toBeTypeOf("function");
  });
});

describe("pgHataCevir", () => {
  it.each([
    ["23505", "kullanici_telefon_uq", "CAKISMA", { alan: "telefon" }],
    ["23505", "kullanici_eposta_uq", "CAKISMA", { alan: "eposta" }],
    ["23505", "brans_ad_uq", "CAKISMA", { alan: "ad" }],
    ["23505", "kurs_brans_ad_uq", "CAKISMA", { alan: "ad" }],
    ["23P01", "oturum_ogretmen_cakisma", "OGRETMEN_CAKISMA", {}],
    ["23P01", "randevu_ogrenci_cakisma", "OGRENCI_CAKISMA", {}],
    ["23514", "randevu_kontenjan", "KONTENJAN_DOLU", {}],
    ["23505", "bilinmeyen_uq", "CAKISMA", {}],
    ["23P01", "bilinmeyen_ex", "CAKISMA", {}],
    ["23514", "bilinmeyen_ck", "DOGRULAMA_HATASI", {}],
  ])("%s %s -> %s", (code, constraint_name, kod, parametreler) => {
    const h = pgHataCevir(pgHatasi(code, { constraint_name })) as UygulamaHatasi;
    expect(h).toBeInstanceOf(UygulamaHatasi);
    expect(h.govde()).toEqual({ kod, parametreler });
    expect(JSON.stringify(h.govde())).not.toContain(constraint_name);
  });
  it("hak bakiyesi tetikleyicisi HAK_YOK olur", () => {
    expect((pgHataCevir(pgHatasi("23514", { message: "bakiye negatif olamaz" })) as UygulamaHatasi).kod).toBe("HAK_YOK");
  });
  it("PG dışı ve eşlenmeyen hata olduğu gibi döner", () => {
    const d = new Error("x");
    expect(pgHataCevir(d)).toBe(d);
    const p = pgHatasi("42P01");
    expect(pgHataCevir(p)).toBe(p);
  });
});

describe("günlük filtresi", () => {
  const OGRENCI = "99999999-9999-4999-8999-999999999999";
  const DETAIL = `Key (ogrenci_id, zaman_araligi)=(${OGRENCI}, ["2026-11-07"]) conflicts with existing key`;
  const kimlik: Kimlik = { kullaniciId: "f1", turler: ["yonetici"], personelRolleri: ["finans"] };

  it("PG hatasından yalnız kod, kısıt, tablo kalır; DETAIL, ileti, parametre, sorgu yok", () => {
    const o = gunlukHatasi(pgHatasi("23P01", {
      detail: DETAIL, hint: "ipucu", where: "nerede", constraint_name: "randevu_ogrenci_cakisma", table_name: "randevu", schema_name: "ders",
      query: "INSERT", parameters: [OGRENCI],
    }));
    const m = JSON.stringify(o);
    expect(m).not.toContain(OGRENCI);
    expect(m).not.toContain("905551112233");
    expect(m).not.toContain("ipucu");
    expect(o).toEqual({ pg: { kod: "23P01", kisit: "randevu_ogrenci_cakisma", tablo: "ders.randevu" } });
  });

  it("uçta: eşlenmemiş PG hatası 500; günlükte DETAIL yok, kod var", async () => {
    const satirlar: string[] = [];
    const app = await buildApp({ kimlikCozucu: () => kimlik, log: { level: "info", stream: { write: (s: string) => { satirlar.push(s); } } } });
    app.get("/patla", { config: { acik: true } }, async () => { throw pgHatasi("42P01", { detail: DETAIL }); });
    const r = await app.inject({ method: "GET", url: "/patla" });
    expect(r.statusCode).toBe(500);
    expect(r.json()).toEqual({ kod: "SUNUCU_HATASI", parametreler: {} });
    const g = satirlar.join("");
    expect(g).not.toContain(OGRENCI);
    expect(g).not.toContain("905551112233");
    expect(g).toContain("42P01");
  });

  it("PG dışı hata eskisi gibi err ile yazılır", () => {
    const e = new Error("x");
    expect(gunlukHatasi(e)).toEqual({ err: e });
  });
});

describe("SUNUCU_MESGUL HTTP sözleşmesi", () => {
  const kimlik: Kimlik = { kullaniciId: "f1", turler: ["yonetici"], personelRolleri: ["finans"] };

  it("503 + Retry-After; 5xx idempotency'de kaydedilmez, aynı anahtarla iş yeniden çalışır", async () => {
    const { sql } = sahteSql();
    const islem = aktorIslemiKur(sql, { bekle: async () => {} });
    const app = await buildApp({ kimlikCozucu: () => kimlik, idempotencyDeposu: new BellekIdempotencyDeposu() });
    let n = 0;
    app.post("/is", { config: { izin: "finans.goruntule", idempotent: true } }, async () => {
      n += 1;
      if (n === 1) return islem(BAGLAM, async () => { throw pgHatasi("55P03"); });
      return { n };
    });
    const bas = { "idempotency-key": "anahtar-12345678", "content-type": "application/json" };
    const r1 = await app.inject({ method: "POST", url: "/is", headers: bas, payload: "{}" });
    expect(r1.statusCode).toBe(503);
    expect(r1.json().kod).toBe("SUNUCU_MESGUL");
    expect(Number(r1.headers["retry-after"])).toBeGreaterThan(0);
    const r2 = await app.inject({ method: "POST", url: "/is", headers: bas, payload: "{}" });
    expect(r2.statusCode).toBe(200);
    expect(r2.json()).toEqual({ n: 2 });
    expect(r2.headers["idempotency-replayed"]).toBeUndefined();
  });

  it("aktorIslemi dışındaki eski yol da 55P03 ve 40P01'de 503 döner, 500 değil", async () => {
    const app = await buildApp({ kimlikCozucu: () => kimlik });
    app.get("/eski", { config: { acik: true } }, async () => { throw pgHatasi("40P01"); });
    const r = await app.inject({ method: "GET", url: "/eski" });
    expect(r.statusCode).toBe(503);
    expect(r.headers["retry-after"]).toBeDefined();
  });
});
