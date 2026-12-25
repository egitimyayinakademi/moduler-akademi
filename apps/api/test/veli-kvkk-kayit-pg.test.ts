import { randomInt, randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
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
import type { KartFormuIstegi, KartOdemeSaglayici, KartSonucuHam } from "../src/moduller/paket/iyzico";
import { OtomatikIsServisi } from "../src/moduller/zamanli/otomatik-is-servis";
import { TEST_AKTOR_AYARI, testAktoruHazirla } from "./test-aktor";

// Kararlar/17: velinin randevu alması ve ödemesi, KVKK metni, ders kaydı. Gerçek PostgreSQL, uygulama rolü; sahip bağlantısı yalnız fikstür.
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
if (!SAHIP_URL) console.warn("[veli-kvkk-kayit-pg.test] DATABASE_TEST_URL/DATABASE_MIGRATE_URL yok: gerçek PostgreSQL testleri ATLANDI.");

const PAROLA = "Test-parola-1";
const COK = { limit: 1_000_000, pencereSn: 900 };
const SINIRLAR: OturumAyarlari["sinirlar"] = {
  giris_hesap: COK, giris_hesap_ip: COK, giris_ip: COK, kod_ip: COK, yeniden_hesap: COK, davet_ip: COK, kod_telefon: COK, parola_ip: COK, parola_hesap: COK,
};
const YOK = "00000000-0000-4000-8000-000000000000";
const ODA = "https://zoom.us/j/1234567890";
const KAYIT = "https://us02web.zoom.us/rec/share/GIZLI-kayit";
const GEREKCE = "Test gerekçesi";
const yeniTelefon = () => `+905${String(randomInt(1e9)).padStart(9, "0")}`;
const yeniEposta = () => `ae.${randomUUID().slice(0, 12)}@ornek.test`;
const benzersiz = (on: string) => `${on} ${randomUUID().slice(0, 8)}`;
const sonra = (saat: number) => new Date(Date.now() + saat * 3_600_000).toISOString();

class Gonderici implements KodGonderici {
  readonly yalnizGelistirme = false;
  async gonder() { /* kullanılmıyor */ }
}
class SahteIyzico implements KartOdemeSaglayici {
  formlar: KartFormuIstegi[] = [];
  async formBaslat(i: KartFormuIstegi) {
    this.formlar.push(i);
    const token = `tok${randomUUID().replace(/-/g, "")}`;
    return { token, odemeSayfasiUrl: `https://sandbox-cpp.iyzipay.com/?token=${token}` };
  }
  async sonucGetir(_t: string, denemeId: string): Promise<KartSonucuHam> {
    return { basarili: true, odenenKurus: this.formlar.find((f) => f.denemeId === denemeId)!.tutarKurus, odemeNo: String(randomInt(1e9)), hata: null };
  }
}

describe.skipIf(!SAHIP_URL)("veli işlemleri, KVKK metni, ders kaydı (gerçek PostgreSQL, uygulama rolü)", () => {
  let sql: Sql;
  let sahip: postgres.Sql;
  /** Kimlik `x-test-kullanici` ile (iş uçları). */
  let app: FastifyInstance;
  const iyz = new SahteIyzico();
  let dizin = "";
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
  beforeAll(async () => {
    sql = havuzOlustur({ url: URL_!, enFazla: 15, baglantiAyarlari: TEST_AKTOR_AYARI });
    sahip = postgres(SAHIP_URL!, { max: 4, onnotice: () => {} });
    await testAktoruHazirla(sahip as unknown as import("postgres").Sql);
    ozet = await parolaOzetle(PAROLA, { N: 2 ** 10, r: 8, p: 1 });
    dizin = mkdtempSync(join(tmpdir(), "akademi-veli-test-"));
    app = await buildApp({
      sql, depolar: pgDepolari(sql, { dekontDizin: dizin }), oturum: { gonderici: new Gonderici(), sql, ayarlar: { sinirlar: SINIRLAR } }, kartOdeme: { saglayici: iyz, genelAdres: "https://online.ornek.test" },
      kimlikCozucu: (i) => { const id = i.headers["x-test-kullanici"]; return typeof id === "string" ? cozucu(id) : null; },
    });
    for (const rol of ["super_yonetici", "yonetici", "planlama", "destek", "finans"]) r[rol] = (await kullanici(rol)).id;
  }, 60_000);
  afterAll(async () => {
    rmSync(dizin, { recursive: true, force: true });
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

  describe("veli: 13 yaş altı çocuğu adına randevu", () => {
    it("ders bul, randevu al (hak düşer), programda iptal edilebilir görünür, iptal (hak döner); denetim kaynağı veli", async () => {
      const v = await veli(); const c = await kucuk(); await bagla(v, c);
      const paket = await hakVer(c.id); const o = await dersKur();
      const cocuklar = (await istek("GET", "/cocuklarim", v.kid)).json().cocuklar;
      expect(cocuklar).toEqual([{ id: c.id, ad: "Öğrenci", randevuAlabilir: true, odemeYapabilir: true, kalanHak: 3, hakBitisAt: expect.any(String), bitenHak: 3, haklar: [{ bransAd: null, dersTuru: "grup", adet: 3, bitisAt: expect.any(String) }] }]);
      const bul = await istek("GET", `/cocuklarim/${c.id}/ders-bul`, v.kid);
      expect(bul.statusCode, bul.body).toBe(200);
      expect(bul.json().dersler.find((d: { oturumId: string }) => d.oturumId === o.id)).toMatchObject({ benimRandevum: false, hak: { telafi: false } });
      // Birkaç hafta birlikte (kararlar/22): yalnız bağlı 13 yaş altı çocuğun hakkı; başka veli 404.
      const hf = await istek("GET", `/cocuklarim/${c.id}/ders-bul/${o.id}/haftalar`, v.kid);
      expect(hf.statusCode, hf.body).toBe(200);
      expect(hf.json()).toMatchObject({ dersler: [{ oturumId: o.id }], haklar: [{ kalan: 3 }] });
      expect((await istek("GET", `/cocuklarim/${c.id}/ders-bul/${o.id}/haftalar`, (await veli()).kid)).statusCode).toBe(404);

      const al = await istek("POST", `/cocuklarim/${c.id}/randevular`, v.kid, { oturumId: o.id });
      expect(al.statusCode, al.body).toBe(201);
      const rid = al.json().randevu.id as string;
      expect(await bakiye(paket)).toBe(2);
      expect((await denetim(rid, "randevu.olusturuldu"))[0]).toMatchObject({ aktor_id: v.kid, sonra: { kaynak: "veli" } });
      const p = (await istek("GET", `/cocuklarim/${c.id}/program`, v.kid)).json().dersler[0];
      expect(p).toMatchObject({ id: rid, iptalEdilebilir: true, planItirazEdilebilir: false });
      expect(p.iptalSonuAt).toBeTruthy();
      // ikinci kez aynı ders: çakışma
      expect((await istek("POST", `/cocuklarim/${c.id}/randevular`, v.kid, { oturumId: o.id })).statusCode).toBe(409);

      const ip = await istek("POST", `/cocuklarim/${c.id}/randevular/${rid}/iptal`, v.kid, {});
      expect(ip.statusCode, ip.body).toBe(200);
      expect(ip.json().randevu.durum).toBe("iptal");
      expect(await bakiye(paket)).toBe(3);
      expect((await denetim(rid, "randevu.iptal_edildi"))[0]).toMatchObject({ aktor_id: v.kid, sonra: { kaynak: "veli", iade: true } });
      // tekrar iptal ikinci iade yazmaz
      await istek("POST", `/cocuklarim/${c.id}/randevular/${rid}/iptal`, v.kid, {});
      expect(await bakiye(paket)).toBe(3);
    });

    it("sınır: 13-17 yaşta 403, başkasının/18+/biten bağ/randevu yetkisi kapalı; hiçbirinde satır yazılmaz", async () => {
      const v = await veli(); const o = await dersKur();
      const er = await ergen(); await bagla(v, er); await hakVer(er.id);
      const yetiskin = await ogrenci(); await bagla(v, yetiskin); await hakVer(yetiskin.id);
      const yabanci = await kucuk(); await hakVer(yabanci.id);
      const biten = await kucuk(); await bagla(v, biten); await sahip`UPDATE kisi.veli_ogrenci SET bitis_at = now() WHERE ogrenci_id = ${biten.id}`;
      const kapali = await kucuk(); await bagla(v, kapali); await sahip`UPDATE kisi.veli_ogrenci SET randevu_yetkisi = false WHERE ogrenci_id = ${kapali.id}`;
      const beklenen: [string, number][] = [[er.id, 403], [kapali.id, 403], [yetiskin.id, 404], [yabanci.id, 404], [biten.id, 404], [YOK, 404], ["kotu", 404]];
      for (const [id, kod] of beklenen) {
        expect((await istek("POST", `/cocuklarim/${id}/randevular`, v.kid, { oturumId: o.id })).statusCode, id).toBe(kod);
        expect((await istek("GET", `/cocuklarim/${id}/ders-bul`, v.kid)).statusCode, id).toBe(kod);
      }
      expect(await sahip`SELECT 1 FROM ders.randevu WHERE oturum_id = ${o.id}`).toHaveLength(0);
      // 13-17: program izlenir ama eylem alanları kapalı; iptal 403
      const rv = await randevuYaz(o.id, er.id);
      expect((await istek("GET", `/cocuklarim/${er.id}/program`, v.kid)).json().dersler[0]).toMatchObject({ iptalEdilebilir: false, iptalSonuAt: null, planItirazEdilebilir: false });
      for (const uc of ["iptal", "plan-itirazi"]) expect((await istek("POST", `/cocuklarim/${er.id}/randevular/${rv}/${uc}`, v.kid, {})).statusCode).toBe(403);
      // kendi çocuğunun yolundan başka çocuğun randevusu 404
      const kendi = await kucuk(); await bagla(v, kendi);
      const yr = await randevuYaz(o.id, yabanci.id);
      expect((await istek("POST", `/cocuklarim/${kendi.id}/randevular/${yr}/iptal`, v.kid, {})).statusCode).toBe(404);
      // öğrenci, öğretmen ve personel bu uçları açamaz
      for (const k of [er.kid, o.og.kid, r.planlama!]) expect((await istek("POST", `/cocuklarim/${kendi.id}/randevular`, k, { oturumId: o.id })).statusCode).toBe(403);
    });

    it("RLS: uygulama rolü veli aktörüyle yalnız 13 yaş altı bağlı çocuğa randevu satırı yazabilir", async () => {
      const v = await veli(); const c = await kucuk(); const er = await ergen(); const ya = await kucuk(); const o = await dersKur();
      await bagla(v, c); await bagla(v, er);
      const dene = (id: string) => sql.begin(async (tx) => {
        await tx`SELECT set_config('app.aktor_id', ${v.kid}, true)`;
        await tx`INSERT INTO ders.randevu (oturum_id, ogrenci_id, zaman_araligi, durum, iptal_sonu_at) VALUES (${o.id}, ${id}, 'empty'::tstzrange, 'onaylandi', now())`;
        throw new Error("geri al");
      }).catch((e: Error) => e.message);
      expect(await dene(c.id)).toBe("geri al");
      for (const id of [er.id, ya.id]) expect(await dene(id)).toMatch(/row-level security/);
    });

    it("plan itirazı: ders saati değişince veli telafi alır", async () => {
      const v = await veli(); const c = await kucuk(); await bagla(v, c); await hakVer(c.id); const o = await dersKur();
      const rid = (await istek("POST", `/cocuklarim/${c.id}/randevular`, v.kid, { oturumId: o.id })).json().randevu.id as string;
      expect((await istek("POST", `/cocuklarim/${c.id}/randevular/${rid}/plan-itirazi`, v.kid, {})).statusCode).toBe(400);
      await sahip`UPDATE ders.ders_oturumu SET plan_degisti_at = now() + interval '1 second' WHERE id = ${o.id}`;
      const it = await istek("POST", `/cocuklarim/${c.id}/randevular/${rid}/plan-itirazi`, v.kid, {});
      expect(it.statusCode, it.body).toBe(200);
      expect(it.json().randevu).toMatchObject({ durum: "telafi_bekliyor", telafi: { durum: "bekliyor" } });
    });
  });

  describe("veli: ödeme", () => {
    async function satis(ogrenciId: string, bransId?: string) {
      const b = bransId ?? (await istek("POST", "/branslar", r.planlama!, { ad: benzersiz("Branş") })).json().brans.id;
      const p = await istek("POST", "/paketler", r.yonetici!, { ad: benzersiz("Paket"), tur: "grup", bransId: b, dersSayisi: 4, gecerlilikGun: 90, fiyatKurus: 400_000 });
      const s = await istek("POST", "/satislar", r.yonetici!, { ogrenciId, paketTanimiId: p.json().paket.id, yontem: "havale" });
      expect(s.statusCode, s.body).toBe(201);
      return s.json().satis.odeme.id as string;
    }
    const durum = async (id: string) => (await sahip<{ durum: string }[]>`SELECT durum FROM paket.odeme WHERE id = ${id}`)[0]!.durum;
    const dekont = (cocukId: string, odemeId: string, aktor: string) => app.inject({
      method: "POST", url: `/cocuklarim/${cocukId}/odemeler/${odemeId}/dekont`, headers: { "x-test-kullanici": aktor, "content-type": "application/pdf" },
      payload: Buffer.from(`%PDF-1.4\n% ${randomUUID()}\n%%EOF\n`, "latin1"),
    });

    it("hak yokken açık ödemeyle yer tutar; dekont yükler (kontrol), onayı yalnız finans verir, onayda randevu kesinleşir", async () => {
      const v = await veli(); const c = await kucuk(); await bagla(v, c); const o = await dersKur();
      const od = await satis(c.id, o.og.bransId);
      const al = await istek("POST", `/cocuklarim/${c.id}/randevular`, v.kid, { oturumId: o.id });
      expect(al.statusCode, al.body).toBe(201);
      expect(al.json().randevu).toMatchObject({ durum: "onay_bekliyor", yerTutma: { donuk: false } });
      const l = (await istek("GET", `/cocuklarim/${c.id}/odemeler`, v.kid)).json();
      expect(l.odemeler[0]).toMatchObject({ id: od, dekontVar: false, kartlaOdenebilir: true });
      expect(l.odemeler[0].eslestirmeKodu).toBeTruthy();
      const y = await dekont(c.id, od, v.kid);
      expect(y.statusCode, y.body).toBe(201);
      expect(y.json()).toEqual({ yuklendi: true });
      expect(await durum(od)).toBe("kontrol");
      expect((await denetim(od, "dekont.yuklendi"))[0]).toMatchObject({ aktor_id: v.kid, sonra: { kaynak: "veli" } });
      expect((await istek("GET", `/cocuklarim/${c.id}/odemeler`, v.kid)).json().odemeler[0]).toMatchObject({ dekontVar: true, kartlaOdenebilir: false });
      expect((await istek("POST", `/odemeler/${od}/onayla`, v.kid, {})).statusCode).toBe(403);
      expect((await istek("POST", `/odemeler/${od}/onayla`, r.finans!, {})).statusCode).toBe(200);
      expect((await istek("GET", `/cocuklarim/${c.id}/program`, v.kid)).json().dersler[0].durum).toBe("onaylandi");
      const son = (await istek("GET", `/cocuklarim/${c.id}/odemeler`, v.kid)).json().odemeler[0];
      expect(son).toMatchObject({ durum: "basarili", eslestirmeKodu: null, araNot: null });
    });

    it("kart: 13-17 yaş çocuğun ödemesini veli yapar; iyzico'ya velinin bilgisi gider; dönüş veli ekranına; hak yazılır", async () => {
      const v = await veli(); const c = await ergen(); await bagla(v, c);
      await sahip`UPDATE kimlik.kullanici SET ad = 'Velinin', soyad = 'Adı' WHERE id = ${v.kid}`;
      const od = await satis(c.id);
      const b = await istek("POST", `/cocuklarim/${c.id}/odemeler/${od}/kart`, v.kid, {});
      expect(b.statusCode, b.body).toBe(200);
      const f = iyz.formlar.at(-1)!;
      expect(f).toMatchObject({ tutarKurus: 400_000, donusAdresi: "https://online.ornek.test/odemelerim/kart/donus?kim=veli" });
      expect(f.alici).toMatchObject({ id: v.kid, ad: "Velinin", soyad: "Adı", eposta: v.eposta });
      const [d] = await sahip<{ token: string }[]>`SELECT token FROM paket.kart_odeme_denemesi WHERE id = ${f.denemeId}`;
      const don = (url: string) => app.inject({ method: "POST", url, headers: { "content-type": "application/x-www-form-urlencoded" }, payload: `token=${d!.token}` });
      expect((await don("/odemelerim/kart/donus?kim=veli")).headers.location).toBe("/cocuk-odemeler?kart=basarili");
      expect((await don("/odemelerim/kart/donus?kim=https://kotu.test")).headers.location).toBe("/odemelerim?kart=basarili");
      expect(await durum(od)).toBe("basarili");
      expect(await sahip`SELECT 1 FROM paket.hak_defteri WHERE odeme_id = ${od}`).toHaveLength(1);
      expect((await denetim(od, "odeme.kart_baslatildi"))[0]).toMatchObject({ aktor_id: v.kid, sonra: { kaynak: "veli" } });
    });

    it("sınır: başkasının çocuğu, başka çocuğun ödemesi, 18+, ödeme yetkisi kapalı bağ; ödeme değişmez", async () => {
      const v = await veli(); const c = await kucuk(); await bagla(v, c);
      const ya = await kucuk(); const yaOd = await satis(ya.id);
      const ye = await ogrenci(); await bagla(v, ye); const yeOd = await satis(ye.id);
      const ka = await kucuk(); await bagla(v, ka); const kaOd = await satis(ka.id); await sahip`UPDATE kisi.veli_ogrenci SET odeme_yetkisi = false WHERE ogrenci_id = ${ka.id}`;
      for (const [cid, oid, kart, dek] of [[ya.id, yaOd, 404, 404], [c.id, yaOd, 404, 404], [ye.id, yeOd, 404, 404], [ka.id, kaOd, 404, 403], [c.id, YOK, 404, 404]] as const) {
        expect((await istek("POST", `/cocuklarim/${cid}/odemeler/${oid}/kart`, v.kid, {})).statusCode, cid).toBe(kart);
        expect((await dekont(cid, oid, v.kid)).statusCode, cid).toBe(dek);
      }
      for (const id of [yaOd, yeOd, kaOd]) expect(await durum(id)).toBe("bekleniyor");
      expect((await istek("GET", `/cocuklarim/${ka.id}/odemeler`, v.kid)).json()).toMatchObject({ banka: null, odemeler: [{ kartlaOdenebilir: false }] });
      expect((await dekont(c.id, yaOd, r.planlama!)).statusCode).toBe(403);
    });
  });

  // Metinler yalnız eklenir ve ortaktır: bu blok sırayla koşar, sürümler okunarak ilerler.
  describe("KVKK metni ve ders kaydı", () => {
    const yonetim = async () => (await istek("GET", "/yasal-metinler/yonetim", r.yonetici!)).json().metinler as Record<string, { surum: number; metin: string } | null>;
    async function metinYaz(tur: string, metin: string) {
      const c = await istek("PUT", `/yasal-metinler/yonetim/${tur}`, r.yonetici!, { metin, surum: (await yonetim())[tur]?.surum ?? 0, gerekce: GEREKCE });
      expect(c.statusCode, c.body).toBe(200);
      return c.json().metin.surum as number;
    }
    const durumum = async (kid: string) => (await istek("GET", "/yasal-metinler/durumum", kid)).json();
    const izinVer = async (kid: string, ogrenciId: string, izin = true) =>
      istek("POST", "/yasal-metinler/kayit-izni", kid, { ogrenciId, izin, surum: (await yonetim()).ders_kaydi_rizasi!.surum });
    const kayit = (oturumId: string, aktor: string, baglanti = KAYIT) => istek("PUT", `/ogretmen/dersler/${oturumId}/kayit`, aktor, { baglanti });

    it("aydınlatma: girişsiz okunur, yalnız yetkili ve yeniden doğrulamış yönetici yazar; okudum sürüm başına bir kez; yeni sürüm yeniden gösterir", async () => {
      const o = await ogrenci();
      const g = { metin: "Bu bir deneme aydınlatma metnidir.", surum: (await yonetim()).aydinlatma?.surum ?? 0, gerekce: GEREKCE };
      for (const k of [o.kid, r.planlama!, r.finans!]) expect((await istek("PUT", "/yasal-metinler/yonetim/aydinlatma", k, g)).statusCode).toBe(403);
      dogrulamasiz.add(r.yonetici!);
      expect((await istek("PUT", "/yasal-metinler/yonetim/aydinlatma", r.yonetici!, g)).statusCode).toBeGreaterThanOrEqual(400);
      dogrulamasiz.clear();
      expect((await istek("PUT", "/yasal-metinler/yonetim/baska", r.yonetici!, g)).statusCode).toBe(404);
      const s1 = await metinYaz("aydinlatma", `Birinci deneme aydınlatma metni ${randomUUID()}`);
      expect((await istek("PUT", "/yasal-metinler/yonetim/aydinlatma", r.yonetici!, { ...g, surum: s1 - 1 })).statusCode).toBe(409);
      expect((await istek("GET", "/yasal-metinler/aydinlatma", null)).json().metin.surum).toBe(s1);
      expect((await durumum(o.kid)).aydinlatmaBekliyor).toBe(true);
      expect((await durumum(r.planlama!)).aydinlatmaBekliyor).toBe(false);
      for (let i = 0; i < 2; i++) expect((await istek("POST", "/yasal-metinler/okudum", o.kid, { surum: s1 })).statusCode).toBe(200);
      expect(await sahip`SELECT 1 FROM kimlik.metin_onayi WHERE kullanici_id = ${o.kid}`).toHaveLength(1);
      expect((await durumum(o.kid)).aydinlatmaBekliyor).toBe(false);
      await metinYaz("aydinlatma", `İkinci deneme aydınlatma metni ${randomUUID()}`);
      expect((await durumum(o.kid)).aydinlatmaBekliyor).toBe(true);
      expect((await istek("POST", "/yasal-metinler/okudum", o.kid, { surum: s1 })).json().parametreler).toMatchObject({ kural: "METIN_DEGISTI" });
      const d = await denetim("aydinlatma", "yasal_metin.guncellendi");
      expect(JSON.stringify(d)).not.toContain("deneme aydınlatma");
      expect((await istek("GET", "/yasal-metinler/yonetim", o.kid)).statusCode).toBe(403);
      expect((await istek("GET", "/yasal-metinler/durumum", null)).statusCode).toBe(401);
    });

    it("kayıt izni: 18+ kendisi, 18 altı yalnız velisi; 13-17 öğrenci kendi adına veremez, yabancı veli veremez", async () => {
      await metinYaz("ders_kaydi_rizasi", `Deneme ders kaydı izin metni ${randomUUID()}`);
      const y = await ogrenci(); const er = await ergen(); const v = await veli(); const yv = await veli(); await bagla(v, er);
      expect((await durumum(y.kid)).kayitIzni.kisiler).toEqual([{ ogrenciId: y.id, ad: "Öğrenci", kendisi: true, izin: false }]);
      expect((await durumum(er.kid)).kayitIzni).toBeNull();
      expect((await durumum(v.kid)).kayitIzni.kisiler).toEqual([{ ogrenciId: er.id, ad: "Öğrenci", kendisi: false, izin: false }]);
      expect((await izinVer(y.kid, y.id)).statusCode).toBe(200);
      expect((await durumum(y.kid)).kayitIzni.kisiler[0].izin).toBe(true);
      for (const [k, o] of [[er.kid, er.id], [yv.kid, er.id], [v.kid, y.id], [r.yonetici!, y.id]] as const) expect((await izinVer(k, o)).statusCode).toBe(404);
      expect((await izinVer(v.kid, er.id)).statusCode).toBe(200);
      expect((await durumum(v.kid)).kayitIzni.kisiler[0].izin).toBe(true);
      // 18 yaşını dolduran öğrencide velinin izni düşer
      await sahip`UPDATE kisi.ogrenci_profili SET dogum_tarihi = '2005-01-01' WHERE id = ${er.id}`;
      expect((await durumum(er.kid)).kayitIzni.kisiler).toMatchObject([{ kendisi: true, izin: false }]);
    });

    it("kayıt: izin eksikse eklenmez (yalnız sayı görünür), tamamlanınca eklenir; katılımcı ve velisi izler; bir kişi vazgeçince herkese kapanır", async () => {
      const o = await dersKur(); const y = await ogrenci(); const c = await kucuk(); const v = await veli(); await bagla(v, c);
      const ry = await randevuYaz(o.id, y.id); const rc = await randevuYaz(o.id, c.id);
      await zamanla(o.id, 10);
      await izinVer(y.kid, y.id);
      expect((await istek("GET", `/ogretmen/dersler/${o.id}/kayit`, o.og.kid)).json()).toMatchObject({ acik: true, katilimci: 2, izinEksik: 1, kayitVar: false, eklenebilir: false });
      expect((await istek("GET", "/randevularim", y.kid)).json().randevular[0]).toMatchObject({ kayitAlinabilir: false, kayitBitisAt: null });
      await izinVer(v.kid, c.id);
      expect((await istek("GET", "/randevularim", y.kid)).json().randevular[0].kayitAlinabilir).toBe(true);
      expect((await istek("GET", `/cocuklarim/${c.id}/program`, v.kid)).json().dersler[0].kayitAlinabilir).toBe(true);
      expect((await kayit(o.id, o.og.kid)).json().parametreler).toMatchObject({ kural: "DERS_KAYDI_UYGUN_DEGIL" }); // başlamadı
      await zamanla(o.id, -70);
      await izinVer(v.kid, c.id, false);
      expect((await kayit(o.id, o.og.kid)).json().parametreler).toMatchObject({ kural: "DERS_KAYDI_IZIN_EKSIK" });
      await izinVer(v.kid, c.id);
      for (const kotu of ["http://zoom.us/rec/a", "https://zoom.us.kotu.test/rec/a", "https://kotuzoom.us/a", "https://a@zoom.us/rec", "javascript:alert(1)", "https://drive.google.com/", "https://youtube.com/x"]) {
        expect((await kayit(o.id, o.og.kid, kotu)).statusCode, kotu).toBe(400);
      }
      const e = await kayit(o.id, o.og.kid);
      expect(e.statusCode, e.body).toBe(200);
      expect(e.json()).toMatchObject({ kayitVar: true });
      expect(e.body).not.toContain("GIZLI");

      const iz = await istek("POST", `/randevularim/${ry}/kayit`, y.kid);
      expect(iz.json()).toEqual({ baglanti: KAYIT });
      expect((await istek("POST", `/cocuklarim/${c.id}/dersler/${rc}/kayit`, v.kid)).json()).toEqual({ baglanti: KAYIT });
      const liste = await istek("GET", "/randevularim?kapsam=gecmis", y.kid);
      expect(liste.json().randevular[0].kayitBitisAt).toBeTruthy();
      expect(liste.body).not.toContain("GIZLI");
      expect(JSON.stringify([...(await denetim(o.id)), ...(await denetim(ry, "ders_kaydi.goruntulendi"))])).not.toContain("GIZLI");
      expect(await denetim(ry, "ders_kaydi.goruntulendi")).toHaveLength(1);

      // yabancılar
      const baska = await ogrenci(); const bv = await veli(); const bog = await ogretmen();
      expect((await istek("POST", `/randevularim/${ry}/kayit`, baska.kid)).statusCode).toBe(404);
      expect((await istek("POST", `/randevularim/${rc}/kayit`, y.kid)).statusCode).toBe(404);
      expect((await istek("POST", `/cocuklarim/${c.id}/dersler/${rc}/kayit`, bv.kid)).statusCode).toBe(404);
      expect((await istek("POST", `/cocuklarim/${c.id}/dersler/${ry}/kayit`, v.kid)).statusCode).toBe(404);
      expect((await kayit(o.id, bog.kid)).statusCode).toBe(404);
      expect((await istek("GET", `/ogretmen/dersler/${o.id}/kayit`, bog.kid)).statusCode).toBe(404);
      expect((await istek("PUT", `/ders-oturumlari/${o.id}/kayit`, r.finans!, { baglanti: KAYIT })).statusCode).toBe(403);
      expect((await istek("GET", `/ders-oturumlari/${o.id}/kayit`, r.planlama!)).json().kayitVar).toBe(true);
      await expect(sql`SELECT baglanti FROM ders.ders_kaydi`).rejects.toThrow(/permission denied/);

      await izinVer(v.kid, c.id, false);
      expect((await istek("POST", `/randevularim/${ry}/kayit`, y.kid)).json().parametreler).toMatchObject({ kural: "DERS_KAYDI_YOK" });
      await izinVer(v.kid, c.id);
      // derse gelmeyen izleyemez
      await sahip`UPDATE ders.randevu SET durum = 'katilmadi' WHERE id = ${ry}`;
      expect((await istek("POST", `/randevularim/${ry}/kayit`, y.kid)).statusCode).toBe(400);
      // metin değişince eski izin yetmez
      expect((await istek("POST", `/cocuklarim/${c.id}/dersler/${rc}/kayit`, v.kid)).statusCode).toBe(200);
      await metinYaz("ders_kaydi_rizasi", `Yeni deneme izin metni ${randomUUID()}`);
      expect((await istek("POST", `/cocuklarim/${c.id}/dersler/${rc}/kayit`, v.kid)).statusCode).toBe(400);
    });

    it("kaldırma ve 30 gün: süresi dolan bağlantı izlenemez, günlük iş siler; eski derse kayıt eklenmez", async () => {
      const o = await dersKur(); const y = await ogrenci(); const ry = await randevuYaz(o.id, y.id); await izinVer(y.kid, y.id); await zamanla(o.id, -70);
      expect((await kayit(o.id, o.og.kid)).statusCode).toBe(200);
      expect((await istek("POST", `/ogretmen/dersler/${o.id}/kayit/kaldir`, o.og.kid)).json().kayitVar).toBe(false);
      expect((await istek("POST", `/randevularim/${ry}/kayit`, y.kid)).statusCode).toBe(400);
      expect((await istek("PUT", `/ders-oturumlari/${o.id}/kayit`, r.planlama!, { baglanti: KAYIT })).statusCode).toBe(200);
      await sahip`UPDATE ders.ders_kaydi SET bitis_at = now() - interval '1 minute' WHERE oturum_id = ${o.id}`;
      expect((await istek("POST", `/randevularim/${ry}/kayit`, y.kid)).statusCode).toBe(400);
      const isler = new OtomatikIsServisi(sql, pgDepolari(sql));
      expect(await isler.dersKayitlariniTemizle()).toBeGreaterThanOrEqual(1);
      const [k] = await sahip<{ baglanti: string | null; silinme_at: Date | null }[]>`SELECT baglanti, silinme_at FROM ders.ders_kaydi WHERE oturum_id = ${o.id}`;
      expect(k!.baglanti).toBeNull();
      expect(k!.silinme_at).not.toBeNull();
      await zamanla(o.id, -31 * 1440 - 60);
      expect((await kayit(o.id, o.og.kid)).json().parametreler).toMatchObject({ kural: "DERS_KAYDI_UYGUN_DEGIL" });
    });
  });
});
