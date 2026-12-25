import { randomInt, randomUUID } from "node:crypto";
import { resolve } from "node:path";
import type { FastifyInstance } from "fastify";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { havuzOlustur, type Sql } from "../src/cekirdek/db";
import type { YetkiKimligi } from "../src/cekirdek/yetki";
import { buildApp } from "../src/app";
import { pgDepolari } from "../src/depolar";
import type { KodGonderici } from "../src/moduller/kimlik/kod-gonderici";
import type { OturumAyarlari } from "../src/moduller/kimlik/oturum-servis";
import { parolaOzetle } from "../src/moduller/kimlik/parola";
import { TEST_AKTOR_AYARI, testAktoruHazirla } from "./test-aktor";

// Faz 3 dilim 4 kabul ölçütü: ekip/faz3/04_veli_paneli.md. Gerçek PostgreSQL (uygulama rolü; sahip bağlantısı yalnız fikstür).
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
if (!SAHIP_URL) console.warn("[cocuk-pg.test] DATABASE_TEST_URL/DATABASE_MIGRATE_URL yok: gerçek PostgreSQL testleri ATLANDI.");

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

describe.skipIf(!SAHIP_URL)("veli paneli (gerçek PostgreSQL, uygulama rolü)", () => {
  let sql: Sql;
  let sahip: postgres.Sql;
  let app: FastifyInstance;
  let ozet = "";
  const r: Record<string, string> = {};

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
  const istek = (yontem: "GET" | "POST", url: string, aktor: string | null, govde?: unknown) =>
    app.inject({
      method: yontem, url,
      headers: { ...(aktor ? { "x-test-kullanici": aktor } : {}), ...(yontem !== "GET" ? { "idempotency-key": randomUUID() } : {}) },
      ...(govde === undefined ? {} : { payload: govde as never }),
    });
  /** Veli hesabı + veli kaydı. */
  async function veli() {
    const u = await kullanici("veli");
    const [v] = await sahip<{ id: string }[]>`INSERT INTO kisi.veli (kullanici_id) VALUES (${u}) RETURNING id`;
    return { u, id: v!.id };
  }
  async function cocuk(ad: string, dogum: string) {
    const [p] = await sahip<{ id: string }[]>`INSERT INTO kisi.ogrenci_profili (ad, soyad, dogum_tarihi, hesap_durumu) VALUES (${ad}, 'GizliSoyad', ${dogum}::date, 'aktif') RETURNING id`;
    return p!.id;
  }
  const bagla = (v: { id: string }, ogr: string) => sahip`INSERT INTO kisi.veli_ogrenci (veli_id, ogrenci_id) VALUES (${v.id}, ${ogr})`;

  beforeAll(async () => {
    sql = havuzOlustur({ url: URL_!, enFazla: 10, baglantiAyarlari: TEST_AKTOR_AYARI });
    sahip = postgres(SAHIP_URL!, { max: 4, onnotice: () => {} });
    await testAktoruHazirla(sahip as unknown as import("postgres").Sql);
    ozet = await parolaOzetle("Test-parola-1", { N: 2 ** 10, r: 8, p: 1 });
    app = await buildApp({
      sql, depolar: pgDepolari(sql), oturum: { gonderici: new Gonderici(), sql, ayarlar: AYAR },
      kimlikCozucu: (i) => { const id = i.headers["x-test-kullanici"]; return typeof id === "string" ? cozucu(id) : null; },
    });
    for (const rol of ["planlama", "yonetici", "finans", "ogrenci", "ogretmen"]) r[rol] = await kullanici(rol);
  }, 60_000);
  afterAll(async () => {
    await app?.close();
    await sql?.end({ timeout: 5 });
    await sahip?.end({ timeout: 5 });
  });

  it("yetki: oturum yok 401; veli dışı hesap türleri 403; veli kendi uçlarını açar", async () => {
    const v = await veli();
    expect((await istek("GET", "/cocuklarim", null)).statusCode).toBe(401);
    for (const rol of ["ogrenci", "ogretmen", "planlama", "finans"]) expect((await istek("GET", "/cocuklarim", r[rol]!)).statusCode, rol).toBe(403);
    expect((await istek("GET", "/cocuklarim", v.u)).statusCode).toBe(200);
  });

  it("çocuk listesi: yalnız kendi aktif bağlı 18 yaş altı çocuklar, yalnız ad", async () => {
    const v = await veli(); const baska = await veli();
    const a = await cocuk("Ada", "2015-01-01"); const b = await cocuk("Bora", "2012-01-01");
    const yetiskin = await cocuk("Yetiskin", "2000-01-01"); const biten = await cocuk("Biten", "2014-01-01"); const yabanci = await cocuk("Yabanci", "2015-01-01");
    for (const o of [a, b, yetiskin, biten]) await bagla(v, o);
    await bagla(baska, yabanci);
    await sahip`UPDATE kisi.veli_ogrenci SET bitis_at = now() WHERE veli_id = ${v.id} AND ogrenci_id = ${biten}`;
    const y = await istek("GET", "/cocuklarim", v.u);
    expect(y.statusCode, y.body).toBe(200);
    expect(y.json().cocuklar).toEqual([{ id: a, ad: "Ada", randevuAlabilir: true, odemeYapabilir: true, kalanHak: 0, hakBitisAt: null, bitenHak: 0, haklar: [] }, { id: b, ad: "Bora", randevuAlabilir: false, odemeYapabilir: true, kalanHak: 0, hakBitisAt: null, bitenHak: 0, haklar: [] }]);
    expect(y.body).not.toContain("GizliSoyad");
    expect(y.body).not.toContain("dogum");
    expect((await istek("GET", "/cocuklarim", baska.u)).json().cocuklar).toEqual([{ id: yabanci, ad: "Yabanci", randevuAlabilir: true, odemeYapabilir: true, kalanHak: 0, hakBitisAt: null, bitenHak: 0, haklar: [] }]);
  });

  it("program: kendi çocuğunun dersleri (yaklaşan/geçmiş), sabit alan kümesi; başkasının, yetişkin, biten bağlantı ve biçimsiz kimlik 404", async () => {
    const brans = (await istek("POST", "/branslar", r.planlama!, { ad: benzersiz("Branş") })).json().brans as { id: string };
    const og = await istek("POST", "/ogretmenler", r.planlama!, { adSoyad: "Veli Öğretmeni", eposta: yeniEposta(), telefon: yeniTelefon(), branslar: [brans.id], sabitLink: ZOOM, gerekce: "Test gerekçesi" });
    expect(og.statusCode, og.body).toBe(201);
    const k = await istek("POST", "/kurslar", r.planlama!, { bransId: brans.id, ad: benzersiz("Kurs"), varsayilanTur: "grup", varsayilanSureDk: 60, varsayilanMin: 1, varsayilanMax: 8 });
    expect(k.statusCode, k.body).toBe(201);
    const c = await istek("POST", "/ders-oturumlari", r.planlama!, { kursId: k.json().kurs.id, ogretmenId: og.json().ogretmen.id, baslangicAt: sonra(100), durum: "yayinda" });
    expect(c.statusCode, c.body).toBe(201);
    const oturumId = c.json().oturum.id as string;
    const v = await veli(); const baska = await veli();
    const kendi = await cocuk("Kendi", "2015-01-01"); const yabanci = await cocuk("Yabanci", "2015-01-01"); const yetiskin = await cocuk("Yetiskin", "2000-01-01"); const biten = await cocuk("Biten", "2015-01-01");
    for (const o of [kendi, yetiskin, biten]) await bagla(v, o);
    await bagla(baska, yabanci);
    await sahip`UPDATE kisi.veli_ogrenci SET bitis_at = now() WHERE veli_id = ${v.id} AND ogrenci_id = ${biten}`;
    for (const o of [kendi, yabanci, yetiskin, biten]) await sahip`INSERT INTO ders.randevu (oturum_id, ogrenci_id, durum, iptal_sonu_at) VALUES (${oturumId}, ${o}, 'onaylandi', now() + interval '1 day')`;
    const y = await istek("GET", `/cocuklarim/${kendi}/program`, v.u);
    expect(y.statusCode, y.body).toBe(200);
    const dersler = y.json().dersler as Record<string, unknown>[];
    expect(dersler).toHaveLength(1);
    expect(dersler[0]).toMatchObject({ ogretmenAd: "Veli Öğretmeni", durum: "onaylandi", katilim: null, tur: "grup", sureDk: 60 });
    expect(Object.keys(dersler[0]!).sort()).toEqual(["baglantiAcilisAt", "baslangicAt", "bitisAt", "durum", "eksikKisi", "id", "iptalEdilebilir", "iptalSonuAt", "katilim", "kayitAlinabilir", "kayitBitisAt", "kursAd", "ogretmenAd", "planItirazEdilebilir", "sureDk", "tur"]);
    expect(y.json().sunucuSaati).toBeTruthy();
    expect((await istek("GET", `/cocuklarim/${kendi}/program?kapsam=gecmis`, v.u)).json().dersler).toEqual([]);
    for (const id of [yabanci, yetiskin, biten, randomUUID(), "kotu-kimlik"]) expect((await istek("GET", `/cocuklarim/${id}/program`, v.u)).statusCode, id).toBe(404);
    expect((await istek("GET", `/cocuklarim/${kendi}/program`, baska.u)).statusCode).toBe(404);
    expect((await istek("GET", `/cocuklarim/${kendi}/program?kapsam=x`, v.u)).statusCode).toBe(400);
  });

  it("ödemeler: sabit alan kümesi; dekontun kendisi/referans/ret nedeni yok; başkasının çocuğu 404; onay sonrası durum güncellenir", async () => {
    const brans = (await istek("POST", "/branslar", r.yonetici!, { ad: benzersiz("Branş") })).json().brans as { id: string };
    const v = await veli(); const baska = await veli();
    const c = await cocuk("Odeme", "2014-01-01");
    await bagla(v, c);
    const paket = (await istek("POST", "/paketler", r.yonetici!, { ad: benzersiz("Paket"), tur: "grup", bransId: brans.id, dersSayisi: 4, gecerlilikGun: 90, fiyatKurus: 120_000 })).json().paket.id as string;
    const s = await istek("POST", "/satislar", r.yonetici!, { ogrenciId: c, paketTanimiId: paket, yontem: "elden", referans: "Makbuz GizliNot 1" });
    expect(s.statusCode, s.body).toBe(201);
    const y = await istek("GET", `/cocuklarim/${c}/odemeler`, v.u);
    expect(y.statusCode, y.body).toBe(200);
    expect(y.json().odemeler).toHaveLength(1);
    expect(y.json().odemeler[0]).toMatchObject({ dersSayisi: 4, dersTuru: "grup", tutarKurus: 120_000, yontem: "elden", durum: "bekleniyor" });
    expect(Object.keys(y.json().odemeler[0]).sort()).toEqual(["araNot", "dekontVar", "dersSayisi", "dersTuru", "durum", "eslestirmeKodu", "id", "kartlaOdenebilir", "olusmaAt", "tutarKurus", "yontem"]);
    expect(y.body).not.toContain("GizliNot");
    const on = await istek("POST", `/odemeler/${s.json().satis.odeme.id}/onayla`, r.finans!, {});
    expect(on.statusCode, on.body).toBe(200);
    expect((await istek("GET", `/cocuklarim/${c}/odemeler`, v.u)).json().odemeler[0].durum).toBe("basarili");
    expect((await istek("GET", `/cocuklarim/${c}/odemeler`, baska.u)).statusCode).toBe(404);
    // veli ödeme kaydı oluşturamaz
    expect([403, 404]).toContain((await istek("POST", `/cocuklarim/${c}/odemeler`, v.u, {})).statusCode);
  });
});
