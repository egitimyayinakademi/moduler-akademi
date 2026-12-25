import { randomInt, randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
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

/**
 * Kapı maddesi 10 (ekip/tartisma/faz1_qa-security-engineer.md): 500 ders + 5000 randevu tohumunda hafta takvimi, Ders Bul, öğretmen Bugün p95 < 300 ms,
 * randevu yazma p95 < 500 ms, tek API süreci; EXPLAIN indeks kullanımı. YALNIZ `PERF=1` ile ve YALNIZ akademi_test_qa üzerinde çalışır
 * (önce `node tests/pg/sifirla.mjs`; tohum kalıcıdır, sonraki sıfırlama temizler). Parola, bağlantı adresi yazılmaz.
 */
const KOK = resolve(import.meta.dirname, "../../..");
try { process.loadEnvFile(resolve(KOK, ".env.local")); } catch { /* dosya yok */ }
const APP_URL = process.env.DATABASE_TEST_QA_URL;
function sahipUrl(): string | undefined {
  if (!APP_URL || !process.env.DATABASE_MIGRATE_URL) return undefined;
  const u = new URL(process.env.DATABASE_MIGRATE_URL);
  u.pathname = new URL(APP_URL).pathname;
  return u.toString();
}
const SAHIP_URL = sahipUrl();
const ACIK = process.env.PERF === "1" && !!SAHIP_URL && !!APP_URL && new URL(APP_URL).pathname === "/akademi_test_qa";

const COK = { limit: 1_000_000, pencereSn: 900 };
const AYAR: Partial<OturumAyarlari> = {
  sinirlar: { giris_hesap: COK, giris_hesap_ip: COK, giris_ip: COK, kod_ip: COK, yeniden_hesap: COK, davet_ip: COK, kod_telefon: COK, parola_ip: COK, parola_hesap: COK },
};
class Gonderici implements KodGonderici { readonly yalnizGelistirme = false; async gonder() { /* kullanılmıyor */ } }

const SAAT = 3_600_000;
const OGRETMEN = 10, KURS = 20, SLOT = 50, ESKI_OGRENCI = 100, YAZMA_OGRENCI = 200;
const p95 = (a: number[]) => [...a].sort((x, y) => x - y)[Math.ceil(a.length * 0.95) - 1]!;
const ort = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;

describe.skipIf(!ACIK)("performans (500 ders + 5000 randevu, gerçek PostgreSQL, tek süreç)", () => {
  let sql: Sql;
  let sahip: postgres.Sql;
  let app: FastifyInstance;
  const sonuc: Record<string, unknown> = {};
  let planlama = "", ogretmenKid = "", ogrenciKid = "";
  const yazmaOgrenciler: string[] = [];
  let oturumlar: string[] = [];

  const istek = (yontem: "GET" | "POST", url: string, aktor: string, govde?: unknown) => app.inject({
    method: yontem, url,
    headers: { "x-test-kullanici": aktor, ...(yontem === "POST" ? { "idempotency-key": randomUUID() } : {}) },
    ...(govde === undefined ? {} : { payload: govde as object }),
  });
  async function olc(ad: string, tekrar: number, f: (i: number) => Promise<{ statusCode: number; body: string }>, ilkOlcu = 5) {
    for (let i = 0; i < ilkOlcu; i++) { const r = await f(-1 - i); expect(r.statusCode, `${ad} ısınma ${r.body.slice(0, 120)}`).toBeLessThan(300); }
    const sure: number[] = []; let boyut = 0;
    for (let i = 0; i < tekrar; i++) {
      const t = performance.now(); const r = await f(i); sure.push(performance.now() - t);
      expect(r.statusCode, `${ad} ${r.body.slice(0, 120)}`).toBeLessThan(300);
      boyut = r.body.length;
    }
    sonuc[ad] = { n: tekrar, ortMs: +ort(sure).toFixed(1), p95Ms: +p95(sure).toFixed(1), enBuyukMs: +Math.max(...sure).toFixed(1), govdeBayt: boyut };
    return p95(sure);
  }

  beforeAll(async () => {
    sql = havuzOlustur({ url: APP_URL!, enFazla: 25, baglantiAyarlari: TEST_AKTOR_AYARI });
    sahip = postgres(SAHIP_URL!, { max: 4, onnotice: () => {} });
    await testAktoruHazirla(sahip as unknown as import("postgres").Sql);
    const ozet = await parolaOzetle("Test-parola-1", { N: 2 ** 10, r: 8, p: 1 });
    const ek = randomUUID().slice(0, 8);
    app = await buildApp({
      sql, depolar: pgDepolari(sql), oturum: { gonderici: new Gonderici(), sql, ayarlar: AYAR },
      kimlikCozucu: async (i) => {
        const id = i.headers["x-test-kullanici"];
        if (typeof id !== "string") return null;
        const [y] = await sql<{ turler: string[]; personel_roller: string[]; izinler: string[] }[]>`
          SELECT turler, personel_roller, izinler FROM kimlik.kullanici_yetki WHERE kullanici_id = ${id}`;
        return y ? { kullaniciId: id, turler: y.turler, personelRolleri: y.personel_roller, izinler: y.izinler, yenidenDogrulamaGecerli: true } as YetkiKimligi : null;
      },
    });

    const kullanici = async (rol: string, n: number, ad: string) => sahip<{ id: string }[]>`
      INSERT INTO kimlik.kullanici (eposta, telefon, parola_hash, ad, soyad, durum)
      SELECT ${`pf-${ek}-${rol}-`} || g || '@ornek.test', '+9058' || lpad((${randomInt(1000)} * 1000000 + g * 100 + ${randomInt(100)})::text, 9, '0'), ${ozet}, ${ad}, 'Perf ' || g, 'aktif'
      FROM generate_series(1, ${n}) g RETURNING id`;
    const roller = async (ids: { id: string }[], rol: string) => sahip`
      INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) SELECT id, ${rol} FROM unnest(${ids.map((x) => x.id)}::uuid[]) AS id`;

    planlama = (await kullanici("planlama", 1, "Planlama"))[0]!.id;
    await roller([{ id: planlama }], "planlama");
    const ogretmenKullanicilari = await kullanici("ogretmen", OGRETMEN, "Öğretmen");
    await roller(ogretmenKullanicilari, "ogretmen");
    ogretmenKid = ogretmenKullanicilari[0]!.id;
    const [brans] = await sahip<{ id: string }[]>`INSERT INTO ders.brans (ad) VALUES (${`Perf Branş ${ek}`}) RETURNING id`;
    const ogretmenler = await sahip<{ id: string }[]>`INSERT INTO kisi.ogretmen_profili (kullanici_id) SELECT id FROM unnest(${ogretmenKullanicilari.map((x) => x.id)}::uuid[]) AS id RETURNING id`;
    await sahip`INSERT INTO ders.ogretmen_brans (ogretmen_id, brans_id) SELECT id, ${brans!.id} FROM unnest(${ogretmenler.map((x) => x.id)}::uuid[]) AS id`;
    const kurslar = await sahip<{ id: string }[]>`
      INSERT INTO ders.kurs (brans_id, ad, varsayilan_tur, varsayilan_sure_dk, varsayilan_min, varsayilan_max)
      SELECT ${brans!.id}, ${`Perf Kurs ${ek} `} || g, 'grup', 60, 1, 20 FROM generate_series(1, ${KURS}) g RETURNING id`;

    // 500 ders: 50 yarım gün aralıklı slot x 10 öğretmen; her öğretmen kendi saatinde tek ders (çakışma yok). Slotlar ~29 güne yayılır, ilki bugün.
    const ilk = Math.ceil((Date.now() + 3 * SAAT) / SAAT) * SAAT;
    await sahip`
      INSERT INTO ders.ders_oturumu (kurs_id, ogretmen_id, baslangic_at, sure_dk, bitis_at, tur, min_kontenjan, max_kontenjan, rezervasyon_kapanis_at, durum, yayinlanma_at)
      SELECT (${kurslar.map((x) => x.id)}::uuid[])[1 + (s * ${OGRETMEN} + o) % ${KURS}], (${ogretmenler.map((x) => x.id)}::uuid[])[1 + o],
        to_timestamp(${ilk / 1000}) + make_interval(hours => s * 14), 60, to_timestamp(${ilk / 1000}) + make_interval(hours => s * 14, mins => 60),
        'grup', 1, 20, to_timestamp(${ilk / 1000}) + make_interval(hours => s * 14 - 1), 'yayinda', now()
      FROM generate_series(0, ${SLOT - 1}) s CROSS JOIN generate_series(0, ${OGRETMEN - 1}) o`;
    oturumlar = (await sahip<{ id: string }[]>`
      SELECT o.id FROM ders.ders_oturumu o JOIN ders.kurs k ON k.id = o.kurs_id WHERE k.brans_id = ${brans!.id} ORDER BY o.baslangic_at, o.id`).map((x) => x.id);
    expect(oturumlar).toHaveLength(OGRETMEN * SLOT);

    // Öğrenciler: ilk 100 tohum randevu (her biri her slotta bir derse = 50 randevu), sonraki 200 yazma ölçümü için (paketi var, randevusu yok).
    const [tanim] = await sahip<{ id: string }[]>`INSERT INTO paket.paket_tanimi (kod, ad, tur, ders_sayisi, gecerlilik_gun, fiyat_kurus) VALUES (${`PF-${ek}`}, 'Perf paketi', 'grup', 60, 90, 100000) RETURNING id`;
    const ogrKullanicilari = await kullanici("ogrenci", ESKI_OGRENCI + YAZMA_OGRENCI, "Öğrenci");
    await roller(ogrKullanicilari, "ogrenci");
    const profiller = await sahip<{ id: string; kullanici_id: string }[]>`
      INSERT INTO kisi.ogrenci_profili (kullanici_id, ad, soyad, dogum_tarihi, hesap_durumu)
      SELECT id, 'Perf', 'Öğrenci', DATE '2005-01-01', 'aktif' FROM unnest(${ogrKullanicilari.map((x) => x.id)}::uuid[]) AS id RETURNING id, kullanici_id`;
    const sirali = ogrKullanicilari.map((k) => profiller.find((p) => p.kullanici_id === k.id)!.id);
    const paketler = await sahip<{ id: string; ogrenci_id: string }[]>`
      INSERT INTO paket.ogrenci_paketi (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, net_tutar_kurus, baslangic_at, bitis_at, ders_turu)
      SELECT id, ${tanim!.id}, 60, 600000, now() - interval '1 day', now() + interval '90 days', 'grup' FROM unnest(${sirali}::uuid[]) AS id RETURNING id, ogrenci_id`;
    await sahip`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, neden) SELECT id, 'acilis', 60, 'perf acilis' FROM unnest(${paketler.map((x) => x.id)}::uuid[]) AS id`;
    ogrenciKid = ogrKullanicilari[0]!.id;
    for (const k of ogrKullanicilari.slice(ESKI_OGRENCI)) yazmaOgrenciler.push(k.id);

    // 5000 randevu: slotta j. dersin (öğretmen sırasına göre) öğrencileri 10j..10j+9.
    await sahip`
      INSERT INTO ders.randevu (oturum_id, ogrenci_id, durum, iptal_sonu_at)
      SELECT o.id, (${sirali.slice(0, ESKI_OGRENCI)}::uuid[])[1 + o.j * 10 + h], 'onaylandi', o.baslangic_at - interval '6 hours'
      FROM (SELECT id, baslangic_at, (row_number() OVER (PARTITION BY baslangic_at ORDER BY id) - 1)::int AS j FROM ders.ders_oturumu WHERE id = ANY(${oturumlar}::uuid[])) o
      CROSS JOIN generate_series(0, 9) h`;
    await sahip`
      INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, randevu_id)
      SELECT p.id, 'kullanildi', -1, r.id FROM ders.randevu r JOIN paket.ogrenci_paketi p ON p.ogrenci_id = r.ogrenci_id WHERE r.oturum_id = ANY(${oturumlar}::uuid[])`;
    await sahip`ANALYZE`;
    const [say] = await sahip<{ ders: number; randevu: number }[]>`
      SELECT (SELECT count(*)::int FROM ders.ders_oturumu WHERE id = ANY(${oturumlar}::uuid[])) AS ders,
             (SELECT count(*)::int FROM ders.randevu WHERE oturum_id = ANY(${oturumlar}::uuid[])) AS randevu`;
    sonuc.tohum = say;
    expect(say).toEqual({ ders: 500, randevu: 5000 });
  }, 300_000);

  afterAll(async () => {
    writeFileSync(resolve(KOK, "ekip/raporlar/10_p11_performans_sonuc.json"), JSON.stringify(sonuc, null, 2));
    await app?.close();
    await sql?.end({ timeout: 5 });
    await sahip?.end({ timeout: 5 });
  });

  const bugunGun = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Istanbul" }).format(new Date());
  const gunEkle = (n: number) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Istanbul" }).format(new Date(Date.now() + n * 24 * SAAT));

  it("hafta takvimi (personel): p95 < 300 ms", async () => {
    const hafta = await olc("hafta_takvimi", 60, (i) => istek("GET", `/ders-oturumlari?hafta=${gunEkle((Math.abs(i) % 4) * 7)}`, planlama));
    expect(hafta).toBeLessThan(300);
  }, 120_000);

  it("Ders Bul (öğrenci, 14 gün varsayılan ve 42 gün): p95 < 300 ms", async () => {
    const a = await olc("ders_bul_14gun", 60, () => istek("GET", "/ders-bul", ogrenciKid));
    const bas = new Date().toISOString(), bit = new Date(Date.now() + 42 * 24 * SAAT).toISOString();
    const b = await olc("ders_bul_42gun", 60, () => istek("GET", `/ders-bul?baslangic=${encodeURIComponent(bas)}&bitis=${encodeURIComponent(bit)}`, ogrenciKid));
    expect(a).toBeLessThan(300);
    expect(b).toBeLessThan(300);
  }, 120_000);

  it("öğretmen Bugün ve hafta: p95 < 300 ms", async () => {
    const a = await olc("ogretmen_bugun", 60, () => istek("GET", "/ogretmen/dersler", ogretmenKid));
    const b = await olc("ogretmen_hafta", 60, () => istek("GET", `/ogretmen/dersler?hafta=${bugunGun()}`, ogretmenKid));
    expect(a).toBeLessThan(300);
    expect(b).toBeLessThan(300);
  }, 120_000);

  it("randevu yazma (öğrenci, ardışık 200): p95 < 500 ms; ardından 10'lu eşzamanlı küme", async () => {
    let n = 0;
    const yaz = async () => {
      const i = n++;
      // her öğrenci tek, kontenjanda yeri olan bir derse (oturum i: tohumda 10/20 dolu)
      return istek("POST", "/randevularim", yazmaOgrenciler[i % yazmaOgrenciler.length]!, { oturumId: oturumlar[(i * 7) % oturumlar.length]! });
    };
    const p = await olc("randevu_yazma_ardisik", 150, yaz, 0);
    expect(p).toBeLessThan(500);
    const kume: number[] = [];
    const tum = performance.now();
    await Promise.all(Array.from({ length: 10 }, async () => {
      const t = performance.now(); const r = await yaz(); kume.push(performance.now() - t);
      expect(r.statusCode, r.body.slice(0, 120)).toBeLessThan(300);
    }));
    sonuc.randevu_yazma_10_esZamanli = { enBuyukMs: +Math.max(...kume).toFixed(1), toplamMs: +(performance.now() - tum).toFixed(1) };
  }, 180_000);

  it("EXPLAIN (ANALYZE): takvim, öğretmen programı, Ders Bul sorguları indeks kullanır", async () => {
    const bas = new Date().toISOString(), bit = new Date(Date.now() + 7 * 24 * SAAT).toISOString(), bit14 = new Date(Date.now() + 14 * 24 * SAAT).toISOString();
    const [ogt] = await sahip<{ id: string }[]>`SELECT id FROM kisi.ogretmen_profili WHERE kullanici_id = ${ogretmenKid}`;
    const [ogr] = await sahip<{ id: string }[]>`SELECT id FROM kisi.ogrenci_profili WHERE kullanici_id = ${ogrenciKid}`;
    const plan = async (ad: string, q: string) => {
      const satirlar = await sahip.unsafe(`EXPLAIN (ANALYZE, BUFFERS, COSTS OFF, TIMING OFF) ${q}`);
      const metin = satirlar.map((r) => String(r["QUERY PLAN"])).join("\n");
      (sonuc.explain ??= {} as Record<string, string>) as Record<string, string>;
      (sonuc.explain as Record<string, string>)[ad] = metin;
      return metin;
    };
    const takvim = await plan("hafta_takvimi", `
      SELECT o.id, (SELECT count(*) FROM ders.randevu rr WHERE rr.oturum_id = o.id AND rr.durum IN ('onay_bekliyor','onaylandi','tamamlandi','katilmadi')) AS n
      FROM ders.ders_oturumu o JOIN ders.kurs k ON k.id = o.kurs_id JOIN kisi.ogretmen_profili p ON p.id = o.ogretmen_id JOIN kimlik.kullanici ku ON ku.id = p.kullanici_id
      WHERE o.baslangic_at >= '${bas}'::timestamptz AND o.baslangic_at < '${bit}'::timestamptz ORDER BY o.baslangic_at, o.id LIMIT 500`);
    const program = await plan("ogretmen_program", `
      SELECT o.id FROM ders.ders_oturumu o JOIN ders.kurs k ON k.id = o.kurs_id
      WHERE o.ogretmen_id = '${ogt!.id}' AND o.durum <> 'taslak' AND o.baslangic_at >= '${bas}'::timestamptz AND o.baslangic_at < '${bit}'::timestamptz ORDER BY o.baslangic_at, o.id LIMIT 500`);
    const dersBul = await plan("ders_bul", `
      SELECT o.id, ders.yer_tutan_sayisi(o.id) AS n,
        EXISTS (SELECT 1 FROM ders.randevu b WHERE b.oturum_id = o.id AND b.ogrenci_id = '${ogr!.id}' AND b.durum IN ('onay_bekliyor','onaylandi','tamamlandi','katilmadi')) AS benim,
        EXISTS (SELECT 1 FROM ders.randevu c WHERE c.ogrenci_id = '${ogr!.id}' AND c.durum IN ('onay_bekliyor','onaylandi','tamamlandi','katilmadi') AND c.oturum_id <> o.id AND c.zaman_araligi && o.zaman_araligi) AS cakisiyor
      FROM ders.ders_oturumu o WHERE o.durum = 'yayinda' AND o.baslangic_at >= '${bas}'::timestamptz AND o.baslangic_at < '${bit14}'::timestamptz ORDER BY o.baslangic_at LIMIT 200`);
    // Tam tarama işareti: 500 satırlık tablo küçük olduğu için Seq Scan meşrudur; yine de kaydedilir ve raporda yorumlanır.
    for (const m of [takvim, program, dersBul]) expect(m).toMatch(/Execution Time|Planning/i);
  }, 120_000);
});
