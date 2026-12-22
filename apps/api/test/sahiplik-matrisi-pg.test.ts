import { randomInt, randomUUID } from "node:crypto";
import { resolve } from "node:path";
import type { FastifyInstance } from "fastify";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app";
import { havuzOlustur, type Sql } from "../src/db";
import { pgDepolari, PgIdempotencyDeposu } from "../src/depo";
import { parolaOzetle, type KodGonderici, type OturumAyarlari } from "../src/oturum";
import type { YetkiKimligi } from "../src/yetki";
import { TEST_AKTOR_AYARI, testAktoruHazirla } from "./test-aktor";

/**
 * Kapı maddesi 3: sahiplik ekseni (kendi / yabancı / olmayan) için kalan boşluklar. Diğer uçlar (randevu iptali, öğretmen dersi, yoklama, düzeltme)
 * `13_matris` korumasındaki dosyalarda bayt bayt 404 testiyle sınanır; burada plan itirazı ve öğrenci randevu listesi.
 */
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
if (!SAHIP_URL) console.warn("[sahiplik-matrisi-pg.test] DATABASE_TEST_URL/DATABASE_MIGRATE_URL yok: gerçek PostgreSQL testleri ATLANDI.");

const COK = { limit: 1_000_000, pencereSn: 900 };
const AYAR: Partial<OturumAyarlari> = {
  sinirlar: { giris_hesap: COK, giris_hesap_ip: COK, giris_ip: COK, kod_ip: COK, yeniden_hesap: COK, davet_ip: COK, kod_telefon: COK, parola_ip: COK, parola_hesap: COK },
};
class Gonderici implements KodGonderici { readonly yalnizGelistirme = false; async gonder() { /* kod kullanılmıyor */ } }
const SAAT = 3_600_000;
const sonra = (saat: number) => new Date(Date.now() + saat * SAAT).toISOString();
const bekle = (ms: number) => new Promise((r) => setTimeout(r, ms));
const yeniTelefon = () => `+905${String(randomInt(1e9)).padStart(9, "0")}`;
const yeniEposta = () => `y.${randomUUID().slice(0, 12)}@ornek.test`;
const benzersiz = (on: string) => `${on} ${randomUUID().slice(0, 8)}`;

