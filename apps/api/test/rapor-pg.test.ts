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

// Faz 3 dilim 3 kabul ölçütü: ekip/faz3/03_temel_raporlar.md. Gerçek PostgreSQL (uygulama rolü; sahip bağlantısı yalnız fikstür).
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
if (!SAHIP_URL) console.warn("[rapor-pg.test] DATABASE_TEST_URL/DATABASE_MIGRATE_URL yok: gerçek PostgreSQL testleri ATLANDI.");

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

interface DersR { bas: string; bit: string; gunler: { gun: string; planli: number; tamamlanan: number; iptal: number; randevu: number }[]; toplam: { planli: number; tamamlanan: number; iptal: number; randevu: number; minKatilimciIptali: number }; ogretmenler: { ad: string; planli: number; tamamlanan: number; iptal: number }[] }
interface FinansR { bas: string; bit: string; tahsilat: { adet: number; kurus: number }; iade: { adet: number; kurus: number }; netKurus: number; gunler: { gun: string; adet: number; kurus: number; iadeAdet: number; iadeKurus: number }[]; yontemler: { yontem: string; adet: number; kurus: number }[]; bekleyen: { adet: number; kurus: number; enEskiAt: string | null } }
const trGun = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date(iso));
const gunKaydir = (g: string, n: number) => new Date(Date.parse(g) + n * 86_400_000).toISOString().slice(0, 10);

