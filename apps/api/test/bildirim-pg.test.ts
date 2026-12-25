import { randomInt, randomUUID } from "node:crypto";
import { resolve } from "node:path";
import type { FastifyInstance } from "fastify";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { havuzOlustur, type Sql } from "../src/cekirdek/db";
import type { YetkiKimligi } from "../src/cekirdek/yetki";
import { buildApp } from "../src/app";
import { type Depolar, pgDepolari } from "../src/depolar";
import type { KodGonderici } from "../src/moduller/kimlik/kod-gonderici";
import type { OturumAyarlari } from "../src/moduller/kimlik/oturum-servis";
import { parolaOzetle } from "../src/moduller/kimlik/parola";
import { TEST_AKTOR_AYARI, testAktoruHazirla } from "./test-aktor";

// Faz 3 dilim 1 kabul ölçütü: ekip/faz3/01_bildirim_cekirdegi.md. Gerçek PostgreSQL (uygulama rolü; sahip bağlantısı yalnız fikstür).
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
if (!SAHIP_URL) console.warn("[bildirim-pg.test] DATABASE_TEST_URL/DATABASE_MIGRATE_URL yok: gerçek PostgreSQL testleri ATLANDI.");

const COK = { limit: 1_000_000, pencereSn: 900 };
const AYAR: Partial<OturumAyarlari> = {
  sinirlar: { giris_hesap: COK, giris_hesap_ip: COK, giris_ip: COK, kod_ip: COK, yeniden_hesap: COK, davet_ip: COK, kod_telefon: COK, parola_ip: COK, parola_hesap: COK },
};
const yeniTelefon = () => `+905${String(randomInt(1e9)).padStart(9, "0")}`;
const yeniEposta = () => `b.${randomUUID().slice(0, 12)}@ornek.test`;
const benzersiz = (on: string) => `${on} ${randomUUID().slice(0, 8)}`;
const ZOOM = "https://zoom.us/j/1234567890";
const SAAT = 3_600_000;
const sonra = (saat: number) => new Date(Date.now() + saat * SAAT).toISOString();

class Gonderici implements KodGonderici {
  readonly yalnizGelistirme = false;
  async gonder() { /* kod kullanılmıyor */ }
}

interface Liste { bildirimler: { id: string; olay: string; baslik: string; hedefYol: string | null; okunduAt: string | null }[]; okunmamisSayisi: number; sonraki: string | null }

