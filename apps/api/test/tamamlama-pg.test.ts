import { createECDH, randomBytes, randomInt, randomUUID } from "node:crypto";
import { resolve } from "node:path";
import type { FastifyInstance } from "fastify";
import { dersHakedisi } from "@akademi/shared";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { havuzOlustur, type Sql } from "../src/cekirdek/db";
import type { YetkiKimligi } from "../src/cekirdek/yetki";
import { buildApp } from "../src/app";
import { pgDepolari } from "../src/depolar";
import { IletimServisi } from "../src/moduller/bildirim/iletim-servis";
import { pushKimligi } from "../src/moduller/bildirim/kanal-ayari";
import type { KodGonderici } from "../src/moduller/kimlik/kod-gonderici";
import type { OturumAyarlari } from "../src/moduller/kimlik/oturum-servis";
import { parolaOzetle } from "../src/moduller/kimlik/parola";
import { OtomatikIsServisi } from "../src/moduller/zamanli/otomatik-is-servis";
import { TEST_AKTOR_AYARI, testAktoruHazirla } from "./test-aktor";

// Kararlar/18: ödev (0034), bekleme listesi (0035), duyuru (0036), öğretmen hakedişi (0037). Gerçek PostgreSQL, uygulama rolü; sahip bağlantısı yalnız fikstür.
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
if (!SAHIP_URL) console.warn("[tamamlama-pg.test] DATABASE_TEST_URL/DATABASE_MIGRATE_URL yok: gerçek PostgreSQL testleri ATLANDI.");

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

