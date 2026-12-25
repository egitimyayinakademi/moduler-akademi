import { randomInt, randomUUID } from "node:crypto";
import { resolve } from "node:path";
import type { FastifyInstance } from "fastify";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { telefonNormalize } from "@akademi/shared";
import { havuzOlustur, type Sql } from "../src/cekirdek/db";
import type { YetkiKimligi } from "../src/cekirdek/yetki";
import { buildApp } from "../src/app";
import { type Depolar, pgDepolari } from "../src/depolar";
import { sha256 } from "../src/moduller/kimlik/belirtec";
import type { KodGonderici, KodGonderimi } from "../src/moduller/kimlik/kod-gonderici";
import type { OturumAyarlari } from "../src/moduller/kimlik/oturum-servis";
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
if (!SAHIP_URL) console.warn("[personel-pg.test] DATABASE_TEST_URL/DATABASE_MIGRATE_URL yok: gerçek PostgreSQL testleri ATLANDI.");

const PAROLA = "Test-parola-1";
const YENI_PAROLA = "Yepyeni-parola-77";
const COK = { limit: 1_000_000, pencereSn: 900 };
const AYAR: Partial<OturumAyarlari> = {
  sinirlar: { giris_hesap: COK, giris_hesap_ip: COK, giris_ip: COK, kod_ip: COK, yeniden_hesap: COK, davet_ip: COK, kod_telefon: COK, parola_ip: COK, parola_hesap: COK },
};
const yeniTelefon = () => `+905${String(randomInt(1e9)).padStart(9, "0")}`;
const yeniEposta = () => `p.${randomUUID().slice(0, 12)}@ornek.test`;

class Gonderici implements KodGonderici {
  readonly yalnizGelistirme = false;
  gonderilenler: KodGonderimi[] = [];
  bozuk = false;
  async gonder(g: KodGonderimi) {
    if (this.bozuk) throw new Error(`saglayici patladi ${g.telefon}`);
    this.gonderilenler.push(g);
  }
}