describe.skipIf(!SAHIP_URL)("bildirim merkezi (gerçek PostgreSQL, uygulama rolü)", () => {
  let sql: Sql;
  let sahip: postgres.Sql;
  let d: Depolar;
  let app: FastifyInstance;
  let ozet = "";
  let planlama = "";

  async function cozucu(id: string): Promise<YetkiKimligi | null> {
    const [y] = await sql<{ turler: string[]; personel_roller: string[]; izinler: string[] }[]>`
      SELECT turler, personel_roller, izinler FROM kimlik.kullanici_yetki WHERE kullanici_id = ${id}`;
    return y ? {
      kullaniciId: id, turler: y.turler as YetkiKimligi["turler"], personelRolleri: y.personel_roller as YetkiKimligi["personelRolleri"],
      izinler: y.izinler, yenidenDogrulamaGecerli: true,
    } : null;
  }
  async function kullanici(rol: string): Promise<string> {
    const [k] = await sql<{ id: string }[]>`
      INSERT INTO kimlik.kullanici (eposta, telefon, parola_hash, ad, soyad, durum) VALUES (${yeniEposta()}, ${yeniTelefon()}, ${ozet}, 'Ayşe', 'Test', 'aktif') RETURNING id`;
    await sql`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES (${k!.id}, ${rol})`;
    return k!.id;
  }
  const istek = (yontem: "GET" | "POST" | "PUT", url: string, aktor: string | null, govde?: unknown) =>
    app.inject({
      method: yontem, url,
      headers: { ...(aktor ? { "x-test-kullanici": aktor } : {}), ...(yontem !== "GET" ? { "idempotency-key": randomUUID() } : {}) },
      ...(govde === undefined ? {} : { payload: govde as never }),
    });
  const gonder = async (alici: string, baslik: string, tekrar: string = randomUUID()) =>
    (await sahip<{ id: string }[]>`SELECT bildirim.gonder(${alici}::uuid, 'deneme.olay', ${baslik}, 'Metin', '/randevularim', ${tekrar}) AS id`)[0]!.id;
  const liste = async (aktor: string, sorgu = "") => (await istek("GET", `/bildirimlerim${sorgu}`, aktor)).json() as Liste;

  beforeAll(async () => {
    sql = havuzOlustur({ url: URL_!, enFazla: 10, baglantiAyarlari: TEST_AKTOR_AYARI });
    sahip = postgres(SAHIP_URL!, { max: 4, onnotice: () => {} });
    await testAktoruHazirla(sahip as unknown as import("postgres").Sql);
    d = pgDepolari(sql);
    ozet = await parolaOzetle("Test-parola-1", { N: 2 ** 10, r: 8, p: 1 });
    app = await buildApp({
      sql, depolar: d, oturum: { gonderici: new Gonderici(), sql, ayarlar: AYAR },
      kimlikCozucu: (i) => { const id = i.headers["x-test-kullanici"]; return typeof id === "string" ? cozucu(id) : null; },
    });
    planlama = await kullanici("planlama");
  }, 60_000);
  afterAll(async () => {
    await app?.close();
    await sql?.end({ timeout: 5 });
    await sahip?.end({ timeout: 5 });
  });

  it("oturum yoksa 401; herkes yalnız KENDİ bildirimlerini görür ve sayısı ayrı sayılır", async () => {
    expect((await istek("GET", "/bildirimlerim", null)).statusCode).toBe(401);
    const a = await kullanici("ogrenci"); const b = await kullanici("ogretmen");
    await gonder(a, "A-1"); await gonder(a, "A-2"); await gonder(b, "B-1");
    const la = await liste(a); const lb = await liste(b);
    expect(la.bildirimler.map((x) => x.baslik).sort()).toEqual(["A-1", "A-2"]);
    expect(la.okunmamisSayisi).toBe(2);
    expect(lb.bildirimler.map((x) => x.baslik)).toEqual(["B-1"]);
    // yönetici/personel de başkasının bildirimini görmez (izin değil sahiplik)
    expect((await liste(planlama)).bildirimler).toEqual([]);
  });

  it("okundu: kendi satırını işaretler (tekrar da 200), başkasınınkini ve biçimsiz kimliği 404 verir", async () => {
    const a = await kullanici("ogrenci"); const b = await kullanici("ogrenci");
    const id = await gonder(a, "Okunacak"); const idB = await gonder(b, "B'nin");
    const k1 = await istek("POST", `/bildirimlerim/${id}/okundu`, a);
    expect(k1.statusCode, k1.body).toBe(200);
    expect(k1.json()).toEqual({ okunmamisSayisi: 0 });
    expect((await istek("POST", `/bildirimlerim/${id}/okundu`, a)).statusCode).toBe(200);
    expect((await istek("POST", `/bildirimlerim/${idB}/okundu`, a)).statusCode).toBe(404);
    expect((await istek("POST", `/bildirimlerim/${randomUUID()}/okundu`, a)).statusCode).toBe(404);
    expect((await istek("POST", `/bildirimlerim/kotu-kimlik/okundu`, a)).statusCode).toBe(404);
    // başkasının satırı dokunulmadan kaldı
    expect((await liste(b)).okunmamisSayisi).toBe(1);
    const [satir] = await sahip<{ okundu_at: Date | null }[]>`SELECT okundu_at FROM bildirim.bildirim WHERE id = ${idB}`;
    expect(satir!.okundu_at).toBeNull();
  });

  it("hepsini okundu say yalnız kendi satırlarını işaretler", async () => {
    const a = await kullanici("ogrenci"); const b = await kullanici("ogrenci");
    await gonder(a, "1"); await gonder(a, "2"); await gonder(b, "x");
    const y = await istek("POST", "/bildirimlerim/tumunu-okundu", a);
    expect(y.statusCode, y.body).toBe(200);
    expect(y.json()).toEqual({ isaretlenen: 2, okunmamisSayisi: 0 });
    expect((await liste(b)).okunmamisSayisi).toBe(1);
  });

  it("sayfalama: limit ve oncesi; geçersiz süzgeç 400", async () => {
    const a = await kullanici("ogrenci");
    for (const n of ["s1", "s2", "s3"]) { await gonder(a, n); await new Promise((c) => setTimeout(c, 15)); }
    const ilk = await liste(a, "?limit=2");
    expect(ilk.bildirimler.map((x) => x.baslik)).toEqual(["s3", "s2"]);
    expect(ilk.sonraki).not.toBeNull();
    const ikinci = await liste(a, `?limit=2&oncesi=${encodeURIComponent(ilk.sonraki!)}`);
    expect(ikinci.bildirimler.map((x) => x.baslik)).toEqual(["s1"]);
    expect(ikinci.sonraki).toBeNull();
    expect((await istek("GET", "/bildirimlerim?limit=0", a)).statusCode).toBe(400);
    expect((await istek("GET", "/bildirimlerim?limit=999", a)).statusCode).toBe(400);
    expect((await istek("GET", "/bildirimlerim?baska=1", a)).statusCode).toBe(400);
  });

  it("uygulama rolü bildirimi kendi adına bile ekleyemez, silemez, metnini değiştiremez, tekrar anahtarı aynı bildirimi ikinci kez yazmaz", async () => {
    const a = await kullanici("ogrenci");
    const id = await gonder(a, "Sabit", "tek");
    expect((await sahip<{ id: string | null }[]>`SELECT bildirim.gonder(${a}::uuid, 'deneme.olay', 'Sabit', 'Metin', NULL, 'tek') AS id`)[0]!.id).toBeNull();
    await expect(sql`INSERT INTO bildirim.bildirim (alici_id, olay, baslik, metin, tekrar_anahtari) VALUES (${a}, 'a.b', 'B', 'M', 't')`).rejects.toThrow(/permission denied/);
    await expect(sql`DELETE FROM bildirim.bildirim WHERE id = ${id}`).rejects.toThrow(/permission denied/);
    await expect(sql`UPDATE bildirim.bildirim SET baslik = 'x' WHERE id = ${id}`).rejects.toThrow(/permission denied/);
  });

  it("ders planı API'den değişince: randevulu girişli öğrenciye ve öğretmene bildirim gider, başkasına gitmez", async () => {
    const brans = (await istek("POST", "/branslar", planlama, { ad: benzersiz("Branş") })).json().brans as { id: string };
    const ogEposta = yeniEposta();
    const og = await istek("POST", "/ogretmenler", planlama, { adSoyad: "Fatma Nur Demir", eposta: ogEposta, telefon: yeniTelefon(), branslar: [brans.id], sabitLink: ZOOM, gerekce: "Test gerekçesi" });
    expect(og.statusCode, og.body).toBe(201);
    const ogretmenId = og.json().ogretmen.id as string;
    const k = await istek("POST", "/kurslar", planlama, { bransId: brans.id, ad: benzersiz("Kurs"), varsayilanTur: "grup", varsayilanSureDk: 60, varsayilanMin: 1, varsayilanMax: 8 });
    expect(k.statusCode, k.body).toBe(201);
    const c = await istek("POST", "/ders-oturumlari", planlama, { kursId: k.json().kurs.id, ogretmenId, baslangicAt: sonra(100), durum: "yayinda" });
    expect(c.statusCode, c.body).toBe(201);
    const oturum = c.json().oturum as { id: string; surum: number };
    const girisli = await kullanici("ogrenci");
    const [p] = await sahip<{ id: string }[]>`
      INSERT INTO kisi.ogrenci_profili (kullanici_id, ad, soyad, dogum_tarihi, hesap_durumu) VALUES (${girisli}, 'Giri', 'Şli', DATE '2000-01-01', 'aktif') RETURNING id`;
    const [q] = await sahip<{ id: string }[]>`
      INSERT INTO kisi.ogrenci_profili (ad, soyad, dogum_tarihi, hesap_durumu) VALUES ('Giri', 'Şsiz', DATE '2014-01-01', 'aktif') RETURNING id`;
    const diger = await kullanici("ogrenci");
    for (const o of [p!.id, q!.id]) {
      await sahip`INSERT INTO ders.randevu (oturum_id, ogrenci_id, durum, iptal_sonu_at) VALUES (${oturum.id}, ${o}, 'onaylandi', now() + interval '1 day')`;
    }
    const [ogr] = await sahip<{ kullanici_id: string }[]>`SELECT kullanici_id FROM kisi.ogretmen_profili WHERE id = ${ogretmenId}`;
    const onceki = (await liste(girisli)).bildirimler.length;
    const g = await istek("PUT", `/ders-oturumlari/${oturum.id}`, planlama, { surum: oturum.surum, baslangicAt: sonra(120), telafiyeAlinacak: [] });
    expect(g.statusCode, g.body).toBe(200);
    const l = await liste(girisli);
    expect(l.bildirimler.length).toBe(onceki + 1);
    expect(l.bildirimler[0]).toMatchObject({ olay: "ders.plan_degisti", baslik: "Ders saati değişti", hedefYol: "/randevularim", okunduAt: null });
    expect((await liste(ogr!.kullanici_id)).bildirimler.map((x) => x.baslik)).toEqual(["Ders planı değişti"]);
    expect((await liste(diger)).bildirimler).toEqual([]);
  });
});
