import { randomInt, randomUUID } from "node:crypto";
import { resolve } from "node:path";
import type { FastifyInstance } from "fastify";
import { SISTEM_AKTOR_ID } from "@akademi/shared";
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

// Kararlar/19: uçtan uca denemede çıkan eksikler (veli daveti, girişsiz öğrenciye hesap, 0038 randevu bildirimleri, paket listesi, sistem aktörü). Gerçek PostgreSQL, uygulama rolü; sahip bağlantısı yalnız fikstür.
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
if (!SAHIP_URL) console.warn("[uctan-uca-pg.test] DATABASE_TEST_URL/DATABASE_MIGRATE_URL yok: gerçek PostgreSQL testleri ATLANDI.");

const PAROLA = "Test-parola-1";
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

class Gonderici implements KodGonderici {
  readonly yalnizGelistirme = false;
  async gonder() { /* kullanılmıyor */ }
}

describe.skipIf(!SAHIP_URL)("uçtan uca deneme düzeltmeleri (gerçek PostgreSQL, uygulama rolü)", () => {
  let sql: Sql;
  let sahip: postgres.Sql;
  /** Kimlik `x-test-kullanici` ile (iş uçları). */
  let app: FastifyInstance;
  let ozet = "";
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
  /** Dersi başlamış yapar. */
  const baslat = (oturumId: string) => sahip`
    UPDATE ders.ders_oturumu SET baslangic_at = now() - interval '5 minutes', bitis_at = now() + interval '55 minutes', rezervasyon_kapanis_at = now() - interval '5 minutes' WHERE id = ${oturumId}`;
  const denetim = (nesneId: string, eylem?: string) => sahip<{ eylem: string; sonra: Record<string, unknown> | null; once: unknown; gerekce: string | null; aktor_id: string | null }[]>`
    SELECT eylem, once, sonra, gerekce, aktor_id FROM sistem.denetim_kaydi WHERE (nesne_id = ${nesneId} OR aktor_id::text = ${nesneId}) AND (${eylem ?? null}::text IS NULL OR eylem = ${eylem ?? null}) ORDER BY id`;
  beforeAll(async () => {
    sql = havuzOlustur({ url: URL_!, enFazla: 15, baglantiAyarlari: TEST_AKTOR_AYARI });
    sahip = postgres(SAHIP_URL!, { max: 4, onnotice: () => {} });
    await testAktoruHazirla(sahip as unknown as import("postgres").Sql);
    ozet = await parolaOzetle(PAROLA, { N: 2 ** 10, r: 8, p: 1 });
    app = await buildApp({
      sql, depolar: pgDepolari(sql), oturum: { gonderici: new Gonderici(), sql, ayarlar: { sinirlar: SINIRLAR } },
      kimlikCozucu: (i) => { const id = i.headers["x-test-kullanici"]; return typeof id === "string" ? cozucu(id) : null; },
    });
    for (const rol of ["super_yonetici", "yonetici", "planlama", "destek", "finans"]) r[rol] = (await kullanici(rol)).id;
  }, 60_000);
  afterAll(async () => {
    await app?.close();
    await sql?.end({ timeout: 5 });
    await sahip?.end({ timeout: 5 });
  });

  const bagla = (v: { id: string }, ogr: { id: string }) => sahip`INSERT INTO kisi.veli_ogrenci (veli_id, ogrenci_id) VALUES (${v.id}, ${ogr.id})`;
  /** `hak` derslik aktif grup paketi (her branşta geçerli). */
  async function hakVer(ogrenciId: string, hak = 3) {
    const [t] = await sahip<{ id: string }[]>`
      INSERT INTO paket.paket_tanimi (kod, ad, tur, ders_sayisi, gecerlilik_gun, fiyat_kurus) VALUES (${`VK-${randomUUID().slice(0, 8)}`}, ${benzersiz("Veli test")}, 'grup', 10, 90, 100000) RETURNING id`;
    const [p] = await sahip<{ id: string }[]>`
      INSERT INTO paket.ogrenci_paketi (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, net_tutar_kurus, baslangic_at, bitis_at)
      VALUES (${ogrenciId}, ${t!.id}, ${hak}, 100000, now() - interval '1 day', now() + interval '60 days') RETURNING id`;
    await sahip`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, odeme_id) VALUES (${p!.id}, 'verildi', ${hak}, ${randomUUID()})`;
    return p!.id;
  }
  const kucuk = () => ogrenci({ dogum: "2016-01-01", hesap: false });
  const ergen = () => ogrenci({ dogum: "2011-01-01" });

  const bildirimler = (kid: string, olay: string) => sahip<{ metin: string; hedef_yol: string | null }[]>`SELECT metin, hedef_yol FROM bildirim.bildirim WHERE alici_id = ${kid} AND olay = ${olay} ORDER BY olusma_at`;

  const veliHesap = async (ek: { epostasiz?: boolean; durum?: string } = {}) => {
    const v = await veli();
    await sahip`UPDATE kimlik.kullanici SET durum = ${ek.durum ?? "davet_bekliyor"}, parola_hash = NULL, eposta = CASE WHEN ${ek.epostasiz ?? false} THEN NULL ELSE eposta END WHERE id = ${v.kid}`;
    return v;
  };
  const kabul = (belirtec: string) => app.inject({ method: "POST", url: "/oturum/davet-kabul", headers: { "x-istemci": "web" }, payload: { belirtec, parola: "Uzun-parola-42x" } });

  describe("veli daveti", () => {
    const davet = (id: string, kim: string, g: unknown = { gerekce: GEREKCE }) => istek("POST", `/veliler/${id}/davet`, kim, g);

    it("yönetici davet eder, veli şifresini belirler ve hesap açılır; yanıt ve denetimde belirteç dışında iz yok", async () => {
      const v = await veliHesap(); const c = await kucuk(); await bagla(v, c);
      expect((await istek("GET", `/ogrenciler/${c.id}`, r.yonetici!)).json().ogrenci.veliler).toMatchObject([{ veliId: v.id, davetBekliyor: true, epostaVar: true }]);
      const y = await davet(v.id, r.yonetici!);
      expect(y.statusCode, y.body).toBe(201);
      const belirtec = y.json().davetBelirteci as string;
      const kb = await kabul(belirtec);
      expect(kb.statusCode, kb.body).toBeLessThan(300);
      expect((await sahip`SELECT durum FROM kimlik.kullanici WHERE id = ${v.kid}`)[0]).toMatchObject({ durum: "aktif" });
      const iz = await denetim(v.id, "veli.davet_olusturuldu");
      expect(iz).toMatchObject([{ sonra: { epostaDegisti: false }, gerekce: GEREKCE, aktor_id: r.yonetici }]);
      expect(JSON.stringify(iz)).not.toContain(belirtec);
      // Hesap etkinken yeni davet üretilmez: başkasının hesabı davetle ele geçirilemez.
      expect((await davet(v.id, r.yonetici!)).statusCode).toBe(400);
      expect((await kabul(belirtec)).statusCode).toBe(401);
    });

    it("yenilenen davet öncekini geçersiz kılar; e-postasız veliye önce e-posta istenir, girilen adres hesaba yazılır", async () => {
      const v = await veliHesap({ epostasiz: true }); const c = await kucuk(); await bagla(v, c);
      const eksik = await davet(v.id, r.super_yonetici!);
      expect(eksik.statusCode).toBe(400);
      expect(eksik.json().parametreler.kural).toBe("VELI_EPOSTA_GEREKLI");
      const eposta = yeniEposta();
      const ilk = (await davet(v.id, r.super_yonetici!, { eposta, gerekce: GEREKCE })).json().davetBelirteci as string;
      expect((await sahip`SELECT eposta FROM kimlik.kullanici WHERE id = ${v.kid}`)[0]).toMatchObject({ eposta });
      const ikinci = (await davet(v.id, r.super_yonetici!)).json().davetBelirteci as string;
      expect((await kabul(ilk)).statusCode).toBe(401);
      expect((await kabul(ikinci)).statusCode).toBeLessThan(300);
    });

    it("yetki: destek, planlama, finans, veli ve anonim davet edemez; yeniden doğrulama ve gerekçe zorunlu", async () => {
      const v = await veliHesap(); const c = await kucuk(); await bagla(v, c);
      for (const k of [r.destek!, r.planlama!, r.finans!, v.kid]) expect((await davet(v.id, k)).statusCode, k).toBe(403);
      expect((await istek("POST", `/veliler/${v.id}/davet`, null, { gerekce: GEREKCE })).statusCode).toBe(401);
      dogrulamasiz.add(r.yonetici!);
      const d = await davet(v.id, r.yonetici!);
      dogrulamasiz.delete(r.yonetici!);
      expect(d.json().kod).toBe("YENIDEN_DOGRULAMA_GEREKLI");
      expect((await davet(v.id, r.yonetici!, {})).statusCode).toBe(400);
      expect((await davet(YOK, r.yonetici!)).statusCode).toBe(404);
      expect(await denetim(v.id, "veli.davet_olusturuldu")).toHaveLength(0);
    });

    it("yalnız 18 yaşını doldurmuş çocuğu kalan ya da bağı bitmiş veliye giriş açılmaz; başka hesabın e-postası yazılamaz", async () => {
      const buyuk = await veliHesap(); await bagla(buyuk, await ogrenci());
      expect((await davet(buyuk.id, r.yonetici!)).statusCode).toBe(404);
      const biten = await veliHesap(); const c = await kucuk(); await bagla(biten, c);
      await sahip`UPDATE kisi.veli_ogrenci SET bitis_at = now() WHERE veli_id = ${biten.id}`;
      expect((await davet(biten.id, r.yonetici!)).statusCode).toBe(404);
      const v = await veliHesap(); await bagla(v, await kucuk()); const baska = await ogrenci();
      const x = await davet(v.id, r.yonetici!, { eposta: baska.eposta, gerekce: GEREKCE });
      expect(x.statusCode).toBe(409);
      expect((await sahip`SELECT eposta FROM kimlik.kullanici WHERE id = ${v.kid}`)[0]).toMatchObject({ eposta: v.eposta });
    });
  });

  describe("girişsiz öğrenciye hesap", () => {
    const bugun = new Date().toISOString().slice(0, 10);
    const govde = (ek: Record<string, unknown> = {}) => ({ eposta: yeniEposta(), telefon: yeniTelefon(), kvkkOnay: true, kvkkTarihi: "2026-01-02", gerekce: GEREKCE, ...ek });
    const ac = (id: string, kim: string, g: unknown = govde()) => istek("POST", `/ogrenciler/${id}/hesap`, kim, g);

    it("destek açar: profil, paket ve hak yerinde kalır; davetle giriş açılır; ikinci kez açılmaz", async () => {
      const o = await ogrenci({ hesap: false }); const paket = await hakVer(o.id, 4);
      const g = govde();
      const y = await ac(o.id, r.destek!, g);
      expect(y.statusCode, y.body).toBe(201);
      const [p] = await sahip<{ kullanici_id: string; hesap_durumu: string; kvkk: string }[]>`SELECT kullanici_id, hesap_durumu, kvkk_onay_at::date::text AS kvkk FROM kisi.ogrenci_profili WHERE id = ${o.id}`;
      expect(p).toMatchObject({ hesap_durumu: "aktif", kvkk: "2026-01-02" });
      expect((await sahip`SELECT rol_kod FROM kimlik.kullanici_rol WHERE kullanici_id = ${p!.kullanici_id}`).map((x) => x.rol_kod)).toEqual(["ogrenci"]);
      expect((await sahip`SELECT ogrenci_id FROM paket.ogrenci_paketi WHERE id = ${paket}`)[0]).toMatchObject({ ogrenci_id: o.id });
      expect((await kabul(y.json().davetBelirteci)).statusCode).toBeLessThan(300);
      const iki = await ac(o.id, r.destek!);
      expect(iki.statusCode).toBe(409);
      expect(iki.json().parametreler.kural).toBe("HESAP_VAR");
      const iz = JSON.stringify(await denetim(o.id, "ogrenci.hesap_acildi"));
      expect(iz).toContain(GEREKCE);
      expect(iz).not.toContain(g.eposta);
      expect(iz).not.toContain(g.telefon);
    });

    it("yaş kuralı: 13 yaş altına hesap açılmaz; 13-17 için etkin veli, 18+ için telefon gerekir; KVKK onayı atlanamaz", async () => {
      const c = await kucuk();
      expect((await ac(c.id, r.destek!)).statusCode).toBe(400);
      const er = await ogrenci({ dogum: "2011-01-01", hesap: false });
      const velisiz = await ac(er.id, r.destek!);
      expect(velisiz.json().parametreler?.alanlar).toEqual(["veli"]);
      const v = await veli(); await bagla(v, er);
      expect((await ac(er.id, r.destek!)).statusCode).toBe(201);
      const b = await ogrenci({ hesap: false });
      expect((await ac(b.id, r.destek!, govde({ telefon: undefined }))).statusCode).toBe(400);
      expect((await ac(b.id, r.destek!, govde({ kvkkOnay: false }))).statusCode).toBe(400);
      expect((await ac(b.id, r.destek!, govde({ kvkkTarihi: "2999-01-01" }))).statusCode).toBe(400);
      expect((await ac(b.id, r.destek!, govde({ kvkkTarihi: bugun }))).statusCode).toBe(201);
    });

    it("yetki: planlama, finans, öğretmen ve öğrenci açamaz; çakışan e-postada profil girişsiz kalır", async () => {
      const o = await ogrenci({ hesap: false }); const og = await ogretmen(); const baska = await ogrenci();
      for (const k of [r.planlama!, r.finans!, og.kid, baska.kid]) expect((await ac(o.id, k)).statusCode, k).toBe(403);
      dogrulamasiz.add(r.destek!);
      const d = await ac(o.id, r.destek!);
      dogrulamasiz.delete(r.destek!);
      expect(d.json().kod).toBe("YENIDEN_DOGRULAMA_GEREKLI");
      expect((await ac(o.id, r.destek!, govde({ eposta: baska.eposta }))).statusCode).toBe(409);
      expect((await sahip`SELECT kullanici_id, hesap_durumu FROM kisi.ogrenci_profili WHERE id = ${o.id}`)[0]).toMatchObject({ kullanici_id: null, hesap_durumu: "girissiz" });
      expect((await ac(YOK, r.destek!)).statusCode).toBe(404);
    });
  });

  describe("randevu bildirimleri (0038)", () => {
    it("öğrenci iptal edince yalnız öğretmen haber alır; metinde öğrenci adı yok", async () => {
      const o = await dersKur(); const y = await ogrenci(); await hakVer(y.id); const v = await veli(); const c = await kucuk(); await hakVer(c.id); await bagla(v, c);
      const rv = await istek("POST", "/randevularim", y.kid, { oturumId: o.id });
      expect(rv.statusCode, rv.body).toBe(201);
      const vr = await istek("POST", `/cocuklarim/${c.id}/randevular`, v.kid, { oturumId: o.id });
      expect(vr.statusCode, vr.body).toBe(201);
      for (const k of [y.kid, v.kid]) expect(await bildirimler(k, "randevu.alindi")).toHaveLength(0);
      expect((await istek("POST", `/randevularim/${rv.json().randevu.id}/iptal`, y.kid, {})).statusCode).toBe(200);
      const ilk = await bildirimler(o.og.kid, "randevu.iptal");
      expect(ilk).toMatchObject([{ hedef_yol: "/program" }]);
      expect(ilk[0]!.metin).toContain("1 öğrenci kaldı");
      expect((await istek("POST", `/cocuklarim/${c.id}/randevular/${vr.json().randevu.id}/iptal`, v.kid, {})).statusCode).toBe(200);
      const iki = await bildirimler(o.og.kid, "randevu.iptal");
      expect(iki).toHaveLength(2);
      expect(iki[1]!.metin).toContain("kayıtlı öğrenci kalmadı");
      expect(JSON.stringify(iki)).not.toMatch(/Öğrenci Deneme|Deneme/);
      for (const k of [y.kid, v.kid]) expect(await bildirimler(k, "randevu.iptal")).toHaveLength(0);
    });

    it("akademi randevu alır ya da iptal ederse öğrenci ve 18 yaş altının velisi haber alır; reşit öğrencinin velisi almaz", async () => {
      const o = await dersKur(); const y = await ogrenci(); await hakVer(y.id); const eski = await veli(); await bagla(eski, y);
      const er = await ergen(); await hakVer(er.id); const v = await veli(); await bagla(v, er);
      const idler: string[] = [];
      for (const x of [y, er]) {
        const c = await istek("POST", "/randevular", r.destek!, { oturumId: o.id, ogrenciId: x.id });
        expect(c.statusCode, c.body).toBe(201);
        idler.push(c.json().randevu.id);
      }
      for (const id of idler) expect((await istek("POST", `/randevular/${id}/iptal`, r.destek!, {})).statusCode).toBe(200);
      for (const olay of ["randevu.alindi", "randevu.iptal"]) {
        expect(await bildirimler(y.kid, olay), olay).toMatchObject([{ hedef_yol: "/randevularim" }]);
        expect(await bildirimler(er.kid, olay), olay).toHaveLength(1);
        expect(await bildirimler(v.kid, olay), olay).toMatchObject([{ hedef_yol: "/cocuk-program" }]);
        expect(await bildirimler(eski.kid, olay), olay).toHaveLength(0);
      }
      expect((await bildirimler(v.kid, "randevu.alindi"))[0]!.metin).toMatch(/^Öğrenci: /);
      expect(await bildirimler(o.og.kid, "randevu.iptal")).toHaveLength(2);
    });

    it("ödevi verilmiş derse sonradan randevu alan ödev bildirimi alır; yeniden randevuda ikinci kez almaz", async () => {
      const o = await dersKur(); const y = await ogrenci(); await hakVer(y.id);
      expect((await istek("PUT", `/ogretmen/dersler/${o.id}/odev`, o.og.kid, { metin: "Gizli ödev metni", sonTarih: null })).statusCode).toBe(200);
      for (let i = 0; i < 2; i += 1) {
        const rv = await istek("POST", "/randevularim", y.kid, { oturumId: o.id });
        expect(rv.statusCode, rv.body).toBe(201);
        await istek("POST", `/randevularim/${rv.json().randevu.id}/iptal`, y.kid, {});
      }
      const b = await bildirimler(y.kid, "odev.verildi");
      expect(b).toMatchObject([{ hedef_yol: "/odevlerim" }]);
      expect(b[0]!.metin).not.toContain("Gizli");
    });

    it("başlamış derste ve dersin tamamı iptal edilince tekil randevu bildirimi çıkmaz", async () => {
      const a = await dersKur(); const y = await ogrenci(); const rid = await randevuYaz(a.id, y.id);
      await baslat(a.id);
      await sahip`INSERT INTO ders.iptal_olayi (randevu_id, oturum_id, olusturan_id, kaynak) VALUES (${rid}, ${a.id}, ${y.kid}, 'ogrenci')`;
      expect(await bildirimler(a.og.kid, "randevu.iptal")).toHaveLength(0);
      const b = await dersKur({ baslangicAt: sonra(120) }); await hakVer(y.id);
      expect((await istek("POST", "/randevularim", y.kid, { oturumId: b.id })).statusCode).toBe(201);
      const ip = await istek("POST", `/ders-oturumlari/${b.id}/iptal`, r.yonetici!, { gerekce: GEREKCE });
      expect(ip.statusCode, ip.body).toBe(200);
      expect(await bildirimler(b.og.kid, "randevu.iptal")).toHaveLength(0);
      expect(await bildirimler(y.kid, "randevu.iptal")).toHaveLength(0);
    });

    it("uygulama rolü yeni işlevleri doğrudan çağıramaz", async () => {
      await expect(sql`SELECT bildirim.randevu_ders_metni('x', now())`).rejects.toMatchObject({ code: "42501" });
    });
  });

  describe("listeler", () => {
    it("paket listesinde branşsız sistem tanımı (telafi) yok: ekran bütün listeyi bu yüzden açamıyordu", async () => {
      expect((await sahip`SELECT count(*)::int AS n FROM paket.paket_tanimi WHERE brans_id IS NULL AND kod LIKE 'TELAFI%'`)[0]!.n).toBeGreaterThan(0);
      const y = await istek("GET", "/paketler", r.yonetici!);
      expect(y.statusCode).toBe(200);
      const l = y.json().paketler as { bransId: string | null; kod: string }[];
      expect(l.every((p) => typeof p.bransId === "string")).toBe(true);
    });

    it("sistem aktörü personel listesinde görünmez ve rolü ya da durumu değiştirilemez", async () => {
      const l = (await istek("GET", "/personel", r.super_yonetici!)).json().personel as { id: string }[];
      expect(l.length).toBeGreaterThan(0);
      expect(l.some((p) => p.id === SISTEM_AKTOR_ID)).toBe(false);
      for (const uc of ["pasiflestir", "davet"]) expect((await istek("POST", `/personel/${SISTEM_AKTOR_ID}/${uc}`, r.super_yonetici!, { gerekce: GEREKCE })).statusCode, uc).toBe(404);
      expect((await sahip`SELECT durum FROM kimlik.kullanici WHERE id = ${SISTEM_AKTOR_ID}`)).toHaveLength(1);
    });
  });
});