describe.skipIf(!SAHIP_URL)("sahiplik ekseni: plan itirazı ve öğrenci listesi (gerçek PostgreSQL)", () => {
  let sql: Sql;
  let sahip: postgres.Sql;
  let app: FastifyInstance;
  let ozet = "";
  let tanimG = "";
  let planlama = "";
  const bas = (id: string) => ({ "x-test-kullanici": id });
  const istek = (yontem: "GET" | "POST", url: string, aktor: string, govde?: unknown, anahtar?: string) => app.inject({
    method: yontem, url,
    headers: { ...bas(aktor), ...(yontem === "POST" ? { "idempotency-key": anahtar ?? randomUUID() } : {}) },
    ...(govde === undefined ? {} : { payload: govde as object }),
  });

  async function kullanici(rol: string): Promise<string> {
    const [k] = await sql<{ id: string }[]>`
      INSERT INTO kimlik.kullanici (eposta, telefon, parola_hash, ad, soyad, durum) VALUES (${yeniEposta()}, ${yeniTelefon()}, ${ozet}, 'Ayşe', 'Test', 'aktif') RETURNING id`;
    await sql`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES (${k!.id}, ${rol})`;
    return k!.id;
  }
  async function ders(): Promise<{ id: string }> {
    const brans = (await istek("POST", "/branslar", planlama, { ad: benzersiz("Branş") })).json().brans as { id: string };
    const og = await istek("POST", "/ogretmenler", planlama, { adSoyad: "Fatma Nur Demir", eposta: yeniEposta(), telefon: yeniTelefon(), branslar: [brans.id], sabitLink: "https://zoom.us/j/1234567890", gerekce: "Test gerekçesi" });
    expect(og.statusCode, og.body).toBe(201);
    const k = await istek("POST", "/kurslar", planlama, { bransId: brans.id, ad: benzersiz("Kurs"), varsayilanTur: "grup", varsayilanSureDk: 60, varsayilanMin: 1, varsayilanMax: 8 });
    expect(k.statusCode, k.body).toBe(201);
    const c = await istek("POST", "/ders-oturumlari", planlama, { kursId: k.json().kurs.id, ogretmenId: og.json().ogretmen.id, baslangicAt: sonra(100), durum: "yayinda" });
    expect(c.statusCode, c.body).toBe(201);
    return c.json().oturum as { id: string };
  }
  async function ogrenci() {
    const kid = await kullanici("ogrenci");
    const [p] = await sahip<{ id: string }[]>`
      INSERT INTO kisi.ogrenci_profili (kullanici_id, ad, soyad, dogum_tarihi, hesap_durumu) VALUES (${kid}, ${"Öğr" + randomUUID().slice(0, 6)}, 'Deneme', DATE '2005-01-01', 'aktif') RETURNING id`;
    return { kid, id: p!.id };
  }
  async function paket(ogrenciId: string, bitisGun: number, hak = 1): Promise<string> {
    const [p] = await sahip<{ id: string }[]>`
      INSERT INTO paket.ogrenci_paketi (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, net_tutar_kurus, baslangic_at, bitis_at)
      VALUES (${ogrenciId}, ${tanimG}, ${hak}, ${hak * 10000}, now() - interval '1 day', now() + make_interval(days => ${bitisGun})) RETURNING id`;
    await sahip`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, odeme_id) VALUES (${p!.id}, 'verildi', ${hak}, ${randomUUID()})`;
    return p!.id;
  }
  /** Paket satırını FOR UPDATE ile tutar; `birak()` çağrılana kadar açık kalır. */
  async function kilitle(paketId: string) {
    let birak!: () => void;
    const serbest = new Promise<void>((r) => { birak = r; });
    let tuttu!: () => void;
    const hazir = new Promise<void>((r) => { tuttu = r; });
    const islem = sahip.begin(async (tx) => {
      await tx`SELECT id FROM paket.ogrenci_paketi WHERE id = ${paketId} FOR UPDATE`;
      tuttu();
      await serbest;
    });
    await hazir;
    return { birak, bitti: islem };
  }
  /** Kilit bekleyen arka uçlar (bu veritabanında; `pg_locks` her role görünür, `pg_stat_activity.wait_event` görünmeyebilir). */
  async function bekleyenler(): Promise<number[]> {
    const r = await sahip<{ pid: number }[]>`SELECT DISTINCT l.pid FROM pg_locks l JOIN pg_stat_activity a ON a.pid = l.pid WHERE NOT l.granted AND a.datname = current_database() AND l.pid <> pg_backend_pid()`;
    return r.map((x) => x.pid);
  }
  async function bekleyeniBekle(): Promise<number[]> {
    for (let i = 0; i < 100; i++) { const b = await bekleyenler(); if (b.length > 0) return b; await bekle(50); }
    throw new Error("kilit bekleyen arka uç görülmedi");
  }
  const kullanildi = (ogrenciId: string) => sahip<{ ogrenci_paketi_id: string; adet: number }[]>`
    SELECT h.ogrenci_paketi_id, h.adet FROM paket.hak_defteri h JOIN ders.randevu r ON r.id = h.randevu_id WHERE r.ogrenci_id = ${ogrenciId} AND h.adet < 0`;

  beforeAll(async () => {
    sql = havuzOlustur({ url: URL_!, enFazla: 25, baglantiAyarlari: TEST_AKTOR_AYARI });
    sahip = postgres(SAHIP_URL!, { max: 6, onnotice: () => {} });
    await testAktoruHazirla(sahip as unknown as import("postgres").Sql);
    ozet = await parolaOzetle("Test-parola-1", { N: 2 ** 10, r: 8, p: 1 });
    const [t] = await sahip<{ id: string }[]>`
      INSERT INTO paket.paket_tanimi (kod, ad, tur, ders_sayisi, gecerlilik_gun, fiyat_kurus) VALUES (${`Y4-${randomUUID().slice(0, 8)}`}, 'Yarış test grup', 'grup', 10, 90, 100000) RETURNING id`;
    tanimG = t!.id;
    app = await buildApp({
      sql, depolar: pgDepolari(sql), oturum: { gonderici: new Gonderici(), sql, ayarlar: AYAR },
      idempotencyDeposu: new PgIdempotencyDeposu(sql, 1500),
      kimlikCozucu: async (i) => {
        const id = i.headers["x-test-kullanici"];
        if (typeof id !== "string") return null;
        const [y] = await sql<{ turler: string[]; personel_roller: string[]; izinler: string[] }[]>`
          SELECT turler, personel_roller, izinler FROM kimlik.kullanici_yetki WHERE kullanici_id = ${id}`;
        return y ? { kullaniciId: id, turler: y.turler, personelRolleri: y.personel_roller, izinler: y.izinler, yenidenDogrulamaGecerli: true } as YetkiKimligi : null;
      },
    });
    planlama = await kullanici("planlama");
  }, 60_000);
  afterAll(async () => {
    await app?.close();
    await sql?.end({ timeout: 5 });
    await sahip?.end({ timeout: 5 });
  });

  const YOK = "00000000-0000-4000-8000-000000000000";

  it("plan itirazı: yabancı öğrencinin randevusu ve olmayan kimlik bayt bayt aynı 404; kendi randevusu 404 değil", async () => {
    const o = await ders();
    const a = await ogrenci();
    const b = await ogrenci();
    await paket(a.id, 30);
    await paket(b.id, 30);
    const al = await istek("POST", "/randevularim", a.kid, { oturumId: o.id });
    expect(al.statusCode, al.body).toBe(201);
    const rid = al.json().randevu.id as string;
    const yabanci = await istek("POST", `/randevularim/${rid}/plan-itirazi`, b.kid, {});
    const yok = await istek("POST", `/randevularim/${YOK}/plan-itirazi`, b.kid, {});
    expect(yok.statusCode).toBe(404);
    expect(yabanci.statusCode).toBe(404);
    expect(yabanci.body).toBe(yok.body);
    expect(yabanci.headers["content-type"]).toBe(yok.headers["content-type"]);
    const kendi = await istek("POST", `/randevularim/${rid}/plan-itirazi`, a.kid, {});
    expect(kendi.statusCode, "kendi randevusu: 404 olmamalı (koşul sağlanmazsa 4xx kural kodu)").not.toBe(404);
    expect(kendi.statusCode).toBeLessThan(500);
  });

  it("GET /randevularim: öğrenci yalnız kendi randevularını görür (yabancı randevu kimliği ve öğrenci alanı yok); iki öğrenci karşılıklı", async () => {
    const o = await ders();
    const a = await ogrenci();
    const b = await ogrenci();
    await paket(a.id, 30);
    await paket(b.id, 30);
    const ra = (await istek("POST", "/randevularim", a.kid, { oturumId: o.id })).json().randevu.id as string;
    const rb = (await istek("POST", "/randevularim", b.kid, { oturumId: o.id })).json().randevu.id as string;
    for (const [kid, kendi, yabanci] of [[a.kid, ra, rb], [b.kid, rb, ra]] as const) {
      for (const kapsam of ["yaklasan", "gecmis", ""]) {
        const r = await istek("GET", `/randevularim${kapsam ? `?kapsam=${kapsam}` : ""}`, kid);
        expect(r.statusCode, r.body).toBe(200);
        expect(r.body).not.toContain(yabanci);
        if (kapsam !== "gecmis") expect(r.body).toContain(kendi);
      }
    }
  });

  it("öğretmen kendi dersi 200, başkasının/olmayan dersi aynı 404 (kendi / yabancı / olmayan üçlüsü tek testte)", async () => {
    const brans = (await istek("POST", "/branslar", planlama, { ad: benzersiz("Branş") })).json().brans as { id: string };
    const ogretmenKur = async () => {
      const kid = await kullanici("ogretmen");
      const [p] = await sahip<{ id: string }[]>`INSERT INTO kisi.ogretmen_profili (kullanici_id) VALUES (${kid}) RETURNING id`;
      await sahip`INSERT INTO ders.ogretmen_brans (ogretmen_id, brans_id) VALUES (${p!.id}, ${brans.id})`;
      return { kid, id: p!.id };
    };
    const t1 = await ogretmenKur();
    const t2 = await ogretmenKur();
    const [kurs] = await sahip<{ id: string }[]>`INSERT INTO ders.kurs (brans_id, ad, varsayilan_tur, varsayilan_sure_dk, varsayilan_min, varsayilan_max) VALUES (${brans.id}, ${benzersiz("Kurs")}, 'grup', 60, 1, 5) RETURNING id`;
    const oturum = async (ogretmenId: string, saat: number) => {
      const bas = new Date(Date.now() + saat * SAAT);
      const [o] = await sahip<{ id: string }[]>`
        INSERT INTO ders.ders_oturumu (kurs_id, ogretmen_id, baslangic_at, sure_dk, bitis_at, tur, min_kontenjan, max_kontenjan, rezervasyon_kapanis_at, durum, yayinlanma_at)
        VALUES (${kurs!.id}, ${ogretmenId}, ${bas.toISOString()}, 60, ${new Date(bas.getTime() + SAAT).toISOString()}, 'grup', 1, 5, ${new Date(bas.getTime() - SAAT).toISOString()}, 'yayinda', now()) RETURNING id`;
      return o!.id;
    };
    const kendi = await oturum(t1.id, 100);
    const baskasi = await oturum(t2.id, 100);
    const ac = await istek("GET", `/ogretmen/dersler/${kendi}`, t1.kid);
    expect(ac.statusCode, ac.body).toBe(200);
    const yabanci = await istek("GET", `/ogretmen/dersler/${baskasi}`, t1.kid);
    const yok = await istek("GET", `/ogretmen/dersler/${YOK}`, t1.kid);
    expect(yok.statusCode).toBe(404);
    expect(yabanci.statusCode).toBe(404);
    expect(yabanci.body).toBe(yok.body);
    const liste = await istek("GET", "/ogretmen/dersler?hafta=" + new Date(Date.now() + 100 * SAAT).toISOString().slice(0, 10), t1.kid);
    expect(liste.statusCode).toBe(200);
    expect(liste.body).not.toContain(baskasi);
  });
});
