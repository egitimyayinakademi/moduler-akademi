import { randomInt, randomUUID } from "node:crypto";
import { resolve } from "node:path";
import type { FastifyInstance } from "fastify";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { havuzOlustur, type Sql } from "../src/cekirdek/db";
import type { YetkiKimligi } from "../src/cekirdek/yetki";
import { buildApp } from "../src/app";
import { pgDepolari } from "../src/depolar";
import type { KodGonderici, KodGonderimi } from "../src/moduller/kimlik/kod-gonderici";
import type { OturumAyarlari } from "../src/moduller/kimlik/oturum-servis";
import { parolaOzetle } from "../src/moduller/kimlik/parola";
import { TEST_AKTOR_AYARI, testAktoruHazirla } from "./test-aktor";

// Açılış eksikleri (ekip/kararlar/16): ders bağlantısı, banka bilgisi, şifre değiştirme ve yenileme. Gerçek PostgreSQL, uygulama rolü; sahip bağlantısı yalnız fikstür.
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
if (!SAHIP_URL) console.warn("[acilis-eksikleri-pg.test] DATABASE_TEST_URL/DATABASE_MIGRATE_URL yok: gerçek PostgreSQL testleri ATLANDI.");

const PAROLA = "Test-parola-1";
const YENI = "Yepyeni-sifre-9";
const COK = { limit: 1_000_000, pencereSn: 900 };
const SINIRLAR: OturumAyarlari["sinirlar"] = {
  giris_hesap: COK, giris_hesap_ip: COK, giris_ip: COK, kod_ip: COK, yeniden_hesap: COK, davet_ip: COK, kod_telefon: COK, parola_ip: COK, parola_hesap: COK,
};
const YOK = "00000000-0000-4000-8000-000000000000";
const ODA = "https://zoom.us/j/1234567890";
const GEREKCE = "Test gerekçesi";
const yeniTelefon = () => `+905${String(randomInt(1e9)).padStart(9, "0")}`;
const yeniEposta = () => `ae.${randomUUID().slice(0, 12)}@ornek.test`;
const benzersiz = (on: string) => `${on} ${randomUUID().slice(0, 8)}`;
const sonra = (saat: number) => new Date(Date.now() + saat * 3_600_000).toISOString();

class Yakalayan implements KodGonderici {
  readonly yalnizGelistirme = false;
  gonderilenler: KodGonderimi[] = [];
  async gonder(g: KodGonderimi) { this.gonderilenler.push(g); }
  icin(kullaniciId: string, amac: KodGonderimi["amac"]) { return this.gonderilenler.filter((g) => g.kullaniciId === kullaniciId && g.amac === amac); }
}

