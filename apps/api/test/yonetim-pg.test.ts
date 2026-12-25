import { randomBytes, randomInt, randomUUID } from "node:crypto";
import { resolve } from "node:path";
import type { FastifyInstance } from "fastify";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AYAR_ANAHTARLARI, AYAR_TANIMLARI, ICE_AKTARIM_BAYT_SINIRI, ICE_AKTARIM_HIZ_SINIRI } from "@akademi/shared";
import { havuzOlustur, type Sql } from "../src/cekirdek/db";
import { PgIdempotencyDeposu } from "../src/cekirdek/idempotency-depo";
import { IDEMPOTENCY_ANAHTARI_BICIM_HATASI, IDEMPOTENCY_ANAHTARI_HATASI, sifreAnahtariCoz } from "../src/cekirdek/idempotency-sifre";
import type { YetkiKimligi } from "../src/cekirdek/yetki";
import { buildApp } from "../src/app";
import { type Depolar, pgDepolari } from "../src/depolar";
import type { KodGonderici, KodGonderimi } from "../src/moduller/kimlik/kod-gonderici";
import { parolaOzetle } from "../src/moduller/kimlik/parola";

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
if (!SAHIP_URL) console.warn("[yonetim-pg.test] DATABASE_TEST_URL/DATABASE_MIGRATE_URL yok: gerçek PostgreSQL testleri ATLANDI.");

const PAROLA = "Test-parola-1";
const IPTAL = "iptal.ucretsiz_sure_saat";
const KONTROL = "min_katilimci.kontrol_saat";
const CSV_BASLIK = "ad,soyad,dogum_tarihi,veli_telefon,veli_eposta";

