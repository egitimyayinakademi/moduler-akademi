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

// Kararlar/20: aranacaklar, paket isteği (0039), öğrenci listesinde kalan hak. Gerçek PostgreSQL, uygulama rolü; sahip bağlantısı yalnız fikstür.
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
if (!SAHIP_URL) console.warn("[aranacaklar-pg.test] DATABASE_TEST_URL/DATABASE_MIGRATE_URL yok: gerçek PostgreSQL testleri ATLANDI.");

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

describe.skipIf(!SAHIP_URL)("aranacaklar ve paket isteği (gerçek PostgreSQL, uygulama rolü)", () => {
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
  async function hakVer(ogrenciId: string, hak = 3, gun = 60, basGun = 1) {
    const [t] = await sahip<{ id: string }[]>`
      INSERT INTO paket.paket_tanimi (kod, ad, tur, ders_sayisi, gecerlilik_gun, fiyat_kurus) VALUES (${`VK-${randomUUID().slice(0, 8)}`}, ${benzersiz("Veli test")}, 'grup', 10, 90, 100000) RETURNING id`;
    const [p] = await sahip<{ id: string }[]>`
      INSERT INTO paket.ogrenci_paketi (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, net_tutar_kurus, baslangic_at, bitis_at)
      VALUES (${ogrenciId}, ${t!.id}, ${hak}, 100000, now() - make_interval(days => ${basGun}), now() + make_interval(days => ${gun})) RETURNING id`;
    await sahip`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, odeme_id) VALUES (${p!.id}, 'verildi', ${hak}, ${randomUUID()})`;
    return p!.id;
  }
  const kucuk = () => ogrenci({ dogum: "2016-01-01", hesap: false });
  const ergen = () => ogrenci({ dogum: "2011-01-01" });

  const bildirimler = (kid: string, olay: string) => sahip<{ metin: string; hedef_yol: string | null }[]>`SELECT metin, hedef_yol FROM bildirim.bildirim WHERE alici_id = ${kid} AND olay = ${olay} ORDER BY olusma_at`;

  const ara = async (kim = r.destek!) => {
    const y = await istek("GET", "/ogrenciler/aranacaklar", kim);
    expect(y.statusCode, y.body).toBe(200);
    return y.json().aranacaklar as { ogrenciId: string; neden: string; hak: number; bitisAt: string | null }[];
  };
  const bul = async (id: string) => (await ara()).find((x) => x.ogrenciId === id);
  /** Tek haklı paket, hakkı geçmişte kullanılmış: hak bitti. */
  async function hakkiBitmis(gunOnce = 1) {
    const o = await ogrenci();
    const p = await hakVer(o.id, 1, 60, 80);
    await sahip`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, neden, olusma_at) VALUES (${p}, 'duzeltme', -1, 'test', now() - make_interval(days => ${gunOnce}))`;
    if (gunOnce > 1) {
      // Defter değiştirilemez: "verildi" satırı bugün yazıldığı için eski bitişi yalnız tetikleyicisiz fikstürle kurarız.
      await sahip.begin(async (tx) => {
        await tx`ALTER TABLE paket.hak_defteri DISABLE TRIGGER USER`;
        await tx`UPDATE paket.hak_defteri SET olusma_at = now() - interval '70 days' WHERE ogrenci_paketi_id = ${p} AND tur = 'verildi'`;
        await tx`ALTER TABLE paket.hak_defteri ENABLE TRIGGER USER`;
      });
    }
    return o;
  }

  describe("aranacaklar", () => {
    it("süresi 10 gün içinde dolan hak: listede, yalnız yanacak hak sayılır; 11 gün kalan ve arşivdeki öğrenci yok", async () => {
      const a = await ogrenci(); await hakVer(a.id, 4, 5); await hakVer(a.id, 6, 60);
      const b = await ogrenci(); await hakVer(b.id, 4, 11);
      const c = await ogrenci(); await hakVer(c.id, 4, 5); await sahip`UPDATE kisi.ogrenci_profili SET hesap_durumu = 'arsiv' WHERE id = ${c.id}`;
      expect(await bul(a.id)).toMatchObject({ neden: "sure_doluyor", hak: 4 });
      expect(await bul(b.id)).toBeUndefined();
      expect(await bul(c.id)).toBeUndefined();
    });

    it("hakkı biten: 60 gün içinde listede, 61. günde yok; ödeme bekleyen satışı olan Finans'ta kalır, burada görünmez", async () => {
      const yeni = await hakkiBitmis(); const eski = await hakkiBitmis(61); const hic = await ogrenci();
      expect(await bul(yeni.id)).toMatchObject({ neden: "hak_bitti", hak: 0, bitisAt: null });
      expect(await bul(eski.id)).toBeUndefined();
      expect(await bul(hic.id)).toBeUndefined();
      const og = await ogretmen();
      const [t] = await sahip<{ id: string }[]>`SELECT paket_tanimi_id AS id FROM paket.ogrenci_paketi WHERE ogrenci_id = ${yeni.id} LIMIT 1`;
      await sahip`INSERT INTO paket.satis (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, gecerlilik_gun_anlik, ders_turu, brans_id, liste_kurus, olusturan_id) VALUES (${yeni.id}, ${t!.id}, 10, 90, 'grup', ${og.bransId}, 100000, ${r.yonetici!})`;
      expect(await bul(yeni.id)).toBeUndefined();
    });

    it("14 gündür gelmeyen: hakkı var, ileri randevusu yok; randevu alınca düşer", async () => {
      const a = await ogrenci(); await hakVer(a.id, 5, 60, 20);
      const taze = await ogrenci(); await hakVer(taze.id, 5, 60, 3);
      expect(await bul(a.id)).toMatchObject({ neden: "derse_gelmiyor", hak: 5 });
      expect(await bul(taze.id)).toBeUndefined();
      const d = await dersKur(); await randevuYaz(d.id, a.id);
      expect(await bul(a.id)).toBeUndefined();
    });

    it("sıra: önce süresi dolan, sonra hakkı biten, sonra gelmeyen; arandı işareti gizler, geri alma ve 3 gün geçmesi geri getirir, denetime yazılır", async () => {
      const g = await ogrenci(); await hakVer(g.id, 5, 60, 20); const h = await hakkiBitmis(); const s = await ogrenci(); await hakVer(s.id, 2, 4);
      const sira = (await ara()).map((x) => x.ogrenciId).filter((x) => [g.id, h.id, s.id].includes(x));
      expect(sira).toEqual([s.id, h.id, g.id]);
      const isaretle = (sonuc: "gorusuldu" | "ulasilamadi" | null) => istek("PUT", `/ogrenciler/${h.id}/arandi`, r.destek!, { sonuc });
      expect((await isaretle("gorusuldu")).json()).toEqual({ sonuc: "gorusuldu" });
      expect(await bul(h.id)).toBeUndefined();
      await isaretle(null);
      expect(await bul(h.id)).toBeDefined();
      await isaretle("ulasilamadi");
      expect(await bul(h.id)).toBeUndefined();
      const [t] = await sahip`SELECT (hatirlat_at AT TIME ZONE 'Europe/Istanbul')::text AS h, ((now() AT TIME ZONE 'Europe/Istanbul')::date + 1)::text AS yarin FROM kisi.arama_takibi WHERE ogrenci_id = ${h.id}`;
      expect(t!.h).toBe(`${t!.yarin} 00:00:00`);
      await sahip`UPDATE kisi.arama_takibi SET arandi_at = now() - interval '3 days 1 minute', hatirlat_at = now() - interval '1 minute' WHERE ogrenci_id = ${h.id}`;
      expect(await bul(h.id)).toMatchObject({ sonAramaSonucu: "ulasilamadi" });
      expect((await denetim(h.id)).map((x) => x.eylem)).toEqual(["ogrenci.arandi", "ogrenci.arama_geri_alindi", "ogrenci.ulasilamadi"]);
    });

    it("sınır: yalnız ogrenci.duzenle; telefon ve e-posta yanıtta yok; olmayan öğrenci 404; tabloya ve işleve doğrudan yol yok", async () => {
      const a = await ogrenci(); await hakVer(a.id, 2, 4);
      for (const k of [r.finans!, r.planlama!, a.kid, (await veli()).kid]) {
        expect((await istek("GET", "/ogrenciler/aranacaklar", k)).statusCode).toBe(403);
        expect((await istek("PUT", `/ogrenciler/${a.id}/arandi`, k, { sonuc: "gorusuldu" })).statusCode).toBe(403);
      }
      const y = await istek("GET", "/ogrenciler/aranacaklar", r.destek!);
      expect(y.body).not.toMatch(/\+90|@/);
      for (const id of [YOK, "kotu"]) expect((await istek("PUT", `/ogrenciler/${id}/arandi`, r.destek!, { sonuc: "gorusuldu" })).statusCode, id).toBe(404);
      expect((await istek("PUT", `/ogrenciler/${a.id}/arandi`, r.destek!, {})).statusCode).toBe(400);
      for (const t of ["kisi.arama_takibi", "paket.paket_istegi"]) await expect(sql.unsafe(`SELECT * FROM ${t}`)).rejects.toMatchObject({ code: "42501" });
      const satirlar = await sql.begin(async (tx) => { await tx`SELECT set_config('app.aktor_id', ${r.finans!}, true)`; return tx`SELECT * FROM kisi.aranacaklar()`; });
      expect(satirlar).toHaveLength(0);
    });
  });

  describe("paket isteği", () => {
    const iste = (kim: string) => istek("PUT", "/odemelerim/paket-istegi", kim);
    const istekler = async () => (await istek("GET", "/paketler/istekler", r.yonetici!)).json().istekler as { ogrenciId: string; veliIstedi: boolean }[];
    const var_ = async (id: string) => (await istekler()).find((x) => x.ogrenciId === id);

    it("öğrenci ister: bir kez kayıt, 18 altında veliye bir bildirim, yönetimde görünür; satış açılınca kapanır; sonra yeniden istenebilir", async () => {
      const er = await ergen(); const v = await veli(); await bagla(v, er);
      expect((await istek("GET", "/odemelerim/paket-istegi", er.kid)).json()).toEqual({ istekAt: null });
      const c = await Promise.all([iste(er.kid), iste(er.kid), iste(er.kid)]);
      for (const x of c) { expect(x.statusCode, x.body).toBe(200); expect(x.json().istekAt).toBeTruthy(); }
      expect(await bildirimler(v.kid, "paket.istendi")).toMatchObject([{ hedef_yol: "/cocuk-odemeler" }]);
      expect((await denetim(er.id, "paket_istegi.gonderildi"))).toHaveLength(1);
      expect(await var_(er.id)).toMatchObject({ veliIstedi: false });
      expect((await istek("GET", `/cocuklarim/${er.id}/paket-istegi`, v.kid)).json().istekAt).toBeTruthy();
      await hakVer(er.id); const og = await ogretmen();
      const [t] = await sahip<{ id: string }[]>`SELECT paket_tanimi_id AS id FROM paket.ogrenci_paketi WHERE ogrenci_id = ${er.id} LIMIT 1`;
      const [sa] = await sahip<{ id: string }[]>`INSERT INTO paket.satis (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, gecerlilik_gun_anlik, ders_turu, brans_id, liste_kurus, olusturan_id) VALUES (${er.id}, ${t!.id}, 10, 90, 'grup', ${og.bransId}, 100000, ${r.yonetici!}) RETURNING id`;
      expect(await var_(er.id)).toBeUndefined();
      expect((await iste(er.kid)).json().parametreler).toMatchObject({ kural: "PAKET_ISTEGI_ODEME_VAR" });
      await sahip`UPDATE paket.satis SET durum = 'iptal' WHERE id = ${sa!.id}`;
      expect((await iste(er.kid)).json().istekAt).toBeTruthy();
      expect(await var_(er.id)).toBeDefined();
    });

    it("veli ödeme yetkili çocuğu için ister; yetişkin çocuk, başkasının çocuğu ve bağı biten 404; yönetim satışsız kapatır", async () => {
      const v = await veli(); const c = await kucuk(); await bagla(v, c); const y = await ogrenci(); await bagla(v, y); const yabanci = await kucuk();
      const iste2 = (id: string) => istek("PUT", `/cocuklarim/${id}/paket-istegi`, v.kid);
      expect((await iste2(c.id)).statusCode).toBe(200);
      expect(await var_(c.id)).toMatchObject({ veliIstedi: true });
      expect(await bildirimler(v.kid, "paket.istendi")).toHaveLength(0);
      for (const id of [y.id, yabanci.id, YOK, "kotu"]) expect((await iste2(id)).statusCode, id).toBe(404);
      expect((await istek("PUT", `/paketler/istekler/${c.id}/kapat`, r.yonetici!)).json()).toEqual({ kapandi: true });
      expect((await istek("PUT", `/paketler/istekler/${c.id}/kapat`, r.yonetici!)).json()).toEqual({ kapandi: false });
      expect(await var_(c.id)).toBeUndefined();
      await sahip`UPDATE kisi.veli_ogrenci SET bitis_at = now() WHERE ogrenci_id = ${c.id}`;
      expect((await iste2(c.id)).statusCode).toBe(404);
      for (const k of [r.destek!, r.finans!, r.planlama!, v.kid, y.kid]) expect((await istek("GET", "/paketler/istekler", k)).statusCode).toBe(403);
      // Uygulama rolü başkası adına doğrudan işlev de çağıramaz.
      await expect(sql.begin(async (tx) => { await tx`SELECT set_config('app.aktor_id', ${y.kid}, true)`; await tx`SELECT paket.istek_gonder(${yabanci.id}::uuid)`; })).rejects.toMatchObject({ constraint_name: "paket_istegi_bulunamadi" });
    });

    it("istek hak, satış ya da ödeme yazmaz", async () => {
      const y = await ogrenci();
      const say = async () => (await sahip`SELECT (SELECT count(*) FROM paket.satis WHERE ogrenci_id = ${y.id})::int AS s, (SELECT count(*) FROM paket.odeme WHERE ogrenci_id = ${y.id})::int AS o, (SELECT count(*) FROM paket.ogrenci_paketi WHERE ogrenci_id = ${y.id})::int AS p`)[0];
      await iste(y.kid);
      expect(await say()).toEqual({ s: 0, o: 0, p: 0 });
    });
  });

  it("öğrenci listesi kalan hak ve en yakın bitişi verir; ödeme sayısı yalnız finans.goruntule olana; veli çocuğunun hakkını görür", async () => {
    const c = await kucuk(); const v = await veli(); await bagla(v, c); const ad = benzersiz("Listeli");
    await sahip`UPDATE kisi.ogrenci_profili SET ad = ${ad} WHERE id = ${c.id}`;
    await hakVer(c.id, 3, 30); await hakVer(c.id, 2, 60);
    const satir = async (kim: string) => (await istek("GET", `/ogrenciler?ara=${encodeURIComponent(ad)}`, kim)).json().ogrenciler.find((o: { id: string }) => o.id === c.id);
    const s = await satir(r.finans!);
    expect(s).toMatchObject({ kalanHak: 5, bekleyenOdeme: 0 });
    expect(Math.round((Date.parse(s.hakBitisAt) - Date.now()) / 86_400_000)).toBe(30);
    expect(await satir(r.planlama!)).toMatchObject({ kalanHak: 5, bekleyenOdeme: null });
    // Süzgeç (kararlar/22): sunucuda, liste sınırından önce; pasif hesap çıkmaz; ödeme süzgeci finans izni ister.
    const suz = async (suzgec: string, kim = r.finans!) => (await istek("GET", `/ogrenciler?ara=${encodeURIComponent(ad)}&suzgec=${suzgec}`, kim));
    const n = async (suzgec: string) => (await suz(suzgec)).json().ogrenciler.length;
    expect([await n("azalan"), await n("hakki_yok"), await n("odeme")]).toEqual([0, 0, 0]);
    await hakVer(c.id, 1, 10);
    expect(await n("azalan")).toBe(1);
    const bos = await kucuk(); await sahip`UPDATE kisi.ogrenci_profili SET ad = ${ad} WHERE id = ${bos.id}`;
    expect([await n("azalan"), await n("hakki_yok")]).toEqual([1, 1]);
    await hakVer(bos.id, 2, 60);
    expect([await n("azalan"), await n("hakki_yok")]).toEqual([2, 0]);
    await sahip`UPDATE kisi.ogrenci_profili SET hesap_durumu = 'pasif' WHERE id = ${bos.id}`;
    expect(await n("azalan")).toBe(1);
    expect((await suz("odeme", r.planlama!)).statusCode).toBe(403);
    expect((await suz("baska")).statusCode).toBe(400);
    const cc = (await istek("GET", "/cocuklarim", v.kid)).json().cocuklar[0];
    expect(cc).toMatchObject({ kalanHak: 6 });
    expect(cc.hakBitisAt).toBe((await satir(r.finans!)).hakBitisAt.replace(/\.\d+Z$/, "Z"));
  });
});