describe.skipIf(!SAHIP_URL)("açılış eksikleri (gerçek PostgreSQL, uygulama rolü)", () => {
  let sql: Sql;
  let sahip: postgres.Sql;
  /** Kimlik `x-test-kullanici` ile (iş uçları). */
  let app: FastifyInstance;
  let ozet = "";
  let tanim = "";
  const r: Record<string, string> = {};
  /** Yeniden doğrulaması geçmemiş istekler için. */
  const dogrulamasiz = new Set<string>();

  async function cozucu(id: string): Promise<YetkiKimligi | null> {
    const [y] = await sql<{ turler: string[]; personel_roller: string[]; izinler: string[] }[]>`
      SELECT turler, personel_roller, izinler FROM kimlik.kullanici_yetki WHERE kullanici_id = ${id}`;
    return y ? {
      kullaniciId: id, turler: y.turler as YetkiKimligi["turler"], personelRolleri: y.personel_roller as YetkiKimligi["personelRolleri"],
      izinler: y.izinler, yenidenDogrulamaGecerli: !dogrulamasiz.has(id),
    } : null;
  }
  async function kullanici(rol: string, ek: { durum?: string } = {}): Promise<{ id: string; eposta: string }> {
    const eposta = yeniEposta();
    const [k] = await sql<{ id: string }[]>`
      INSERT INTO kimlik.kullanici (eposta, telefon, parola_hash, ad, soyad, durum) VALUES (${eposta}, ${yeniTelefon()}, ${ozet}, 'Ayşe', 'Test', ${ek.durum ?? "aktif"}) RETURNING id`;
    await sql`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES (${k!.id}, ${rol})`;
    return { id: k!.id, eposta };
  }
  const istek = (yontem: "GET" | "POST" | "PUT", url: string, aktor: string | null, govde?: unknown) =>
    app.inject({
      method: yontem, url,
      headers: { ...(aktor ? { "x-test-kullanici": aktor } : {}), ...(yontem === "POST" ? { "idempotency-key": randomUUID() } : {}) },
      ...(govde === undefined ? {} : { payload: govde as object }),
    });
  async function ogrenci(ek: { dogum?: string; hesap?: boolean } = {}) {
    const k = ek.hesap === false ? null : await kullanici("ogrenci");
    const [p] = await sahip<{ id: string }[]>`
      INSERT INTO kisi.ogrenci_profili (kullanici_id, ad, soyad, dogum_tarihi, hesap_durumu)
      VALUES (${k?.id ?? null}, 'Öğrenci', 'Deneme', ${ek.dogum ?? "2005-01-01"}::date, ${k ? "aktif" : "girissiz"}) RETURNING id`;
    return { kid: k?.id ?? "", eposta: k?.eposta ?? "", id: p!.id };
  }
  async function veli() {
    const k = await kullanici("veli");
    const [v] = await sahip<{ id: string }[]>`INSERT INTO kisi.veli (kullanici_id) VALUES (${k.id}) RETURNING id`;
    return { kid: k.id, eposta: k.eposta, id: v!.id };
  }
  async function ogretmen(sabitLink: string | null = ODA) {
    const brans = (await istek("POST", "/branslar", r.planlama!, { ad: benzersiz("Branş") })).json().brans as { id: string };
    const og = await istek("POST", "/ogretmenler", r.planlama!, { adSoyad: "Fatma Demir", eposta: yeniEposta(), telefon: yeniTelefon(), branslar: [brans.id], sabitLink, gerekce: GEREKCE });
    expect(og.statusCode, og.body).toBe(201);
    const id = og.json().ogretmen.id as string;
    const [k] = await sahip<{ kullanici_id: string; eposta: string }[]>`SELECT p.kullanici_id, k.eposta FROM kisi.ogretmen_profili p JOIN kimlik.kullanici k ON k.id = p.kullanici_id WHERE p.id = ${id}`;
    await sahip`UPDATE kimlik.kullanici SET durum = 'aktif', parola_hash = ${ozet} WHERE id = ${k!.kullanici_id}`;
    return { id, kid: k!.kullanici_id, eposta: k!.eposta, bransId: brans.id };
  }
  async function dersKur(ek: Record<string, unknown> = {}, sabitLink: string | null = ODA) {
    const og = await ogretmen(sabitLink);
    const k = await istek("POST", "/kurslar", r.planlama!, { bransId: og.bransId, ad: benzersiz("Kurs"), varsayilanTur: "grup", varsayilanSureDk: 60, varsayilanMin: 1, varsayilanMax: 8 });
    const c = await istek("POST", "/ders-oturumlari", r.planlama!, { kursId: k.json().kurs.id, ogretmenId: og.id, baslangicAt: sonra(100), durum: "yayinda", ...ek });
    expect(c.statusCode, c.body).toBe(201);
    return { og, id: c.json().oturum.id as string };
  }
  const randevuYaz = async (oturumId: string, ogrenciId: string, durum = "onaylandi") => (await sahip<{ id: string }[]>`
    INSERT INTO ders.randevu (oturum_id, ogrenci_id, durum, iptal_sonu_at, iptal_at)
    VALUES (${oturumId}, ${ogrenciId}, ${durum}, now() + interval '1 day', CASE WHEN ${durum}::text = 'iptal' THEN now() END) RETURNING id`)[0]!.id;
  /** Dersi `dk` dakika sonrasına taşır (negatif: başlamış). Süre 60 dk. */
  const zamanla = (oturumId: string, dk: number) => sahip`
    UPDATE ders.ders_oturumu SET baslangic_at = now() + make_interval(mins => ${dk}), bitis_at = now() + make_interval(mins => ${dk + 60}), rezervasyon_kapanis_at = now() + make_interval(mins => ${dk})
     WHERE id = ${oturumId}`;
  const alindi = async (id: string) => (await sahip<{ a: Date | null }[]>`SELECT baglanti_alindi_at AS a FROM ders.randevu WHERE id = ${id}`)[0]!.a;
  const denetim = (nesneId: string, eylem?: string) => sahip<{ eylem: string; sonra: Record<string, unknown> | null; once: unknown; gerekce: string | null; aktor_id: string | null }[]>`
    SELECT eylem, once, sonra, gerekce, aktor_id FROM sistem.denetim_kaydi WHERE (nesne_id = ${nesneId} OR aktor_id::text = ${nesneId}) AND (${eylem ?? null}::text IS NULL OR eylem = ${eylem ?? null}) ORDER BY id`;
  const bildirimler = (kid: string, tur: string) => sahip<{ baslik: string; metin: string; hedef_yol: string }[]>`SELECT baslik, metin, hedef_yol FROM bildirim.bildirim WHERE alici_id = ${kid} AND olay = ${tur}`;

  beforeAll(async () => {
    sql = havuzOlustur({ url: URL_!, enFazla: 15, baglantiAyarlari: TEST_AKTOR_AYARI });
    sahip = postgres(SAHIP_URL!, { max: 4, onnotice: () => {} });
    await testAktoruHazirla(sahip as unknown as import("postgres").Sql);
    ozet = await parolaOzetle(PAROLA, { N: 2 ** 10, r: 8, p: 1 });
    app = await buildApp({
      sql, depolar: pgDepolari(sql), oturum: { gonderici: new Yakalayan(), sql, ayarlar: { sinirlar: SINIRLAR } },
      kimlikCozucu: (i) => { const id = i.headers["x-test-kullanici"]; return typeof id === "string" ? cozucu(id) : null; },
    });
    for (const rol of ["super_yonetici", "yonetici", "planlama", "destek", "finans"]) r[rol] = (await kullanici(rol)).id;
    tanim = (await sahip<{ id: string }[]>`
      INSERT INTO paket.paket_tanimi (kod, ad, tur, ders_sayisi, gecerlilik_gun, fiyat_kurus) VALUES (${`AE-${randomUUID().slice(0, 8)}`}, 'Açılış test', 'grup', 10, 90, 100000) RETURNING id`)[0]!.id;
  }, 60_000);
  afterAll(async () => {
    await sahip`UPDATE paket.banka_bilgisi SET hesap_sahibi = NULL, banka_adi = NULL, iban = NULL`;
    await app?.close();
    await sql?.end({ timeout: 5 });
    await sahip?.end({ timeout: 5 });
  });

  describe("ders bağlantısı", () => {
    it("öğrenci: 30 dakikadan önce BAGLANTI_ACILMADI, pencerede bağlantı, bitince BAGLANTI_KAPALI; iz bir kez, denetimde değer yok", async () => {
      const o = await dersKur(); const og = await ogrenci();
      const rv = await randevuYaz(o.id, og.id);
      const yol = `/randevularim/${rv}/baglanti`;
      await zamanla(o.id, 45);
      const erken = await istek("POST", yol, og.kid);
      expect(erken.statusCode, erken.body).toBe(400);
      expect(erken.json().parametreler).toMatchObject({ kural: "BAGLANTI_ACILMADI", dakika: 30 });
      expect(Date.parse(erken.json().parametreler.acilisAt)).toBeGreaterThan(Date.now() + 10 * 60_000);
      expect(await alindi(rv)).toBeNull();
      const liste = (await istek("GET", "/randevularim", og.kid)).json();
      expect(liste.randevular[0].baglantiAcilisAt).toBe(erken.json().parametreler.acilisAt);
      expect(JSON.stringify(liste)).not.toContain("zoom");

      await zamanla(o.id, 29);
      const c = await istek("POST", yol, og.kid);
      expect(c.statusCode, c.body).toBe(200);
      expect(c.json()).toEqual({ baglanti: ODA });
      const ilk = await alindi(rv);
      expect(ilk).not.toBeNull();
      await zamanla(o.id, -30);
      expect((await istek("POST", yol, og.kid)).json()).toEqual({ baglanti: ODA });
      expect(await alindi(rv)).toEqual(ilk);
      const d = await denetim(rv, "randevu.baglanti_goruntulendi");
      expect(d).toHaveLength(2);
      expect(JSON.stringify(d)).not.toContain("zoom");
      expect(d[0]!.sonra).toEqual({ kaynak: "ogrenci" });

      await zamanla(o.id, -61);
      expect((await istek("POST", yol, og.kid)).json().parametreler.kural).toBe("BAGLANTI_KAPALI");
      expect((await istek("GET", "/randevularim?kapsam=gecmis", og.kid)).json().randevular[0].baglantiAcilisAt).toBeNull();
    });

    it("sahiplik ve durum: başkasının, olmayan randevu aynı 404; iptal KAPALI; derse özel bağlantı öncelikli; bağlantı yoksa EKLENMEMIS; oturumsuz 401; personel 403", async () => {
      const o = await dersKur({ linkModu: "derse_ozel", ozelLink: "https://meet.google.com/abc-defg-hij" });
      const a = await ogrenci(); const b = await ogrenci(); const c = await ogrenci();
      const rv = await randevuYaz(o.id, a.id);
      const iptal = await randevuYaz(o.id, c.id, "iptal");
      await zamanla(o.id, 5);
      const yabanci = await istek("POST", `/randevularim/${rv}/baglanti`, b.kid);
      const yok = await istek("POST", `/randevularim/${YOK}/baglanti`, b.kid);
      expect(yabanci.statusCode).toBe(404);
      expect(yabanci.body).toBe(yok.body);
      expect(await alindi(rv)).toBeNull();
      expect((await istek("POST", `/randevularim/${iptal}/baglanti`, c.kid)).json().parametreler.kural).toBe("BAGLANTI_KAPALI");
      expect((await istek("POST", `/randevularim/${rv}/baglanti`, null)).statusCode).toBe(401);
      for (const rol of ["planlama", "finans", "super_yonetici"]) expect((await istek("POST", `/randevularim/${rv}/baglanti`, r[rol]!)).statusCode, rol).toBe(403);
      expect((await istek("POST", `/randevularim/${rv}/baglanti`, a.kid)).json()).toEqual({ baglanti: "https://meet.google.com/abc-defg-hij" });

      const bos = await dersKur(); const d = await ogrenci();
      const rb = await randevuYaz(bos.id, d.id);
      await sahip`UPDATE kisi.ogretmen_profili SET sabit_link = NULL WHERE id = ${bos.og.id}`;
      await zamanla(bos.id, 5);
      expect((await istek("POST", `/randevularim/${rb}/baglanti`, d.kid)).json().parametreler.kural).toBe("BAGLANTI_EKLENMEMIS");
      expect(await alindi(rb)).toBeNull();
    });

    it("veli: bağlı 18 yaş altı çocuğunun dersine girer; başkasının, bağlantısı biten ve yetişkin çocuk ile başka çocuğun randevusu 404", async () => {
      const o = await dersKur(); const v = await veli(); const baska = await veli();
      const cocuk = await ogrenci({ dogum: "2017-01-01", hesap: false }); const kardes = await ogrenci({ dogum: "2015-01-01", hesap: false });
      const biten = await ogrenci({ dogum: "2016-01-01", hesap: false }); const yetiskin = await ogrenci({ dogum: "2000-01-01" });
      for (const x of [cocuk, kardes, biten, yetiskin]) await sahip`INSERT INTO kisi.veli_ogrenci (veli_id, ogrenci_id) VALUES (${v.id}, ${x.id})`;
      const rv: Record<string, string> = {};
      for (const [ad, x] of Object.entries({ cocuk, kardes, biten, yetiskin })) rv[ad] = await randevuYaz(o.id, x.id);
      await sahip`UPDATE kisi.veli_ogrenci SET bitis_at = now() WHERE veli_id = ${v.id} AND ogrenci_id = ${biten.id}`;
      await zamanla(o.id, 45);
      const yol = (c: string, x: string) => `/cocuklarim/${c}/dersler/${x}/baglanti`;
      expect((await istek("POST", yol(cocuk.id, rv.cocuk!), v.kid)).json().parametreler.kural).toBe("BAGLANTI_ACILMADI");
      await zamanla(o.id, 10);
      expect((await istek("GET", `/cocuklarim/${cocuk.id}/program`, v.kid)).json().dersler[0].baglantiAcilisAt).toBeTruthy();
      expect((await istek("POST", yol(cocuk.id, rv.cocuk!), baska.kid)).statusCode).toBe(404);
      expect((await istek("POST", yol(cocuk.id, rv.kardes!), v.kid)).statusCode).toBe(404);
      expect((await istek("POST", yol(biten.id, rv.biten!), v.kid)).statusCode).toBe(404);
      expect((await istek("POST", yol(yetiskin.id, rv.yetiskin!), v.kid)).statusCode).toBe(404);
      for (const x of Object.values(rv)) expect(await alindi(x)).toBeNull();
      expect((await istek("POST", yol(cocuk.id, rv.cocuk!), v.kid)).json()).toEqual({ baglanti: ODA });
      expect(await alindi(rv.cocuk!)).not.toBeNull();
      expect((await denetim(rv.cocuk!, "randevu.baglanti_goruntulendi"))[0]!.sonra).toEqual({ kaynak: "veli" });
      expect((await istek("POST", yol(cocuk.id, rv.cocuk!), yetiskin.kid)).statusCode).toBe(403);
    });

    it("öğretmen: kendi dersinde saat sınırı yok, ders bitince kapanır; başkasının dersi ve taslak 404", async () => {
      const o = await dersKur(); const baska = await ogretmen();
      const taslak = await dersKur({ durum: "taslak" });
      expect((await istek("POST", `/ogretmen/dersler/${o.id}/baglanti`, o.og.kid)).json()).toEqual({ baglanti: ODA });
      expect((await istek("GET", `/ogretmen/dersler/${o.id}`, o.og.kid)).json().ders.eylemler.derseGir).toBe(true);
      expect((await istek("POST", `/ogretmen/dersler/${o.id}/baglanti`, baska.kid)).statusCode).toBe(404);
      expect((await istek("POST", `/ogretmen/dersler/${taslak.id}/baglanti`, taslak.og.kid)).statusCode).toBe(404);
      await zamanla(o.id, -61);
      expect((await istek("POST", `/ogretmen/dersler/${o.id}/baglanti`, o.og.kid)).json().parametreler.kural).toBe("BAGLANTI_KAPALI");
      const d = await denetim(o.id, "ders_oturumu.baglanti_goruntulendi");
      expect(d).toHaveLength(1);
      expect(JSON.stringify(d)).not.toContain("zoom");
    });

    it("L-32: bağlantı alındıktan sonra plan itirazı BAGLANTI_ALINDI, hak ve randevu değişmez", async () => {
      const o = await dersKur(); const og = await ogrenci();
      const [p] = await sahip<{ id: string }[]>`
        INSERT INTO paket.ogrenci_paketi (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, net_tutar_kurus, baslangic_at, bitis_at)
        VALUES (${og.id}, ${tanim}, 3, 30000, now() - interval '1 day', now() + interval '30 days') RETURNING id`;
      await sahip`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, odeme_id) VALUES (${p!.id}, 'verildi', 3, ${randomUUID()})`;
      const c = await istek("POST", "/randevularim", og.kid, { oturumId: o.id });
      expect(c.statusCode, c.body).toBe(201);
      const rv = c.json().randevu.id as string;
      await zamanla(o.id, 20);
      await sahip`UPDATE ders.ders_oturumu SET plan_degisti_at = clock_timestamp() WHERE id = ${o.id}`;
      const gor = async () => (await istek("GET", "/randevularim", og.kid)).json().randevular[0].planItirazEdilebilir as boolean;
      expect(await gor()).toBe(true);
      expect((await istek("POST", `/randevularim/${rv}/baglanti`, og.kid)).statusCode).toBe(200);
      expect(await gor()).toBe(false);
      const i = await istek("POST", `/randevularim/${rv}/plan-itirazi`, og.kid, {});
      expect(i.statusCode).toBe(400);
      expect(i.json().parametreler.kural).toBe("BAGLANTI_ALINDI");
      const [s] = await sahip<{ durum: string; b: number }[]>`SELECT (SELECT durum FROM ders.randevu WHERE id = ${rv}) AS durum, (SELECT bakiye::int FROM paket.hak_bakiye WHERE ogrenci_paketi_id = ${p!.id}) AS b`;
      expect(s).toMatchObject({ durum: "onaylandi", b: 2 });
    });
  });

  describe("banka bilgisi", () => {
    const IBAN = "TR330006100519786457841326"; // herkese açık örnek IBAN (denetim hanesi geçerli)
    it("boş başlar, öğrenciye null; yetki, yeniden doğrulama, gerekçe, sürüm ve denetim hanesi; denetimde IBAN yok; kaldırılabilir", async () => {
      const og = await ogrenci(); const v = await veli();
      const oku = async (k: string) => (await istek("GET", "/finans-ayarlari/banka", k)).json();
      const ilk = await oku(r.yonetici!);
      expect(ilk.banka).toBeNull();
      expect((await istek("GET", "/odemelerim", og.kid)).json()).toEqual({ odemeler: [], banka: null });
      const govde = { banka: { hesapSahibi: "Test Akademi Ltd.", bankaAdi: "Örnek Bank", iban: "tr33 0006 1005 1978 6457 8413 26" }, surum: ilk.surum, gerekce: GEREKCE };
      for (const rol of ["finans", "planlama", "destek"]) expect((await istek("PUT", "/finans-ayarlari/banka", r[rol]!, govde)).statusCode, rol).toBe(403);
      for (const k of [og.kid, v.kid, r.planlama!]) expect((await istek("GET", "/finans-ayarlari/banka", k)).statusCode).toBe(403);
      dogrulamasiz.add(r.yonetici!);
      expect((await istek("PUT", "/finans-ayarlari/banka", r.yonetici!, govde)).json().kod).toBe("YENIDEN_DOGRULAMA_GEREKLI");
      dogrulamasiz.delete(r.yonetici!);
      for (const kotu of [
        { ...govde, gerekce: "" }, { ...govde, banka: { ...govde.banka, iban: "TR330006100519786457841327" } }, { ...govde, banka: { ...govde.banka, iban: "DE89370400440532013000" } },
        { ...govde, banka: { ...govde.banka, hesapSahibi: "" } }, { ...govde, banka: { iban: IBAN } }, { ...govde, ek: 1 },
      ]) expect((await istek("PUT", "/finans-ayarlari/banka", r.yonetici!, kotu)).statusCode, JSON.stringify(kotu)).toBe(400);
      expect((await oku(r.yonetici!)).banka).toBeNull();

      const y = await istek("PUT", "/finans-ayarlari/banka", r.yonetici!, govde);
      expect(y.statusCode, y.body).toBe(200);
      expect(y.json()).toMatchObject({ banka: { hesapSahibi: "Test Akademi Ltd.", bankaAdi: "Örnek Bank", iban: IBAN }, surum: ilk.surum + 1 });
      expect((await istek("PUT", "/finans-ayarlari/banka", r.yonetici!, govde)).statusCode).toBe(409);
      expect((await oku(r.finans!)).banka.iban).toBe(IBAN);
      expect((await istek("GET", "/odemelerim", og.kid)).json().banka).toEqual(y.json().banka);
      const d = (await denetim(r.yonetici!, "banka_bilgisi.guncellendi")).at(-1)!;
      expect(d.gerekce).toBe(GEREKCE);
      expect(d.sonra).toMatchObject({ son4: "1326" });
      expect(JSON.stringify(d)).not.toContain(IBAN.slice(4, 20));
      const k = await istek("PUT", "/finans-ayarlari/banka", r.super_yonetici!, { banka: null, surum: ilk.surum + 1, gerekce: GEREKCE });
      expect(k.json().banka).toBeNull();
    });
  });

  describe("şifre", () => {
    const BASLIK = { "x-istemci": "web" };
    async function kur(ayar: Partial<OturumAyarlari> = {}) {
      const g = new Yakalayan();
      const a = await buildApp({ sql, depolar: pgDepolari(sql), oturum: { gonderici: g, sql, ayarlar: { sinirlar: SINIRLAR, ...ayar } } });
      const post = (url: string, govde: unknown, baslik: Record<string, string> = BASLIK) => a.inject({ method: "POST", url, headers: baslik, payload: govde as object });
      const giris = async (id: string, eposta: string, parola: string) => {
        const c = await post("/oturum/giris", { eposta, parola });
        if (c.statusCode !== 200 && c.statusCode !== 202) return { kod: c.statusCode, baslik: null };
        const k = await post("/oturum/kod", { girisBileti: c.json().girisBileti, kod: g.icin(id, "giris").at(-1)!.kod });
        expect(k.statusCode, k.body).toBe(200);
        const sc = k.headers["set-cookie"];
        return { kod: 200, baslik: { ...BASLIK, cookie: String(Array.isArray(sc) ? sc[0] : sc).split(";")[0]! } };
      };
      const ben = (baslik: Record<string, string>) => a.inject({ method: "GET", url: "/oturum/ben", headers: baslik });
      /** Kod arka planda gider: denetim kaydı yazılana kadar bekler. */
      const kodIste = async (id: string, eposta: string) => {
        const once = (await denetim(id)).length;
        const c = await post("/oturum/parola-kodu", { eposta });
        expect(c.statusCode, c.body).toBe(202);
        await expect.poll(async () => (await denetim(id)).length, { timeout: 5000 }).toBeGreaterThan(once);
        return c.json().bilet as string;
      };
      return { a, g, post, giris, ben, kodIste };
    }

    it("kodla yenileme: eski şifre ve açık oturumlar biter, yeni şifre girer, kod tek kullanımlık, bildirim gider, yanıt ve denetimde kod yok", async () => {
      const { a, g, post, giris, ben, kodIste } = await kur();
      const k = await ogrenci();
      const acik = (await giris(k.kid, k.eposta, PAROLA)).baslik!;
      expect((await a.inject({ method: "GET", url: "/oturum/parola-yenileme" })).json()).toEqual({ kodAcik: true });
      const bilet = await kodIste(k.kid, k.eposta);
      const gonderim = g.icin(k.kid, "parola");
      expect(gonderim).toHaveLength(1);
      const kod = gonderim[0]!.kod;
      const yanlis = kod === "111111" ? "222222" : "111111";
      expect((await post("/oturum/parola-yenile", { bilet, kod: yanlis, parola: YENI })).statusCode).toBe(401);
      const zayif = await post("/oturum/parola-yenile", { bilet, kod, parola: "kisa" });
      expect(zayif.statusCode).toBe(400);
      expect((await post("/oturum/parola-yenile", { bilet, kod, parola: YENI }, {})).statusCode).toBe(403);
      const t = await post("/oturum/parola-yenile", { bilet, kod, parola: YENI });
      expect(t.statusCode, t.body).toBe(204);
      expect(t.headers["set-cookie"]).toBeUndefined();
      expect((await post("/oturum/parola-yenile", { bilet, kod, parola: "Baska-bir-sifre-3" })).statusCode).toBe(401);
      expect((await ben(acik)).statusCode).toBe(401);
      expect((await giris(k.kid, k.eposta, PAROLA)).kod).toBe(401);
      expect((await giris(k.kid, k.eposta, YENI)).kod).toBe(200);
      const b = await bildirimler(k.kid, "hesap.sifre_degisti");
      expect(b).toHaveLength(1);
      expect(b[0]!.hedef_yol).toBe("/sifre");
      const d = JSON.stringify(await denetim(k.kid));
      for (const gizli of [kod, bilet, YENI, k.eposta]) expect(d).not.toContain(gizli);
      await a.close();
    });

    it("numaralandırma yok: bilinmeyen, pasif ve rolsüz hesapta aynı 202 ve bilet; kod gitmez, bilet işe yaramaz; giriş kodu burada, bu kod girişte geçmez", async () => {
      const { a, g, post, giris, kodIste } = await kur();
      const pasif = await kullanici("ogrenci", { durum: "pasif" });
      for (const eposta of [yeniEposta(), pasif.eposta]) {
        const c = await post("/oturum/parola-kodu", { eposta });
        expect(c.statusCode).toBe(202);
        expect(Object.keys(c.json())).toEqual(["bilet"]);
        expect((await post("/oturum/parola-yenile", { bilet: c.json().bilet, kod: "123456", parola: YENI })).json().kod).toBe("KOD_GECERSIZ");
      }
      expect(g.icin(pasif.id, "parola")).toHaveLength(0);
      const k = await ogrenci();
      const bilet = await kodIste(k.kid, k.eposta);
      expect((await post("/oturum/kod", { girisBileti: bilet, kod: g.icin(k.kid, "parola")[0]!.kod })).statusCode).toBe(401);
      const gb = (await post("/oturum/giris", { eposta: k.eposta, parola: PAROLA })).json().girisBileti;
      expect((await post("/oturum/parola-yenile", { bilet: gb, kod: g.icin(k.kid, "giris").at(-1)!.kod, parola: YENI })).statusCode).toBe(401);
      expect((await giris(k.kid, k.eposta, PAROLA)).kod).toBe(200);
      await a.close();
    });

    it("tahmin sınırı: 24 saatte 10 yanlış koddan sonra yeni kod gönderilmez ve doğru kod da geçmez; istek sayacı e-posta başına, hesap olmasa da", async () => {
      const { a, g, post, kodIste } = await kur({ kodDenemeSiniri: 100 });
      const k = await ogrenci();
      const bilet = await kodIste(k.kid, k.eposta);
      const kod = g.icin(k.kid, "parola")[0]!.kod;
      const yanlis = kod === "111111" ? "222222" : "111111";
      for (let i = 0; i < 11; i++) expect((await post("/oturum/parola-yenile", { bilet, kod: yanlis, parola: YENI })).statusCode).toBe(401);
      expect((await post("/oturum/parola-yenile", { bilet, kod, parola: YENI })).statusCode).toBe(401);
      await kodIste(k.kid, k.eposta);
      expect(g.icin(k.kid, "parola")).toHaveLength(1);
      expect((await denetim(k.kid, "oturum.parola_kodu_gonderilmedi")).at(-1)!.sonra).toMatchObject({ neden: "kod_kilidi" });
      await a.close();
      const dar = await kur({ sinirlar: { ...SINIRLAR, parola_hesap: { limit: 2, pencereSn: 900 } } });
      const yok = yeniEposta();
      const kodlar = [];
      for (let i = 0; i < 3; i++) kodlar.push((await dar.post("/oturum/parola-kodu", { eposta: yok })).statusCode);
      expect(kodlar).toEqual([202, 202, 429]);
      await dar.a.close();
    });

    it("kod gönderimi kapalıyken (canlıdaki e-posta durumu) kodAcik=false ve kod uçları kapalı; bağlantı ve değiştirme çalışır", async () => {
      const { a, post } = await kur({ kodAdimiKapali: true });
      expect((await a.inject({ method: "GET", url: "/oturum/parola-yenileme" })).json()).toEqual({ kodAcik: false });
      expect((await post("/oturum/parola-kodu", { eposta: yeniEposta() })).statusCode).toBe(404);
      const k = await ogrenci();
      const u = await istek("POST", `/ogrenciler/${k.id}/parola-baglantisi`, r.yonetici!, { gerekce: GEREKCE });
      expect(u.statusCode, u.body).toBe(201);
      expect((await post("/oturum/parola-baglantisi", { belirtec: u.json().parolaBelirteci, parola: YENI })).statusCode).toBe(204);
      await a.close();
    });

    it("iletişimi personelce değişen hesaba kod gitmez; kişi kendi şifresiyle girince yeniden açılır", async () => {
      const { a, g, giris, kodIste } = await kur();
      const k = await ogrenci();
      const yeni = yeniEposta();
      await sql`UPDATE kimlik.kullanici SET eposta = ${yeni} WHERE id = ${k.kid}`;
      await kodIste(k.kid, yeni);
      expect(g.icin(k.kid, "parola")).toHaveLength(0);
      expect((await giris(k.kid, yeni, PAROLA)).kod).toBe(200);
      await kodIste(k.kid, yeni);
      expect(g.icin(k.kid, "parola")).toHaveLength(1);
      await a.close();
    });

    it("oturum içinde değiştirme: mevcut şifre zorunlu, aynı şifre olmaz, bu oturum kalır, diğerleri kapanır", async () => {
      const { a, post, giris, ben } = await kur();
      const k = await kullanici("finans");
      const bu = (await giris(k.id, k.eposta, PAROLA)).baslik!; const diger = (await giris(k.id, k.eposta, PAROLA)).baslik!;
      expect((await post("/oturum/parola", { mevcutParola: PAROLA, yeniParola: YENI })).statusCode).toBe(401);
      const yanlis = await post("/oturum/parola", { mevcutParola: "Yanlis-parola-1", yeniParola: YENI }, bu);
      expect([yanlis.statusCode, yanlis.json().kod]).toEqual([401, "GIRIS_BASARISIZ"]);
      expect((await post("/oturum/parola", { mevcutParola: PAROLA, yeniParola: PAROLA }, bu)).json().parametreler.kural).toBe("PAROLA_AYNI");
      expect((await post("/oturum/parola", { mevcutParola: PAROLA, yeniParola: YENI }, bu)).statusCode).toBe(204);
      expect((await ben(bu)).statusCode).toBe(200);
      expect((await ben(diger)).statusCode).toBe(401);
      expect((await giris(k.id, k.eposta, PAROLA)).kod).toBe(401);
      expect((await denetim(k.id, "oturum.parola_degisti"))).toHaveLength(1);
      await a.close();
    });

    it("yönetim bağlantısı: öğrenci, öğretmen, veli; yalnız Süper/Yönetici ve yeniden doğrulama; yenisi eskiyi geçersiz kılar, tek kullanımlık, süreli; bildirim ve denetim belirteçsiz", async () => {
      const { a, post, giris } = await kur();
      const o = await ogrenci(); const v = await veli(); const og = await ogretmen();
      for (const rol of ["destek", "planlama", "finans"]) expect((await istek("POST", `/ogrenciler/${o.id}/parola-baglantisi`, r[rol]!, { gerekce: GEREKCE })).statusCode, rol).toBe(403);
      for (const k of [o.kid, v.kid, og.kid]) expect((await istek("POST", `/ogrenciler/${o.id}/parola-baglantisi`, k, { gerekce: GEREKCE })).statusCode).toBe(403);
      dogrulamasiz.add(r.super_yonetici!);
      expect((await istek("POST", `/ogrenciler/${o.id}/parola-baglantisi`, r.super_yonetici!, { gerekce: GEREKCE })).json().kod).toBe("YENIDEN_DOGRULAMA_GEREKLI");
      dogrulamasiz.delete(r.super_yonetici!);
      expect((await istek("POST", `/ogrenciler/${o.id}/parola-baglantisi`, r.yonetici!, {})).statusCode).toBe(400);
      expect((await istek("POST", `/ogrenciler/${YOK}/parola-baglantisi`, r.yonetici!, { gerekce: GEREKCE })).statusCode).toBe(404);
      for (const [yol, hedef] of [[`/ogrenciler/${o.id}`, o], [`/veliler/${v.id}`, v], [`/ogretmenler/${og.id}`, og]] as const) {
        const ilk = await istek("POST", `${yol}/parola-baglantisi`, r.yonetici!, { gerekce: GEREKCE });
        expect(ilk.statusCode, ilk.body).toBe(201);
        const son = (await istek("POST", `${yol}/parola-baglantisi`, r.super_yonetici!, { gerekce: GEREKCE })).json().parolaBelirteci as string;
        expect((await post("/oturum/parola-baglantisi", { belirtec: ilk.json().parolaBelirteci, parola: YENI })).json().kod).toBe("DAVET_GECERSIZ");
        expect((await post("/oturum/parola-baglantisi", { belirtec: son, parola: "kisa" })).statusCode).toBe(400);
        expect((await post("/oturum/parola-baglantisi", { belirtec: son, parola: YENI })).statusCode, yol).toBe(204);
        expect((await post("/oturum/parola-baglantisi", { belirtec: son, parola: "Baska-bir-sifre-3" })).json().kod).toBe("DAVET_GECERSIZ");
        expect((await giris(hedef.kid, hedef.eposta, YENI)).kod).toBe(200);
        expect(await bildirimler(hedef.kid, "hesap.sifre_baglantisi")).toHaveLength(2);
        expect(await bildirimler(hedef.kid, "hesap.sifre_degisti")).toHaveLength(1);
        const d = JSON.stringify([...(await denetim(hedef.kid)), ...(await bildirimler(hedef.kid, "hesap.sifre_baglantisi"))]);
        expect(d).toContain("hesap.parola_baglantisi_olusturuldu");
        expect(d).not.toContain(son);
      }
      const u = (await istek("POST", `/ogrenciler/${o.id}/parola-baglantisi`, r.yonetici!, { gerekce: GEREKCE })).json().parolaBelirteci as string;
      await sahip`UPDATE kimlik.parola_baglantisi SET bitis_at = now() - interval '1 second' WHERE kullanici_id = ${o.kid} AND kullanildi_at IS NULL`;
      expect((await post("/oturum/parola-baglantisi", { belirtec: u, parola: "Baska-bir-sifre-3" })).json().kod).toBe("DAVET_GECERSIZ");
      await a.close();
    });

    it("bağlantı personel rolü olan hesaba, kişinin kendisine, etkin olmayan ve girişsiz hesaba üretilmez; üretildikten sonra personel olan hesabı açmaz", async () => {
      const { a, post } = await kur();
      const cift = await ogrenci(); const girissiz = await ogrenci({ hesap: false, dogum: "2016-01-01" });
      const once = (await istek("POST", `/ogrenciler/${cift.id}/parola-baglantisi`, r.yonetici!, { gerekce: GEREKCE })).json().parolaBelirteci as string;
      await sahip`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES (${cift.kid}, 'yonetici')`;
      expect((await post("/oturum/parola-baglantisi", { belirtec: once, parola: YENI })).json().kod).toBe("DAVET_GECERSIZ");
      expect((await istek("POST", `/ogrenciler/${cift.id}/parola-baglantisi`, r.super_yonetici!, { gerekce: GEREKCE })).json().parametreler.kural).toBe("PERSONEL_HESABI");
      expect((await istek("POST", `/ogrenciler/${cift.id}/parola-baglantisi`, cift.kid, { gerekce: GEREKCE })).statusCode).toBe(403);
      expect((await istek("POST", `/ogrenciler/${girissiz.id}/parola-baglantisi`, r.yonetici!, { gerekce: GEREKCE })).json().parametreler.kural).toBe("HESAP_UYGUN_DEGIL");
      const pasif = await ogrenci();
      await sahip`UPDATE kimlik.kullanici SET durum = 'pasif' WHERE id = ${pasif.kid}`;
      expect((await istek("POST", `/ogrenciler/${pasif.id}/parola-baglantisi`, r.yonetici!, { gerekce: GEREKCE })).json().parametreler.kural).toBe("HESAP_UYGUN_DEGIL");
      await a.close();
    });
  });
});