describe.skipIf(!SAHIP_URL)("yönetim uçları (gerçek PostgreSQL, uygulama rolü)", () => {
  let sql: Sql;
  let sahip: postgres.Sql;
  let d: Depolar;
  let app: FastifyInstance;
  const testRolleri: string[] = [];

  /** Oturum akışı dışında kalan testler için: izinler gerçek `kimlik.rol_izin`den her istekte okunur (oturumla aynı kaynak). */
  async function testCozucu(id: string, reauth: boolean): Promise<YetkiKimligi | null> {
    const [y] = await sql<{ turler: string[]; izinler: string[] }[]>`
      SELECT turler, izinler FROM kimlik.kullanici_yetki WHERE kullanici_id = ${id}`;
    return y ? { kullaniciId: id, turler: y.turler as YetkiKimligi["turler"], izinler: y.izinler, yenidenDogrulamaGecerli: reauth } : null;
  }

  async function kullanici(rol: string, ad = "Ayşe", soyad = "Test") {
    const eposta = `y.${randomUUID().slice(0, 12)}@ornek.test`;
    const [k] = await sql<{ id: string }[]>`
      INSERT INTO kimlik.kullanici (eposta, telefon, parola_hash, ad, soyad, durum)
      VALUES (${eposta}, ${`+905${String(randomInt(1e9)).padStart(9, "0")}`}, ${await parolaOzetle(PAROLA, { N: 2 ** 10, r: 8, p: 1 })}, ${ad}, ${soyad}, 'aktif') RETURNING id`;
    await sql`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES (${k!.id}, ${rol})`;
    return { id: k!.id, eposta };
  }

  /** PLAN matrisine dokunmaz: izin yalnız bu teste özel rol üzerinden verilir. */
  async function testRolu(izin: string): Promise<string> {
    const kod = `test_${randomUUID().slice(0, 8)}`;
    testRolleri.push(kod);
    await sahip`INSERT INTO kimlik.rol (kod, ad, hesap_turu, personel) VALUES (${kod}, 'Test rolü', 'yonetici', false)`;
    await sahip`INSERT INTO kimlik.rol_izin (rol_kod, izin_kod) VALUES (${kod}, ${izin})`;
    return kod;
  }

  const baslik = (id: string, reauth = true) => ({ "x-test-kullanici": id, "x-test-reauth": reauth ? "1" : "0" });

  async function ayarSifirla() {
    for (const a of AYAR_ANAHTARLARI) {
      await sahip`UPDATE sistem.ayar SET deger = ${sahip.json(AYAR_TANIMLARI[a].varsayilan as never)}, surum = 1, guncelleyen_id = NULL WHERE anahtar = ${a}`;
    }
  }

  const put = (anahtar: string, id: string, payload: unknown, reauth = true) =>
    app.inject({ method: "PUT", url: `/ayarlar/${anahtar}`, headers: baslik(id, reauth), payload: payload as object });
  const csv = (id: string, govde: string, icerik = "text/csv") =>
    app.inject({ method: "POST", url: "/ice-aktarim/ogrenci/on-izleme", headers: { ...baslik(id), "content-type": icerik }, payload: govde });

  beforeAll(async () => {
    sql = havuzOlustur({ url: URL_!, enFazla: 25 });
    sahip = postgres(SAHIP_URL!, { max: 2, onnotice: () => {} });
    d = pgDepolari(sql);
    app = await buildApp({
      sql, depolar: d, idempotencyDeposu: new PgIdempotencyDeposu(sql),
      kimlikCozucu: (i) => {
        const id = i.headers["x-test-kullanici"];
        return typeof id === "string" ? testCozucu(id, i.headers["x-test-reauth"] === "1") : null;
      },
    });
  });
  beforeEach(ayarSifirla);
  afterAll(async () => {
    await ayarSifirla();
    for (const r of testRolleri) {
      await sahip`DELETE FROM kimlik.kullanici_rol WHERE rol_kod = ${r}`;
      await sahip`DELETE FROM kimlik.rol WHERE kod = ${r}`;
    }
    await app?.close();
    await sql?.end({ timeout: 5 });
    await sahip?.end({ timeout: 5 });
  });

  describe("GET /ayarlar", () => {
    it("varsayılanlar, tohumla paylaşılan tanımla birebir; görüntüleyen okur", async () => {
      const u = await kullanici("yonetici");
      const r = await app.inject({ method: "GET", url: "/ayarlar", headers: baslik(u.id, false) });
      expect(r.statusCode).toBe(200);
      const { ayarlar } = r.json();
      expect(ayarlar.map((a: { anahtar: string }) => a.anahtar)).toEqual([...AYAR_ANAHTARLARI]);
      for (const a of ayarlar) {
        expect(a.deger).toEqual(AYAR_TANIMLARI[a.anahtar as keyof typeof AYAR_TANIMLARI].varsayilan);
        expect(a.birim).toBe(AYAR_TANIMLARI[a.anahtar as keyof typeof AYAR_TANIMLARI].birim);
        expect(Object.keys(a).sort()).toEqual(["anahtar", "birim", "deger", "guncellemeAt", "surum"]);
      }
    });

    it("kimliksiz 401; PLAN 3 'yok' rolleri 403", async () => {
      expect((await app.inject({ method: "GET", url: "/ayarlar" })).json().kod).toBe("KIMLIK_GEREKLI");
      for (const rol of ["finans", "planlama", "destek", "ogretmen", "ogrenci", "veli"]) {
        const u = await kullanici(rol);
        const r = await app.inject({ method: "GET", url: "/ayarlar", headers: baslik(u.id) });
        expect(r.statusCode, rol).toBe(403);
        expect(r.json()).toEqual({ kod: "YETKISIZ", parametreler: {} });
      }
    });
  });

  describe("PUT /ayarlar/:anahtar", () => {
    const iste = (deger: unknown, surum = 1) => ({ deger, surum, gerekce: "Pilot geri bildirimi" });

    it("günceller, sürüm artar; değişiklik ve denetim birlikte yazılır (eski/yeni/gerekçe)", async () => {
      const u = await kullanici("yonetici");
      const r = await put(IPTAL, u.id, iste(8));
      expect(r.statusCode).toBe(200);
      expect(r.json().ayar).toMatchObject({ anahtar: IPTAL, deger: 8, birim: "saat", surum: 2 });
      const [satir] = await sql<{ guncelleyen_id: string }[]>`SELECT guncelleyen_id FROM sistem.ayar WHERE anahtar = ${IPTAL}`;
      expect(satir!.guncelleyen_id).toBe(u.id);
      const [k] = await sql<{ once: unknown; sonra: unknown; gerekce: string; nesne_tur: string }[]>`
        SELECT once, sonra, gerekce, nesne_tur FROM sistem.denetim_kaydi
        WHERE eylem = 'ayar.guncellendi' AND aktor_id = ${u.id}`;
      expect(k).toMatchObject({ nesne_tur: "ayar", gerekce: "Pilot geri bildirimi", once: { deger: 6, surum: 1 }, sonra: { deger: 8, surum: 2 } });
    });

    it("aynı değer no-op (B-24): 200, sürüm artmaz, güncelleyen değişmez, denetim yazılmaz; eski sürüm yine 409; liste sırası fark etmez", async () => {
      const u = await kullanici("yonetici");
      const say = async () => (await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM sistem.denetim_kaydi WHERE aktor_id = ${u.id}`)[0]!.n;
      const r = await put(IPTAL, u.id, { deger: 6, surum: 1, gerekce: "Aynı değer" });
      expect(r.statusCode).toBe(200);
      expect(r.json().ayar).toMatchObject({ deger: 6, surum: 1 });
      expect(await say()).toBe(0);
      expect((await sql<{ guncelleyen_id: string | null }[]>`SELECT guncelleyen_id FROM sistem.ayar WHERE anahtar = ${IPTAL}`)[0]!.guncelleyen_id).toBeNull();
      expect((await put(IPTAL, u.id, { deger: 6, surum: 9, gerekce: "Eski sürüm" })).statusCode).toBe(409);
      expect((await put(IPTAL, u.id, { deger: 6, surum: 1, gerekce: " " })).statusCode).toBe(400);
      const liste = await put("hatirlatma.saat", u.id, { deger: [1, 24], surum: 1, gerekce: "Sıra farkı" });
      expect(liste.json().ayar).toMatchObject({ deger: [24, 1], surum: 1 });
      expect(await say()).toBe(0);
    });

    it("liste ayarı sıralanarak saklanır", async () => {
      const u = await kullanici("super_yonetici");
      const r = await put("hatirlatma.saat", u.id, iste([1, 48]));
      expect(r.json().ayar.deger).toEqual([48, 1]);
    });

    it("denetim yazılamazsa değişiklik geri alınır", async () => {
      const u = await kullanici("yonetici");
      const bozuk: Depolar = { ...d, denetim: { ...d.denetim, listele: d.denetim.listele.bind(d.denetim), nesneyeGore: d.denetim.nesneyeGore.bind(d.denetim), ekle: () => Promise.reject(new Error("denetim yazilamadi")) } };
      const a = await buildApp({ sql, depolar: bozuk, kimlikCozucu: () => testCozucu(u.id, true) });
      const r = await a.inject({ method: "PUT", url: `/ayarlar/${IPTAL}`, payload: iste(9) });
      await a.close();
      expect(r.statusCode).toBe(500);
      const [s] = await sql<{ deger: number; surum: number }[]>`SELECT deger, surum FROM sistem.ayar WHERE anahtar = ${IPTAL}`;
      expect(s).toMatchObject({ deger: 6, surum: 1 });
    });

    it("yeniden doğrulama yoksa 403, izin yoksa önce 403 YETKISIZ, kimliksiz 401", async () => {
      const y = await kullanici("yonetici");
      expect((await put(IPTAL, y.id, iste(8), false)).json().kod).toBe("YENIDEN_DOGRULAMA_GEREKLI");
      const f = await kullanici("finans");
      expect((await put(IPTAL, f.id, iste(8))).json().kod).toBe("YETKISIZ");
      expect((await app.inject({ method: "PUT", url: `/ayarlar/${IPTAL}`, payload: iste(8) })).json().kod).toBe("KIMLIK_GEREKLI");
      const [s] = await sql<{ surum: number }[]>`SELECT surum FROM sistem.ayar WHERE anahtar = ${IPTAL}`;
      expect(s!.surum).toBe(1);
    });

    it("eski sürüm 409 CAKISMA, güncel sürümü bildirir; yazmaz", async () => {
      const u = await kullanici("yonetici");
      expect((await put(IPTAL, u.id, iste(8, 1))).statusCode).toBe(200);
      const r = await put(IPTAL, u.id, iste(9, 1));
      expect(r.statusCode).toBe(409);
      expect(r.json()).toEqual({ kod: "CAKISMA", parametreler: { guncelSurum: 2 } });
    });

    it("aynı sürümle paralel güncelleme: yalnız biri geçer", async () => {
      const u = await kullanici("yonetici");
      const sonuc = await Promise.all([7, 8, 9, 10, 11].map((v) => put(IPTAL, u.id, iste(v, 1))));
      expect(sonuc.map((r) => r.statusCode).sort()).toEqual([200, 409, 409, 409, 409]);
      const denetim = await sql`SELECT 1 FROM sistem.denetim_kaydi WHERE eylem = 'ayar.guncellendi' AND aktor_id = ${u.id}`;
      expect(denetim.length).toBe(1);
    });

    it("[KARAR] kontrol süresi iptal süresinden uzun olmalı: iki yönden, eşitlik dahil; yazmaz", async () => {
      const u = await kullanici("yonetici");
      for (const [anahtar, deger] of [[IPTAL, 24], [IPTAL, 30], [KONTROL, 6], [KONTROL, 5]] as const) {
        const r = await put(anahtar, u.id, iste(deger));
        expect(r.statusCode).toBe(400);
        expect(r.json().kod).toBe("DOGRULAMA_HATASI");
        expect(r.json().parametreler).toMatchObject({ kural: "MIN_KONTROL_IPTALDEN_UZUN_OLMALI", alanlar: ["deger"], anahtar });
      }
      expect((await put(KONTROL, u.id, iste(7))).statusCode).toBe(200);
      const hic = await sql`SELECT 1 FROM sistem.denetim_kaydi WHERE aktor_id = ${u.id} AND (sonra->>'deger') IN ('24','30','6','5')`;
      expect(hic.length).toBe(0);
    });

    it("[KARAR] iki anahtarın paralel değişimi kuralı delemez (write skew)", async () => {
      const u = await kullanici("yonetici");
      for (let i = 0; i < 5; i++) {
        await ayarSifirla();
        // Tek başına ikisi de geçerli (iptal 20 < kontrol 24; iptal 6 < kontrol 10), birlikte kural ihlali.
        const [a, b] = await Promise.all([put(IPTAL, u.id, iste(20)), put(KONTROL, u.id, iste(10))]);
        expect([a.statusCode, b.statusCode].filter((s) => s === 200).length).toBe(1);
        const satirlar = await sql<{ anahtar: string; deger: number }[]>`SELECT anahtar, deger FROM sistem.ayar WHERE anahtar IN (${IPTAL}, ${KONTROL})`;
        const m = Object.fromEntries(satirlar.map((s) => [s.anahtar, s.deger]));
        expect(m[KONTROL]!).toBeGreaterThan(m[IPTAL]!);
      }
    });

    it("bilinmeyen anahtar 404; tür, aralık, gerekçe ihlali 400", async () => {
      const u = await kullanici("yonetici");
      expect((await put("yok.boyle", u.id, iste(1))).statusCode).toBe(404);
      expect((await put("__proto__", u.id, iste(1))).statusCode).toBe(404);
      for (const deger of ["8", 8.5, 0, 169, null, [8], true]) {
        const r = await put(IPTAL, u.id, iste(deger));
        expect(r.statusCode, JSON.stringify(deger)).toBe(400);
        expect(r.json().parametreler.alanlar).toEqual(["deger"]);
      }
      expect((await put(IPTAL, u.id, { deger: 8, surum: 1 })).statusCode).toBe(400);
      expect((await put(IPTAL, u.id, { deger: 8, surum: 1, gerekce: "  " })).statusCode).toBe(400);
      expect((await put(IPTAL, u.id, { deger: 8, surum: 1, gerekce: "kısa\u0000değil" })).statusCode).toBe(400);
    });

    it("uygulama rolü ayar satırı ekleyemez/silemez, anahtarı değiştiremez", async () => {
      await expect(sql`INSERT INTO sistem.ayar (anahtar, deger, birim) VALUES ('x.y', '1', 'saat')`).rejects.toMatchObject({ code: "42501" });
      await expect(sql`DELETE FROM sistem.ayar WHERE anahtar = ${IPTAL}`).rejects.toMatchObject({ code: "42501" });
      await expect(sql`UPDATE sistem.ayar SET anahtar = 'x.y' WHERE anahtar = ${IPTAL}`).rejects.toMatchObject({ code: "42501" });
    });
  });

  describe("gerçek oturumla uçtan uca", () => {
    class Yakalayan implements KodGonderici {
      readonly yalnizGelistirme = false;
      son = "";
      async gonder(g: KodGonderimi) { this.son = g.kod; }
    }

    it("yönetici: girişte reauth yok 403; yeniden doğrulamadan sonra güncelleme geçer. Finans 403", async () => {
      const g = new Yakalayan();
      const a = await buildApp({ depolar: d, oturum: { gonderici: g, sql }, uretim: false });
      // Varsayılan sınırlar gerçek. IP sayacı veritabanında ve testler arası ortak: oturum-pg 127.0.0.1'e bir koşumda ~50 yazar,
      // iki koşum 15 dakikada limite (100) ulaşır. Sınırı yükseltmek yerine bu teste kendi belge IP'si (RFC 5737) verilir (B-39).
      const remoteAddress = `192.0.2.${randomBytes(1)[0]! % 254 + 1}`;
      const belirtec = async (eposta: string) => {
        const giris = await a.inject({ method: "POST", url: "/oturum/giris", remoteAddress, payload: { eposta, parola: PAROLA } });
        expect(giris.statusCode).toBe(200);
        const kod = await a.inject({ method: "POST", url: "/oturum/kod", remoteAddress, headers: { "x-istemci": "mobil" }, payload: { girisBileti: giris.json().girisBileti, kod: g.son } });
        expect(kod.statusCode).toBe(200);
        return kod.json().belirtec as string;
      };
      const y = await kullanici("yonetici");
      const b = { authorization: `Bearer ${await belirtec(y.eposta)}` };
      const govde = { deger: 8, surum: 1, gerekce: "Uçtan uca deneme" };
      expect((await a.inject({ method: "GET", url: "/ayarlar", headers: b })).statusCode).toBe(200);
      expect((await a.inject({ method: "PUT", url: `/ayarlar/${IPTAL}`, headers: b, payload: govde })).json().kod).toBe("YENIDEN_DOGRULAMA_GEREKLI");
      expect((await a.inject({ method: "POST", url: "/oturum/yeniden-dogrula", headers: b, payload: { parola: PAROLA } })).statusCode).toBe(204);
      expect((await a.inject({ method: "PUT", url: `/ayarlar/${IPTAL}`, headers: b, payload: govde })).statusCode).toBe(200);
      // Karar 04/10: yönetici denetimi okur.
      expect((await a.inject({ method: "GET", url: "/denetim", headers: b })).statusCode).toBe(200);

      const f = await kullanici("finans");
      const bf = { authorization: `Bearer ${await belirtec(f.eposta)}` };
      expect((await a.inject({ method: "GET", url: "/ayarlar", headers: bf })).statusCode).toBe(403);
      await a.close();
    });
  });

  describe("GET /denetim", () => {
    let okuyan: string;
    beforeAll(async () => {
      const u = await kullanici("yonetici", "Denetçi", "Okur");
      okuyan = u.id;
      await sahip`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES (${okuyan}, ${await testRolu("denetim.oku")})`;
    });
    const oku = (sorgu: string, id = okuyan) => app.inject({ method: "GET", url: `/denetim${sorgu}`, headers: baslik(id, false) });

    it("denetim.oku yalnız Süper ve Yönetici (karar 04/10); izin yokken 403, kimliksiz 401", async () => {
      const bagli = await sql<{ rol_kod: string }[]>`SELECT rol_kod FROM kimlik.rol_izin WHERE izin_kod = 'denetim.oku' AND rol_kod NOT LIKE 'test\\_%' ORDER BY rol_kod`;
      expect(bagli.map((b) => b.rol_kod)).toEqual(["super_yonetici", "yonetici"]);
      for (const rol of ["super_yonetici", "yonetici"]) expect((await oku("?limit=1", (await kullanici(rol)).id)).statusCode, rol).toBe(200);
      for (const rol of ["finans", "planlama", "destek", "ogretmen", "ogrenci", "veli"]) {
        const u = await kullanici(rol);
        const r = await oku("", u.id);
        expect(r.statusCode, rol).toBe(403);
        expect(r.json()).toEqual({ kod: "YETKISIZ", parametreler: {} });
      }
      expect((await app.inject({ method: "GET", url: "/denetim" })).statusCode).toBe(401);
    });

    it("sayfalama: yinelenmez, atlamaz, en yeniden eskiye; son sayfada imleç null; yarış sonrası eklenen araya girmez", async () => {
      const tur = `t${randomUUID().slice(0, 8)}`;
      for (let i = 0; i < 7; i++) await d.denetim.ekle({ eylem: "test.olay", nesneTur: tur, nesneId: String(i) });
      const gorulen: string[] = [];
      let imlec: string | null = null;
      let sayfa = 0;
      do {
        const r = await oku(`?nesne=${tur}&limit=3${imlec ? `&imlec=${imlec}` : ""}`);
        expect(r.statusCode).toBe(200);
        const j = r.json();
        expect(j.kayitlar.length).toBeLessThanOrEqual(3);
        gorulen.push(...j.kayitlar.map((k: { nesneId: string }) => k.nesneId));
        imlec = j.sonrakiImlec;
        if (sayfa === 0) await d.denetim.ekle({ eylem: "test.olay", nesneTur: tur, nesneId: "yeni" });
        sayfa += 1;
      } while (imlec);
      expect(sayfa).toBe(3);
      expect(gorulen).toEqual(["6", "5", "4", "3", "2", "1", "0"]);
    });

    it("süzgeçler: eylem, nesne, aktör, zaman aralığı; boş parametre süzgeç değil", async () => {
      const tur = `t${randomUUID().slice(0, 8)}`;
      const aktor = await kullanici("destek", "Zeynep", "Ak");
      await d.denetim.ekle({ eylem: "test.a", nesneTur: tur, nesneId: "1", aktorId: aktor.id });
      await d.denetim.ekle({ eylem: "test.b", nesneTur: tur, nesneId: "2" });
      const idler = async (q: string) => (await oku(`?nesne=${tur}${q}`)).json().kayitlar.map((k: { nesneId: string }) => k.nesneId);
      expect(await idler("")).toEqual(["2", "1"]);
      expect(await idler("&eylem=&aktor=&baslangic=&bitis=&imlec=&limit=")).toEqual(["2", "1"]);
      expect(await idler("&eylem=test.a")).toEqual(["1"]);
      expect(await idler(`&aktor=${aktor.id}`)).toEqual(["1"]);
      const gelecek = encodeURIComponent(new Date(Date.now() + 3600_000).toISOString());
      const gecmis = encodeURIComponent(new Date(Date.now() - 3600_000).toISOString());
      expect(await idler(`&baslangic=${gelecek}`)).toEqual([]);
      expect(await idler(`&bitis=${gecmis}`)).toEqual([]);
      expect(await idler(`&baslangic=${gecmis}&bitis=${gelecek}`)).toEqual(["2", "1"]);
      expect((await oku(`?nesne=${tur}&aktor=${aktor.id}`)).json().kayitlar[0].aktorAd).toBe("Zeynep Ak");
    });

    it("limit üst sınırı ve biçimsiz girdi 400, sunucu hatası değil", async () => {
      expect((await oku("?limit=100")).statusCode).toBe(200);
      for (const q of ["?limit=101", "?limit=0", "?imlec=bozuk", "?aktor=x", "?baslangic=dun", "?eylem=a%00b", "?eylem=a&eylem=b", "?bilinmeyen=1",
        "?baslangic=2026-01-02T00:00:00Z&bitis=2026-01-01T00:00:00Z",
        `?imlec=${Buffer.from("v1:9223372036854775808").toString("base64url")}`]) {
        const r = await oku(q);
        expect(r.statusCode, q).toBe(400);
        expect(r.json().kod).toBe("DOGRULAMA_HATASI");
      }
    });

    it.each(["0000-01-01T00:00:00Z", "0001-01-01T00:00:00+14:00", "9999-12-31T23:59:59-23:59", "1899-12-31T23:59:59Z", "3000-01-01T00:00:00Z"])(
      "uç tarih 400, sunucu hatası değil (B-26): %s", async (t) => {
        for (const alan of ["baslangic", "bitis"]) {
          const r = await oku(`?${alan}=${encodeURIComponent(t)}`);
          expect(r.statusCode).toBe(400);
          expect(r.json()).toMatchObject({ kod: "DOGRULAMA_HATASI", parametreler: { alanlar: [alan] } });
        }
      });

    it("aralık içi uç tarihler geçer (B-26)", async () => {
      expect((await oku(`?baslangic=${encodeURIComponent("1900-01-01T00:00:00Z")}&bitis=${encodeURIComponent("2999-12-31T23:59:59Z")}`)).statusCode).toBe(200);
    });

    it("gizli alanlar dönmez; yalnız sözleşme alanları", async () => {
      const tur = `t${randomUUID().slice(0, 8)}`;
      await d.denetim.ekle({
        eylem: "oturum.kod_hatasi", nesneTur: tur, nesneId: "1", aktorRol: "GIZLI-ROL", gerekce: "GIZLI-GEREKCE", ip: "203.0.113.77",
        cihaz: "GIZLI-CIHAZ", istekId: "GIZLI-ISTEK", once: { sir: "GIZLI-ONCE" }, sonra: { neden: "kod_yarisi", epostaOzet: "GIZLI-OZET" },
      });
      const r = await oku(`?nesne=${tur}`);
      const [k] = r.json().kayitlar;
      expect(Object.keys(k).sort()).toEqual(["aktorAd", "eylem", "id", "nesneId", "nesneTur", "ozet", "zaman"]);
      expect(k.ozet).toBe("neden=kod_yarisi");
      expect(r.body).not.toMatch(/GIZLI|203\.0\.113/);
    });

    it("ayar değişikliği özet ile okunur; gerekçe dönmez", async () => {
      const u = await kullanici("yonetici");
      await put(IPTAL, u.id, { deger: 8, surum: 1, gerekce: "GIZLI-GEREKCE" });
      const r = await oku(`?eylem=ayar.guncellendi&aktor=${u.id}`);
      expect(r.json().kayitlar[0]).toMatchObject({ nesneTur: "ayar", nesneId: IPTAL, ozet: "6 -> 8", aktorAd: "Ayşe Test" });
      expect(r.body).not.toContain("GIZLI");
    });
  });

  describe("kalıcı idempotency", () => {
    const anahtar = () => `yaris-${randomUUID()}`;
    const PARMAK = "a".repeat(64);

    function kapili() {
      let birak!: () => void;
      return { kapi: new Promise<void>((r) => { birak = r; }), ac: () => birak() };
    }

    it("depo yarışı: 25 paralel kapma, yalnız biri kazanır", async () => {
      const depo = new PgIdempotencyDeposu(sql);
      const k = `-:${anahtar()}`;
      const sonuc = await Promise.all(Array.from({ length: 25 }, () => depo.kap(k, PARMAK)));
      expect(sonuc.filter((s) => s.durum === "kapildi").length).toBe(1);
      expect(sonuc.filter((s) => s.durum === "isleniyor").length).toBe(24);
    });

    it("sahipsiz kilit süre dolunca paralelde yalnız bir kez yeniden kapılır; eski sahip yanıt yazamaz, kilit bırakamaz", async () => {
      const depo = new PgIdempotencyDeposu(sql);
      const k = `-:${anahtar()}`;
      const ilk = await depo.kap(k, PARMAK);
      if (ilk.durum !== "kapildi") throw new Error("kapilmali");
      await sahip`UPDATE sistem.idempotency_kaydi SET bitis_at = now() - interval '1 second' WHERE anahtar = ${k}`;
      const yeniden = await Promise.all(Array.from({ length: 10 }, () => depo.kap(k, PARMAK)));
      const kazanan = yeniden.filter((s) => s.durum === "kapildi");
      expect(kazanan.length).toBe(1);
      const yeni = kazanan[0]!;
      if (yeni.durum !== "kapildi") throw new Error("kapilmali");
      const yanit = { parmakIzi: PARMAK, durum: 201, govde: '{"sahip":"eski"}', icerikTuru: "application/json" };
      expect(await depo.tamamla(k, ilk.kilit, yanit)).toBe(false);
      await depo.birak(k, ilk.kilit);
      expect((await depo.kap(k, PARMAK)).durum).toBe("isleniyor");
      expect(await depo.tamamla(k, yeni.kilit, { ...yanit, govde: '{"sahip":"yeni"}' })).toBe(true);
      const son = await depo.kap(k, PARMAK);
      expect(son).toMatchObject({ durum: "tamamlandi", yanit: { durum: 201, govde: '{"sahip":"yeni"}', icerikTuru: "application/json" } });
    });

    it("mikrosaniye hassasiyetli kilit belirteci kayıpsız eşleşir", async () => {
      const depo = new PgIdempotencyDeposu(sql);
      for (let i = 0; i < 5; i++) {
        const k = `-:${anahtar()}`;
        const s = await depo.kap(k, PARMAK);
        if (s.durum !== "kapildi") throw new Error("kapilmali");
        expect(await depo.tamamla(k, s.kilit, { parmakIzi: PARMAK, durum: 200, govde: "", icerikTuru: undefined })).toBe(true);
      }
    });

    it("HTTP yarışı: işleyen biri, diğerleri 409; farklı gövde uçuşta da sonra da 422; sonra kayıtlı yanıt; yeni süreç de görür", async () => {
      const u = await kullanici("super_yonetici");
      const { kapi, ac } = kapili();
      let islenen = 0;
      const a = await buildApp({ sql, depolar: d, idempotencyDeposu: new PgIdempotencyDeposu(sql), kimlikCozucu: () => testCozucu(u.id, true) });
      a.post("/yavas", { config: { izin: "iade.onayla", idempotent: true } }, async (_i, c) => {
        islenen += 1;
        await kapi;
        return c.status(201).send({ islenen });
      });
      const k = anahtar();
      const istek = (payload: object) => a.inject({ method: "POST", url: "/yavas", headers: { "idempotency-key": k }, payload });
      const ucanlar = Array.from({ length: 8 }, () => istek({ a: 1 }));
      await expect.poll(() => islenen).toBe(1);
      const farkliUcusta = await istek({ a: 2 });
      expect(farkliUcusta.statusCode).toBe(422);
      expect(farkliUcusta.json().kod).toBe("IDEMPOTENCY_CAKISMASI");
      const reddedilenler = (await Promise.all(ucanlar.map((p) => Promise.race([p, new Promise<null>((r) => setTimeout(() => r(null), 300))])))).filter((r) => r !== null);
      expect(reddedilenler.length).toBe(7);
      for (const r of reddedilenler) {
        expect(r!.statusCode).toBe(409);
        expect(r!.json().kod).toBe("IDEMPOTENCY_ISLENIYOR");
      }
      ac();
      const sonuc = await Promise.all(ucanlar);
      const kazanan = sonuc.filter((r) => r.statusCode === 201);
      expect(kazanan.length).toBe(1);
      const tekrar = await istek({ a: 1 });
      expect(tekrar.statusCode).toBe(201);
      expect(tekrar.headers["idempotency-replayed"]).toBe("true");
      expect(tekrar.json()).toEqual({ islenen: 1 });
      expect(tekrar.headers["content-type"]).toContain("application/json");
      expect((await istek({ a: 2 })).statusCode).toBe(422);
      expect(islenen).toBe(1);
      await a.close();

      // Süreç yeniden başlasa da kayıt kalıcı.
      const b = await buildApp({ sql, depolar: d, idempotencyDeposu: new PgIdempotencyDeposu(sql), kimlikCozucu: () => testCozucu(u.id, true) });
      b.post("/yavas", { config: { izin: "iade.onayla", idempotent: true } }, async () => { throw new Error("işlenmemeliydi"); });
      const kalici = await b.inject({ method: "POST", url: "/yavas", headers: { "idempotency-key": k }, payload: { a: 1 } });
      expect(kalici.statusCode).toBe(201);
      expect(kalici.headers["idempotency-replayed"]).toBe("true");
      await b.close();
    });

    it("5xx kaydedilmez: aynı anahtarla hemen yeniden denenir; 4xx kaydedilir", async () => {
      const u = await kullanici("super_yonetici");
      let deneme = 0;
      const a = await buildApp({ sql, depolar: d, idempotencyDeposu: new PgIdempotencyDeposu(sql), kimlikCozucu: () => testCozucu(u.id, true) });
      a.post("/kirilgan", { config: { izin: "iade.onayla", idempotent: true } }, async () => {
        deneme += 1;
        if (deneme === 1) throw new Error("gecici");
        return { deneme };
      });
      const h = { "idempotency-key": anahtar() };
      expect((await a.inject({ method: "POST", url: "/kirilgan", headers: h, payload: { x: 1 } })).statusCode).toBe(500);
      const r = await a.inject({ method: "POST", url: "/kirilgan", headers: h, payload: { x: 1 } });
      expect(r.statusCode).toBe(200);
      expect(r.json()).toEqual({ deneme: 2 });
      await a.close();
    });

    it("gerçek depo: canlı iş kilidi uzatır, ikinci istek işlemez; eski belirteç geçersizleşir (B-20)", async () => {
      const u = await kullanici("super_yonetici");
      const depo = new PgIdempotencyDeposu(sql, 300);
      let islenen = 0;
      const a = await buildApp({ sql, depolar: d, idempotencyDeposu: depo, kimlikCozucu: () => testCozucu(u.id, true) });
      a.post("/uzun", { config: { izin: "iade.onayla", idempotent: true } }, async () => {
        islenen += 1;
        await new Promise((r) => setTimeout(r, 1000));
        return { islenen };
      });
      const h = { "idempotency-key": anahtar() };
      const ilk = a.inject({ method: "POST", url: "/uzun", headers: h, payload: { a: 1 } });
      await new Promise((r) => setTimeout(r, 600));
      expect((await a.inject({ method: "POST", url: "/uzun", headers: h, payload: { a: 1 } })).statusCode).toBe(409);
      expect((await ilk).json()).toEqual({ islenen: 1 });
      expect((await a.inject({ method: "POST", url: "/uzun", headers: h, payload: { a: 1 } })).headers["idempotency-replayed"]).toBe("true");
      expect(islenen).toBe(1);
      await a.close();

      const k = `-:${anahtar()}`;
      const kap = await depo.kap(k, PARMAK);
      if (kap.durum !== "kapildi") throw new Error("kapilmali");
      const yeni = await depo.uzat(k, kap.kilit);
      expect(yeni).not.toBeNull();
      expect(await depo.uzat(k, kap.kilit)).toBeNull();
      expect(await depo.tamamla(k, kap.kilit, { parmakIzi: PARMAK, durum: 200, govde: "", icerikTuru: undefined })).toBe(false);
      expect(await depo.tamamla(k, yeni!, { parmakIzi: PARMAK, durum: 200, govde: "", icerikTuru: undefined })).toBe(true);
      expect(await depo.uzat(k, yeni!)).toBeNull();
    });

    it("gövde şifreli saklanır (B-19): düz metin yok; yeniden oynatma aynı; başka satıra taşınamaz; başka anahtarla gövde gelmez", async () => {
      const anahtarBayt = randomBytes(32);
      const depo = new PgIdempotencyDeposu(sql, undefined, anahtarBayt);
      const [k1, k2] = [`-:${anahtar()}`, `-:${anahtar()}`];
      const GIZLI = '{"telefon":"+905550001122"}';
      for (const k of [k1, k2]) {
        const s = await depo.kap(k, PARMAK);
        if (s.durum !== "kapildi") throw new Error("kapilmali");
        await depo.tamamla(k, s.kilit, { parmakIzi: PARMAK, durum: 200, govde: GIZLI, icerikTuru: "application/json" });
      }
      const [satir] = await sahip<{ govde: string }[]>`SELECT govde FROM sistem.idempotency_kaydi WHERE anahtar = ${k1}`;
      expect(satir!.govde).toMatch(/^v1\./);
      expect(satir!.govde).not.toContain("905550001122");
      expect(await depo.kap(k1, PARMAK)).toMatchObject({ durum: "tamamlandi", yanit: { govde: GIZLI } });

      await sahip`UPDATE sistem.idempotency_kaydi SET govde = ${satir!.govde} WHERE anahtar = ${k2}`;
      expect(await depo.kap(k2, PARMAK)).toMatchObject({ durum: "tamamlandi", yanit: { durum: 200, govde: "", govdeKayip: true } });
      expect(await new PgIdempotencyDeposu(sql, undefined, randomBytes(32)).kap(k1, PARMAK)).toMatchObject({ yanit: { durum: 200, govde: "", govdeKayip: true } });
    });

    it("şifre anahtarı: üretimde zorunlu, biçim denetlenir; hata metninde değer yok", () => {
      expect(() => sifreAnahtariCoz(undefined, true)).toThrow(IDEMPOTENCY_ANAHTARI_HATASI);
      expect(() => sifreAnahtariCoz("  ", true)).toThrow(IDEMPOTENCY_ANAHTARI_HATASI);
      expect(() => sifreAnahtariCoz("GIZLI-KISA", false)).toThrow(IDEMPOTENCY_ANAHTARI_BICIM_HATASI);
      const b = randomBytes(32);
      expect(sifreAnahtariCoz(b.toString("base64"), true).equals(b)).toBe(true);
      expect(sifreAnahtariCoz(undefined, false).length).toBe(32);
    });

    it("temizlik (B-19): uygulama rolü çalıştıramaz; yönetim rolü yalnız süresi dolanı siler", async () => {
      const depo = new PgIdempotencyDeposu(sql);
      const [eski, yeni] = [`-:${anahtar()}`, `-:${anahtar()}`];
      await depo.kap(eski, PARMAK);
      await depo.kap(yeni, PARMAK);
      await sahip`UPDATE sistem.idempotency_kaydi SET bitis_at = now() - interval '1 second' WHERE anahtar = ${eski}`;
      await expect(sql`SELECT sistem.idempotency_temizle()`).rejects.toMatchObject({ code: "42501" });
      await sahip`SELECT sistem.idempotency_temizle()`;
      const kalan = await sahip<{ anahtar: string }[]>`SELECT anahtar FROM sistem.idempotency_kaydi WHERE anahtar IN (${eski}, ${yeni})`;
      expect(kalan.map((r) => r.anahtar)).toEqual([yeni]);
    });

    it("anahtar kullanıcıya özeldir: başka kullanıcı aynı anahtarla başkasının yanıtını görmez", async () => {
      const [u1, u2] = [await kullanici("super_yonetici"), await kullanici("super_yonetici")];
      const a = await buildApp({
        sql, depolar: d, idempotencyDeposu: new PgIdempotencyDeposu(sql),
        kimlikCozucu: (i) => testCozucu(String(i.headers["x-test-kullanici"]), true),
      });
      a.post("/kim", { config: { izin: "iade.onayla", idempotent: true } }, async (i) => ({ kim: i.kimlik!.kullaniciId }));
      const h = { "idempotency-key": anahtar() };
      const r1 = await a.inject({ method: "POST", url: "/kim", headers: { ...h, "x-test-kullanici": u1.id }, payload: {} });
      const r2 = await a.inject({ method: "POST", url: "/kim", headers: { ...h, "x-test-kullanici": u2.id }, payload: {} });
      expect(r1.json().kim).toBe(u1.id);
      expect(r2.json().kim).toBe(u2.id);
      expect(r2.headers["idempotency-replayed"]).toBeUndefined();
      await a.close();
    });
  });

  describe("POST /ice-aktarim/ogrenci/on-izleme", () => {
    const AD = `Benzersiz${randomUUID().slice(0, 8)}`;

    it("ön izler; satır verisi yanıtta ve veritabanında yok; kişi tablolarına yazmaz; kayıt ve denetim tutar", async () => {
      const u = await kullanici("destek");
      const once = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM kisi.ogrenci_profili`;
      const dosya = [CSV_BASLIK, `${AD},Yılmaz,1990-01-15,,`, "Ali,Kaya,2012-05-01,,", "=1+1,Kaya,1990-01-01,,"].join("\n");
      const r = await csv(u.id, dosya);
      expect(r.statusCode).toBe(200);
      const j = r.json();
      expect(j).toMatchObject({ toplam: 3, gecerli: 1, hatali: 2 });
      expect(j.satirlar).toEqual([
        { satir: 2, durum: "gecerli", hatalar: [] },
        { satir: 3, durum: "hatali", hatalar: ["VELI_ILETISIM_ZORUNLU"] },
        { satir: 4, durum: "hatali", hatalar: ["FORMUL_ENJEKSIYONU"] },
      ]);
      expect(r.body).not.toContain(AD);

      const sonra = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM kisi.ogrenci_profili`;
      expect(sonra[0]!.n).toBe(once[0]!.n);
      const [k] = await sql<Record<string, unknown>[]>`SELECT * FROM sistem.ice_aktarim_kaydi WHERE id = ${j.kayitId}`;
      expect(k).toMatchObject({ tur: "ogrenci", asama: "on_izleme", toplam: 3, gecerli: 1, hatali: 2, olusturan_id: u.id });
      expect(k!.dosya_ozet).toMatch(/^[0-9a-f]{64}$/);
      expect(JSON.stringify(k)).not.toContain(AD);
      const denetim = await sql<Record<string, unknown>[]>`SELECT * FROM sistem.denetim_kaydi WHERE eylem = 'ice_aktarim.on_izleme' AND nesne_id = ${j.kayitId}`;
      expect(denetim.length).toBe(1);
      expect(JSON.stringify(denetim)).not.toContain(AD);
    });

    it("hız sınırı (B-33): kullanıcı başına; aşılınca 429 COK_ISTEK + Retry-After, kayıt açılmaz, denetime bir kez yazılır; başka kullanıcı etkilenmez", async () => {
      const u = await kullanici("destek");
      const dosya = `${CSV_BASLIK}\nA,B,1990-01-15,,`;
      const { limit } = ICE_AKTARIM_HIZ_SINIRI;
      await sahip`INSERT INTO kimlik.giris_siniri (kapsam, anahtar_ozet, sayac, pencere_bitis)
        VALUES ('on_izleme_kullanici', encode(sha256(${u.id}::bytea), 'hex'), ${limit - 1}, now() + interval '15 minutes')`;
      expect((await csv(u.id, dosya)).statusCode).toBe(200);
      for (let i = 0; i < 2; i++) {
        const r = await csv(u.id, dosya);
        expect(r.statusCode).toBe(429);
        expect(r.json().kod).toBe("COK_ISTEK");
        expect(r.json().parametreler.retryAfter).toBeGreaterThan(0);
        expect(r.headers["retry-after"]).toBe(String(r.json().parametreler.retryAfter));
      }
      const kayit = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM sistem.ice_aktarim_kaydi WHERE olusturan_id = ${u.id}`;
      expect(kayit[0]!.n).toBe(1);
      const denetim = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM sistem.denetim_kaydi WHERE eylem = 'oturum.sinir_asildi' AND aktor_id = ${u.id}`;
      expect(denetim[0]!.n).toBe(1);
      expect((await csv((await kullanici("destek")).id, dosya)).statusCode).toBe(200);
    });

    it("B-18: 1 MiB en kötü girdiler sırasında /saglik gecikmesi 1 sn altında", async () => {
      const u = await kullanici("destek");
      const MIB = ICE_AKTARIM_BAYT_SINIRI;
      const girdiler = [
        `${CSV_BASLIK}\nA,B,1990-01-15,,a@${".".repeat(MIB - 100)}@\n`,
        `${"x,".repeat(MIB / 2 - 40)}ad,soyad,dogum_tarihi\n`,
        `${CSV_BASLIK}\n"${'""'.repeat(MIB / 2 - 50)}"\n`,
        `${CSV_BASLIK}\n${Array.from({ length: 5000 }, (_, i) => `Ad${i},Soyad${i},1990-01-15,05551234567,veli${i}@ornek.com`).join("\n")}`,
      ];
      for (const girdi of girdiler) {
        let bitti = false;
        const istek = csv(u.id, girdi).finally(() => { bitti = true; });
        let enCok = 0;
        while (!bitti) {
          const t0 = performance.now();
          await app.inject({ method: "GET", url: "/saglik" });
          enCok = Math.max(enCok, performance.now() - t0);
          await new Promise((c) => setTimeout(c, 5));
        }
        expect([200, 400]).toContain((await istek).statusCode);
        expect(enCok).toBeLessThan(1000);
      }
    });

    it("text/plain ve charset parametresi kabul edilir; JSON gövde reddedilir", async () => {
      const u = await kullanici("yonetici");
      const dosya = `${CSV_BASLIK}\nA,B,1990-01-15,,`;
      expect((await csv(u.id, dosya, "text/plain")).statusCode).toBe(200);
      expect((await csv(u.id, dosya, "text/csv; charset=utf-8")).statusCode).toBe(200);
      const j = await app.inject({ method: "POST", url: "/ice-aktarim/ogrenci/on-izleme", headers: baslik(u.id), payload: { a: 1 } });
      expect(j.statusCode).toBe(400);
      expect(j.json().parametreler.kural).toBe("GOVDE_METIN_OLMALI");
    });

    it("boyut sınırı: tam sınır geçer, bir bayt fazlası 400 GOVDE_COK_BUYUK ve kayıt oluşmaz", async () => {
      const u = await kullanici("yonetici");
      const sayi = async () => (await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM sistem.ice_aktarim_kaydi WHERE olusturan_id = ${u.id}`)[0]!.n;
      const dolu = `${CSV_BASLIK},not\nA,B,1990-01-15,,,x\n`;
      const tam = dolu + " ".repeat(ICE_AKTARIM_BAYT_SINIRI - dolu.length);
      expect((await csv(u.id, tam)).statusCode).toBe(200);
      expect(await sayi()).toBe(1);
      const r = await csv(u.id, `${tam} `);
      expect(r.statusCode).toBe(400);
      expect(r.json()).toEqual({ kod: "DOGRULAMA_HATASI", parametreler: { kural: "GOVDE_COK_BUYUK" } });
      expect(await sayi()).toBe(1);
    });

    it("dosya düzeyi hata 400 kural ile; kayıt oluşmaz", async () => {
      const u = await kullanici("yonetici");
      for (const [dosya, kural] of [["", "BOS_DOSYA"], ["ad,soyad\nA,B", "BASLIK_EKSIK"], [`${CSV_BASLIK}\n"A`, "KAPANMAMIS_TIRNAK"]] as const) {
        const r = await csv(u.id, dosya);
        expect(r.statusCode, kural).toBe(400);
        expect(r.json().parametreler.kural).toBe(kural);
      }
      const kayit = await sql`SELECT 1 FROM sistem.ice_aktarim_kaydi WHERE olusturan_id = ${u.id}`;
      expect(kayit.length).toBe(0);
    });

    it("yetki: görüntüleme yetkisi yetmez; kimliksiz 401; yeniden doğrulama gerekmez", async () => {
      const dosya = `${CSV_BASLIK}\nA,B,1990-01-15,,`;
      for (const rol of ["finans", "planlama", "ogretmen", "ogrenci", "veli"]) {
        const u = await kullanici(rol);
        const r = await csv(u.id, dosya);
        expect(r.statusCode, rol).toBe(403);
        expect(r.json()).toEqual({ kod: "YETKISIZ", parametreler: {} });
      }
      const k = await app.inject({ method: "POST", url: "/ice-aktarim/ogrenci/on-izleme", headers: { "content-type": "text/csv" }, payload: dosya });
      expect(k.statusCode).toBe(401);
      const d2 = await kullanici("destek");
      const r = await app.inject({ method: "POST", url: "/ice-aktarim/ogrenci/on-izleme", headers: { ...baslik(d2.id, false), "content-type": "text/csv" }, payload: dosya });
      expect(r.statusCode).toBe(200);
    });

    it("uygulama rolü içe aktarım kaydını değiştiremez/silemez", async () => {
      await expect(sql`UPDATE sistem.ice_aktarim_kaydi SET toplam = 0, gecerli = 0, hatali = 0`).rejects.toMatchObject({ code: "42501" });
      await expect(sql`DELETE FROM sistem.ice_aktarim_kaydi`).rejects.toMatchObject({ code: "42501" });
    });
  });
});