describe.skipIf(!SAHIP_URL)("personel, davet, denetim ayrıntısı (gerçek PostgreSQL, uygulama rolü)", () => {
  let sql: Sql;
  let sahip: postgres.Sql;
  let d: Depolar;
  let app: FastifyInstance;
  let gonderici: Gonderici;
  let superId: string;
  const testRolleri: string[] = [];

  async function cozucu(id: string, reauth: boolean): Promise<YetkiKimligi | null> {
    const [y] = await sql<{ turler: string[]; personel_roller: string[]; izinler: string[] }[]>`
      SELECT turler, personel_roller, izinler FROM kimlik.kullanici_yetki WHERE kullanici_id = ${id}`;
    return y ? {
      kullaniciId: id, turler: y.turler as YetkiKimligi["turler"], personelRolleri: y.personel_roller as YetkiKimligi["personelRolleri"],
      izinler: y.izinler, yenidenDogrulamaGecerli: reauth,
    } : null;
  }

  async function uygulama(ek: { depolar?: Depolar; ayarlar?: Partial<OturumAyarlari>; gonderici?: KodGonderici } = {}) {
    return buildApp({
      sql, depolar: ek.depolar ?? d,
      oturum: { gonderici: ek.gonderici ?? gonderici, sql, ayarlar: ek.ayarlar ?? AYAR },
      kimlikCozucu: (i) => {
        const id = i.headers["x-test-kullanici"];
        return typeof id === "string" ? cozucu(id, i.headers["x-test-reauth"] === "1") : null;
      },
    });
  }

  async function kullanici(roller: string | string[], ek: { durum?: string; telefon?: string | null; parolasiz?: boolean } = {}) {
    const eposta = yeniEposta();
    const ozet = ek.parolasiz ? null : await parolaOzetle(PAROLA, { N: 2 ** 10, r: 8, p: 1 });
    const telefon = ek.telefon === undefined ? yeniTelefon() : ek.telefon;
    const durum = ek.durum ?? "aktif";
    // 0016 (B-49): telefonsuz AKTIF hesap artık uygulama yoluyla açılamaz; eski satırı taklit için tetikleyici yalnız bu eklemede kapatılır.
    const [k] = telefon === null && durum === "aktif"
      ? await sahip.begin(async (t) => {
        await t`ALTER TABLE kimlik.kullanici DISABLE TRIGGER kullanici_telefon`;
        const r = await t<{ id: string }[]>`INSERT INTO kimlik.kullanici (eposta, telefon, parola_hash, ad, soyad, durum) VALUES (${eposta}, ${telefon}, ${ozet}, 'Ayşe', 'Test', ${durum}) RETURNING id`;
        await t`ALTER TABLE kimlik.kullanici ENABLE TRIGGER kullanici_telefon`;
        return r;
      })
      : await sql<{ id: string }[]>`
      INSERT INTO kimlik.kullanici (eposta, telefon, parola_hash, ad, soyad, durum)
      VALUES (${eposta}, ${telefon}, ${ozet}, 'Ayşe', 'Test', ${durum}) RETURNING id`;
    for (const rol of [roller].flat()) await sql`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES (${k!.id}, ${rol})`;
    return { id: k!.id, eposta, telefon };
  }

  /** PLAN matrisine dokunmaz. Süper olmayan aktörle son Süper kuralına doğrudan ulaşmak için. */
  async function testRolu(...izinler: string[]): Promise<string> {
    const kod = `test_${randomUUID().slice(0, 8)}`;
    testRolleri.push(kod);
    await sahip`INSERT INTO kimlik.rol (kod, ad, hesap_turu, personel) VALUES (${kod}, 'Test rolü', 'yonetici', false)`;
    for (const i of izinler) await sahip`INSERT INTO kimlik.rol_izin (rol_kod, izin_kod) VALUES (${kod}, ${i})`;
    return kod;
  }

  const bas = (id: string, reauth = true) => ({ "x-test-kullanici": id, "x-test-reauth": reauth ? "1" : "0" });
  const yeni = (ek: Record<string, unknown> = {}) => ({
    adSoyad: "Fatma Nur Demir", eposta: yeniEposta(), telefon: yeniTelefon(), roller: ["destek"], gerekce: "Yeni personel alımı", ...ek,
  });
  const ekle = (govde: unknown, aktor = superId, a = app) => a.inject({ method: "POST", url: "/personel", headers: bas(aktor), payload: govde as object });
  const roller = (id: string, govde: unknown, aktor = superId, a = app) =>
    a.inject({ method: "PUT", url: `/personel/${id}/roller`, headers: bas(aktor), payload: govde as object });
  const eylem = (id: string, ad: "pasiflestir" | "aktiflestir" | "davet", aktor = superId, gerekce: unknown = "Gerekçe metni", a = app) =>
    a.inject({ method: "POST", url: `/personel/${id}/${ad}`, headers: bas(aktor), payload: { gerekce } as object });
  const kabul = (belirtec: string, parola = YENI_PAROLA, a = app, ek: Record<string, unknown> = {}) =>
    a.inject({ method: "POST", url: "/oturum/davet-kabul", headers: { "x-istemci": "web" }, payload: { belirtec, parola }, ...ek });
  const durum = async (id: string) => (await sql<{ durum: string; surum: number }[]>`SELECT durum, surum FROM kimlik.kullanici WHERE id = ${id}`)[0]!;
  const denetimler = (id: string) => sahip<{ eylem: string; once: unknown; sonra: unknown; gerekce: string | null; aktor_id: string | null }[]>`
    SELECT eylem, once, sonra, gerekce, aktor_id FROM sistem.denetim_kaydi WHERE nesne_tur = 'kullanici' AND nesne_id = ${id} ORDER BY id`;
  const gecerliRoller = async (id: string) => (await sql<{ roller: string[] }[]>`SELECT roller FROM kimlik.kullanici_yetki WHERE kullanici_id = ${id}`)[0]!.roller;

  /** Yalnız verilen eylemin denetimi yazılamaz: değişiklik geri alınmalı. */
  function denetimiBozan(ad: string): Depolar {
    const g = pgDepolari(sql);
    return {
      ...g,
      denetim: {
        nesneyeGore: g.denetim.nesneyeGore.bind(g.denetim), listele: g.denetim.listele.bind(g.denetim), bul: g.denetim.bul.bind(g.denetim),
        ekle: (x, b) => (x.eylem === ad ? Promise.reject(new Error("denetim yazilamadi")) : g.denetim.ekle(x, b)),
      },
    };
  }

  beforeAll(async () => {
    sql = havuzOlustur({ url: URL_!, enFazla: 25 });
    sahip = postgres(SAHIP_URL!, { max: 2, onnotice: () => {} });
    d = pgDepolari(sql);
    gonderici = new Gonderici();
    app = await uygulama();
    superId = (await kullanici("super_yonetici")).id;
  });
  afterAll(async () => {
    for (const r of testRolleri) {
      await sahip`DELETE FROM kimlik.kullanici_rol WHERE rol_kod = ${r}`;
      await sahip`DELETE FROM kimlik.rol WHERE kod = ${r}`;
    }
    await app?.close();
    await sql?.end({ timeout: 5 });
    await sahip?.end({ timeout: 5 });
  });

  describe("izin tablosu veritabanında birebir (karar 04/10, 11, 12, 16)", () => {
    it.each([
      ["denetim.oku", ["super_yonetici", "yonetici"]],
      ["veli.baglanti", ["destek", "super_yonetici", "yonetici"]],
      ["ogretmen.goruntule", ["destek", "planlama", "super_yonetici", "yonetici"]],
      ["veli.goruntule", ["destek", "finans", "super_yonetici", "yonetici"]],
      ["rapor.ders.goruntule", ["planlama", "super_yonetici", "yonetici"]],
      ["rapor.finans.goruntule", ["finans", "super_yonetici", "yonetici"]],
      ["personel.goruntule", ["super_yonetici"]],
      ["personel.duzenle", ["super_yonetici"]],
    ])("%s", async (izin, beklenen) => {
      const r = await sql<{ rol_kod: string }[]>`SELECT rol_kod FROM kimlik.rol_izin WHERE izin_kod = ${izin} AND rol_kod NOT LIKE 'test\\_%' ORDER BY rol_kod`;
      expect(r.map((x) => x.rol_kod)).toEqual(beklenen);
    });
  });

  describe("yetki", () => {
    const YETKISIZ = ["yonetici", "finans", "planlama", "destek", "ogretmen", "ogrenci", "veli"];

    it("kimliksiz 401; Süper dışında her rol tüm uçlarda 403, gövde izin adı taşımaz", async () => {
      const hedef = await kullanici("destek");
      const uclar = [
        ["GET", "/personel"], ["POST", "/personel"], ["PUT", `/personel/${hedef.id}/roller`], ["POST", `/personel/${hedef.id}/pasiflestir`],
        ["POST", `/personel/${hedef.id}/aktiflestir`], ["POST", `/personel/${hedef.id}/davet`],
      ] as const;
      for (const [method, url] of uclar) {
        expect((await app.inject({ method, url, payload: method === "GET" ? undefined : {} })).statusCode, url).toBe(401);
        for (const rol of YETKISIZ) {
          const u = await kullanici(rol);
          const r = await app.inject({ method, url, headers: bas(u.id), payload: method === "GET" ? undefined : {} });
          expect(r.statusCode, `${rol} ${url}`).toBe(403);
          expect(r.json(), `${rol} ${url}`).toEqual({ kod: "YETKISIZ", parametreler: {} });
        }
      }
      expect((await durum(hedef.id)).surum).toBe(1);
    });

    it("yazma uçları yeniden doğrulama ister; liste istemez; işlem yapılmaz", async () => {
      const hedef = await kullanici("destek");
      const istekler = [
        app.inject({ method: "POST", url: "/personel", headers: bas(superId, false), payload: yeni() }),
        app.inject({ method: "PUT", url: `/personel/${hedef.id}/roller`, headers: bas(superId, false), payload: { roller: ["finans"], surum: 1, gerekce: "Görev değişti" } }),
        app.inject({ method: "POST", url: `/personel/${hedef.id}/pasiflestir`, headers: bas(superId, false), payload: { gerekce: "Ayrıldı" } }),
        app.inject({ method: "POST", url: `/personel/${hedef.id}/aktiflestir`, headers: bas(superId, false), payload: { gerekce: "Döndü" } }),
        app.inject({ method: "POST", url: `/personel/${hedef.id}/davet`, headers: bas(superId, false), payload: { gerekce: "Yenile" } }),
      ];
      for (const r of await Promise.all(istekler)) {
        expect(r.statusCode).toBe(403);
        expect(r.json().kod).toBe("YENIDEN_DOGRULAMA_GEREKLI");
      }
      expect(await durum(hedef.id)).toEqual({ durum: "aktif", surum: 1 });
      expect((await app.inject({ method: "GET", url: "/personel", headers: bas(superId, false) })).statusCode).toBe(200);
    });

    it("istek kancadan geçtikten sonra yetki düşerse işlem yapılmaz (kilit altında yeniden denetim)", async () => {
      const aktor = await kullanici("super_yonetici");
      const hedef = await kullanici("destek");
      const g = pgDepolari(sql);
      const a = await uygulama({
        depolar: {
          ...g,
          personel: Object.assign(Object.create(g.personel), {
            yazmaKilidiAl: async (tx: Parameters<typeof g.personel.yazmaKilidiAl>[0]) => {
              await sahip`UPDATE kimlik.kullanici_rol SET bitis_at = clock_timestamp() WHERE kullanici_id = ${aktor.id}`;
              await g.personel.yazmaKilidiAl(tx);
            },
          }),
        },
      });
      const r = await eylem(hedef.id, "pasiflestir", aktor.id, "Ayrıldı", a);
      await a.close();
      expect(r.statusCode).toBe(403);
      expect((await durum(hedef.id)).durum).toBe("aktif");
    });
  });

  describe("GET /personel", () => {
    it("yalnız personel; öğrenci, veli, öğretmen, rolü bitmiş ve silinmiş hesap listelenmez; alanlar izin listesinde", async () => {
      const ogrenci = await kullanici("ogrenci");
      const veli = await kullanici("veli");
      const ogretmen = await kullanici("ogretmen");
      const cift = await kullanici(["destek", "ogretmen"]);
      const biten = await kullanici("finans");
      await sql`UPDATE kimlik.kullanici_rol SET bitis_at = now() WHERE kullanici_id = ${biten.id}`;
      const silinen = await kullanici("finans");
      await sql`UPDATE kimlik.kullanici SET silindi_at = now() WHERE id = ${silinen.id}`;
      const pasif = await kullanici("planlama", { durum: "pasif" });

      const r = await app.inject({ method: "GET", url: "/personel", headers: bas(superId, false) });
      expect(r.statusCode).toBe(200);
      const { personel } = r.json() as { personel: { id: string; roller: string[]; durum: string }[] };
      const idler = personel.map((p) => p.id);
      for (const yok of [ogrenci.id, veli.id, ogretmen.id, biten.id, silinen.id]) expect(idler).not.toContain(yok);
      for (const p of personel) expect(Object.keys(p).sort()).toEqual(["adSoyad", "durum", "eposta", "id", "roller", "surum", "telefon"]);
      expect(personel.find((p) => p.id === cift.id)!.roller).toEqual(["destek"]);
      expect(personel.find((p) => p.id === pasif.id)!.durum).toBe("pasif");
      expect(r.body).not.toContain("scrypt");
      expect(r.body).not.toContain(ogrenci.eposta);
    });
  });

  describe("POST /personel", () => {
    it("201; hesap davet bekliyor, parolasız; belirteç bir kez yanıtta, DB'de yalnız özeti; denetimde kişi verisi yok", async () => {
      const g = yeni({ telefon: "0555 " + String(randomInt(1e7)).padStart(7, "0"), roller: ["finans", "planlama", "finans"], eposta: `  BUYUK.${randomUUID().slice(0, 8)}@Ornek.Test ` });
      const r = await ekle(g);
      expect(r.statusCode).toBe(201);
      const { personel, davetBelirteci } = r.json();
      expect(Object.keys(r.json()).sort()).toEqual(["davetBelirteci", "personel"]);
      expect(personel).toEqual({
        id: expect.any(String), adSoyad: "Fatma Nur Demir", eposta: String(g.eposta).trim().toLowerCase(),
        telefon: telefonNormalize(String(g.telefon)), roller: ["finans", "planlama"], durum: "davet_bekliyor", surum: 1,
      });
      const [k] = await sql<{ parola_hash: string | null; ad: string; soyad: string }[]>`SELECT parola_hash, ad, soyad FROM kimlik.kullanici WHERE id = ${personel.id}`;
      expect(k).toEqual({ parola_hash: null, ad: "Fatma Nur", soyad: "Demir" });

      const satirlar = await sahip`SELECT * FROM kimlik.personel_davet WHERE kullanici_id = ${personel.id}`;
      expect(satirlar).toHaveLength(1);
      expect(satirlar[0]!.belirtec_ozet).toBe(sha256(davetBelirteci));
      expect(satirlar[0]!.olusturan_id).toBe(superId);
      expect(JSON.stringify(satirlar)).not.toContain(davetBelirteci);
      const gun = (new Date(satirlar[0]!.bitis_at).getTime() - new Date(satirlar[0]!.olusma_at).getTime()) / 86_400_000;
      expect(gun).toBeCloseTo(7, 3);

      const izler = await denetimler(personel.id);
      expect(izler.map((i) => i.eylem)).toEqual(["personel.olusturuldu"]);
      expect(izler[0]!.aktor_id).toBe(superId);
      expect(izler[0]!.gerekce).toBe("Yeni personel alımı");
      const metin = JSON.stringify([izler[0]!.once, izler[0]!.sonra]);
      for (const gizli of [davetBelirteci, personel.eposta, personel.telefon, "Demir"]) expect(metin).not.toContain(gizli);
      const liste = await app.inject({ method: "GET", url: "/personel", headers: bas(superId) });
      expect(liste.body).not.toContain(davetBelirteci);
    });

    it("yinelenen e-posta (büyük harf dahil) ve telefon (başka biçim dahil) 409 CAKISMA; öğrenci hesabıyla da çakışır; hesap açılmaz", async () => {
      const once = await kullanici("destek");
      const r1 = await ekle(yeni({ eposta: once.eposta.toUpperCase() }));
      expect(r1.statusCode).toBe(409);
      expect(r1.json()).toEqual({ kod: "CAKISMA", parametreler: { alan: "eposta" } });
      const ulusal = `0${once.telefon!.slice(3)}`;
      const r2 = await ekle(yeni({ telefon: ulusal }));
      expect(r2.statusCode).toBe(409);
      expect(r2.json()).toEqual({ kod: "CAKISMA", parametreler: { alan: "telefon" } });
      const ogrenci = await kullanici("ogrenci");
      expect((await ekle(yeni({ eposta: ogrenci.eposta }))).statusCode).toBe(409);
    });

    it("paralel aynı e-posta: tek hesap, diğeri 409 (500 değil)", async () => {
      const eposta = yeniEposta();
      const sonuc = await Promise.all(Array.from({ length: 4 }, () => ekle(yeni({ eposta }))));
      expect(sonuc.map((r) => r.statusCode).sort()).toEqual([201, 409, 409, 409]);
    });

    it("doğrulama: telefon zorunlu ve cep, ad soyad, gerekçe, yalnız personel rolü; ayrıntı sızmaz", async () => {
      for (const roller of [["ogretmen"], ["ogrenci"], ["veli"], ["destek", "yok_rol"]]) {
        const r = await ekle(yeni({ roller }));
        expect(r.statusCode, String(roller)).toBe(400);
        expect(r.json()).toEqual({ kod: "DOGRULAMA_HATASI", parametreler: { alanlar: ["roller"], kural: "PERSONEL_ROLU_DEGIL" } });
      }
      const eksik: [Record<string, unknown>, string][] = [
        [{ telefon: undefined }, "telefon"], [{ telefon: "" }, "telefon"], [{ telefon: "02125551234" }, "telefon"], [{ telefon: "abc" }, "telefon"],
        [{ gerekce: undefined }, "gerekce"], [{ gerekce: "a" }, "gerekce"], [{ adSoyad: "Tek" }, "adSoyad"], [{ eposta: "x@y" }, "eposta"], [{ roller: [] }, "roller"],
      ];
      for (const [degisen, alan] of eksik) {
        const r = await ekle(yeni(degisen));
        expect(r.statusCode, JSON.stringify(degisen)).toBe(400);
        expect(r.json().kod).toBe("DOGRULAMA_HATASI");
        expect(r.json().parametreler.alanlar).toEqual([alan]);
      }
    });

    it("denetim yazılamazsa hesap ve davet geri alınır; belirteç dönmez", async () => {
      const a = await uygulama({ depolar: denetimiBozan("personel.olusturuldu") });
      const eposta = yeniEposta();
      const r = await ekle(yeni({ eposta }), superId, a);
      await a.close();
      expect(r.statusCode).toBe(500);
      expect(r.body).not.toContain("davetBelirteci");
      expect(await sql`SELECT 1 FROM kimlik.kullanici WHERE lower(eposta) = ${eposta}`).toHaveLength(0);
    });
  });

  describe("PUT /personel/:id/roller", () => {
    it("rolleri değiştirir, sürüm artar, personel dışı rol korunur, denetim önce/sonra rol kodu", async () => {
      const h = await kullanici(["destek", "ogretmen"]);
      const r = await roller(h.id, { roller: ["finans", "planlama"], surum: 1, gerekce: "Görev değişti" });
      expect(r.statusCode).toBe(200);
      expect(r.json().personel).toMatchObject({ id: h.id, roller: ["finans", "planlama"], surum: 2 });
      expect(await gecerliRoller(h.id)).toEqual(["finans", "ogretmen", "planlama"]);
      const izler = await denetimler(h.id);
      expect(izler.map((i) => i.eylem)).toEqual(["personel.roller_degisti"]);
      expect(izler[0]).toMatchObject({ once: { roller: ["destek"] }, sonra: { roller: ["finans", "planlama"] }, gerekce: "Görev değişti" });
    });

    it("kaldırılan rol yeniden verilir; izinler bir sonraki okumada taze", async () => {
      const h = await kullanici("destek");
      await roller(h.id, { roller: ["finans"], surum: 1, gerekce: "Görev değişti" });
      expect((await cozucu(h.id, false))!.izinler).not.toContain("veli.baglanti");
      const r = await roller(h.id, { roller: ["destek"], surum: 2, gerekce: "Geri döndü" });
      expect(r.json().personel.roller).toEqual(["destek"]);
      expect((await cozucu(h.id, false))!.izinler).toContain("veli.baglanti");
    });

    it("eski sürüm 409 guncelSurum; değişmez, paralelde tek kazanan", async () => {
      const h = await kullanici("destek");
      const paralel = await Promise.all([
        roller(h.id, { roller: ["finans"], surum: 1, gerekce: "Birinci" }),
        roller(h.id, { roller: ["planlama"], surum: 1, gerekce: "İkinci" }),
      ]);
      expect(paralel.map((r) => r.statusCode).sort()).toEqual([200, 409]);
      const eski = await roller(h.id, { roller: ["destek"], surum: 1, gerekce: "Eski form" });
      expect(eski.statusCode).toBe(409);
      expect(eski.json()).toEqual({ kod: "CAKISMA", parametreler: { guncelSurum: 2 } });
    });

    it("aynı liste no-op: sürüm artmaz, denetim yazılmaz", async () => {
      const h = await kullanici("destek");
      const r = await roller(h.id, { roller: ["destek"], surum: 1, gerekce: "Değişmedi" });
      expect(r.statusCode).toBe(200);
      expect(r.json().personel.surum).toBe(1);
      expect(await denetimler(h.id)).toHaveLength(0);
    });

    it("kimse kendi rolünü değiştiremez; büyük harfli kimlikle de", async () => {
      for (const id of [superId, superId.toUpperCase()]) {
        const r = await roller(id, { roller: ["super_yonetici", "finans"], surum: 1, gerekce: "Kendime" });
        expect(r.statusCode).toBe(403);
        expect(r.json()).toEqual({ kod: "YETKISIZ", parametreler: { kural: "KENDI_ROLU" } });
      }
    });

    it("öğrenci, veli, öğretmen, bilinmeyen ve biçimsiz kimlik aynı 404: hesap türü sızmaz; öğrenciye personel rolü verilemez", async () => {
      const govde = { roller: ["super_yonetici"], surum: 1, gerekce: "Yükseltme" };
      const yanitlar = [];
      for (const rol of ["ogrenci", "veli", "ogretmen"]) yanitlar.push(await roller((await kullanici(rol)).id, govde));
      yanitlar.push(await roller(randomUUID(), govde), await roller("x'; DROP TABLE", govde));
      for (const r of yanitlar) {
        expect(r.statusCode).toBe(404);
        expect(r.json()).toEqual({ kod: "BULUNAMADI", parametreler: {} });
      }
    });

    it("personel dışı rol kodu ve eksik gerekçe 400", async () => {
      const h = await kullanici("destek");
      expect((await roller(h.id, { roller: ["ogretmen"], surum: 1, gerekce: "Olmaz" })).json().parametreler.kural).toBe("PERSONEL_ROLU_DEGIL");
      expect((await roller(h.id, { roller: ["finans"], surum: 1 })).statusCode).toBe(400);
      expect(await gecerliRoller(h.id)).toEqual(["destek"]);
    });

    it("denetim yazılamazsa rol ve sürüm geri alınır", async () => {
      const a = await uygulama({ depolar: denetimiBozan("personel.roller_degisti") });
      const h = await kullanici("destek");
      const r = await roller(h.id, { roller: ["finans"], surum: 1, gerekce: "Görev değişti" }, superId, a);
      await a.close();
      expect(r.statusCode).toBe(500);
      expect(await gecerliRoller(h.id)).toEqual(["destek"]);
      expect((await durum(h.id)).surum).toBe(1);
    });
  });

  describe("pasifleştir ve aktifleştir", () => {
    const oturumAc = (id: string) => {
      const belirtec = randomUUID();
      return d.oturum.oturumOlustur({ kullaniciId: id, belirtecOzet: sha256(belirtec), istemci: "web", cihaz: null, ip: "127.0.0.1", sureSn: 3600 }).then(() => belirtec);
    };

    it("pasif: oturum tetikleyiciyle iptal, aktifleşince dirilmez; denetim ve sürüm; tekrar no-op", async () => {
      const h = await kullanici("destek");
      const b = await oturumAc(h.id);
      expect(await d.oturum.oturumCoz(sha256(b), 300)).not.toBeNull();

      const r = await eylem(h.id, "pasiflestir");
      expect(r.statusCode).toBe(200);
      expect(r.json().personel).toMatchObject({ durum: "pasif", surum: 2 });
      expect(await d.oturum.oturumCoz(sha256(b), 300)).toBeNull();
      const [o] = await sql<{ iptal_at: Date | null }[]>`SELECT iptal_at FROM kimlik.oturum WHERE belirtec_ozet = ${sha256(b)}`;
      expect(o!.iptal_at).not.toBeNull();

      expect((await eylem(h.id, "pasiflestir")).json().personel.surum).toBe(2);

      const a = await eylem(h.id, "aktiflestir");
      expect(a.statusCode).toBe(200);
      expect(a.json().personel).toMatchObject({ durum: "aktif", surum: 3 });
      expect(await d.oturum.oturumCoz(sha256(b), 300)).toBeNull();
      expect((await denetimler(h.id)).map((i) => i.eylem)).toEqual(["personel.pasiflestirildi", "personel.aktiflestirildi"]);
      expect((await eylem(h.id, "aktiflestir")).json().personel.surum).toBe(3);
    });

    it("kendini pasifleştiremez; gerekçe zorunlu; denetim yazılamazsa geri alınır (oturum da açık kalır)", async () => {
      const r = await eylem(superId.toUpperCase(), "pasiflestir");
      expect(r.statusCode).toBe(403);
      expect(r.json()).toEqual({ kod: "YETKISIZ", parametreler: { kural: "KENDINI_PASIFLESTIRME" } });
      const h = await kullanici("destek");
      expect((await app.inject({ method: "POST", url: `/personel/${h.id}/pasiflestir`, headers: bas(superId), payload: {} })).statusCode).toBe(400);
      const b = await oturumAc(h.id);
      const a = await uygulama({ depolar: denetimiBozan("personel.pasiflestirildi") });
      expect((await eylem(h.id, "pasiflestir", superId, "Ayrıldı", a)).statusCode).toBe(500);
      await a.close();
      expect((await durum(h.id)).durum).toBe("aktif");
      expect(await d.oturum.oturumCoz(sha256(b), 300)).not.toBeNull();
    });

    it("öğrenci pasifleştirilemez ve aktifleştirilemez (404)", async () => {
      const o = await kullanici("ogrenci");
      expect((await eylem(o.id, "pasiflestir")).statusCode).toBe(404);
      expect((await eylem(o.id, "aktiflestir")).statusCode).toBe(404);
      expect((await durum(o.id)).durum).toBe("aktif");
    });

    it("davet bekleyen hesap pasifleşince davet ölür; aktifleşince davet beklemeye döner, yeni davet gerekir", async () => {
      const { personel, davetBelirteci } = (await ekle(yeni())).json();
      await eylem(personel.id, "pasiflestir");
      expect((await kabul(davetBelirteci)).json().kod).toBe("DAVET_GECERSIZ");
      const a = await eylem(personel.id, "aktiflestir");
      expect(a.json().personel.durum).toBe("davet_bekliyor");
      expect((await kabul(davetBelirteci)).json().kod).toBe("DAVET_GECERSIZ");
      const yeniDavet = (await eylem(personel.id, "davet")).json().davetBelirteci;
      expect((await kabul(yeniDavet)).statusCode).toBe(204);
    });

    it("kilitli hesap aktifleştirilemez: DURUM_UYGUN_DEGIL", async () => {
      const h = await kullanici("destek", { durum: "kilitli" });
      const r = await eylem(h.id, "aktiflestir");
      expect(r.statusCode).toBe(400);
      expect(r.json().parametreler.kural).toBe("DURUM_UYGUN_DEGIL");
    });
  });

  describe("son aktif Süper yönetici", () => {
    let yetkili: string;
    let yetkili2: string;
    const superlerSifirla = () => sahip`UPDATE kimlik.kullanici_rol SET bitis_at = now() WHERE rol_kod = 'super_yonetici' AND (bitis_at IS NULL OR bitis_at > now())`;
    const aktifSuper = async () => (await sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM kimlik.kullanici k JOIN kimlik.kullanici_rol r ON r.kullanici_id = k.id
      WHERE r.rol_kod = 'super_yonetici' AND (r.bitis_at IS NULL OR r.bitis_at > now()) AND k.durum = 'aktif' AND k.silindi_at IS NULL`)[0]!.n;

    beforeAll(async () => {
      const rol = await testRolu("personel.goruntule", "personel.duzenle");
      yetkili = (await kullanici(rol)).id;
      yetkili2 = (await kullanici(rol)).id;
    });
    // Bu blok tüm Süper rollerini kapatır; sonraki bloklar için ana aktör yeniden Süper olur.
    afterAll(async () => { await sahip`UPDATE kimlik.kullanici_rol SET bitis_at = NULL WHERE kullanici_id = ${superId} AND rol_kod = 'super_yonetici'`; });

    it("son Süper rolü kaldırılamaz, pasifleştirilemez; başka Süper varsa olur", async () => {
      await superlerSifirla();
      const s = await kullanici("super_yonetici");
      const rolle = await roller(s.id, { roller: ["destek"], surum: 1, gerekce: "Kaldır" }, yetkili);
      expect(rolle.statusCode).toBe(400);
      expect(rolle.json()).toEqual({ kod: "DOGRULAMA_HATASI", parametreler: { kural: "SON_SUPER_YONETICI" } });
      const pas = await eylem(s.id, "pasiflestir", yetkili);
      expect(pas.json().parametreler.kural).toBe("SON_SUPER_YONETICI");
      expect(await aktifSuper()).toBe(1);
      await kullanici("super_yonetici");
      expect((await roller(s.id, { roller: ["destek"], surum: 1, gerekce: "Kaldır" }, yetkili)).statusCode).toBe(200);
    });

    it("giriş yapamayan Süper sayılmaz: telefonsuz, parolasız, pasif, davet bekleyen", async () => {
      await superlerSifirla();
      const s = await kullanici("super_yonetici");
      await kullanici("super_yonetici", { telefon: null });
      await kullanici("super_yonetici", { parolasiz: true });
      await kullanici("super_yonetici", { durum: "pasif" });
      await kullanici("super_yonetici", { durum: "davet_bekliyor", parolasiz: true });
      expect((await eylem(s.id, "pasiflestir", yetkili)).json().parametreler.kural).toBe("SON_SUPER_YONETICI");
    });

    it("B-56: e-postası boş Süper giriş yapamaz, son Süper sayımında sayılmaz", async () => {
      await superlerSifirla();
      const s = await kullanici("super_yonetici");
      const e = await kullanici("super_yonetici");
      await sahip`UPDATE kimlik.kullanici SET eposta = NULL WHERE id = ${e.id}`;
      expect((await eylem(s.id, "pasiflestir", yetkili)).json().parametreler.kural).toBe("SON_SUPER_YONETICI");
      const r = await app.inject({ method: "POST", url: "/oturum/giris", headers: { "x-istemci": "web" }, payload: { eposta: e.eposta, parola: PAROLA } });
      expect(r.statusCode).toBe(401);
    });

    it("kilit beklerken kapatılan Süper rolü sayılmaz (işlem başı now() tuzağı), deterministik", async () => {
      await superlerSifirla();
      const [a, b] = [await kullanici("super_yonetici"), await kullanici("super_yonetici")];
      const g = pgDepolari(sql);
      const uyg = await uygulama({
        depolar: {
          ...g,
          personel: Object.assign(Object.create(g.personel), {
            yazmaKilidiAl: async (tx: Parameters<typeof g.personel.yazmaKilidiAl>[0]) => {
              // Bu işlem başladıktan sonra başka işlem b'nin rolünü kapatıp bitirmiş olsun.
              await sahip`UPDATE kimlik.kullanici_rol SET bitis_at = clock_timestamp() WHERE kullanici_id = ${b.id} AND rol_kod = 'super_yonetici'`;
              await g.personel.yazmaKilidiAl(tx);
            },
          }),
        },
      });
      const r = await eylem(a.id, "pasiflestir", yetkili, "Kaldır", uyg);
      await uyg.close();
      expect(r.statusCode).toBe(400);
      expect(r.json().parametreler.kural).toBe("SON_SUPER_YONETICI");
      expect((await durum(a.id)).durum).toBe("aktif");
    });

    it("yarış: iki Süper paralel pasifleştirilir, biri kalır (10 tur)", async () => {
      for (let i = 0; i < 10; i++) {
        await superlerSifirla();
        const [a, b] = [await kullanici("super_yonetici"), await kullanici("super_yonetici")];
        const s = await Promise.all([eylem(a.id, "pasiflestir", yetkili), eylem(b.id, "pasiflestir", yetkili2)]);
        expect(s.map((r) => r.statusCode).sort()).toEqual([200, 400]);
        expect(await aktifSuper()).toBe(1);
      }
    });

    it("yarış: rol kaldırma ve pasifleştirme karışık, biri kalır", async () => {
      for (let i = 0; i < 10; i++) {
        await superlerSifirla();
        const [a, b] = [await kullanici("super_yonetici"), await kullanici("super_yonetici")];
        const s = await Promise.all([
          roller(a.id, { roller: ["destek"], surum: 1, gerekce: "Kaldır" }, yetkili),
          eylem(b.id, "pasiflestir", yetkili2),
        ]);
        expect(s.map((r) => r.statusCode).sort()).toEqual([200, 400]);
        expect(await aktifSuper()).toBe(1);
      }
    });

    it("yarış: iki Süper birbirini düşürür; tek kazanan, en az biri kalır", async () => {
      for (let i = 0; i < 10; i++) {
        await superlerSifirla();
        const [a, b] = [await kullanici("super_yonetici"), await kullanici("super_yonetici")];
        const s = await Promise.all([
          roller(a.id, { roller: ["destek"], surum: 1, gerekce: "Kaldır" }, b.id),
          roller(b.id, { roller: ["destek"], surum: 1, gerekce: "Kaldır" }, a.id),
        ]);
        expect(s.filter((r) => r.statusCode === 200)).toHaveLength(1);
        for (const r of s) expect([200, 400, 403]).toContain(r.statusCode);
        expect(await aktifSuper()).toBe(1);
      }
    });
  });

  describe("POST /personel/:id/davet", () => {
    it("eski davet geçersizleşir, yenisi çalışır; yanıt yalnız belirteç; aktif hesaba davet yok (parola sıfırlama yolu olmasın)", async () => {
      const { personel, davetBelirteci: eski } = (await ekle(yeni())).json();
      const r = await eylem(personel.id, "davet");
      expect(r.statusCode).toBe(200);
      expect(Object.keys(r.json())).toEqual(["davetBelirteci"]);
      const yeniB = r.json().davetBelirteci;
      expect(yeniB).not.toBe(eski);
      expect((await kabul(eski)).json().kod).toBe("DAVET_GECERSIZ");
      expect((await kabul(yeniB)).statusCode).toBe(204);
      const sonra = await eylem(personel.id, "davet");
      expect(sonra.statusCode).toBe(400);
      expect(sonra.json().parametreler.kural).toBe("DAVET_DURUMU_UYGUN_DEGIL");
      expect((await denetimler(personel.id)).map((i) => i.eylem)).toEqual(["personel.olusturuldu", "personel.davet_yenilendi", "oturum.davet_basarisiz", "personel.davet_kabul"]);
      const metin = JSON.stringify(await denetimler(personel.id));
      for (const b of [eski, yeniB]) expect(metin).not.toContain(b);
    });

    it("denetim yazılamazsa eski davet açık kalır, yenisi oluşmaz", async () => {
      const { personel, davetBelirteci } = (await ekle(yeni())).json();
      const a = await uygulama({ depolar: denetimiBozan("personel.davet_yenilendi") });
      expect((await eylem(personel.id, "davet", superId, "Yenile", a)).statusCode).toBe(500);
      await a.close();
      expect((await kabul(davetBelirteci)).statusCode).toBe(204);
    });
  });

  describe("POST /oturum/davet-kabul", () => {
    const davetli = async () => (await ekle(yeni())).json() as { personel: { id: string; eposta: string; telefon: string }; davetBelirteci: string };

    it("204: hesap aktif, davet kullanıldı, denetim yazıldı, oturum AÇILMAZ; normal giriş ve SMS kodu çalışır", async () => {
      const { personel, davetBelirteci } = await davetli();
      const r = await kabul(davetBelirteci);
      expect(r.statusCode).toBe(204);
      expect(r.body).toBe("");
      expect(r.headers["set-cookie"]).toBeUndefined();
      expect(await durum(personel.id)).toEqual({ durum: "aktif", surum: 2 });
      expect(await sql`SELECT 1 FROM kimlik.oturum WHERE kullanici_id = ${personel.id}`).toHaveLength(0);
      const [v] = await sql<{ kullanildi_at: Date | null }[]>`SELECT kullanildi_at FROM kimlik.personel_davet WHERE kullanici_id = ${personel.id}`;
      expect(v!.kullanildi_at).not.toBeNull();

      const giris = await app.inject({ method: "POST", url: "/oturum/giris", payload: { eposta: personel.eposta, parola: YENI_PAROLA } });
      expect(giris.statusCode).toBe(200);
      const g = gonderici.gonderilenler.at(-1)!;
      expect(g.kullaniciId).toBe(personel.id);
      expect(g.telefon).toBe(personel.telefon);
    });

    it("kabul öncesi hesap giriş yapamaz: davet bekleyen için aynı 401", async () => {
      const { personel } = await davetli();
      const r = await app.inject({ method: "POST", url: "/oturum/giris", payload: { eposta: personel.eposta, parola: YENI_PAROLA } });
      expect(r.statusCode).toBe(401);
      expect(r.json()).toEqual({ kod: "GIRIS_BASARISIZ", parametreler: {} });
    });

    it("numaralandırma yok: bilinmeyen, kullanılmış, süresi dolmuş, eski davet, pasif hesap birebir aynı 401; neden yalnız denetimde", async () => {
      const kullanilmis = await davetli();
      await kabul(kullanilmis.davetBelirteci);
      const dolmus = await davetli();
      await sahip`UPDATE kimlik.personel_davet SET bitis_at = now() - interval '1 second' WHERE kullanici_id = ${dolmus.personel.id}`;
      const eski = await davetli();
      await eylem(eski.personel.id, "davet");
      const pasif = await davetli();
      await eylem(pasif.personel.id, "pasiflestir");

      const yanitlar = [
        await kabul(`yok-${randomUUID()}`),
        await kabul(kullanilmis.davetBelirteci),
        await kabul(dolmus.davetBelirteci),
        await kabul(eski.davetBelirteci),
        await kabul(pasif.davetBelirteci),
      ];
      for (const r of yanitlar) {
        expect(r.statusCode).toBe(401);
        expect(r.body).toBe(JSON.stringify({ kod: "DAVET_GECERSIZ", parametreler: {} }));
      }
      const iz = await denetimler(dolmus.personel.id);
      expect(iz.at(-1)).toMatchObject({ eylem: "oturum.davet_basarisiz", sonra: { neden: "suresi_dolmus" } });
      expect((await durum(dolmus.personel.id)).durum).toBe("davet_bekliyor");
    });

    it("geçersiz belirteçte zayıf parola da aynı 401: yanıt parolaya bağlı değil", async () => {
      const r = await kabul(`yok-${randomUUID()}`, "kisa");
      expect(r.statusCode).toBe(401);
      expect(r.json().kod).toBe("DAVET_GECERSIZ");
    });

    it("yarış: aynı belirteç paralel, tek başarı; son parola kazananın", async () => {
      const { personel, davetBelirteci } = await davetli();
      const s = await Promise.all(Array.from({ length: 5 }, (_, i) => kabul(davetBelirteci, `Paralel-parola-${i}`)));
      expect(s.map((r) => r.statusCode).sort()).toEqual([204, 401, 401, 401, 401]);
      expect((await durum(personel.id)).surum).toBe(2);
      expect((await denetimler(personel.id)).filter((i) => i.eylem === "personel.davet_kabul")).toHaveLength(1);
    });

    it("yarış: kabul ile pasifleştirme paralel; sonuç tutarlı, pasif hesap aktif kalmaz", async () => {
      const { personel, davetBelirteci } = await davetli();
      const [k, p] = await Promise.all([kabul(davetBelirteci), eylem(personel.id, "pasiflestir")]);
      expect(p.statusCode).toBe(200);
      expect([204, 401]).toContain(k.statusCode);
      expect((await durum(personel.id)).durum).toBe("pasif");
    });

    it("hesap kilidini beklerken yenilenen davetin eski belirteci kabul edilmez (işlem başı now() tuzağı), deterministik", async () => {
      const { personel, davetBelirteci } = await davetli();
      const g = pgDepolari(sql);
      const a = await uygulama({
        depolar: {
          ...g,
          personel: Object.assign(Object.create(g.personel), {
            hesapKilitle: async (id: string, tx: Parameters<typeof g.personel.hesapKilitle>[1]) => {
              await sahip`UPDATE kimlik.personel_davet SET bitis_at = clock_timestamp() WHERE kullanici_id = ${id}`;
              return g.personel.hesapKilitle(id, tx);
            },
          }),
        },
      });
      const r = await kabul(davetBelirteci, YENI_PAROLA, a);
      await a.close();
      expect(r.statusCode).toBe(401);
      expect(r.json().kod).toBe("DAVET_GECERSIZ");
      expect((await durum(personel.id)).durum).toBe("davet_bekliyor");
    });

    it("parola politikası: 400; belirteç harcanmaz, hesap değişmez", async () => {
      const { personel, davetBelirteci } = await davetli();
      const kisa = await kabul(davetBelirteci, "123456789");
      expect(kisa.statusCode).toBe(400);
      expect(kisa.json()).toEqual({ kod: "DOGRULAMA_HATASI", parametreler: { alanlar: ["parola"], kural: "PAROLA_COK_KISA" } });
      const ep = await kabul(davetBelirteci, `${personel.eposta.toUpperCase()}x`);
      expect(ep.json().parametreler.kural).toBe("PAROLA_EPOSTA_ICERIYOR");
      expect((await durum(personel.id)).durum).toBe("davet_bekliyor");
      expect((await kabul(davetBelirteci)).statusCode).toBe(204);
    });

    it("X-Istemci zorunlu; boş ve eksik gövde 400; kimlik gerekmez", async () => {
      const yok = await app.inject({ method: "POST", url: "/oturum/davet-kabul", payload: { belirtec: "x", parola: YENI_PAROLA } });
      expect(yok.statusCode).toBe(403);
      expect(yok.json().kod).toBe("ISTEMCI_BASLIGI_GEREKLI");
      const bos = await app.inject({ method: "POST", url: "/oturum/davet-kabul", headers: { "x-istemci": "  " }, payload: { belirtec: "x", parola: YENI_PAROLA } });
      expect(bos.statusCode).toBe(403);
      for (const payload of [{}, { belirtec: "x" }, { belirtec: "", parola: "y" }, { belirtec: "x".repeat(129), parola: "y" }, { belirtec: "x", parola: "y", ek: 1 }]) {
        const r = await app.inject({ method: "POST", url: "/oturum/davet-kabul", headers: { "x-istemci": "web" }, payload });
        expect(r.statusCode, JSON.stringify(payload)).toBe(400);
      }
    });

    it("hız sınırı: IP başına; aşınca 429 + Retry-After, doğru belirteç de işlenmez; başka IP etkilenmez; ilk aşım denetimde", async () => {
      const a = await uygulama({ ayarlar: { sinirlar: { ...AYAR.sinirlar!, davet_ip: { limit: 2, pencereSn: 900 } } } });
      const ip = `10.${randomInt(255)}.${randomInt(255)}.${randomInt(255)}`;
      const { personel, davetBelirteci } = await davetli();
      expect((await kabul("yok-1", YENI_PAROLA, a, { remoteAddress: ip })).statusCode).toBe(401);
      expect((await kabul("yok-2", YENI_PAROLA, a, { remoteAddress: ip })).statusCode).toBe(401);
      const asim = await kabul(davetBelirteci, YENI_PAROLA, a, { remoteAddress: ip });
      expect(asim.statusCode).toBe(429);
      expect(asim.json().kod).toBe("COK_FAZLA_DENEME");
      expect(Number(asim.headers["retry-after"])).toBeGreaterThan(0);
      expect((await durum(personel.id)).durum).toBe("davet_bekliyor");
      expect((await kabul(davetBelirteci, YENI_PAROLA, a, { remoteAddress: `10.${randomInt(255)}.${randomInt(255)}.${randomInt(255)}` })).statusCode).toBe(204);
      await a.close();
    });

    it("denetim yazılamazsa davet harcanmaz, hesap etkinleşmez", async () => {
      const { personel, davetBelirteci } = await davetli();
      const a = await uygulama({ depolar: denetimiBozan("personel.davet_kabul") });
      expect((await kabul(davetBelirteci, YENI_PAROLA, a)).statusCode).toBe(500);
      await a.close();
      expect((await durum(personel.id)).durum).toBe("davet_bekliyor");
      expect((await kabul(davetBelirteci)).statusCode).toBe(204);
    });

    it("veritabanında düz belirteç ve düz parola yok: davet, kullanıcı ve denetim satırları", async () => {
      const { personel, davetBelirteci } = await davetli();
      await kabul(davetBelirteci);
      const satirlar = JSON.stringify([
        await sahip`SELECT * FROM kimlik.personel_davet WHERE kullanici_id = ${personel.id}`,
        await sahip`SELECT * FROM kimlik.kullanici WHERE id = ${personel.id}`,
        await sahip`SELECT * FROM sistem.denetim_kaydi WHERE nesne_id = ${personel.id}`,
      ]);
      expect(satirlar).not.toContain(davetBelirteci);
      expect(satirlar).not.toContain(YENI_PAROLA);
      expect(satirlar).toContain(sha256(davetBelirteci));
    });

    it("akademi_app: davette özet ve kullanıcı değişmez, satır silinmez", async () => {
      const { personel } = await davetli();
      await expect(sql`UPDATE kimlik.personel_davet SET belirtec_ozet = ${"a".repeat(64)} WHERE kullanici_id = ${personel.id}`).rejects.toMatchObject({ code: "42501" });
      await expect(sql`UPDATE kimlik.personel_davet SET kullanici_id = ${superId} WHERE kullanici_id = ${personel.id}`).rejects.toMatchObject({ code: "42501" });
      await expect(sql`DELETE FROM kimlik.personel_davet WHERE kullanici_id = ${personel.id}`).rejects.toMatchObject({ code: "42501" });
    });
  });

  describe("telefon", () => {
    it("telefonsuz hesapta doğru parola: parolasız hesapla aynı 401, kod gönderilmez, neden denetimde", async () => {
      const t = await kullanici("destek", { telefon: null });
      const parolasiz = await kullanici("destek", { parolasiz: true });
      const once = gonderici.gonderilenler.length;
      const r1 = await app.inject({ method: "POST", url: "/oturum/giris", payload: { eposta: t.eposta, parola: PAROLA } });
      const r2 = await app.inject({ method: "POST", url: "/oturum/giris", payload: { eposta: parolasiz.eposta, parola: PAROLA } });
      expect(r1.statusCode).toBe(401);
      expect(r1.body).toBe(r2.body);
      expect(gonderici.gonderilenler.length).toBe(once);
      const [iz] = await sahip<{ sonra: { neden: string } }[]>`SELECT sonra FROM sistem.denetim_kaydi WHERE aktor_id = ${t.id} AND eylem = 'oturum.giris_basarisiz'`;
      expect(iz!.sonra.neden).toBe("kod_hedefi_yok");
    });

    it("mevcut telefonsuz satır bozulmaz: pasifleştirilir, aktifleştirilir, liste boş telefon döner", async () => {
      const t = await kullanici("destek", { telefon: null });
      expect((await eylem(t.id, "pasiflestir")).statusCode).toBe(200);
      const a = await eylem(t.id, "aktiflestir");
      expect(a.statusCode).toBe(200);
      expect(a.json().personel.telefon).toBeNull();
    });

    it("eski telefonsuz, parolasız, pasif hesap davet beklemeye dönemez: 400, 500 değil", async () => {
      const t = await kullanici("destek", { telefon: null, parolasiz: true, durum: "pasif" });
      const r = await eylem(t.id, "aktiflestir");
      expect(r.statusCode).toBe(400);
      expect(r.json().parametreler.alanlar).toEqual(["telefon"]);
    });

    it("DB: davet bekleyen hesap telefonsuz olamaz, dolu telefon boşaltılamaz (uygulama rolüyle)", async () => {
      await expect(sql`INSERT INTO kimlik.kullanici (eposta, ad, soyad, durum) VALUES (${yeniEposta()}, 'A', 'B', 'davet_bekliyor')`).rejects.toMatchObject({ code: "23514" });
      const k = await kullanici("destek");
      await expect(sql`UPDATE kimlik.kullanici SET telefon = NULL WHERE id = ${k.id}`).rejects.toMatchObject({ code: "23514" });
    });

    it("JS ve SQL normalize aynı anahtarı üretir", async () => {
      for (const ham of ["05551234567", "5551234567", "+90 555 123 45 67", "00905551234567", "905551234567"]) {
        const [r] = await sql<{ n: string }[]>`SELECT kimlik.telefon_normalize(${ham}) AS n`;
        expect(`+${r!.n}`, ham).toBe(telefonNormalize(ham));
      }
    });
  });

  describe("SMS hatası girişte", () => {
    it("sağlayıcı hatası: yanıt aynı 200, denetimde telefon ve kod yok, günlük akışı kırılmaz", async () => {
      const g = new Gonderici();
      g.bozuk = true;
      const a = await uygulama({ gonderici: g });
      const k = await kullanici("destek");
      const r = await a.inject({ method: "POST", url: "/oturum/giris", payload: { eposta: k.eposta, parola: PAROLA } });
      await a.close();
      expect(r.statusCode).toBe(200);
      expect(Object.keys(r.json()).sort()).toEqual(["durum", "girisBileti"]);
      expect(r.body).not.toContain("saglayici");
      const iz = await sahip`SELECT eylem, sonra FROM sistem.denetim_kaydi WHERE aktor_id = ${k.id} ORDER BY id`;
      expect(iz.map((i) => i.eylem)).toEqual(["oturum.kod_gonderilemedi"]);
      expect(JSON.stringify(iz)).not.toContain(k.telefon!.slice(3));
    });
  });

  describe("GET /denetim/:id", () => {
    let id: string;
    const GEREKCE = "Görev değişikliği, kişi bilgisi yok";
    const ayrinti = (kayit: string, aktor = superId) => app.inject({ method: "GET", url: `/denetim/${kayit}`, headers: bas(aktor, false) });

    beforeAll(async () => {
      const h = await kullanici("destek");
      await roller(h.id, { roller: ["finans"], surum: 1, gerekce: GEREKCE });
      const r = await app.inject({ method: "GET", url: `/denetim?eylem=personel.roller_degisti&limit=1`, headers: bas(superId, false) });
      id = r.json().kayitlar[0].id;
    });

    it("ayrıntıda gerekçe var; alanlar birebir: liste alanları + gerekçe; ip, cihaz, ham once/sonra yok", async () => {
      const r = await ayrinti(id);
      expect(r.statusCode).toBe(200);
      const { kayit } = r.json();
      expect(Object.keys(r.json())).toEqual(["kayit"]);
      expect(Object.keys(kayit).sort()).toEqual(["aktorAd", "eylem", "gerekce", "id", "nesneId", "nesneTur", "ozet", "zaman"]);
      expect(kayit.gerekce).toBe(GEREKCE);
      expect(kayit.ozet).toBe("destek -> finans");
    });

    it("listede gerekçe yok, gerekçeyle arama yok (bilinmeyen parametre 400)", async () => {
      const r = await app.inject({ method: "GET", url: "/denetim?eylem=personel.roller_degisti&limit=5", headers: bas(superId, false) });
      expect(r.body).not.toContain(GEREKCE);
      for (const k of r.json().kayitlar) expect(k).not.toHaveProperty("gerekce");
      for (const q of ["gerekce=Görev", "q=Görev", "arama=Görev"]) {
        expect((await app.inject({ method: "GET", url: `/denetim?${encodeURI(q)}`, headers: bas(superId, false) })).statusCode, q).toBe(400);
      }
    });

    it("izin denetim.oku: Yönetici okur; diğerleri 403; kimliksiz 401", async () => {
      expect((await ayrinti(id, (await kullanici("yonetici")).id)).statusCode).toBe(200);
      for (const rol of ["finans", "planlama", "destek", "ogretmen", "ogrenci", "veli"]) {
        const r = await ayrinti(id, (await kullanici(rol)).id);
        expect(r.statusCode, rol).toBe(403);
        expect(r.body).not.toContain(GEREKCE);
      }
      expect((await app.inject({ method: "GET", url: `/denetim/${id}` })).statusCode).toBe(401);
    });

    it("bilinmeyen, biçimsiz, bigint dışı kimlik 404 (500 değil)", async () => {
      for (const k of ["999999999999999999", "9223372036854775808", "99999999999999999999", "abc", "0", "-1", "1e3", "1;2"]) {
        const r = await ayrinti(encodeURIComponent(k));
        expect(r.statusCode, k).toBe(404);
        expect(r.json().kod).toBe("BULUNAMADI");
      }
    });
  });

  it("davet bekleyen Süper hesabı kabul etmeden yetki kullanamaz: oturum yok, giriş 401", async () => {
    const { personel } = (await ekle(yeni({ roller: ["super_yonetici"] }))).json();
    expect(personel.roller).toEqual(["super_yonetici"]);
    const r = await app.inject({ method: "POST", url: "/oturum/giris", payload: { eposta: personel.eposta, parola: PAROLA } });
    expect(r.statusCode).toBe(401);
  });
});
