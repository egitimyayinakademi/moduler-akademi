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

// QA P5/P7 (rapor ekip/raporlar/12_qa_faz1_p5_p7.md): karışık eşzamanlı iptal yolları, Idempotency-Key aktör sınırı, hata yanıtı sızıntısı, Ders Bul performansı.
// Gerçek PostgreSQL (akademi_test, uygulama rolü). Kurulum randevu-pg.test.ts ile aynı kalıp.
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
if (!SAHIP_URL) console.warn("[randevu-qa-pg.test] DATABASE_TEST_URL/DATABASE_MIGRATE_URL yok: gerçek PostgreSQL testleri ATLANDI.");

const PAROLA = "Test-parola-1";
const COK = { limit: 1_000_000, pencereSn: 900 };
const AYAR: Partial<OturumAyarlari> = {
  sinirlar: { giris_hesap: COK, giris_hesap_ip: COK, giris_ip: COK, kod_ip: COK, yeniden_hesap: COK, davet_ip: COK, kod_telefon: COK, parola_ip: COK, parola_hesap: COK },
};
const yeniTelefon = () => `+905${String(randomInt(1e9)).padStart(9, "0")}`;
const yeniEposta = () => `q.${randomUUID().slice(0, 12)}@ornek.test`;
const benzersiz = (on: string) => `${on} ${randomUUID().slice(0, 8)}`;
const SAAT = 3_600_000;
const sonra = (saat: number) => new Date(Date.now() + saat * SAAT).toISOString();

class Gonderici implements KodGonderici {
  readonly yalnizGelistirme = false;
  async gonder() { /* kod kullanılmıyor */ }
}