describe.skipIf(!SAHIP_URL)("ödev, bekleme listesi, duyuru, hakediş (gerçek PostgreSQL, uygulama rolü)", () => {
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
  /** Dersi `dk` dakika sonrasına taşır (negatif: başlamış). Süre 60 dk. */
  const zamanla = (oturumId: string, dk: number) => sahip`
    UPDATE ders.ders_oturumu SET baslangic_at = now() + make_interval(mins => ${dk}), bitis_at = now() + make_interval(mins => ${dk + 60}), rezervasyon_kapanis_at = now() + make_interval(mins => ${dk})
     WHERE id = ${oturumId}`;
  const denetim = (nesneId: string, eylem?: string) => sahip<{ eylem: string; sonra: Record<string, unknown> | null; once: unknown; gerekce: string | null; aktor_id: string | null }[]>`
    SELECT eylem, once, sonra, gerekce, aktor_id FROM sistem.denetim_kaydi WHERE (nesne_id = ${nesneId} OR aktor_id::text = ${nesneId}) AND (${eylem ?? null}::text IS NULL OR eylem = ${eylem ?? null}) ORDER BY id`;
  const VAPID = (() => { const e = createECDH("prime256v1"); e.generateKeys(); return { VAPID_ACIK: e.getPublicKey("base64url"), VAPID_GIZLI: Buffer.concat([Buffer.alloc(32), e.getPrivateKey()]).subarray(-32).toString("base64url"), VAPID_ILETISIM: "mailto:bilgi@ornek.test" }; })();
  beforeAll(async () => {
    Object.assign(process.env, VAPID);
    sql = havuzOlustur({ url: URL_!, enFazla: 15, baglantiAyarlari: TEST_AKTOR_AYARI });
    sahip = postgres(SAHIP_URL!, { max: 4, onnotice: () => {} });
    await testAktoruHazirla(sahip as unknown as import("postgres").Sql);
    ozet = await parolaOzetle(PAROLA, { N: 2 ** 10, r: 8, p: 1 });
    app = await buildApp({
      sql, depolar: pgDepolari(sql), oturum: { gonderici: new Gonderici(), sql, ayarlar: { sinirlar: SINIRLAR } },
      kimlikCozucu: (i) => { const id = i.headers["x-test-kullanici"]; const o = i.headers["x-test-oturum"];
        return typeof id === "string" ? cozucu(id).then((k) => (k && typeof o === "string" ? { ...k, oturumId: o } : k)) : null; },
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
  const bakiye = async (paketId: string) => (await sahip<{ b: number }[]>`SELECT bakiye::int AS b FROM paket.hak_bakiye WHERE ogrenci_paketi_id = ${paketId}`)[0]!.b;
  const kucuk = () => ogrenci({ dogum: "2016-01-01", hesap: false });
  const ergen = () => ogrenci({ dogum: "2011-01-01" });

  const bildirimler = (kid: string, olay: string) => sahip<{ metin: string; hedef_yol: string | null }[]>`SELECT metin, hedef_yol FROM bildirim.bildirim WHERE alici_id = ${kid} AND olay = ${olay} ORDER BY olusma_at`;

  describe("ödev", () => {
    const yaz = (kok: string, id: string, kim: string, g: unknown = { metin: "Sayfa 12, 1-10 arası sorular", sonTarih: null }) => istek("PUT", `${kok}/${id}/odev`, kim, g);
    it("öğretmen verir: öğrenci ve velisi görür, bildirim bir kez gider, değişiklik yeniden bildirmez; yaptım işareti öğretmende görünür", async () => {
      const o = await dersKur(); const v = await veli(); const c = await kucuk(); await bagla(v, c); const y = await ogrenci(); const iptalli = await ogrenci();
      await randevuYaz(o.id, c.id); await randevuYaz(o.id, y.id); await randevuYaz(o.id, iptalli.id, "iptal");
      const yok = await istek("GET", `/ogretmen/dersler/${o.id}/odev`, o.og.kid);
      expect(yok.json()).toEqual({ verilebilir: true, odev: null, ogrenciler: [] });
      const w = await yaz("/ogretmen/dersler", o.id, o.og.kid);
      expect(w.statusCode, w.body).toBe(200);
      expect(w.json().odev).toMatchObject({ metin: "Sayfa 12, 1-10 arası sorular", sonTarih: null });
      expect(w.json().ogrenciler).toHaveLength(2);
      expect((await yaz("/ogretmen/dersler", o.id, o.og.kid, { metin: "Yeni metin", sonTarih: null })).statusCode).toBe(200);
      expect(await bildirimler(y.kid, "odev.verildi")).toMatchObject([{ hedef_yol: "/odevlerim" }]);
      const vb = await bildirimler(v.kid, "odev.verildi");
      expect(vb).toHaveLength(1);
      expect(vb[0]!.hedef_yol).toBe("/cocuk-odevler");
      expect(vb[0]!.metin).not.toContain("Sayfa 12");
      expect(await bildirimler(iptalli.kid, "odev.verildi")).toHaveLength(0);

      const l = (await istek("GET", "/odevlerim", y.kid)).json();
      expect(l.odevler).toMatchObject([{ oturumId: o.id, metin: "Yeni metin", yapildiAt: null, isaretlenebilir: true, ogretmenAd: "Fatma Demir" }]);
      expect((await istek("GET", "/odevlerim", iptalli.kid)).json().odevler).toEqual([]);
      for (let i = 0; i < 2; i += 1) expect((await istek("PUT", `/odevlerim/${o.id}/yapildi`, y.kid, { yapildi: true })).statusCode).toBe(200);
      expect((await istek("PUT", `/cocuklarim/${c.id}/odevler/${o.id}/yapildi`, v.kid, { yapildi: true })).statusCode).toBe(200);
      const g = (await istek("GET", `/ders-oturumlari/${o.id}/odev`, r.planlama!)).json().ogrenciler as { yapildiAt: string | null }[];
      expect(g.every((x) => x.yapildiAt !== null)).toBe(true);
      await istek("PUT", `/odevlerim/${o.id}/yapildi`, y.kid, { yapildi: false });
      expect((await istek("GET", "/odevlerim", y.kid)).json().odevler[0].yapildiAt).toBeNull();
      expect((await denetim(o.id)).map((d) => d.eylem).filter((e) => e.startsWith("odev."))).toEqual(["odev.verildi", "odev.degistirildi"]);
      expect(JSON.stringify(await denetim(o.id))).not.toContain("Yeni metin");
      // kaldırılıp yeniden verilen ödevde eski işaret kalmaz
      expect((await istek("POST", `/ogretmen/dersler/${o.id}/odev/kaldir`, o.og.kid)).json().odev).toBeNull();
      expect((await istek("GET", "/odevlerim", y.kid)).json().odevler).toEqual([]);
      expect((await istek("PUT", `/odevlerim/${o.id}/yapildi`, y.kid, { yapildi: true })).statusCode).toBe(404);
      const yn = (await yaz("/ders-oturumlari", o.id, r.planlama!)).json();
      expect(yn.ogrenciler.every((x: { yapildiAt: string | null }) => x.yapildiAt === null)).toBe(true);
    });

    it("sınır: başka öğretmen 404, yetkisiz roller 403, başkasının ödevi 404, 13-17 velisi yalnız görür, iptal ders ve kötü tarih 400", async () => {
      const o = await dersKur(); const baska = await ogretmen(); const v = await veli(); const er = await ergen(); await bagla(v, er); const yabanci = await ogrenci(); const yetiskin = await ogrenci(); await bagla(v, yetiskin);
      await randevuYaz(o.id, er.id); await randevuYaz(o.id, yetiskin.id);
      expect((await yaz("/ogretmen/dersler", o.id, baska.kid)).statusCode).toBe(404);
      expect((await istek("GET", `/ogretmen/dersler/${o.id}/odev`, baska.kid)).statusCode).toBe(404);
      for (const k of [er.kid, v.kid]) expect((await yaz("/ogretmen/dersler", o.id, k)).statusCode).toBe(403);
      for (const k of [r.finans!, r.destek!, o.og.kid]) expect((await yaz("/ders-oturumlari", o.id, k)).statusCode).toBe(403);
      expect((await yaz("/ogretmen/dersler", o.id, o.og.kid)).statusCode).toBe(200);
      expect((await istek("GET", `/cocuklarim/${er.id}/odevler`, v.kid)).json().odevler).toMatchObject([{ isaretlenebilir: false }]);
      expect((await istek("PUT", `/cocuklarim/${er.id}/odevler/${o.id}/yapildi`, v.kid, { yapildi: true })).statusCode).toBe(404);
      for (const id of [yetiskin.id, yabanci.id, YOK, "kotu"]) expect((await istek("GET", `/cocuklarim/${id}/odevler`, v.kid)).statusCode, id).toBe(404);
      expect((await istek("PUT", `/odevlerim/${o.id}/yapildi`, yabanci.kid, { yapildi: true })).statusCode).toBe(404);
      for (const g of [{ metin: " ", sonTarih: null }, { metin: "x".repeat(2001), sonTarih: null }, { metin: "a", sonTarih: "2020-01-01" }, { metin: "a", sonTarih: "2099-01-01" }, { metin: "a\u0000b", sonTarih: null }])
        expect((await yaz("/ogretmen/dersler", o.id, o.og.kid, g)).statusCode, JSON.stringify(g).slice(0, 60)).toBe(400);
      await sahip`UPDATE ders.ders_oturumu SET durum = 'iptal', iptal_kaynak = 'akademi', iptal_gerekce = 'test' WHERE id = ${o.id}`;
      expect((await yaz("/ogretmen/dersler", o.id, o.og.kid)).json().parametreler).toMatchObject({ kural: "ODEV_UYGUN_DEGIL" });
      expect((await istek("GET", "/odevlerim", er.kid)).json().odevler).toEqual([]);
    });
  });

  describe("bekleme listesi", () => {
    const bekle = (oturumId: string, kim: string, beklemede = true) => istek("PUT", `/ders-bul/${oturumId}/bekleme`, kim, { beklemede });
    const isle = () => new OtomatikIsServisi(sql, pgDepolari(sql)).beklemeBildir();
    const doluDers = async () => { const o = await dersKur({ min: 1, max: 1 }); const dolduran = await ogrenci(); const rv = await randevuYaz(o.id, dolduran.id); return { ...o, rv }; };

    it("dolu derse girilir, yer açılınca bir kez bildirilir, yeniden dolup boşalınca yine bildirilir, randevu alınca kayıt biter; hak düşmez", async () => {
      const o = await doluDers(); const y = await ogrenci(); const paket = await hakVer(y.id);
      const w = await bekle(o.id, y.kid); expect(w.statusCode, w.body).toBe(200); expect((await bekle(o.id, y.kid)).statusCode).toBe(200);
      const satir = async () => (await istek("GET", "/ders-bul", y.kid)).json().dersler.find((d: { oturumId: string }) => d.oturumId === o.id);
      expect(await satir()).toMatchObject({ kalanYer: 0, beklemede: true });
      expect((await istek("GET", `/ders-oturumlari/${o.id}/bekleyenler`, r.planlama!)).json().bekleyenler).toMatchObject([{ ogrenciId: y.id, bildirildiAt: null }]);
      await isle();
      expect(await bildirimler(y.kid, "bekleme.yer_acildi")).toHaveLength(0);
      const dur = (d: string) => sahip`UPDATE ders.randevu SET durum = ${d}, iptal_at = CASE WHEN ${d}::text = 'iptal' THEN now() END WHERE id = ${o.rv}`;
      await dur("iptal"); await isle(); await isle();
      expect(await bildirimler(y.kid, "bekleme.yer_acildi")).toMatchObject([{ hedef_yol: "/ders-bul" }]);
      const yeni = await ogrenci(); const r2 = await randevuYaz(o.id, yeni.id); await isle();
      await sahip`UPDATE ders.randevu SET durum = 'iptal', iptal_at = now() WHERE id = ${r2}`; await isle();
      expect(await bildirimler(y.kid, "bekleme.yer_acildi")).toHaveLength(2);
      expect(await bakiye(paket)).toBe(3);
      expect((await istek("POST", "/randevularim", y.kid, { oturumId: o.id })).statusCode).toBe(201);
      expect(await sahip`SELECT 1 FROM ders.bekleme WHERE oturum_id = ${o.id}`).toHaveLength(0);
    });

    it("sınır: yer varken, randevusu varken, kapanmış ve olmayan derste girilmez; 13 altında veli girer; çıkış yinelenebilir; kapanan ders temizlenir", async () => {
      const bos = await dersKur(); const o = await doluDers(); const y = await ogrenci();
      expect((await bekle(bos.id, y.kid)).json().parametreler).toMatchObject({ kural: "BEKLEME_YER_VAR" });
      expect((await bekle(YOK, y.kid)).statusCode).toBe(404);
      const o2 = await dersKur({ min: 1, max: 1 }); await randevuYaz(o2.id, y.id);
      expect((await bekle(o2.id, y.kid)).json().parametreler).toMatchObject({ kural: "ZATEN_RANDEVU" });
      const v = await veli(); const c = await kucuk(); await bagla(v, c); const er = await ergen(); await bagla(v, er);
      const vb = (id: string, b = true) => istek("PUT", `/cocuklarim/${id}/ders-bul/${o.id}/bekleme`, v.kid, { beklemede: b });
      expect((await vb(c.id)).statusCode).toBe(200);
      expect((await vb(er.id)).statusCode).toBe(403);
      expect((await vb(YOK)).statusCode).toBe(404);
      for (const k of [o.og.kid, r.planlama!, v.kid]) expect((await bekle(o.id, k)).statusCode).toBe(403);
      for (const k of [o.og.kid, y.kid]) expect((await istek("GET", `/ders-oturumlari/${o.id}/bekleyenler`, k)).statusCode).toBe(403);
      await sahip`UPDATE ders.randevu SET durum = 'iptal', iptal_at = now() WHERE id = ${o.rv}`; await isle();
      const b = await bildirimler(v.kid, "bekleme.yer_acildi");
      expect(b).toMatchObject([{ hedef_yol: "/cocuk-ders-bul" }]);
      expect((await vb(c.id, false)).json()).toEqual({ beklemede: false });
      expect((await vb(c.id, false)).statusCode).toBe(200);
      const k = await doluDers(); expect((await bekle(k.id, y.kid)).statusCode).toBe(200);
      await zamanla(k.id, -10); await isle();
      expect(await sahip`SELECT 1 FROM ders.bekleme WHERE oturum_id = ${k.id}`).toHaveLength(0);
      expect((await bekle(k.id, y.kid)).json().parametreler).toMatchObject({ kural: "RANDEVU_KAPALI" });
    });

    it("aynı anda 11 derse girme isteği: en çok 10 kayıt", async () => {
      const y = await ogrenci(); const d = [];
      for (let i = 0; i < 11; i += 1) d.push(await doluDers());
      const s = await Promise.all(d.map((o) => bekle(o.id, y.kid)));
      expect(s.filter((x) => x.statusCode === 200)).toHaveLength(10);
      expect(s.find((x) => x.statusCode !== 200)!.json().parametreler).toMatchObject({ kural: "BEKLEME_SINIRI" });
    }, 60_000);
  });

  describe("duyuru", () => {
    const g = (ek: object) => ({ baslik: "Bayram tatili", metin: "Pazartesi ders yok.", hedef: "herkes", kursId: null, ...ek });
    it("kurs hedefi: yalnız o kursun öğrencisi ve 18 altı velisi alır; sayı önizlemeyle aynı; geçmiş ve denetim yazılır", async () => {
      const o = await dersKur(); const [{ kurs_id }] = await sahip<{ kurs_id: string }[]>`SELECT kurs_id FROM ders.ders_oturumu WHERE id = ${o.id}` as unknown as [{ kurs_id: string }];
      const v = await veli(); const c = await kucuk(); await bagla(v, c); await randevuYaz(o.id, c.id);
      const y = await ogrenci(); await randevuYaz(o.id, y.id); const vy = await veli(); await bagla(vy, y);
      const pasif = await ogrenci(); await randevuYaz(o.id, pasif.id); await sahip`UPDATE kimlik.kullanici SET durum = 'pasif' WHERE id = ${pasif.kid}`;
      const disarida = await ogrenci();
      expect((await istek("POST", "/duyurular/alici-sayisi", r.destek!, { hedef: "kurs", kursId: kurs_id })).json()).toEqual({ aliciSayisi: 2 });
      const s = await istek("POST", "/duyurular", r.destek!, g({ hedef: "kurs", kursId: kurs_id }));
      expect(s.statusCode, s.body).toBe(201);
      expect(s.json().duyuru).toMatchObject({ aliciSayisi: 2, hedef: "kurs", gonderenAd: "Ayşe Test" });
      for (const k of [v.kid, y.kid]) expect(await bildirimler(k, "duyuru")).toMatchObject([{ metin: "Pazartesi ders yok.", hedef_yol: null }]);
      for (const k of [vy.kid, pasif.kid, disarida.kid, o.og.kid]) expect(await bildirimler(k, "duyuru")).toHaveLength(0);
      expect((await istek("GET", "/duyurular", r.finans!)).json().duyurular[0].id).toBe(s.json().duyuru.id);
      expect((await denetim(s.json().duyuru.id, "duyuru.gonderildi"))[0]!.sonra).toMatchObject({ aliciSayisi: 2 });
    });

    it("hedef türleri doğru kişilere gider; aynı anahtar ikinci duyuru üretmez", async () => {
      const v = await veli(); const c = await kucuk(); await bagla(v, c); const y = await ogrenci(); const og = await ogretmen();
      const beklenen: [string, string[]][] = [["ogrenciler", [y.kid]], ["veliler", [v.kid]], ["ogretmenler", [og.kid]]];
      for (const [hedef, alan] of beklenen) {
        const baslik = benzersiz("Duyuru"); const anahtar = randomUUID();
        const gonder = () => app.inject({ method: "POST", url: "/duyurular", headers: { "x-test-kullanici": r.yonetici!, "idempotency-key": anahtar }, payload: g({ hedef, baslik }) });
        expect((await gonder()).statusCode).toBe(201); await gonder();
        expect(await sahip`SELECT 1 FROM bildirim.duyuru WHERE baslik = ${baslik}`).toHaveLength(1);
        for (const k of [y.kid, v.kid, og.kid]) expect(await sahip`SELECT 1 FROM bildirim.bildirim WHERE alici_id = ${k} AND baslik = ${baslik}`, `${hedef}`).toHaveLength(alan.includes(k) ? 1 : 0);
      }
    });

    it("sınır: yetkisiz 403 (planlama ve finans yalnız görür), alıcısız kurs 400, biçim 400; DB işlevi de yetki arar", async () => {
      const y = await ogrenci(); const og = await ogretmen(); const v = await veli();
      for (const k of [r.planlama!, r.finans!, y.kid, og.kid, v.kid]) expect((await istek("POST", "/duyurular", k, g({}))).statusCode).toBe(403);
      for (const k of [y.kid, og.kid, v.kid]) expect((await istek("GET", "/duyurular", k)).statusCode).toBe(403);
      const bos = (await istek("POST", "/kurslar", r.planlama!, { bransId: og.bransId, ad: benzersiz("Kurs"), varsayilanTur: "grup", varsayilanSureDk: 60, varsayilanMin: 1, varsayilanMax: 8 })).json().kurs.id;
      expect((await istek("POST", "/duyurular", r.yonetici!, g({ hedef: "kurs", kursId: bos }))).json().parametreler).toMatchObject({ kural: "DUYURU_ALICI_YOK" });
      for (const x of [{ baslik: "a" }, { metin: "x".repeat(501) }, { hedef: "kurs" }, { kursId: bos }, { hedef: "personel" }]) expect((await istek("POST", "/duyurular", r.yonetici!, g(x))).statusCode, JSON.stringify(x).slice(0, 40)).toBe(400);
      await expect(sql.begin(async (tx) => {
        await tx`SELECT set_config('app.aktor_id', ${r.planlama!}, true)`;
        await tx`SELECT bildirim.duyuru_gonder('Deneme', 'Deneme metni', 'herkes', NULL)`;
      })).rejects.toMatchObject({ constraint_name: "duyuru_yetki" });
      await expect(sql`SELECT * FROM bildirim.duyuru_alicilari('herkes', NULL)`).rejects.toMatchObject({ code: "42501" });
    });
  });

  describe("öğretmen hakedişi", () => {
    const ucret = (kim: string, ogretmenId: string, ek: object = {}) => istek("POST", "/rapor/hakedis/ucretler", kim, { ogretmenId, tur: "grup", saatKurus: 60_000, gecerliBas: "2026-01-01", ...ek });
    const tamamla = (id: string, gun: string, sure: number) => sahip`
      UPDATE ders.ders_oturumu SET baslangic_at = ${`${gun}T23:30:00+03:00`}::timestamptz, sure_dk = ${sure}, bitis_at = ${`${gun}T23:30:00+03:00`}::timestamptz + make_interval(mins => ${sure}),
             rezervasyon_kapanis_at = ${`${gun}T23:30:00+03:00`}::timestamptz, durum = 'tamamlandi', tamamlanma_at = now() WHERE id = ${id}`;
    const satir = async (ogretmenId: string, bas: string, bit: string, kim = r.finans!) => {
      const y = await istek("GET", `/rapor/hakedis?bas=${bas}&bit=${bit}`, kim); expect(y.statusCode, y.body).toBe(200);
      return y.json().ogretmenler.find((x: { ogretmenId: string }) => x.ogretmenId === ogretmenId);
    };

    it("yalnız tamamlanan dersler, ders günündeki (Türkiye) ücretle; ücretsiz ders işaretlenir; aynı tarihli yeni satır eskisini geçer", async () => {
      const o = await dersKur();
      expect(await satir(o.og.id, "2026-03-01", "2026-03-31")).toMatchObject({ dersSayisi: 0, kurus: 0, ucret: { bireysel: null, grup: null } });
      await tamamla(o.id, "2026-03-10", 90);
      expect(await satir(o.og.id, "2026-03-10", "2026-03-10")).toMatchObject({ dersSayisi: 1, dakika: 90, kurus: 0, ucretsizDers: 1 });
      expect(await satir(o.og.id, "2026-03-11", "2026-03-11")).toMatchObject({ dersSayisi: 0 });
      expect((await ucret(r.finans!, o.og.id, { saatKurus: 33_333 })).statusCode).toBe(201);
      expect(await satir(o.og.id, "2026-03-10", "2026-03-10")).toMatchObject({ kurus: dersHakedisi(33_333, 90), ucretsizDers: 0 });
      expect((await ucret(r.finans!, o.og.id)).statusCode).toBe(201);
      expect(await satir(o.og.id, "2026-03-10", "2026-03-10")).toMatchObject({ kurus: 90_000, ucret: { bireysel: null, grup: { saatKurus: 60_000, gecerliBas: "2026-01-01" } } });
      // ders gününün ertesinden geçerli zam geçmişi değiştirmez; ders gününden geçerli olan değiştirir
      await ucret(r.finans!, o.og.id, { saatKurus: 80_000, gecerliBas: "2026-03-11" });
      expect((await satir(o.og.id, "2026-03-10", "2026-03-10")).kurus).toBe(90_000);
      await ucret(r.finans!, o.og.id, { saatKurus: 80_000, gecerliBas: "2026-03-10" });
      expect((await satir(o.og.id, "2026-03-10", "2026-03-10")).kurus).toBe(120_000);
      expect((await denetim(o.og.id, "ogretmen_ucreti.eklendi")).length).toBe(4);
    });

    it("sınır: planlama, destek, öğretmen görmez ve yazmaz; yazma yeniden doğrulama ister; geçersiz değer 400, olmayan öğretmen 404; satır değişmez", async () => {
      const og = await ogretmen();
      for (const k of [r.planlama!, r.destek!, og.kid]) {
        expect((await istek("GET", "/rapor/hakedis", k)).statusCode).toBe(403);
        expect((await ucret(k, og.id)).statusCode).toBe(403);
      }
      dogrulamasiz.add(r.finans!);
      try { expect((await ucret(r.finans!, og.id)).statusCode).toBe(403); } finally { dogrulamasiz.delete(r.finans!); }
      for (const x of [{ saatKurus: -1 }, { saatKurus: 1.5 }, { saatKurus: 10_000_001 }, { gecerliBas: "2019-12-31" }, { tur: "ozel" }]) expect((await ucret(r.finans!, og.id, x)).statusCode, JSON.stringify(x)).toBe(400);
      expect((await ucret(r.finans!, YOK)).statusCode).toBe(404);
      const oku = (kim: string) => sql.begin(async (tx) => { await tx`SELECT set_config('app.aktor_id', ${kim}, true)`; return tx`SELECT 1 FROM kisi.ogretmen_ucreti`; });
      await ucret(r.finans!, og.id);
      expect((await oku(r.finans!)).length).toBeGreaterThan(0);
      for (const k of [r.planlama!, og.kid]) expect(await oku(k)).toHaveLength(0);
      await expect(sql`UPDATE kisi.ogretmen_ucreti SET saat_kurus = 1`).rejects.toMatchObject({ code: "42501" });
      await expect(sahip`UPDATE kisi.ogretmen_ucreti SET saat_kurus = 1 WHERE ogretmen_id = ${og.id}`).rejects.toThrow();
    });
  });

  describe("dersin açılması için eksik kişi", () => {
    it("öğrenci ve velisi kendi grup dersinde yalnız eksik sayıyı görür; sayı tamamlanınca, birebir derste ve geçmiş derste boş", async () => {
      const o = await dersKur({ min: 3, max: 5 });
      const a = await ergen(); const v = await veli(); await bagla(v, a);
      await randevuYaz(o.id, a.id);
      const ogr = async () => (await istek("GET", "/randevularim", a.kid)).json().randevular.find((x: { oturumId: string }) => x.oturumId === o.id);
      const vel = async () => (await istek("GET", `/cocuklarim/${a.id}/program?kapsam=yaklasan`, v.kid)).json().dersler[0];
      expect((await ogr()).eksikKisi).toBe(2);
      expect((await vel()).eksikKisi).toBe(2);
      for (let i = 0; i < 2; i++) await randevuYaz(o.id, (await ogrenci()).id);
      expect((await ogr()).eksikKisi).toBeNull();
      expect((await vel()).eksikKisi).toBeNull();
      await zamanla(o.id, -10);
      expect((await ogr()).eksikKisi).toBeNull();
    });
  });

  describe("hakkın branş ve tür dökümü", () => {
    it("öğrenci, velisi ve yönetim aynı dökümü görür; süresi dolan ve biten paket dökümde yoktur", async () => {
      const a = await ergen(); const v = await veli(); await bagla(v, a);
      const og = await ogretmen();
      const [b] = await sahip<{ ad: string }[]>`SELECT ad FROM ders.brans WHERE id = ${og.bransId}`;
      await hakVer(a.id, 4);
      const p2 = await hakVer(a.id, 2);
      await sahip`UPDATE paket.ogrenci_paketi SET brans_id = ${og.bransId}, ders_turu = 'bireysel', bitis_at = now() + interval '20 days' WHERE id = ${p2}`;
      const p3 = await hakVer(a.id, 7);
      await sahip`UPDATE paket.ogrenci_paketi SET baslangic_at = now() - interval '9 days', bitis_at = now() - interval '1 day' WHERE id = ${p3}`;
      const beklenen = [{ bransAd: b!.ad, dersTuru: "bireysel", adet: 2, bitisAt: expect.any(String) }, { bransAd: null, dersTuru: "grup", adet: 4, bitisAt: expect.any(String) }];
      const c = (await istek("GET", "/cocuklarim", v.kid)).json().cocuklar[0];
      expect(c.haklar).toEqual(beklenen);
      expect(c.kalanHak).toBe(6);
      const y = (await istek("GET", `/ogrenciler/${a.id}`, r.yonetici!)).json().ogrenci;
      expect(y.haklar).toEqual(beklenen);
      expect(y.kullanilabilirHak).toBe(6);
      const paketler = (await istek("GET", "/paketlerim", a.kid)).json().paketler as { id: string; bransAd: string | null }[];
      expect(paketler.find((x) => x.id === p2)!.bransAd).toBe(b!.ad);
      expect(paketler.filter((x) => x.id !== p2).every((x) => x.bransAd === null)).toBe(true);
    });
  });

  describe("dış bildirim iletimi (0040)", () => {
    /** Worker bağlantısı: test havuzunun aksine aktörü yoktur (canlıdaki gibi). */
    let isci: Sql;
    beforeAll(() => { isci = havuzOlustur({ url: URL_!, enFazla: 4 }); });
    afterAll(() => isci.end({ timeout: 5 }));
    const oturumAc = async (kid: string) => (await sahip<{ id: string }[]>`
      INSERT INTO kimlik.oturum (kullanici_id, belirtec_ozet, istemci, bitis_at) VALUES (${kid}, ${randomBytes(32).toString("hex")}, 'web', now() + interval '1 day') RETURNING id`)[0]!.id;
    const cihaz = () => { const e = createECDH("prime256v1"); e.generateKeys(); return { adres: `https://fcm.googleapis.com/fcm/send/${randomUUID()}`, acikAnahtar: e.getPublicKey("base64url"), gizli: randomBytes(16).toString("base64url") }; };
    const abone = (kid: string, oturum: string | null, c: unknown, yol = "/bildirimlerim/abonelik") => app.inject({ method: "POST", url: yol, headers: { "x-test-kullanici": kid, ...(oturum ? { "x-test-oturum": oturum } : {}) }, payload: c as object });
    const bildir = (kid: string, olay = "ders.iptal") => sahip`SELECT bildirim.gonder(${kid}, ${olay}, 'Başlık', 'Metin', '/randevularim', ${randomUUID()})`;
    /** Başka testlerin bildirimleri de alınabilir: yalnız bu cihaza giden istek sayılır. */
    async function tur(durum = 201) {
      const giden: string[] = [];
      const s = new IletimServisi(isci, pushKimligi(VAPID), null, undefined, (async (u: string) => { giden.push(u); return new Response(null, { status: durum }); }) as unknown as typeof fetch);
      await s.calistir();
      return (c: { adres: string }) => giden.filter((u) => u === c.adres).length;
    }

    it("abone olan cihaza yeni bildirim bir kez gider; eski ve okunmuş bildirim gitmez; bırakınca durur", async () => {
      const k = await kullanici("ogrenci"); const o = await oturumAc(k.id); const c = cihaz();
      await bildir(k.id);
      expect((await abone(k.id, o, c)).statusCode).toBe(200);
      expect((await tur())(c)).toBe(0);
      await bildir(k.id);
      expect((await tur())(c)).toBe(1);
      expect((await tur())(c)).toBe(0);
      await bildir(k.id); await sahip`UPDATE bildirim.bildirim SET okundu_at = now() WHERE alici_id = ${k.id} AND okundu_at IS NULL`;
      expect((await tur())(c)).toBe(0);
      expect((await abone(k.id, o, { adres: c.adres }, "/bildirimlerim/abonelik/birak")).statusCode).toBe(200);
      await bildir(k.id);
      expect((await tur())(c)).toBe(0);
    });

    it("çıkış yapılmış oturuma ve pasif hesaba gitmez; aynı tarayıcıda giren başka kişi eskisinin bildirimini almaz", async () => {
      const a = await kullanici("ogrenci"); const y = await kullanici("veli"); const c = cihaz();
      const oa = await oturumAc(a.id); const oy = await oturumAc(y.id);
      await abone(a.id, oa, c);
      await abone(y.id, oy, c);
      await bildir(a.id);
      expect((await tur())(c)).toBe(0);
      await bildir(y.id);
      expect((await tur())(c)).toBe(1);
      await bildir(y.id); await sahip`UPDATE kimlik.kullanici SET durum = 'pasif' WHERE id = ${y.id}`;
      expect((await tur())(c)).toBe(0);
      await sahip`UPDATE kimlik.kullanici SET durum = 'aktif' WHERE id = ${y.id}`; await sahip`UPDATE kimlik.oturum SET iptal_at = now() WHERE id = ${oy}`;
      expect((await tur())(c)).toBe(0);
      expect(await new IletimServisi(isci, null, null).temizle()).toBeGreaterThan(0);
      expect(await sahip`SELECT 1 FROM bildirim.abonelik WHERE adres = ${c.adres}`).toHaveLength(0);
    });

    it("başkasının oturumuna, kapalı oturuma, iç ağ adresine ve oturumsuz isteğe abonelik açılmaz; başkasının cihazı bırakılamaz", async () => {
      const a = await kullanici("ogrenci"); const y = await kullanici("ogrenci"); const oa = await oturumAc(a.id); const c = cihaz();
      expect((await abone(y.id, oa, c)).statusCode).toBe(401);
      expect((await abone(a.id, null, c)).statusCode).toBe(401);
      for (const adres of ["https://10.77.77.2/x", "http://fcm.googleapis.com/x", "https://ornek.test/x"]) expect((await abone(a.id, oa, { ...c, adres })).statusCode).toBe(400);
      expect((await abone(a.id, oa, c)).statusCode).toBe(200);
      await abone(y.id, null, { adres: c.adres }, "/bildirimlerim/abonelik/birak");
      expect(await sahip`SELECT 1 FROM bildirim.abonelik WHERE adres = ${c.adres}`).toHaveLength(1);
      for (let i = 0; i < 11; i++) await abone(a.id, oa, cihaz());
      expect(await sahip`SELECT 1 FROM bildirim.abonelik WHERE kullanici_id = ${a.id}`).toHaveLength(10);
      await sahip`UPDATE kimlik.oturum SET iptal_at = now() WHERE id = ${oa}`;
      expect((await abone(a.id, oa, cihaz())).statusCode).toBe(401);
    });

    it("uygulama rolü tabloları okuyamaz; kullanıcı isteği içinden worker işlevi adres vermez", async () => {
      const a = await kullanici("ogrenci"); const oa = await oturumAc(a.id); await abone(a.id, oa, cihaz()); await bildir(a.id);
      for (const t of ["abonelik", "tercih", "teslimat"]) await expect(sql.unsafe(`SELECT * FROM bildirim.${t}`)).rejects.toMatchObject({ code: "42501" });
      await expect(sql`SELECT * FROM bildirim.gecerli_abonelikler(${a.id})`).rejects.toMatchObject({ code: "42501" });
      const icerden = await sql.begin(async (tx) => { await tx`SELECT set_config('app.aktor_id', ${a.id}, true)`; return tx`SELECT * FROM bildirim.teslim_al('push', 200)`; });
      expect(icerden).toHaveLength(0);
    });

    it("geçici hata en çok 3 kez denenir; tarayıcı aboneliği kaldırdıysa kayıt silinir; aynı anda iki tur tek gönderim yapar", async () => {
      const k = await kullanici("ogrenci"); const o = await oturumAc(k.id); const c = cihaz();
      await abone(k.id, o, c); await bildir(k.id);
      const ileri = () => sahip`UPDATE bildirim.teslimat t SET sonraki_at = now() - interval '1 second' FROM bildirim.bildirim b WHERE b.id = t.bildirim_id AND b.alici_id = ${k.id}`;
      for (let i = 0; i < 3; i++) { expect((await tur(500))(c)).toBe(1); await ileri(); }
      expect((await tur(500))(c)).toBe(0);
      await bildir(k.id);
      const [x, y] = await Promise.all([tur(), tur()]);
      expect(x(c) + y(c)).toBe(1);
      await bildir(k.id);
      expect((await tur(410))(c)).toBe(1);
      expect(await sahip`SELECT 1 FROM bildirim.abonelik WHERE adres = ${c.adres}`).toHaveLength(0);
    });

    it("e-posta: yalnız önemli olaylar, kapatana ve pasif hesaba gitmez; tercih kişiseldir", async () => {
      const giden: { kime: string; metin: string }[] = [];
      const s = new IletimServisi(isci, null, { adres: "https://ornek.test", saglayici: { gonder: async (kime: string, _k: string, metin: string) => { giden.push({ kime, metin }); } } } as never);
      const [a, y, z] = [await kullanici("ogrenci"), await kullanici("ogrenci"), await kullanici("ogrenci", { durum: "pasif" })];
      expect((await abone(y.id, null, { eposta: false }, "/bildirimlerim/tercih")).json()).toMatchObject({ eposta: false });
      expect((await istek("GET", "/bildirimlerim/ayarlar", y.id)).json()).toEqual({ cihazAnahtari: VAPID.VAPID_ACIK, epostaKanali: false, eposta: false });
      expect((await istek("GET", "/bildirimlerim/ayarlar", a.id)).json().eposta).toBe(true);
      for (const k of [a, y, z]) { await bildir(k.id); await bildir(k.id, "odev.verildi"); }
      // Turda en çok 100 bildirim gider; ortak veritabanında başka testlerin bekleyenleri olabilir.
      for (let i = 0; i < 50; i++) { const r = await s.calistir(); if (r.gonderilen + r.basarisiz === 0) break; }
      expect(giden.filter((g) => g.kime === a.eposta)).toEqual([{ kime: a.eposta, metin: expect.stringContaining("Ayrıntı: https://ornek.test/randevularim") }]);
      expect(giden.filter((g) => [y.eposta, z.eposta].includes(g.kime))).toHaveLength(0);
    });
  });
});
