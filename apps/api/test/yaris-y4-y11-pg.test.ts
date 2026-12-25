import { randomInt, randomUUID } from "node:crypto";
import { resolve } from "node:path";
import type { FastifyInstance } from "fastify";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { havuzOlustur, type Sql } from "../src/cekirdek/db";
import { PgIdempotencyDeposu } from "../src/cekirdek/idempotency-depo";
import type { YetkiKimligi } from "../src/cekirdek/yetki";
import { buildApp } from "../src/app";
import { pgDepolari } from "../src/depolar";
import type { KodGonderici } from "../src/moduller/kimlik/kod-gonderici";
import type { OturumAyarlari } from "../src/moduller/kimlik/oturum-servis";
import { parolaOzetle } from "../src/moduller/kimlik/parola";
import { TEST_AKTOR_AYARI, testAktoruHazirla } from "./test-aktor";

/**
 * Kapı maddesi 4, yarış senaryoları (ekip/tartisma/faz1_qa-security-engineer.md):
 *  Y4  İki hak, kilitliyken "en yakın bitiş": `SKIP LOCKED` yok; kilitli en yakın paket beklenir, hak ondan düşer.
 *  Y11 Süreç ölür (arka uç sonlandırılır), aynı anahtarla yeniden deneme (B-20): hak iki kez düşmez, istemci anlamlı yanıt alır.
 * Gerçek PostgreSQL (akademi_test, uygulama rolü); kilit tutan ve sonlandıran bağlantı sahip rolüdür.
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
if (!SAHIP_URL) console.warn("[yaris-y4-y11-pg.test] DATABASE_TEST_URL/DATABASE_MIGRATE_URL yok: gerçek PostgreSQL testleri ATLANDI.");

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

describe.skipIf(!SAHIP_URL)("Y4 ve Y11: kilit altında hak seçimi, süreç ölümü + aynı anahtar (gerçek PostgreSQL)", () => {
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

  it("Y4: en yakın bitişli paket kilitliyken istek BEKLER (SKIP LOCKED yok), kilit düşünce hak en yakın paketten düşer; 3 tekrar", async () => {
    for (let tur = 0; tur < 3; tur++) {
      const o = await ders();
      const og = await ogrenci();
      const yakin = await paket(og.id, 20);
      const uzak = await paket(og.id, 60);
      const k = await kilitle(yakin);
      let bitti = false;
      const istekP = istek("POST", "/randevularim", og.kid, { oturumId: o.id }).then((r) => { bitti = true; return r; });
      await bekleyeniBekle();
      await bekle(300);
      expect(bitti, "istek kilitli en yakın paketi atlayıp bitmemeli").toBe(false);
      k.birak();
      await k.bitti;
      const r = await istekP;
      expect(r.statusCode, r.body).toBe(201);
      const kullan = await kullanildi(og.id);
      expect(kullan).toEqual([{ ogrenci_paketi_id: yakin, adet: -1 }]);
      const [b] = await sahip<{ b: number }[]>`SELECT bakiye::int AS b FROM paket.hak_bakiye WHERE ogrenci_paketi_id = ${uzak}`;
      expect(b!.b).toBe(1);
    }
  }, 60_000);

  it("Y11: arka uç işlem ortasında sonlandırılır, aynı anahtarla yeniden denenir: tek randevu, tek `kullanildi`, anlamlı yanıt (500'e takılı kalmaz); 2 tekrar", async () => {
    for (let tur = 0; tur < 2; tur++) {
      const o = await ders();
      const og = await ogrenci();
      const p = await paket(og.id, 30);
      const anahtar = randomUUID();
      const k = await kilitle(p);
      const ilkP = istek("POST", "/randevularim", og.kid, { oturumId: o.id }, anahtar);
      const pidler = await bekleyeniBekle();
      for (const pid of pidler) await sql`SELECT pg_terminate_backend(${pid})`; // aynı rol (uygulama) kendi arka uçlarını sonlandırabilir; sahip rol edemez
      const ilk = await ilkP;
      expect(ilk.statusCode, "sonlandırılan istek başarı dönemez").toBeGreaterThanOrEqual(400);
      k.birak();
      await k.bitti;
      expect(await kullanildi(og.id)).toHaveLength(0);

      // Kilit süresi (1,5 sn) dolana kadar 409/422 benzeri yanıt olabilir; sonunda aynı anahtar işi bir kez tamamlar.
      const ara: number[] = [];
      let son = await istek("POST", "/randevularim", og.kid, { oturumId: o.id }, anahtar);
      for (let i = 0; i < 30 && son.statusCode !== 201; i++) {
        ara.push(son.statusCode);
        expect(son.statusCode, `ara yanıt ${son.body.slice(0, 120)}`).toBeLessThan(500);
        await bekle(400);
        son = await istek("POST", "/randevularim", og.kid, { oturumId: o.id }, anahtar);
      }
      expect(son.statusCode, `${ara.join(",")} ${son.body.slice(0, 160)}`).toBe(201);
      const randevuId = son.json().randevu.id as string;
      const yine = await istek("POST", "/randevularim", og.kid, { oturumId: o.id }, anahtar);
      expect(yine.statusCode).toBe(201);
      expect(yine.json().randevu.id).toBe(randevuId);
      expect(await kullanildi(og.id)).toEqual([{ ogrenci_paketi_id: p, adet: -1 }]);
      const [n] = await sahip<{ n: number }[]>`SELECT count(*)::int AS n FROM ders.randevu WHERE ogrenci_id = ${og.id}`;
      expect(n!.n).toBe(1);
    }
  }, 120_000);
});