describe.skipIf(!SAHIP_URL)("QA P5/P7: eşzamanlı iptal yolları, idempotency, sızıntı, performans (gerçek PostgreSQL)", () => {
  let sql: Sql;
  let sahip: postgres.Sql;
  let d: Depolar;
  let app: FastifyInstance;
  let ozet = "";
  let tanimG = "";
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
  const istek = (yontem: "GET" | "POST", url: string, aktor: string, govde?: unknown, anahtar?: string) =>
    app.inject({
      method: yontem, url,
      headers: { "x-test-kullanici": aktor, ...(yontem === "POST" ? { "idempotency-key": anahtar ?? randomUUID() } : {}) },
      ...(govde === undefined ? {} : { payload: govde as object }),
    });

  async function hazirla() {
    const brans = (await istek("POST", "/branslar", r.planlama!, { ad: benzersiz("Branş") })).json().brans as { id: string };
    const og = await istek("POST", "/ogretmenler", r.planlama!, {
      adSoyad: "Fatma Nur Demir", eposta: yeniEposta(), telefon: yeniTelefon(), branslar: [brans.id], sabitLink: "https://zoom.us/j/1234567890", gerekce: "Test",
    });
    expect(og.statusCode, og.body).toBe(201);
    const ogretmen = og.json().ogretmen as { id: string };
    const k = await istek("POST", "/kurslar", r.planlama!, { bransId: brans.id, ad: benzersiz("Kurs"), varsayilanTur: "grup", varsayilanSureDk: 60, varsayilanMin: 1, varsayilanMax: 8 });
    expect(k.statusCode, k.body).toBe(201);
    return { brans, ogretmen, kurs: k.json().kurs as { id: string } };
  }
  type H = Awaited<ReturnType<typeof hazirla>>;
  const ders = async (h: H, ek: Record<string, unknown> = {}) => {
    const c = await istek("POST", "/ders-oturumlari", r.planlama!, { kursId: h.kurs.id, ogretmenId: h.ogretmen.id, baslangicAt: sonra(100), durum: "yayinda", ...ek });
    expect(c.statusCode, c.body).toBe(201);
    return c.json().oturum as { id: string };
  };
  async function ogrenci() {
    const kid = await kullanici("ogrenci");
    const [p] = await sahip<{ id: string }[]>`
      INSERT INTO kisi.ogrenci_profili (kullanici_id, ad, soyad, dogum_tarihi, hesap_durumu) VALUES (${kid}, ${"Öğr" + randomUUID().slice(0, 6)}, 'Deneme', '2005-01-01'::date, 'aktif') RETURNING id`;
    return { kid, id: p!.id };
  }
  async function paket(ogrenciId: string, hak = 3) {
    const [p] = await sahip<{ id: string }[]>`
      INSERT INTO paket.ogrenci_paketi (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, net_tutar_kurus, baslangic_at, bitis_at)
      VALUES (${ogrenciId}, ${tanimG}, ${hak}, ${hak * 10000}, now() - interval '1 day', now() + interval '30 days') RETURNING id`;
    await sahip`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, odeme_id) VALUES (${p!.id}, 'verildi', ${hak}, ${randomUUID()})`;
    return p!.id;
  }
  /** Öğrencinin tüm paketlerindeki toplam bakiye (özgün + telafi). */
  const toplamBakiye = async (ogrenciId: string) =>
    (await sahip<{ b: number }[]>`SELECT COALESCE(sum(b.bakiye), 0)::int AS b FROM paket.ogrenci_paketi p JOIN paket.hak_bakiye b ON b.ogrenci_paketi_id = p.id WHERE p.ogrenci_id = ${ogrenciId}`)[0]!.b;

  beforeAll(async () => {
    sql = havuzOlustur({ url: URL_!, enFazla: 25, baglantiAyarlari: TEST_AKTOR_AYARI });
    sahip = postgres(SAHIP_URL!, { max: 4, onnotice: () => {} });
    await testAktoruHazirla(sahip as unknown as import("postgres").Sql);
    d = pgDepolari(sql);
    ozet = await parolaOzetle(PAROLA, { N: 2 ** 10, r: 8, p: 1 });
    const [t] = await sahip<{ id: string }[]>`
      INSERT INTO paket.paket_tanimi (kod, ad, tur, ders_sayisi, gecerlilik_gun, fiyat_kurus) VALUES (${`QA-${randomUUID().slice(0, 8)}`}, 'QA grup', 'grup', 10, 90, 100000) RETURNING id`;
    tanimG = t!.id;
    app = await buildApp({
      sql, depolar: d, oturum: { gonderici: new Gonderici(), sql, ayarlar: AYAR },
      kimlikCozucu: (i) => {
        const id = i.headers["x-test-kullanici"];
        return typeof id === "string" ? cozucu(id) : null;
      },
    });
    for (const rol of ["super_yonetici", "yonetici", "planlama", "destek"]) r[rol] = await kullanici(rol);
  }, 60_000);
  afterAll(async () => {
    await app?.close();
    await sql?.end({ timeout: 5 });
    await sahip?.end({ timeout: 5 });
  });

  it("karışık eşzamanlı iptal: öğrenci + Destek + istisna + ders iptali, 4'er paralel, aynı randevu -> tam bir geri dönüş (iade XOR telafi), toplam bakiye değişmez, 5xx yok", async () => {
    for (let tur = 0; tur < 3; tur++) {
      const h = await hazirla();
      const o = await ders(h);
      const og = await ogrenci();
      await paket(og.id, 3);
      const al = await istek("POST", "/randevularim", og.kid, { oturumId: o.id });
      expect(al.statusCode, al.body).toBe(201);
      const rid = al.json().randevu.id as string;
      expect(await toplamBakiye(og.id)).toBe(2);
      const isler: Promise<{ statusCode: number; body: string }>[] = [];
      for (let i = 0; i < 4; i++) {
        isler.push(istek("POST", `/randevularim/${rid}/iptal`, og.kid, {}));
        isler.push(istek("POST", `/randevular/${rid}/iptal`, r.destek!, {}));
        isler.push(istek("POST", `/randevular/${rid}/istisna`, r.yonetici!, { gerekce: "QA istisna" }));
        isler.push(istek("POST", `/ders-oturumlari/${o.id}/iptal`, r.planlama!, { gerekce: "QA ders iptali" }));
      }
      const yanitlar = await Promise.all(isler);
      expect(yanitlar.filter((x) => x.statusCode >= 500).map((x) => x.body), "5xx").toEqual([]);
      const satirlar = await sahip<{ tur: string; adet: number; harcama_no: number }[]>`SELECT tur, adet, harcama_no FROM paket.hak_defteri WHERE randevu_id = ${rid} ORDER BY olusma_at, id`;
      const pozitif = satirlar.filter((x) => x.adet > 0);
      expect(pozitif, JSON.stringify(satirlar)).toHaveLength(1);
      expect(["iade", "telafi"]).toContain(pozitif[0]!.tur);
      expect(satirlar.reduce((a, x) => a + x.adet, 0)).toBe(0);
      expect(await toplamBakiye(og.id)).toBe(3);
      const [rv] = await sahip<{ durum: string }[]>`SELECT durum FROM ders.randevu WHERE id = ${rid}`;
      expect(rv!.durum).toBe(pozitif[0]!.tur === "iade" ? "iptal" : "telafi_bekliyor");
      const olaylar = await sahip<{ n: number }[]>`SELECT count(*)::int AS n FROM ders.iptal_olayi WHERE randevu_id = ${rid}`;
      expect(olaylar[0]!.n).toBe(1);
    }
  }, 60_000);

  it("Idempotency-Key aktör sınırı: B, A'nın anahtarını kullanırsa A'nın randevusunu/yanıtını almaz", async () => {
    const h = await hazirla();
    const o = await ders(h);
    const a = await ogrenci(); const b = await ogrenci();
    await paket(a.id); await paket(b.id);
    const anahtar = randomUUID();
    const ra = await istek("POST", "/randevularim", a.kid, { oturumId: o.id }, anahtar);
    expect(ra.statusCode, ra.body).toBe(201);
    const rb = await istek("POST", "/randevularim", b.kid, { oturumId: o.id }, anahtar);
    expect(rb.body).not.toContain(ra.json().randevu.id);
    expect(rb.headers["idempotency-replayed"]).not.toBe("true");
    const [{ n } = { n: -1 }] = await sahip<{ n: number }[]>`SELECT count(*)::int AS n FROM ders.randevu WHERE ogrenci_id = ${a.id} AND oturum_id = ${o.id}`;
    expect(n).toBe(1);
    // başka rota/gövde ile aynı anahtar çakışması başka kullanıcının işini tekrarlamaz
    const c = await istek("POST", `/randevularim/${ra.json().randevu.id}/iptal`, b.kid, {}, anahtar);
    expect(c.statusCode).not.toBe(200);
    expect(c.body).not.toContain(ra.json().randevu.id);
  });

  it("hata yanıtları kısıt/tablo adı, DETAIL, başka öğrenci kimliği ya da bağlantı sızdırmaz (kontenjan, çakışma, zaten randevu, hak yok, kapalı ders)", async () => {
    const h = await hazirla();
    const dar = await ders(h, { baslangicAt: sonra(200), min: 1, max: 1 });
    const o2 = await ders(h, { baslangicAt: sonra(300) });
    const a = await ogrenci(); const b = await ogrenci(); const hicHak = await ogrenci();
    await paket(a.id); await paket(b.id);
    const bodies: string[] = [];
    bodies.push((await istek("POST", "/randevularim", a.kid, { oturumId: dar.id })).body);
    bodies.push((await istek("POST", "/randevularim", a.kid, { oturumId: dar.id })).body); // zaten
    bodies.push((await istek("POST", "/randevularim", b.kid, { oturumId: dar.id })).body); // kontenjan
    bodies.push((await istek("POST", "/randevularim", hicHak.kid, { oturumId: o2.id })).body); // hak yok
    bodies.push((await istek("POST", "/randevularim", a.kid, { oturumId: randomUUID() })).body); // olmayan
    bodies.push((await istek("POST", "/randevular", r.destek!, { oturumId: dar.id, ogrenciId: a.id })).body);
    bodies.push((await istek("POST", "/randevularim/not-a-uuid/iptal", a.kid, {})).body);
    for (const x of bodies) {
      expect(x).not.toMatch(/hak_defteri_|randevu_ogrenci|randevu_kontenjan|_uq\b|_fk\b|DETAIL|Key \(|zoom\.us|ders\.randevu|paket\.|constraint/i);
      expect(x).not.toContain(a.id);
      expect(x).not.toContain(b.id);
    }
  });

  it("performans: 300 yayında ders, Ders Bul 42 gün penceresi ve randevu yazma (geçici eşik: p95 < 300 ms / < 500 ms, tek süreç)", async () => {
    const h = await hazirla();
    try {
    await sahip`
      INSERT INTO ders.ders_oturumu (kurs_id, ogretmen_id, baslangic_at, sure_dk, bitis_at, tur, min_kontenjan, max_kontenjan, rezervasyon_kapanis_at, durum, yayinlanma_at, link_modu)
      SELECT ${h.kurs.id}, ${h.ogretmen.id}, now() + interval '30 hours' + g * interval '3 hours', 60, now() + interval '31 hours' + g * interval '3 hours', 'grup', 1, 8,
             now() + interval '29 hours' + g * interval '3 hours', 'yayinda', now(), 'ogretmen_sabit'
      FROM generate_series(0, 299) g`;
    const og = await ogrenci();
    await paket(og.id, 10);
    const ms: number[] = [];
    let kesildi = false;
    for (let i = 0; i < 20; i++) {
      const t0 = performance.now();
      const c = await istek("GET", `/ders-bul?baslangic=${encodeURIComponent(new Date().toISOString())}&bitis=${encodeURIComponent(sonra(41 * 24))}`, og.kid);
      ms.push(performance.now() - t0);
      expect(c.statusCode, c.body).toBe(200);
      kesildi = c.json().kesildi;
    }
    ms.sort((x, y) => x - y);
    const p95 = ms[Math.floor(ms.length * 0.95) - 1]!;
    console.info(`[QA perf] Ders Bul 300 ders: p50=${ms[10]!.toFixed(0)} ms, p95=${p95.toFixed(0)} ms, kesildi=${kesildi}`);
    expect(p95).toBeLessThan(300);

    const hedefler = await sahip<{ id: string }[]>`SELECT id FROM ders.ders_oturumu WHERE kurs_id = ${h.kurs.id} AND durum = 'yayinda' ORDER BY baslangic_at LIMIT 10`;
    const yaz: number[] = [];
    for (const x of hedefler) {
      const t0 = performance.now();
      const c = await istek("POST", "/randevularim", og.kid, { oturumId: x.id });
      yaz.push(performance.now() - t0);
      expect(c.statusCode, c.body).toBe(201);
    }
    yaz.sort((x, y) => x - y);
    console.info(`[QA perf] randevu yazma: max=${yaz[yaz.length - 1]!.toFixed(0)} ms, p50=${yaz[5]!.toFixed(0)} ms`);
    expect(yaz[yaz.length - 1]!).toBeLessThan(500);
    } finally {
      // Paylaşılan akademi_test'te diğer testlerin Ders Bul penceresini (200 satır) doldurmasın: bu dersleri iptal duruma çek.
      await sahip`UPDATE ders.ders_oturumu SET durum = 'iptal', iptal_kaynak = 'yonetim', iptal_gerekce = 'QA perf temizligi' WHERE kurs_id = ${h.kurs.id} AND durum = 'yayinda'`;
    }
  }, 120_000);
});