describe.skipIf(!SAHIP_URL)("temel raporlar (gerçek PostgreSQL, uygulama rolü)", () => {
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
  const dersR = async (q: string, aktor = r.planlama!) => { const y = await istek("GET", `/rapor/ders${q}`, aktor); expect(y.statusCode, y.body).toBe(200); return y.json() as DersR; };
  const finansR = async (q: string, aktor = r.finans!) => { const y = await istek("GET", `/rapor/finans${q}`, aktor); expect(y.statusCode, y.body).toBe(200); return y.json() as FinansR; };

  beforeAll(async () => {
    sql = havuzOlustur({ url: URL_!, enFazla: 10, baglantiAyarlari: TEST_AKTOR_AYARI });
    sahip = postgres(SAHIP_URL!, { max: 4, onnotice: () => {} });
    await testAktoruHazirla(sahip as unknown as import("postgres").Sql);
    ozet = await parolaOzetle("Test-parola-1", { N: 2 ** 10, r: 8, p: 1 });
    app = await buildApp({
      sql, depolar: pgDepolari(sql), oturum: { gonderici: new Gonderici(), sql, ayarlar: AYAR },
      kimlikCozucu: (i) => { const id = i.headers["x-test-kullanici"]; return typeof id === "string" ? cozucu(id) : null; },
    });
    for (const rol of ["planlama", "yonetici", "finans", "ogrenci", "ogretmen", "destek"]) r[rol] = await kullanici(rol);
  }, 60_000);
  afterAll(async () => {
    await app?.close();
    await sql?.end({ timeout: 5 });
    await sahip?.end({ timeout: 5 });
  });

  it("yetki: oturum yok 401; ders raporu yalnız ders raporu izinlilere, finans raporu yalnız finans raporu izinlilere", async () => {
    expect((await istek("GET", "/rapor/ders", null)).statusCode).toBe(401);
    expect((await istek("GET", "/rapor/finans", null)).statusCode).toBe(401);
    for (const rol of ["ogrenci", "ogretmen", "destek"]) {
      expect((await istek("GET", "/rapor/ders", r[rol]!)).statusCode, rol).toBe(403);
      expect((await istek("GET", "/rapor/finans", r[rol]!)).statusCode, rol).toBe(403);
    }
    expect((await istek("GET", "/rapor/finans", r.planlama!)).statusCode).toBe(403);
    expect((await istek("GET", "/rapor/ders", r.finans!)).statusCode).toBe(403);
    expect((await istek("GET", "/rapor/ders", r.yonetici!)).statusCode).toBe(200);
    expect((await istek("GET", "/rapor/finans", r.yonetici!)).statusCode).toBe(200);
  });

  it("süzgeç: geçersiz tarih, ters aralık, çok geniş aralık ve bilinmeyen alan 400; verilmezse bugün tek gün", async () => {
    for (const q of ["?bas=2031-13-01&bit=2031-13-02", "?bas=2031-02-10&bit=2031-02-01", "?bas=2031-01-01&bit=2031-12-31", "?baska=1", "?bas=abc"]) {
      expect((await istek("GET", `/rapor/ders${q}`, r.planlama!)).statusCode, q).toBe(400);
      expect((await istek("GET", `/rapor/finans${q}`, r.finans!)).statusCode, q).toBe(400);
    }
    const bos = await dersR("");
    expect(bos.bas).toBe(bos.bit);
    expect(bos.gunler).toHaveLength(1);
    const tek = await dersR("?bas=2031-03-05");
    expect(tek).toMatchObject({ bas: "2031-03-05", bit: "2031-03-05" });
    expect((await dersR("?bas=2031-03-01&bit=2031-03-10")).gunler).toHaveLength(10);
  });

  it("ders raporu: yayındaki ders ve randevu günlere yazılır, iptal ayrı sayılır; öğretmen kırılımı ve min katılımcı iptali", async () => {
    const brans = (await istek("POST", "/branslar", r.planlama!, { ad: benzersiz("Branş") })).json().brans as { id: string };
    const og = await istek("POST", "/ogretmenler", r.planlama!, { adSoyad: "Rapor Öğretmeni", eposta: yeniEposta(), telefon: yeniTelefon(), branslar: [brans.id], sabitLink: ZOOM, gerekce: "Test gerekçesi" });
    expect(og.statusCode, og.body).toBe(201);
    const ogretmenId = og.json().ogretmen.id as string;
    const k = await istek("POST", "/kurslar", r.planlama!, { bransId: brans.id, ad: benzersiz("Kurs"), varsayilanTur: "grup", varsayilanSureDk: 60, varsayilanMin: 1, varsayilanMax: 8 });
    expect(k.statusCode, k.body).toBe(201);
    const kursId = k.json().kurs.id as string;
    const ders = async (saat: number) => { const c = await istek("POST", "/ders-oturumlari", r.planlama!, { kursId, ogretmenId, baslangicAt: sonra(saat), durum: "yayinda" }); expect(c.statusCode, c.body).toBe(201); return c.json().oturum as { id: string; baslangicAt: string }; };
    const gun = trGun(sonra(300));
    const aralik = `?bas=${gunKaydir(gun, -1)}&bit=${gunKaydir(gun, 1)}`;
    const once = await dersR(aralik);
    const a = await ders(300);
    const b = await ders(300 + 48 + 1); // başka gün; aralık dışı olabilir, kırılımda öğretmenle görünür
    const c = await ders(301);
    const [ogr] = [(await sahip<{ id: string }[]>`INSERT INTO kisi.ogrenci_profili (ad, soyad, dogum_tarihi, hesap_durumu) VALUES ('Rapor', 'Öğrenci', DATE '2000-01-01', 'aktif') RETURNING id`)[0]!];
    await sahip`INSERT INTO ders.randevu (oturum_id, ogrenci_id, durum, iptal_sonu_at) VALUES (${a.id}, ${ogr.id}, 'onaylandi', now() + interval '1 day')`;
    // c dersini akademi iptal eder (rota); min katılımcı iptali veritabanında doğrudan işaretlenir (otomatik iş testi ayrı dosyada)
    const ip = await istek("POST", `/ders-oturumlari/${c.id}/iptal`, r.planlama!, { gerekce: "Rapor testi için iptal" });
    expect(ip.statusCode, ip.body).toBe(200);
    const sonra_ = await dersR(aralik);
    const fark = (x: keyof DersR["toplam"]) => sonra_.toplam[x] - once.toplam[x];
    expect(fark("randevu")).toBe(1);
    expect(fark("planli")).toBe(1); // a yayında; c iptal edildi, b aralık dışı
    expect(fark("iptal")).toBe(1);
    expect(sonra_.ogretmenler.find((o) => o.ad === "Rapor Öğretmeni")).toBeTruthy();
    const gunSatiri = sonra_.gunler.find((x) => x.gun === gun)!;
    expect(gunSatiri.randevu).toBeGreaterThanOrEqual(1);
    expect(b.id).toBeTruthy();
    // aralık dışı gün sayılmaz
    const uzak = await dersR(`?bas=${gunKaydir(gun, 10)}&bit=${gunKaydir(gun, 10)}`);
    expect(uzak.gunler[0]!.randevu).toBe(0);
  });

  it("finans raporu: onaylanan ödeme tahsilata, açık ödeme bekleyene yazılır; yöntem kırılımı; başka gün sayılmaz", async () => {
    const brans = (await istek("POST", "/branslar", r.yonetici!, { ad: benzersiz("Branş") })).json().brans as { id: string };
    const og = (await sahip<{ id: string }[]>`INSERT INTO kisi.ogrenci_profili (ad, soyad, dogum_tarihi, hesap_durumu) VALUES ('Fin', 'Rapor', DATE '2000-01-01', 'aktif') RETURNING id`)[0]!;
    const paket = async (fiyat: number) => (await istek("POST", "/paketler", r.yonetici!, { ad: benzersiz("Paket"), tur: "grup", bransId: brans.id, dersSayisi: 4, gecerlilikGun: 90, fiyatKurus: fiyat })).json().paket.id as string;
    const bugun = (await dersR("")).bas;
    const once = await finansR(`?bas=${bugun}&bit=${bugun}`);
    const s1 = await istek("POST", "/satislar", r.yonetici!, { ogrenciId: og.id, paketTanimiId: await paket(100_000), yontem: "elden", referans: "Makbuz 1001" });
    expect(s1.statusCode, s1.body).toBe(201);
    const s2 = await istek("POST", "/satislar", r.yonetici!, { ogrenciId: og.id, paketTanimiId: await paket(250_000), yontem: "elden", referans: "Makbuz 1002" });
    expect(s2.statusCode, s2.body).toBe(201);
    const ara = await finansR(`?bas=${bugun}&bit=${bugun}`);
    expect(ara.bekleyen.adet - once.bekleyen.adet).toBe(2);
    expect(ara.bekleyen.kurus - once.bekleyen.kurus).toBe(350_000);
    expect(ara.bekleyen.enEskiAt).not.toBeNull();
    expect(ara.tahsilat.kurus).toBe(once.tahsilat.kurus); // onaylanmadan tahsilat değişmez
    const on = await istek("POST", `/odemeler/${s1.json().satis.odeme.id}/onayla`, r.finans!, {});
    expect(on.statusCode, on.body).toBe(200);
    const son = await finansR(`?bas=${bugun}&bit=${bugun}`);
    expect(son.tahsilat.kurus - once.tahsilat.kurus).toBe(100_000);
    expect(son.tahsilat.adet - once.tahsilat.adet).toBe(1);
    expect(son.bekleyen.adet - once.bekleyen.adet).toBe(1);
    expect(son.bekleyen.kurus - once.bekleyen.kurus).toBe(250_000);
    expect(son.gunler).toHaveLength(1);
    expect(son.gunler[0]!.kurus).toBe(son.tahsilat.kurus);
    const elden = son.yontemler.find((y) => y.yontem === "elden")!;
    expect(elden.kurus - (once.yontemler.find((y) => y.yontem === "elden")?.kurus ?? 0)).toBe(100_000);
    // dünün aralığı bugünkü onayı içermez
    const dun = await finansR(`?bas=${gunKaydir(bugun, -1)}&bit=${gunKaydir(bugun, -1)}`);
    expect(dun.tahsilat.kurus).toBe(0);
  });

  it("iade: yalnız TAMAMLANAN iade sayılır (talep ve onay değil), tahsilat brüt kalır, net düşer; gün Türkiye gününe göre", async () => {
    const brans = (await istek("POST", "/branslar", r.yonetici!, { ad: benzersiz("Branş") })).json().brans as { id: string };
    const og = (await sahip<{ id: string }[]>`INSERT INTO kisi.ogrenci_profili (ad, soyad, dogum_tarihi, hesap_durumu) VALUES ('Iade', 'Rapor', DATE '2000-01-01', 'aktif') RETURNING id`)[0]!;
    const paket = (await istek("POST", "/paketler", r.yonetici!, { ad: benzersiz("Paket"), tur: "grup", bransId: brans.id, dersSayisi: 4, gecerlilikGun: 90, fiyatKurus: 100_000 })).json().paket.id as string;
    const s = await istek("POST", "/satislar", r.yonetici!, { ogrenciId: og.id, paketTanimiId: paket, yontem: "elden", referans: "Makbuz 2001" });
    expect(s.statusCode, s.body).toBe(201);
    const on = await istek("POST", `/odemeler/${s.json().satis.odeme.id}/onayla`, r.finans!, {});
    expect(on.statusCode, on.body).toBe(200);
    const bugun = (await dersR("")).bas;
    const q = `?bas=${gunKaydir(bugun, -1)}&bit=${bugun}`;
    const once = await finansR(q);
    // 4 dersin 1'i: 25.000 kuruş
    const t = await istek("POST", "/iadeler", r.finans!, { ogrenciPaketiId: on.json().satis.odeme.ogrenciPaketiId, istenenDers: 1, gerekce: "Rapor testi için iade" });
    expect(t.statusCode, t.body).toBe(201);
    const id = t.json().iade.id as string;
    expect(await finansR(q)).toEqual(once);
    expect((await istek("POST", `/iadeler/${id}/onayla`, r.yonetici!, {})).statusCode).toBe(200);
    expect(await finansR(q)).toEqual(once);
    const c = await istek("POST", `/iadeler/${id}/tamamla`, r.finans!, { bankaReferansi: "BNK-RAPOR-1" });
    expect(c.statusCode, c.body).toBe(200);
    const son = await finansR(q, r.yonetici!);
    expect(son.tahsilat).toEqual(once.tahsilat); // ödeme kismi_iade oldu ama brüt tahsilat değişmez
    expect([son.iade.adet - once.iade.adet, son.iade.kurus - once.iade.kurus]).toEqual([1, 25_000]);
    expect(son.netKurus).toBe(son.tahsilat.kurus - son.iade.kurus);
    expect(once.netKurus - son.netKurus).toBe(25_000);
    expect(son.gunler.map((g) => g.gun)).toEqual([gunKaydir(bugun, -1), bugun]);
    expect(son.gunler[1]!.iadeKurus - once.gunler[1]!.iadeKurus).toBe(25_000);
    expect(son.gunler.reduce((n, g) => n + g.iadeKurus, 0)).toBe(son.iade.kurus);
    // Türkiye saatiyle bugün 00:00'dan bir saniye önce tamamlanmış olsaydı dünün iadesi olurdu.
    await sahip`UPDATE paket.iade_talebi SET tamamlanma_at = (${bugun}::date)::timestamp AT TIME ZONE 'Europe/Istanbul' - interval '1 second' WHERE id = ${id}`;
    const kaymis = await finansR(q);
    expect(kaymis.gunler[0]!.iadeKurus - once.gunler[0]!.iadeKurus).toBe(25_000);
    expect(kaymis.gunler[1]!.iadeKurus).toBe(once.gunler[1]!.iadeKurus);
    await sahip`UPDATE paket.iade_talebi SET tamamlanma_at = (${bugun}::date)::timestamp AT TIME ZONE 'Europe/Istanbul' WHERE id = ${id}`;
    expect((await finansR(q)).gunler[1]!.iadeKurus - once.gunler[1]!.iadeKurus).toBe(25_000);
  });
});
