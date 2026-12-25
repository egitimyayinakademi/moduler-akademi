import { spawnSync } from "node:child_process";
import { randomInt, randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { FastifyInstance } from "fastify";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { personelRolIzinleri, PERSONEL_ROLLERI, turIzinleri } from "@akademi/shared";
import { havuzOlustur, type Sql } from "../src/cekirdek/db";
import { buildApp } from "../src/app";
import { type Depolar, pgDepolari } from "../src/depolar";
import { sha256 } from "../src/moduller/kimlik/belirtec";
import { OTURUM_CEREZI } from "../src/moduller/kimlik/cerez";
import type { KodGonderici, KodGonderimi } from "../src/moduller/kimlik/kod-gonderici";
import { type OturumAyarlari, VARSAYILAN_OTURUM_AYARLARI } from "../src/moduller/kimlik/oturum-servis";
import { parolaOzetle } from "../src/moduller/kimlik/parola";

const KOK = resolve(import.meta.dirname, "../../..");
if (!process.env.DATABASE_TEST_URL || !process.env.DATABASE_MIGRATE_URL) {
  try { process.loadEnvFile(resolve(KOK, ".env.local")); } catch { /* dosya yok */ }
}
const URL_ = process.env.DATABASE_TEST_URL;
// Sahip rol yalnız zamanı geri almak için (süre testleri); uygulama rolü bu kolonları değiştiremez.
function sahipUrl(): string | undefined {
  if (!URL_ || !process.env.DATABASE_MIGRATE_URL) return undefined;
  const u = new URL(process.env.DATABASE_MIGRATE_URL);
  u.pathname = new URL(URL_).pathname;
  return u.toString();
}
const SAHIP_URL = sahipUrl();
if (!SAHIP_URL) console.warn("[oturum-pg.test] DATABASE_TEST_URL/DATABASE_MIGRATE_URL yok: gerçek PostgreSQL testleri ATLANDI.");

const UCUZ = { N: 2 ** 10, r: 8, p: 1 };
const COK = { limit: 1_000_000, pencereSn: 900 };
const TEST_AYARI: Partial<OturumAyarlari> = {
  sinirlar: { giris_hesap: COK, giris_hesap_ip: COK, giris_ip: COK, kod_ip: COK, yeniden_hesap: COK, davet_ip: COK, kod_telefon: COK, parola_ip: COK, parola_hesap: COK },
};
const PAROLA = "Test-parola-1";

class YakalayanGonderici implements KodGonderici {
  readonly yalnizGelistirme = false;
  gonderilenler: KodGonderimi[] = [];
  async gonder(g: KodGonderimi) { this.gonderilenler.push(g); }
  get son() { return this.gonderilenler.at(-1)!.kod; }
}

describe.skipIf(!SAHIP_URL)("/oturum (gerçek PostgreSQL)", () => {
  let sql: Sql;
  let sahip: postgres.Sql;
  let gonderici: YakalayanGonderici;
  let app: FastifyInstance;

  async function uygulama(ayarlar: Partial<OturumAyarlari> = TEST_AYARI, uretim = false, ek: { webKokenleri?: string[]; mobilKokenleri?: string[]; depolar?: Depolar } = {}) {
    const g = new YakalayanGonderici();
    const a = await buildApp({ depolar: ek.depolar ?? pgDepolari(sql), oturum: { gonderici: g, sql, ayarlar }, uretim, webKokenleri: ek.webKokenleri, mobilKokenleri: ek.mobilKokenleri });
    a.post("/hassas", { config: { izin: "iade.onayla", yenidenDogrulama: true } }, async () => ({ ok: true }));
    a.get("/finans-oku", { config: { izin: "finans.goruntule" } }, async () => ({ ok: true }));
    return { app: a, gonderici: g };
  }

  async function kullanici(rol = "finans", ek: { durum?: string; parolaOzet?: string | null; rolBitis?: string; telefon?: string | null } = {}) {
    const eposta = `t.${randomUUID().slice(0, 12)}@ornek.test`;
    const ozet = ek.parolaOzet === undefined ? await parolaOzetle(PAROLA, UCUZ) : ek.parolaOzet;
    const telefon = ek.telefon === undefined ? `+905${String(randomInt(1e9)).padStart(9, "0")}` : ek.telefon;
    const durum = ek.durum ?? "aktif";
    // 0016 (B-49): telefonsuz AKTIF hesap uygulama yoluyla açılamaz; eski satırı taklit için tetikleyici yalnız bu eklemede kapatılır.
    const [k] = (telefon === null || telefon.trim() === "") && durum === "aktif"
      ? await sahip.begin(async (t) => {
        await t`ALTER TABLE kimlik.kullanici DISABLE TRIGGER kullanici_telefon`;
        const r = await t<{ id: string }[]>`INSERT INTO kimlik.kullanici (eposta, telefon, parola_hash, ad, soyad, durum) VALUES (${eposta}, ${telefon}, ${ozet}, 'Ayşe', 'Test', ${durum}) RETURNING id`;
        await t`ALTER TABLE kimlik.kullanici ENABLE TRIGGER kullanici_telefon`;
        return r;
      })
      : await sql<{ id: string }[]>`
      INSERT INTO kimlik.kullanici (eposta, telefon, parola_hash, ad, soyad, durum)
      VALUES (${eposta}, ${telefon}, ${ozet}, 'Ayşe', 'Test', ${durum}) RETURNING id`;
    if (rol) await sql`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod, bitis_at) VALUES (${k!.id}, ${rol}, ${ek.rolBitis ?? null})`;
    return { id: k!.id, eposta };
  }

  /** Yalnız verilen eylemin denetim kaydı yazılamaz (tek işlem davranışını sınar; yetki değiştirmez, paralel testleri etkilemez). */
  function denetimiBozan(eylem: string): Depolar {
    const gercek = pgDepolari(sql);
    return {
      ...gercek,
      denetim: {
        nesneyeGore: gercek.denetim.nesneyeGore.bind(gercek.denetim),
        listele: gercek.denetim.listele.bind(gercek.denetim),
        bul: gercek.denetim.bul.bind(gercek.denetim),
        ekle: (g, b) => (g.eylem === eylem ? Promise.reject(new Error("denetim yazilamadi")) : gercek.denetim.ekle(g, b)),
      },
    };
  }

  const girisYap = (a: FastifyInstance, eposta: string, parola = PAROLA, ip?: string) =>
    a.inject({ method: "POST", url: "/oturum/giris", payload: { eposta, parola }, ...(ip ? { remoteAddress: ip } : {}) });
  const kodGir = (a: FastifyInstance, girisBileti: string, kod: string, baslik: Record<string, string> = {}, ip?: string) =>
    a.inject({ method: "POST", url: "/oturum/kod", payload: { girisBileti, kod }, headers: baslik, ...(ip ? { remoteAddress: ip } : {}) });
  const cerezBasligi = (setCookie: unknown) => String(Array.isArray(setCookie) ? setCookie[0] : setCookie).split(";")[0]!;

  async function tamGiris(a: FastifyInstance, g: YakalayanGonderici, eposta: string, baslik: Record<string, string> = {}) {
    const bilet = (await girisYap(a, eposta)).json().girisBileti as string;
    const r = await kodGir(a, bilet, g.son, baslik);
    expect(r.statusCode).toBe(200);
    return r;
  }
  async function webOturumu(a: FastifyInstance, g: YakalayanGonderici, eposta: string) {
    const r = await tamGiris(a, g, eposta);
    return { cookie: cerezBasligi(r.headers["set-cookie"]), "x-istemci": "web" };
  }
  const ozetiOku = (cookie: string) => sha256(cookie.split("=")[1]!);

  beforeAll(async () => {
    sql = havuzOlustur({ url: URL_!, enFazla: 15 });
    sahip = postgres(SAHIP_URL!, { max: 2, onnotice: () => {} });
    ({ app, gonderici } = await uygulama());
  });
  afterAll(async () => {
    await sql?.end({ timeout: 5 });
    await sahip?.end({ timeout: 5 });
  });

  describe("başarılı akış", () => {
    it("e-posta kanalı (karar 46): kod göndericiye giriş e-postasıyla verilir; kodla giriş tamamlanır", async () => {
      // Not: veritabanı kuralı kullanici_aktif_telefon aktif hesapta telefonu zorunlu kılar; bu yüzden telefonsuz hesap kurulamaz.
      class EpostaYakalayan extends YakalayanGonderici {
        readonly hedefYokNedeni = "eposta_yok";
        hedefVar(h: { telefon: string | null; eposta: string | null }) { return !!h.eposta; }
      }
      const k = await kullanici("finans");
      const eposta = new EpostaYakalayan();
      const a = await buildApp({ depolar: pgDepolari(sql), oturum: { gonderici: eposta, sql, ayarlar: TEST_AYARI }, uretim: false });
      const g = await girisYap(a, k.eposta);
      expect(g.statusCode).toBe(200);
      expect(eposta.gonderilenler.at(-1)).toMatchObject({ kullaniciId: k.id, eposta: k.eposta, amac: "giris" });
      const r = await kodGir(a, g.json().girisBileti as string, eposta.son);
      expect(r.statusCode).toBe(200);
      await a.close();
    });

    it("parola -> kod -> çerez -> /oturum/ben; izinler rol_izin'den", async () => {
      const k = await kullanici("finans");
      const g = await girisYap(app, k.eposta.toUpperCase());
      expect(g.statusCode).toBe(200);
      const govde = g.json();
      expect(govde.durum).toBe("kod_gerekli");
      expect(Object.keys(govde).sort()).toEqual(["durum", "girisBileti"]);
      expect(gonderici.gonderilenler.at(-1)).toMatchObject({ kullaniciId: k.id, amac: "giris" });

      const r = await kodGir(app, govde.girisBileti, gonderici.son);
      expect(r.statusCode).toBe(200);
      const beklenen = r.json().kullanici;
      expect(beklenen).toMatchObject({ id: k.id, adSoyad: "Ayşe Test", hesapTuru: "yonetici", roller: ["finans"] });
      expect(beklenen.izinler).toContain("iade.onayla");
      expect(beklenen.izinler).not.toContain("hak.duzelt.onayla");
      expect(r.json().belirtec).toBeUndefined();

      const cookie = cerezBasligi(r.headers["set-cookie"]);
      const ben = await app.inject({ method: "GET", url: "/oturum/ben", headers: { cookie } });
      expect(ben.statusCode).toBe(200);
      expect(ben.json()).toEqual({ kullanici: beklenen });
      const [u] = await sql<{ son_giris_at: Date | null }[]>`SELECT son_giris_at FROM kimlik.kullanici WHERE id = ${k.id}`;
      expect(u!.son_giris_at).toBeInstanceOf(Date);
    });

    it("/oturum/profil: oturumsuz 401; herkes yalnız kendi bilgisini görür (sorgudaki kimlik yok sayılır); yalnız üç alan", async () => {
      expect((await app.inject({ method: "GET", url: "/oturum/profil" })).statusCode).toBe(401);
      const baska = await kullanici("ogretmen");
      const k = await kullanici("ogretmen");
      const h = await webOturumu(app, gonderici, k.eposta);
      const [db] = await sql<{ eposta: string; telefon: string }[]>`SELECT eposta, telefon FROM kimlik.kullanici WHERE id = ${k.id}`;
      const p = await app.inject({ method: "GET", url: `/oturum/profil?id=${baska.id}&kullaniciId=${baska.id}`, headers: h });
      expect(p.statusCode).toBe(200);
      expect(p.json()).toEqual({ profil: { adSoyad: "Ayşe Test", eposta: db!.eposta, telefon: db!.telefon } });
    });

    it("açık oturumlar: yalnız kendi oturumları, belirteç/IP yok; diğerlerini kapat bu oturumu ve başka hesabı kapatmaz, denetime yazar", async () => {
      expect((await app.inject({ method: "GET", url: "/oturum/oturumlar" })).statusCode).toBe(401);
      const k = await kullanici("ogretmen"); const baska = await kullanici("ogretmen");
      const a = await webOturumu(app, gonderici, k.eposta);
      const b = await webOturumu(app, gonderici, k.eposta);
      const c = await webOturumu(app, gonderici, baska.eposta);
      const liste = async (h: Record<string, string>) => (await app.inject({ method: "GET", url: "/oturum/oturumlar", headers: h })).json().oturumlar as Record<string, unknown>[];
      const l = await liste(a);
      expect(l).toHaveLength(2);
      expect(l.filter((o) => o.buOturum)).toHaveLength(1);
      expect(Object.keys(l[0]!).sort()).toEqual(["buOturum", "cihaz", "id", "istemci", "olusmaAt", "sonKullanimAt"]);
      const kapat = () => app.inject({ method: "POST", url: "/oturum/oturumlar/digerlerini-kapat", headers: a });
      expect((await kapat()).json()).toEqual({ kapatilan: 1 });
      expect((await kapat()).json()).toEqual({ kapatilan: 0 });
      expect((await app.inject({ method: "GET", url: "/oturum/ben", headers: b })).statusCode).toBe(401);
      expect(await liste(a)).toHaveLength(1);
      expect(await liste(c)).toHaveLength(1);
      expect(await sql`SELECT 1 FROM sistem.denetim_kaydi WHERE aktor_id = ${k.id} AND eylem = 'oturum.digerleri_kapatildi'`).toHaveLength(1);
    });

    it("gerçek oturum yetki kancasından geçer: izin DB'den (finans evet, destek rota izni var, planlama yok)", async () => {
      const finans = await webOturumu(app, gonderici, (await kullanici("finans")).eposta);
      const planlama = await webOturumu(app, gonderici, (await kullanici("planlama")).eposta);
      expect((await app.inject({ method: "GET", url: "/finans-oku", headers: finans })).statusCode).toBe(200);
      const yasak = await app.inject({ method: "GET", url: "/finans-oku", headers: planlama });
      expect(yasak.statusCode).toBe(403);
      expect(yasak.json()).toEqual({ kod: "YETKISIZ", parametreler: {} });
    });

    it("çok rollü hesap: türler ve izinler birleşir; süresi dolan rol sayılmaz", async () => {
      const k = await kullanici("ogretmen");
      await sql`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES (${k.id}, 'veli')`;
      await sql`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod, bitis_at) VALUES (${k.id}, 'finans', now() - interval '1 day')`;
      const u = (await tamGiris(app, gonderici, k.eposta)).json().kullanici;
      expect(u.hesapTuru).toBe("ogretmen");
      expect(u.roller).toEqual(["ogretmen", "veli"]);
      expect(u.izinler).toContain("yoklama.kendi.gir");
      expect(u.izinler).toContain("cocuk.goruntule");
      expect(u.izinler).not.toContain("finans.goruntule");
    });

    it("pasifleştirme ve son rol kaldırma oturumu kalıcı iptal eder; geri dönüşte dirilmez; kısmi rol kaldırma oturumu korur", async () => {
      const ben = (h: Record<string, string>) => app.inject({ method: "GET", url: "/oturum/ben", headers: h });
      const p = await kullanici("destek");
      const hp = await webOturumu(app, gonderici, p.eposta);
      await sql`UPDATE kimlik.kullanici SET durum = 'pasif' WHERE id = ${p.id}`;
      await sql`UPDATE kimlik.kullanici SET durum = 'aktif' WHERE id = ${p.id}`;
      expect((await ben(hp)).statusCode).toBe(401);
      const [o] = await sql<{ iptal_at: Date | null }[]>`SELECT iptal_at FROM kimlik.oturum WHERE kullanici_id = ${p.id}`;
      expect(o!.iptal_at).toBeInstanceOf(Date);

      const r = await kullanici("destek");
      await sql`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES (${r.id}, 'veli')`;
      const hr = await webOturumu(app, gonderici, r.eposta);
      await sql`UPDATE kimlik.kullanici_rol SET bitis_at = now() WHERE kullanici_id = ${r.id} AND rol_kod = 'destek'`;
      expect((await ben(hr)).statusCode).toBe(200);
      await sql`UPDATE kimlik.kullanici_rol SET bitis_at = now() WHERE kullanici_id = ${r.id} AND rol_kod = 'veli'`;
      expect((await ben(hr)).statusCode).toBe(401);
      await sql`UPDATE kimlik.kullanici_rol SET bitis_at = NULL WHERE kullanici_id = ${r.id}`;
      expect((await ben(hr)).statusCode).toBe(401);
      // Yeni giriş çalışır.
      expect((await tamGiris(app, gonderici, r.eposta)).statusCode).toBe(200);
    });

    it("rolü kendiliğinden süresi dolan hesap: rol geri verilince eski oturum dirilmez", async () => {
      const k = await kullanici("destek");
      const h = await webOturumu(app, gonderici, k.eposta);
      // Süre dolması olaysızdır: bitiş az sonraya yazılır (o an rol hâlâ geçerli, tetikleyici iptal etmez), sonra kendiliğinden dolar.
      await sql`UPDATE kimlik.kullanici_rol SET bitis_at = now() + interval '200 milliseconds' WHERE kullanici_id = ${k.id}`;
      await new Promise((c) => setTimeout(c, 300));
      expect((await app.inject({ method: "GET", url: "/oturum/ben", headers: h })).statusCode).toBe(401);
      await sql`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES (${k.id}, 'veli')`;
      expect((await app.inject({ method: "GET", url: "/oturum/ben", headers: h })).statusCode).toBe(401);
    });

    it("hesap pasife alınınca canlı oturum düşer", async () => {
      const k = await kullanici("destek");
      const h = await webOturumu(app, gonderici, k.eposta);
      expect((await app.inject({ method: "GET", url: "/oturum/ben", headers: h })).statusCode).toBe(200);
      await sql`UPDATE kimlik.kullanici SET durum = 'pasif' WHERE id = ${k.id}`;
      expect((await app.inject({ method: "GET", url: "/oturum/ben", headers: h })).json().kod).toBe("OTURUM_YOK");
    });
  });

  describe("giriş kodu geçici kapalı (GIRIS_KODU_KAPALI)", () => {
    it("doğru parola kod göndermeden oturum açar; kod yanıta çıkmaz; denetimde iz kalır", async () => {
      const { app: a, gonderici: g } = await uygulama({ ...TEST_AYARI, kodAdimiKapali: true });
      const k = await kullanici("finans");
      const r = await girisYap(a, k.eposta);
      expect(r.statusCode).toBe(200);
      const govde = r.json();
      expect(govde.durum).toBe("tamam");
      expect(govde.kullanici.id).toBe(k.id);
      expect(govde.girisBileti).toBeUndefined();
      expect(JSON.stringify(govde)).not.toMatch(/"kod"/);
      expect(g.gonderilenler).toHaveLength(0);
      const cookie = cerezBasligi(r.headers["set-cookie"]);
      const ben = await a.inject({ method: "GET", url: "/oturum/ben", headers: { cookie, "x-istemci": "web" } });
      expect(ben.statusCode).toBe(200);
      const [d] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM sistem.denetim_kaydi WHERE aktor_id = ${k.id} AND eylem = 'oturum.kod_atlandi'`;
      expect(d!.n).toBe(1);
      await a.close();
    });
    it("yanlış parola yine 401; varsayılan (bayraksız) akış kod ister", async () => {
      const { app: a } = await uygulama({ ...TEST_AYARI, kodAdimiKapali: true });
      const k = await kullanici("finans");
      expect((await girisYap(a, k.eposta, "Yanlis-parola-9")).statusCode).toBe(401);
      await a.close();
      const k2 = await kullanici("finans");
      const r = await girisYap(app, k2.eposta);
      expect(r.json().durum).toBe("kod_gerekli");
      expect(r.headers["set-cookie"]).toBeUndefined();
    });
  });

  describe("kullanıcı numaralandırma yok", () => {
    it("bilinmeyen e-posta, yanlış parola, pasif, parolasız, rolsüz ve telefonsuz hesap aynı 401 gövdesi; kod gönderilmez", async () => {
      const dogru = await kullanici();
      const pasif = await kullanici("finans", { durum: "pasif" });
      const parolasiz = await kullanici("finans", { parolaOzet: null });
      const rolsuz = await kullanici("");
      const telefonsuz = await kullanici("finans", { telefon: null });
      const bosTelefon = await kullanici("finans", { telefon: "  " });
      const once = gonderici.gonderilenler.length;
      const yanitlar = [
        await girisYap(app, `yok.${randomUUID()}@ornek.test`),
        await girisYap(app, dogru.eposta, "yanlis-parola"),
        await girisYap(app, pasif.eposta),
        await girisYap(app, parolasiz.eposta),
        await girisYap(app, rolsuz.eposta),
        await girisYap(app, telefonsuz.eposta),
        await girisYap(app, bosTelefon.eposta),
      ];
      for (const r of yanitlar) {
        expect(r.statusCode).toBe(401);
        expect(r.body).toBe(JSON.stringify({ kod: "GIRIS_BASARISIZ", parametreler: {} }));
      }
      expect(new Set(yanitlar.map((r) => r.body)).size).toBe(1);
      expect(gonderici.gonderilenler.length).toBe(once);
    });

    it("biçimsiz e-posta ve NUL 400 DOGRULAMA_HATASI: sayaç artmaz, hesap bilgisi vermez", async () => {
      for (const eposta of ["@bicimsiz", "bicimsiz", "a@b", "a b@ornek.test", "a@@ornek.test", "a\u0000@ornek.test"]) {
        const r = await girisYap(app, eposta);
        expect(r.statusCode, eposta).toBe(400);
        expect(r.json().kod, eposta).toBe("DOGRULAMA_HATASI");
      }
      // Kenar boşluğu ve Türkçe harf hâlâ giriş denemesidir.
      expect((await girisYap(app, `  yok.${randomUUID()}ş@ornek.test `)).statusCode).toBe(401);
    });

    it("bilinmeyen e-postada da sahte özet doğrulanır (süre aynı mertebede)", async () => {
      const k = await kullanici("finans", { parolaOzet: await parolaOzetle(PAROLA) }); // varsayılan maliyet
      await girisYap(app, `isinma.${randomUUID()}@ornek.test`);
      const olc = async (fn: () => Promise<unknown>) => {
        const sureler: number[] = [];
        for (let i = 0; i < 5; i++) {
          const b = performance.now();
          await fn();
          sureler.push(performance.now() - b);
        }
        return sureler.sort((x, y) => x - y)[2]!;
      };
      const bilinen = await olc(() => girisYap(app, k.eposta, "yanlis-parola"));
      const bilinmeyen = await olc(() => girisYap(app, `yok.${randomUUID()}@ornek.test`, "yanlis-parola"));
      // scrypt atlansaydı bilinmeyen e-posta birkaç ms sürerdi; oran 0.5'in çok altına düşerdi.
      expect(bilinmeyen / bilinen).toBeGreaterThan(0.5);
      expect(bilinmeyen / bilinen).toBeLessThan(2);
    }, 60_000);
  });

  describe("kod denemesi", () => {
    it("5 yanlış denemeden sonra doğru kod da reddedilir", async () => {
      const k = await kullanici();
      const bilet = (await girisYap(app, k.eposta)).json().girisBileti;
      const dogru = gonderici.son;
      const yanlis = dogru === "000000" ? "000001" : "000000";
      for (let i = 0; i < 5; i++) {
        const r = await kodGir(app, bilet, yanlis);
        expect(r.statusCode).toBe(401);
        expect(r.body).toBe(JSON.stringify({ kod: "KOD_GECERSIZ", parametreler: {} }));
      }
      expect((await kodGir(app, bilet, dogru)).json().kod).toBe("KOD_GECERSIZ");
    });

    it("5. denemede doğru kod hâlâ geçer", async () => {
      const k = await kullanici();
      const bilet = (await girisYap(app, k.eposta)).json().girisBileti;
      const dogru = gonderici.son;
      const yanlis = dogru === "000000" ? "000001" : "000000";
      for (let i = 0; i < 4; i++) await kodGir(app, bilet, yanlis);
      expect((await kodGir(app, bilet, dogru)).statusCode).toBe(200);
    });

    it("paralel doğru kodu kaybeden isteğin denetimi yazılır", async () => {
      const k = await kullanici();
      const bilet = (await girisYap(app, k.eposta)).json().girisBileti;
      const kod = gonderici.son;
      const [once] = await sql<{ id: string }[]>`SELECT coalesce(max(id), 0)::text AS id FROM sistem.denetim_kaydi`;
      const sonuc = await Promise.all(Array.from({ length: 4 }, () => kodGir(app, bilet, kod)));
      const kaybeden = sonuc.filter((r) => r.statusCode === 401).length;
      expect(kaybeden).toBe(3);
      // Kaybeden ya tüketme adımında yarışı kaybeder ya da kod tüketildikten sonra gelir (kod bulunamaz, aktör bilinmez). İkisi de iz bırakır.
      const [n] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM sistem.denetim_kaydi
        WHERE id > ${once!.id}::bigint AND eylem = 'oturum.kod_hatasi'
          AND ((aktor_id = ${k.id} AND sonra->>'neden' = 'kod_yarisi') OR (aktor_id IS NULL AND sonra->'deneme' = 'null'::jsonb))`;
      expect(n!.n).toBe(kaybeden);
    });

    it("kayan kod hatası sınırı: limit dolunca doğru kod da geçmez, doğru parola 429, denetim yazılır; pencere kayınca açılır", async () => {
      const { app: a, gonderici: g } = await uygulama({ ...TEST_AYARI, kodHataSiniri: { limit: 7, pencereSn: 3600 } });
      const k = await kullanici();
      const yanlisDene = async (n: number) => {
        const bilet = (await girisYap(a, k.eposta)).json().girisBileti;
        const yanlis = g.son === "000000" ? "000001" : "000000";
        for (let i = 0; i < n; i++) expect((await kodGir(a, bilet, yanlis)).statusCode).toBe(401);
        return { bilet, dogru: g.son };
      };
      await yanlisDene(5);
      const ikinci = await yanlisDene(2); // toplam 7: sınır doldu
      // Açık biletin doğru kodu bile değerlendirilmez.
      expect((await kodGir(a, ikinci.bilet, ikinci.dogru)).statusCode).toBe(401);
      const kilitli = await girisYap(a, k.eposta);
      expect(kilitli.statusCode).toBe(429);
      expect(kilitli.json().kod).toBe("COK_FAZLA_DENEME");
      expect(kilitli.json().parametreler.retryAfter).toBeGreaterThan(0);
      expect(kilitli.json().parametreler.retryAfter).toBeLessThanOrEqual(3600);
      // Parolayı bilmeyen kilidi görmez.
      expect((await girisYap(a, k.eposta, "yanlis")).statusCode).toBe(401);
      const eylem = async (e: string) => (await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM sistem.denetim_kaydi WHERE aktor_id = ${k.id} AND eylem = ${e}`)[0]!.n;
      expect(await eylem("oturum.kod_kilitlendi")).toBeGreaterThan(0);
      expect(await eylem("oturum.sinir_asildi")).toBeGreaterThan(0);
      // En eski kod pencereden çıkınca kalan hata limitin altına iner.
      await sahip`UPDATE kimlik.dogrulama_kodu SET olusma_at = olusma_at - interval '2 hours'
                  WHERE id = (SELECT id FROM kimlik.dogrulama_kodu WHERE kullanici_id = ${k.id} ORDER BY olusma_at LIMIT 1)`;
      expect((await girisYap(a, k.eposta)).statusCode).toBe(200);
    });

    it("başarılı girişler kod hatası saymaz", async () => {
      const { app: a, gonderici: g } = await uygulama({ ...TEST_AYARI, kodHataSiniri: { limit: 2, pencereSn: 3600 } });
      const k = await kullanici();
      for (let i = 0; i < 4; i++) await tamGiris(a, g, k.eposta);
    });

    it("20 paralel yanlış deneme sayacı 5'i geçiremez", async () => {
      const k = await kullanici();
      const bilet = (await girisYap(app, k.eposta)).json().girisBileti as string;
      const yanlis = gonderici.son === "000000" ? "000001" : "000000";
      await Promise.all(Array.from({ length: 20 }, () => kodGir(app, bilet, yanlis)));
      const [r] = await sql<{ d: number }[]>`SELECT deneme_sayisi AS d FROM kimlik.dogrulama_kodu WHERE bilet_ozet = ${sha256(bilet)}`;
      expect(r!.d).toBe(5);
    });

    it("kod tek kullanımlık; paralel aynı doğru kodla tek oturum açılır", async () => {
      const k = await kullanici();
      const bilet = (await girisYap(app, k.eposta)).json().girisBileti;
      const kod = gonderici.son;
      const sonuc = await Promise.all(Array.from({ length: 4 }, () => kodGir(app, bilet, kod)));
      expect(sonuc.filter((r) => r.statusCode === 200)).toHaveLength(1);
      expect((await kodGir(app, bilet, kod)).json().kod).toBe("KOD_GECERSIZ");
      const [n] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM kimlik.oturum WHERE kullanici_id = ${k.id}`;
      expect(n!.n).toBe(1);
    });

    it("yeni giriş önceki kodu geçersizler; başka biletle kod geçmez; bilinmeyen bilet aynı 401", async () => {
      const k = await kullanici();
      const b1 = (await girisYap(app, k.eposta)).json().girisBileti;
      const k1 = gonderici.son;
      const b2 = (await girisYap(app, k.eposta)).json().girisBileti;
      const k2 = gonderici.son;
      expect((await kodGir(app, b1, k1)).json().kod).toBe("KOD_GECERSIZ");
      expect((await kodGir(app, "bilinmeyen-bilet", k2)).json().kod).toBe("KOD_GECERSIZ");
      expect((await kodGir(app, b2, k2)).statusCode).toBe(200);
    });

    it("eksik alan 400 DOGRULAMA_HATASI", async () => {
      const r = await app.inject({ method: "POST", url: "/oturum/kod", payload: { girisBileti: "x" } });
      expect(r.statusCode).toBe(400);
      expect(r.json().kod).toBe("DOGRULAMA_HATASI");
    });
  });

  describe("süre", () => {
    it("süresi geçmiş kod reddedilir", async () => {
      const k = await kullanici();
      const bilet = (await girisYap(app, k.eposta)).json().girisBileti as string;
      await sahip`UPDATE kimlik.dogrulama_kodu SET bitis_at = now() - interval '1 second' WHERE bilet_ozet = ${sha256(bilet)}`;
      expect((await kodGir(app, bilet, gonderici.son)).json().kod).toBe("KOD_GECERSIZ");
    });

    it("kod 5 dakika, web oturumu 14 gün, mobil 30 gün geçerli", async () => {
      const k = await kullanici("ogrenci");
      const bilet = (await girisYap(app, k.eposta)).json().girisBileti as string;
      const [kk] = await sql<{ dk: number }[]>`SELECT round(extract(epoch FROM bitis_at - olusma_at) / 60)::int AS dk FROM kimlik.dogrulama_kodu WHERE bilet_ozet = ${sha256(bilet)}`;
      expect(kk!.dk).toBe(5);
      await kodGir(app, bilet, gonderici.son);
      await tamGiris(app, gonderici, k.eposta, { "x-istemci": "mobil" });
      const r = await sql<{ istemci: string; g: number }[]>`SELECT istemci, round(extract(epoch FROM bitis_at - olusma_at) / 86400)::int AS g FROM kimlik.oturum WHERE kullanici_id = ${k.id} ORDER BY olusma_at`;
      expect(r.map((x) => [x.istemci, x.g])).toEqual([["web", 14], ["mobil", 30]]);
    });

    it("süresi geçmiş oturum 401 OTURUM_YOK", async () => {
      const k = await kullanici();
      const h = await webOturumu(app, gonderici, k.eposta);
      expect((await app.inject({ method: "GET", url: "/oturum/ben", headers: h })).statusCode).toBe(200);
      await sahip`UPDATE kimlik.oturum SET bitis_at = now() - interval '1 second' WHERE belirtec_ozet = ${ozetiOku(h.cookie)}`;
      const r = await app.inject({ method: "GET", url: "/oturum/ben", headers: h });
      expect(r.statusCode).toBe(401);
      expect(r.json()).toEqual({ kod: "OTURUM_YOK", parametreler: {} });
    });

    it("son kullanım en çok dakikada bir güncellenir", async () => {
      const k = await kullanici();
      const h = await webOturumu(app, gonderici, k.eposta);
      const oz = ozetiOku(h.cookie);
      await sahip`UPDATE kimlik.oturum SET son_kullanim_at = now() - interval '5 minutes' WHERE belirtec_ozet = ${oz}`;
      await app.inject({ method: "GET", url: "/oturum/ben", headers: h });
      const [r] = await sql<{ yeni: boolean }[]>`SELECT son_kullanim_at > now() - interval '1 minute' AS yeni FROM kimlik.oturum WHERE belirtec_ozet = ${oz}`;
      expect(r!.yeni).toBe(true);
    });
  });

  describe("çıkış", () => {
    it("204, çerez silinir, oturum iptal, sonraki erişim 401", async () => {
      const k = await kullanici();
      const h = await webOturumu(app, gonderici, k.eposta);
      const c = await app.inject({ method: "POST", url: "/oturum/cikis", headers: h });
      expect(c.statusCode).toBe(204);
      expect(c.body).toBe("");
      expect(String(c.headers["set-cookie"])).toContain("Max-Age=0");
      expect((await app.inject({ method: "GET", url: "/oturum/ben", headers: h })).json().kod).toBe("OTURUM_YOK");
      const [r] = await sql<{ iptal_at: Date | null }[]>`SELECT iptal_at FROM kimlik.oturum WHERE belirtec_ozet = ${ozetiOku(h.cookie)}`;
      expect(r!.iptal_at).toBeInstanceOf(Date);
    });
    it("oturum yoksa 401", async () => {
      expect((await app.inject({ method: "POST", url: "/oturum/cikis" })).json().kod).toBe("OTURUM_YOK");
    });
    it("denetim yazılamazsa çıkış geri alınır: oturum açık kalır, 500", async () => {
      const { app: a, gonderici: g } = await uygulama(TEST_AYARI, false, { depolar: denetimiBozan("oturum.cikis") });
      const k = await kullanici();
      const h = await webOturumu(a, g, k.eposta);
      expect((await a.inject({ method: "POST", url: "/oturum/cikis", headers: h })).statusCode).toBe(500);
      expect((await a.inject({ method: "GET", url: "/oturum/ben", headers: h })).statusCode).toBe(200);
    });
    it("çıkış yalnız o oturumu kapatır", async () => {
      const k = await kullanici();
      const a = await webOturumu(app, gonderici, k.eposta);
      const b = await webOturumu(app, gonderici, k.eposta);
      await app.inject({ method: "POST", url: "/oturum/cikis", headers: a });
      expect((await app.inject({ method: "GET", url: "/oturum/ben", headers: b })).statusCode).toBe(200);
    });
  });

  describe("yalnız özet saklanır", () => {
    it("düz belirteç, bilet, kod ve parola hiçbir tabloda/denetimde yok", async () => {
      const k = await kullanici();
      const gBilet = (await girisYap(app, k.eposta)).json().girisBileti as string;
      const kod = gonderici.son;
      const web = await kodGir(app, gBilet, kod);
      const belirtec = cerezBasligi(web.headers["set-cookie"]).split("=")[1]!;
      const mobil = (await tamGiris(app, gonderici, k.eposta, { "x-istemci": "mobil" })).json().belirtec as string;
      await app.inject({ method: "POST", url: "/oturum/yeniden-dogrula", payload: { parola: PAROLA }, headers: { authorization: `Bearer ${mobil}` } });
      await app.inject({ method: "POST", url: "/oturum/yeniden-dogrula", payload: { parola: "Yanlis-parola-2" }, headers: { authorization: `Bearer ${mobil}` } });

      const oturumlar = await sql`SELECT * FROM kimlik.oturum WHERE kullanici_id = ${k.id}`;
      expect(oturumlar).toHaveLength(2);
      const kodlar = await sql`SELECT * FROM kimlik.dogrulama_kodu WHERE kullanici_id = ${k.id}`;
      const denetim = await sql`SELECT * FROM sistem.denetim_kaydi WHERE aktor_id = ${k.id}`;
      const [kul] = await sql`SELECT * FROM kimlik.kullanici WHERE id = ${k.id}`;
      expect(denetim.length).toBeGreaterThan(3);
      const dokum = JSON.stringify([oturumlar, kodlar, denetim, kul]);
      for (const gizli of [belirtec, mobil, gBilet, PAROLA, "Yanlis-parola-2"]) expect(dokum).not.toContain(gizli);
      expect(JSON.stringify(denetim)).not.toContain(`"${kod}"`);
      for (const k1 of kodlar) expect(k1.kod_ozet).toMatch(/^[0-9a-f]{64}$/);
      expect(oturumlar.map((o) => o.belirtec_ozet)).toContain(sha256(belirtec));
      expect(kodlar.map((k1) => k1.bilet_ozet)).toContain(sha256(gBilet));
      expect(kodlar.map((k1) => k1.kod_ozet)).not.toContain(sha256(kod));
    });

    it("sınır tablosu e-posta ve IP'yi düz tutmaz", async () => {
      const eposta = `sinir.${randomUUID()}@ornek.test`;
      await girisYap(app, eposta, PAROLA, "203.0.113.77");
      const satir = await sql`SELECT anahtar_ozet FROM kimlik.giris_siniri WHERE anahtar_ozet = ANY(${[sha256(eposta), sha256("203.0.113.77")]})`;
      expect(satir).toHaveLength(2);
    });
  });

  describe("denetim", () => {
    const eylemler = async (id: string) =>
      (await sql<{ eylem: string }[]>`SELECT eylem FROM sistem.denetim_kaydi WHERE aktor_id = ${id} ORDER BY id`).map((r) => r.eylem);

    it("giriş başarılı/başarısız, kod hatası, çıkış, yeniden doğrulama yazılır", async () => {
      const k = await kullanici();
      await girisYap(app, k.eposta, "yanlis-parola");
      const bilet = (await girisYap(app, k.eposta)).json().girisBileti;
      const kod = gonderici.son;
      await kodGir(app, bilet, kod === "000000" ? "000001" : "000000");
      const r = await kodGir(app, bilet, kod);
      const h = { cookie: cerezBasligi(r.headers["set-cookie"]), "x-istemci": "web" };
      await app.inject({ method: "POST", url: "/oturum/yeniden-dogrula", payload: { parola: "yanlis-parola" }, headers: h });
      await app.inject({ method: "POST", url: "/oturum/yeniden-dogrula", payload: { parola: PAROLA }, headers: h });
      await app.inject({ method: "POST", url: "/oturum/cikis", headers: h });
      expect(await eylemler(k.id)).toEqual([
        "oturum.giris_basarisiz", "oturum.kod_gonderildi", "oturum.kod_hatasi", "oturum.giris_basarili",
        "oturum.yeniden_dogrulama_basarisiz", "oturum.yeniden_dogrulama_basarili", "oturum.cikis",
      ]);
    });

    it("bilinmeyen e-posta denetime düz yazılmaz, neden iç kayıtta kalır", async () => {
      const eposta = `gizli.${randomUUID()}@ornek.test`;
      await girisYap(app, eposta);
      const [r] = await sql<{ sonra: { neden: string; epostaOzet: string } }[]>`
        SELECT sonra FROM sistem.denetim_kaydi WHERE eylem = 'oturum.giris_basarisiz' AND sonra->>'epostaOzet' = ${sha256(eposta)}`;
      expect(r!.sonra.neden).toBe("bilinmeyen_eposta");
    });
  });

  describe("CSRF", () => {
    it("çerezli çıkış X-Istemci olmadan 403, oturum açık kalır; başlıkla 204", async () => {
      const k = await kullanici();
      const h = await webOturumu(app, gonderici, k.eposta);
      const yok = await app.inject({ method: "POST", url: "/oturum/cikis", headers: { cookie: h.cookie } });
      expect(yok.statusCode).toBe(403);
      expect(yok.json().kod).toBe("ISTEMCI_BASLIGI_GEREKLI");
      expect((await app.inject({ method: "GET", url: "/oturum/ben", headers: { cookie: h.cookie } })).statusCode).toBe(200);
      expect((await app.inject({ method: "POST", url: "/oturum/cikis", headers: h })).statusCode).toBe(204);
    });
  });

  describe("yeniden doğrulama", () => {
    const hassas = (a: FastifyInstance, headers: Record<string, string>) => a.inject({ method: "POST", url: "/hassas", headers });
    const dogrula = (a: FastifyInstance, parola: string, headers: Record<string, string>) =>
      a.inject({ method: "POST", url: "/oturum/yeniden-dogrula", payload: { parola }, headers });

    it("önce 403; yanlış parola 401 GIRIS_BASARISIZ; doğru parola 204; süre geçince yine 403", async () => {
      const k = await kullanici();
      const h = await webOturumu(app, gonderici, k.eposta);
      const once = await hassas(app, h);
      expect(once.statusCode).toBe(403);
      expect(once.json()).toEqual({ kod: "YENIDEN_DOGRULAMA_GEREKLI", parametreler: {} });

      const yanlis = await dogrula(app, "yanlis-parola", h);
      expect(yanlis.statusCode).toBe(401);
      expect(yanlis.body).toBe(JSON.stringify({ kod: "GIRIS_BASARISIZ", parametreler: {} }));
      expect((await hassas(app, h)).statusCode).toBe(403);

      expect((await dogrula(app, PAROLA, h)).statusCode).toBe(204);
      expect((await hassas(app, h)).statusCode).toBe(200);

      const oz = ozetiOku(h.cookie);
      await sahip`UPDATE kimlik.oturum SET yeniden_dogrulama_at = now() - interval '4 minutes 50 seconds' WHERE belirtec_ozet = ${oz}`;
      expect((await hassas(app, h)).statusCode).toBe(200);
      await sahip`UPDATE kimlik.oturum SET yeniden_dogrulama_at = now() - interval '5 minutes 1 second' WHERE belirtec_ozet = ${oz}`;
      expect((await hassas(app, h)).json().kod).toBe("YENIDEN_DOGRULAMA_GEREKLI");
    });

    it("yalnız o oturum için geçerli; izin denetimi yine önce gelir", async () => {
      const k = await kullanici();
      const a = await webOturumu(app, gonderici, k.eposta);
      const b = await webOturumu(app, gonderici, k.eposta);
      await dogrula(app, PAROLA, a);
      expect((await hassas(app, a)).statusCode).toBe(200);
      expect((await hassas(app, b)).statusCode).toBe(403);
      const planlama = await webOturumu(app, gonderici, (await kullanici("planlama")).eposta);
      await dogrula(app, PAROLA, planlama);
      expect((await hassas(app, planlama)).json().kod).toBe("YETKISIZ");
    });

    it("denetim yazılamazsa hak açılmaz", async () => {
      const { app: a, gonderici: g } = await uygulama(TEST_AYARI, false, { depolar: denetimiBozan("oturum.yeniden_dogrulama_basarili") });
      const k = await kullanici();
      const h = await webOturumu(a, g, k.eposta);
      expect((await dogrula(a, PAROLA, h)).statusCode).toBe(500);
      expect((await hassas(a, h)).json().kod).toBe("YENIDEN_DOGRULAMA_GEREKLI");
    });

    it("oturumsuz 401 OTURUM_YOK", async () => {
      const r = await app.inject({ method: "POST", url: "/oturum/yeniden-dogrula", payload: { parola: PAROLA } });
      expect(r.json().kod).toBe("OTURUM_YOK");
    });
  });

  describe("429 COK_FAZLA_DENEME", () => {
    const sinirli = (ek: Partial<OturumAyarlari["sinirlar"]>) =>
      uygulama({ sinirlar: { ...TEST_AYARI.sinirlar!, ...ek } });

    it("hesap+IP: bir IP'nin denemeleri başka IP'deki doğru girişi engellemez, tam hesap sayacını da doldurmaz", async () => {
      const { app: a } = await sinirli({ giris_hesap_ip: { limit: 3, pencereSn: 600 }, giris_hesap: { limit: 6, pencereSn: 600 } });
      const k = await kullanici();
      const saldirgan = "198.51.100.61";
      for (let i = 0; i < 3; i++) expect((await girisYap(a, k.eposta, "yanlis", saldirgan)).statusCode).toBe(401);
      for (let i = 0; i < 5; i++) expect((await girisYap(a, k.eposta, PAROLA, saldirgan)).statusCode).toBe(429);
      expect((await girisYap(a, k.eposta, PAROLA, "198.51.100.62")).statusCode).toBe(200);
      const [s] = await sql<{ sayac: number }[]>`SELECT sayac FROM kimlik.giris_siniri WHERE kapsam = 'giris_hesap' AND anahtar_ozet = ${sha256(k.eposta)}`;
      expect(s!.sayac).toBe(4);
      const [d] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM sistem.denetim_kaydi WHERE eylem = 'oturum.sinir_asildi' AND sonra->>'kapsam' = 'giris_hesap_ip' AND sonra->>'epostaOzet' = ${sha256(k.eposta)}`;
      expect(d!.n).toBe(1);
    });

    it("tam hesap eşiği çok IP'den de hesabı kilitler (kalan risk bilinçli)", async () => {
      const { app: a } = await sinirli({ giris_hesap_ip: { limit: 1, pencereSn: 600 }, giris_hesap: { limit: 3, pencereSn: 600 } });
      const k = await kullanici();
      for (let i = 1; i <= 3; i++) expect((await girisYap(a, k.eposta, "yanlis", `198.51.100.7${i}`)).statusCode).toBe(401);
      expect((await girisYap(a, k.eposta, PAROLA, "198.51.100.79")).statusCode).toBe(429);
    });

    it("hesap bazlı: farklı IP'den de durur; bilinen ve bilinmeyen e-postada aynı; retry-after başlığı ve parametresi", async () => {
      const { app: a } = await sinirli({ giris_hesap: { limit: 3, pencereSn: 600 } });
      const k = await kullanici();
      for (const eposta of [k.eposta, `yok.${randomUUID()}@ornek.test`]) {
        for (let i = 0; i < 3; i++) {
          expect((await girisYap(a, eposta, "yanlis", `198.51.100.${i + 1}`)).statusCode).toBe(401);
        }
        const r = await girisYap(a, eposta, "yanlis", "198.51.100.200");
        expect(r.statusCode).toBe(429);
        expect(r.json().kod).toBe("COK_FAZLA_DENEME");
        expect(Object.keys(r.json().parametreler)).toEqual(["retryAfter"]);
        const sn = r.json().parametreler.retryAfter;
        expect(sn).toBeGreaterThan(0);
        expect(sn).toBeLessThanOrEqual(600);
        expect(Number(r.headers["retry-after"])).toBe(sn);
      }
      // Doğru parola da sınırda reddedilir
      expect((await girisYap(a, k.eposta)).statusCode).toBe(429);
    });

    it("IP bazlı: aynı IP'den farklı hesaplara deneme durur, başka IP etkilenmez", async () => {
      const { app: a } = await sinirli({ giris_ip: { limit: 2, pencereSn: 600 } });
      const ip = `198.18.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
      const yeni = () => `yok.${randomUUID()}@ornek.test`;
      expect((await girisYap(a, yeni(), "x", ip)).statusCode).toBe(401);
      expect((await girisYap(a, yeni(), "x", ip)).statusCode).toBe(401);
      expect((await girisYap(a, yeni(), "x", ip)).statusCode).toBe(429);
      expect((await girisYap(a, yeni(), "x", `192.0.2.${Math.floor(Math.random() * 250)}`)).statusCode).toBe(401);
    });

    it("pencere dolunca sayaç sıfırlanır", async () => {
      const { app: a } = await sinirli({ giris_hesap: { limit: 1, pencereSn: 600 } });
      const eposta = `yok.${randomUUID()}@ornek.test`;
      await girisYap(a, eposta);
      expect((await girisYap(a, eposta)).statusCode).toBe(429);
      await sahip`UPDATE kimlik.giris_siniri SET pencere_bitis = now() - interval '1 second' WHERE kapsam = 'giris_hesap' AND anahtar_ozet = ${sha256(eposta)}`;
      expect((await girisYap(a, eposta)).statusCode).toBe(401);
    });

    it("tam giriş hesap sayacını sıfırlar; yalnız parola doğrusu sıfırlamaz", async () => {
      const { app: a, gonderici: g } = await sinirli({ giris_hesap: { limit: 3, pencereSn: 600 } });
      const k = await kullanici();
      await girisYap(a, k.eposta, "yanlis");
      const bilet = (await girisYap(a, k.eposta)).json().girisBileti;
      const [ara] = await sql<{ sayac: number }[]>`SELECT sayac FROM kimlik.giris_siniri WHERE kapsam = 'giris_hesap' AND anahtar_ozet = ${sha256(k.eposta)}`;
      expect(ara!.sayac).toBe(2);
      expect((await kodGir(a, bilet, g.son)).statusCode).toBe(200);
      const [son] = await sql<{ sayac: number }[]>`SELECT sayac FROM kimlik.giris_siniri WHERE kapsam = 'giris_hesap' AND anahtar_ozet = ${sha256(k.eposta)}`;
      expect(son!.sayac).toBe(0);
    });

    it("paralel denemeler sınırı aşamaz (veritabanı destekli sayaç), uygulama örnekleri arası paylaşılır", async () => {
      const a1 = await sinirli({ giris_hesap: { limit: 5, pencereSn: 600 } });
      const a2 = await sinirli({ giris_hesap: { limit: 5, pencereSn: 600 } });
      const eposta = `yok.${randomUUID()}@ornek.test`;
      const sonuc = await Promise.all(Array.from({ length: 12 }, (_, i) => girisYap(i % 2 ? a1.app : a2.app, eposta)));
      expect(sonuc.filter((r) => r.statusCode === 401)).toHaveLength(5);
      expect(sonuc.filter((r) => r.statusCode === 429)).toHaveLength(7);
    });

    it("kod ucu IP bazlı sınırlı", async () => {
      const { app: a } = await sinirli({ kod_ip: { limit: 1, pencereSn: 600 } });
      const ip = `203.0.113.${Math.floor(Math.random() * 250)}`;
      await kodGir(a, `b-${randomUUID()}`, "000000", {}, ip);
      const r = await kodGir(a, `b-${randomUUID()}`, "000000", {}, ip);
      await sql`UPDATE kimlik.giris_siniri SET sayac = 0 WHERE kapsam = 'kod_ip' AND anahtar_ozet = ${sha256(ip)}`;
      expect(r.statusCode).toBe(429);
    });

    it("başarılı kod denemesi kod_ip bütçesini tüketmez; başarısız tüketir", async () => {
      const { app: a, gonderici: g } = await sinirli({ kod_ip: { limit: 2, pencereSn: 600 } });
      const k = await kullanici();
      const ip = `203.0.113.${Math.floor(Math.random() * 250)}`;
      try {
        for (let i = 0; i < 4; i++) {
          const bilet = (await girisYap(a, k.eposta)).json().girisBileti;
          expect((await kodGir(a, bilet, g.son, {}, ip)).statusCode).toBe(200);
        }
        await kodGir(a, `b-${randomUUID()}`, "000000", {}, ip);
        await kodGir(a, `b-${randomUUID()}`, "000000", {}, ip);
        expect((await kodGir(a, `b-${randomUUID()}`, "000000", {}, ip)).statusCode).toBe(429);
      } finally {
        await sql`UPDATE kimlik.giris_siniri SET sayac = 0 WHERE kapsam = 'kod_ip' AND anahtar_ozet = ${sha256(ip)}`;
      }
    });

    it("yeniden doğrulama hesap bazlı sınırlı", async () => {
      const { app: a, gonderici: g } = await sinirli({ yeniden_hesap: { limit: 2, pencereSn: 600 } });
      const k = await kullanici();
      const h = await webOturumu(a, g, k.eposta);
      const dene = () => a.inject({ method: "POST", url: "/oturum/yeniden-dogrula", payload: { parola: "yanlis" }, headers: h });
      expect((await dene()).statusCode).toBe(401);
      expect((await dene()).statusCode).toBe(401);
      expect((await dene()).statusCode).toBe(429);
      const [d] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM sistem.denetim_kaydi WHERE eylem = 'oturum.sinir_asildi' AND aktor_id = ${k.id} AND sonra->>'kapsam' = 'yeniden_hesap'`;
      expect(d!.n).toBeGreaterThan(0);
    });
  });

  describe("mobil belirteç", () => {
    const M = { "x-istemci": "mobil" };
    it("çerez yerine gövdede belirteç; Bearer ile /ben ve çıkış; X-Istemci gerekmez", async () => {
      const k = await kullanici();
      const r = await tamGiris(app, gonderici, k.eposta, M);
      expect(r.headers["set-cookie"]).toBeUndefined();
      const { belirtec, kullanici: u } = r.json();
      expect(belirtec).toEqual(expect.any(String));
      expect(u.id).toBe(k.id);
      const authorization = `Bearer ${belirtec}`;
      const ben = await app.inject({ method: "GET", url: "/oturum/ben", headers: { authorization } });
      expect(ben.statusCode).toBe(200);
      expect(ben.json().kullanici.id).toBe(k.id);
      expect((await app.inject({ method: "POST", url: "/oturum/cikis", headers: { authorization } })).statusCode).toBe(204);
      expect((await app.inject({ method: "GET", url: "/oturum/ben", headers: { authorization } })).statusCode).toBe(401);
    });
    it("tarayıcı kökeninden mobil reddedilir, kod denemesi harcamaz; Capacitor kökeni ve Origin'siz istemci geçer", async () => {
      const WEB = "http://localhost:5173";
      const CAP = "capacitor://localhost";
      const { app: a, gonderici: g } = await uygulama(TEST_AYARI, false, { webKokenleri: [WEB], mobilKokenleri: [CAP] });
      const k = await kullanici();
      const bilet = (await girisYap(a, k.eposta)).json().girisBileti;
      const kod = g.son;
      for (const origin of [WEB, "http://kotu.test", "null"]) {
        const r = await kodGir(a, bilet, kod, { ...M, origin });
        expect(r.statusCode, origin).toBe(403);
        expect(r.json(), origin).toEqual({ kod: "KOKEN_REDDEDILDI", parametreler: {} });
      }
      const [d] = await sql<{ n: number }[]>`SELECT deneme_sayisi AS n FROM kimlik.dogrulama_kodu WHERE bilet_ozet = ${sha256(bilet)}`;
      expect(d!.n).toBe(0);
      const cap = await kodGir(a, bilet, kod, { ...M, origin: CAP });
      expect(cap.statusCode).toBe(200);
      expect(cap.json().belirtec).toEqual(expect.any(String));
      const yerel = await tamGiris(a, g, k.eposta, M);
      expect(yerel.json().belirtec).toEqual(expect.any(String));
      // Web kökeni çerezli akışı etkilenmez.
      const bilet2 = (await girisYap(a, k.eposta)).json().girisBileti;
      const web = await kodGir(a, bilet2, g.son, { origin: WEB });
      expect(web.statusCode).toBe(200);
      expect(web.json().belirtec).toBeUndefined();
    });
    it("geçersiz Bearer 401; Bearer varken çerez devreye girmez", async () => {
      const k = await kullanici();
      const h = await webOturumu(app, gonderici, k.eposta);
      const r = await app.inject({ method: "GET", url: "/oturum/ben", headers: { authorization: "Bearer gecersiz", cookie: h.cookie } });
      expect(r.statusCode).toBe(401);
      expect((await app.inject({ method: "GET", url: "/oturum/ben", headers: { authorization: "Bearer gecersiz" } })).json().kod).toBe("OTURUM_YOK");
    });
  });

  describe("çerez bayrakları", () => {
    it("geliştirme: HttpOnly, SameSite=Lax, Path=/, Max-Age; Secure yok", async () => {
      const k = await kullanici();
      const c = String((await tamGiris(app, gonderici, k.eposta)).headers["set-cookie"]);
      expect(c.startsWith(`${OTURUM_CEREZI}=`)).toBe(true);
      expect(c).toContain("HttpOnly");
      expect(c).toContain("SameSite=Lax");
      expect(c).toContain("Path=/");
      expect(c).toContain(`Max-Age=${VARSAYILAN_OTURUM_AYARLARI.yonetimOturumSuresiWebSn}`); // varsayılan rol: finans
      expect(c).not.toContain("Secure");
    });
    it("süre: yönetim hesabı kısa (web 3, mobil 7 gün), öğrenci uzun (14/30); çerez ve veritabanı aynı", async () => {
      const GUN = 24 * 3600;
      for (const [rol, istemci, gun] of [["yonetici", "web", 3], ["destek", "mobil", 7], ["ogrenci", "web", 14], ["ogrenci", "mobil", 30]] as const) {
        const k = await kullanici(rol);
        const c = await tamGiris(app, gonderici, k.eposta, { "x-istemci": istemci });
        expect(c.statusCode, c.body).toBe(200);
        if (istemci === "web") expect(String(c.headers["set-cookie"])).toContain(`Max-Age=${gun * GUN}`);
        const [o] = await sahip<{ sn: number }[]>`SELECT round(extract(epoch FROM bitis_at - olusma_at))::int AS sn FROM kimlik.oturum WHERE kullanici_id = ${k.id}`;
        expect(o!.sn, `${rol} ${istemci}`).toBe(gun * GUN);
      }
    });
    it("üretim: Secure eklenir, çıkış çerezi de Secure", async () => {
      const { app: a, gonderici: g } = await uygulama(TEST_AYARI, true);
      const k = await kullanici();
      const r = await tamGiris(a, g, k.eposta);
      const c = String(r.headers["set-cookie"]);
      expect(c).toContain("Secure");
      expect(c).toContain("HttpOnly");
      const h = { cookie: cerezBasligi(c), "x-istemci": "web" };
      expect(String((await a.inject({ method: "POST", url: "/oturum/cikis", headers: h })).headers["set-cookie"])).toContain("Secure");
    });
  });

  describe("şema ve yetkiler", () => {
    it("rol_izin paylaşılan PLAN matrisiyle birebir aynı", async () => {
      const izinler = async (rol: string) =>
        (await sql<{ izin_kod: string }[]>`SELECT izin_kod FROM kimlik.rol_izin WHERE rol_kod = ${rol} ORDER BY izin_kod COLLATE "C"`).map((r) => r.izin_kod);
      for (const rol of PERSONEL_ROLLERI) expect(await izinler(rol), rol).toEqual([...personelRolIzinleri(rol)].sort());
      for (const tur of ["ogretmen", "ogrenci", "veli"] as const) expect(await izinler(tur), tur).toEqual([...turIzinleri(tur)].sort());
    });

    it("eski izin kodları yok; karar 04/10-11 izinleri bağlı", async () => {
      const eski = await sql`SELECT kod FROM kimlik.izin WHERE kod IN ('iade.onay', 'hak.duzeltme_onay', 'ogrenci.oku', 'kullanici.yonet')`;
      expect(eski).toHaveLength(0);
      const bagli = await sql<{ izin_kod: string; roller: string[] }[]>`
        SELECT izin_kod, array_agg(rol_kod ORDER BY rol_kod) AS roller FROM kimlik.rol_izin
        WHERE izin_kod IN ('veli.baglanti', 'denetim.oku') AND rol_kod NOT LIKE 'test\\_%' GROUP BY izin_kod ORDER BY izin_kod`;
      expect(bagli.map((b) => [b.izin_kod, b.roller])).toEqual([
        ["denetim.oku", ["super_yonetici", "yonetici"]],
        ["veli.baglanti", ["destek", "super_yonetici", "yonetici"]],
      ]);
    });

    it("akademi_app: en az yetki (silme yok, özet/kimlik/bitiş değişmez, görünüm salt okunur, katalog kapalı)", async () => {
      const tablo = async (t: string, y: string) =>
        (await sql<{ v: boolean }[]>`SELECT has_table_privilege(current_user, ${t}, ${y}) AS v`)[0]!.v;
      const kolon = async (t: string, k: string) =>
        (await sql<{ v: boolean }[]>`SELECT has_column_privilege(current_user, ${t}, ${k}, 'UPDATE') AS v`)[0]!.v;
      for (const t of ["kimlik.oturum", "kimlik.dogrulama_kodu", "kimlik.giris_siniri"]) {
        expect(await tablo(t, "DELETE"), t).toBe(false);
        expect(await tablo(t, "TRUNCATE"), t).toBe(false);
        expect(await tablo(t, "INSERT"), t).toBe(true);
      }
      for (const [t, k] of [
        ["kimlik.oturum", "belirtec_ozet"], ["kimlik.oturum", "kullanici_id"], ["kimlik.oturum", "bitis_at"],
        ["kimlik.dogrulama_kodu", "kod_ozet"], ["kimlik.dogrulama_kodu", "bilet_ozet"], ["kimlik.dogrulama_kodu", "kullanici_id"],
      ] as const) {
        expect(await kolon(t, k), `${t}.${k}`).toBe(false);
      }
      expect(await kolon("kimlik.oturum", "iptal_at")).toBe(true);
      expect(await kolon("kimlik.oturum", "yeniden_dogrulama_at")).toBe(true);
      for (const y of ["INSERT", "UPDATE", "DELETE"]) expect(await tablo("kimlik.kullanici_yetki", y)).toBe(false);
      expect(await tablo("kimlik.kullanici_yetki", "SELECT")).toBe(true);
      for (const t of ["kimlik.rol", "kimlik.izin", "kimlik.rol_izin"]) expect(await tablo(t, "INSERT"), t).toBe(false);
      for (const t of ["kimlik.kullanici", "kimlik.kullanici_rol"]) expect(await tablo(t, "DELETE"), t).toBe(false);
    });

    it("0 dersli paket 23514 ile reddedilir (division by zero değil)", async () => {
      const [o] = await sql<{ id: string }[]>`INSERT INTO kisi.ogrenci_profili (ad, soyad, dogum_tarihi) VALUES ('S', 'D', DATE '2012-05-01') RETURNING id`;
      const [t] = await sql<{ id: string }[]>`INSERT INTO paket.paket_tanimi (kod, ad, tur, ders_sayisi, gecerlilik_gun, fiyat_kurus) VALUES (${"sifir-" + randomUUID()}, 'S', 'bireysel', 1, 30, 100) RETURNING id`;
      await expect(sql`INSERT INTO paket.ogrenci_paketi (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, net_tutar_kurus, baslangic_at, bitis_at)
        VALUES (${o!.id}, ${t!.id}, 0, 1000, now(), now() + interval '1 day')`).rejects.toMatchObject({ code: "23514" });
    });
  });

  describe("scripts/gelistirme-kullanicilari.mjs", () => {
    const betik = resolve(KOK, "scripts/gelistirme-kullanicilari.mjs");
    const calistir = (ortam: Record<string, string>) =>
      spawnSync(process.execPath, [betik], { cwd: KOK, encoding: "utf8", env: { ...process.env, NODE_OPTIONS: "", ...ortam } });

    it("üretimde ve akademi_dev dışında reddeder", () => {
      const u = calistir({ NODE_ENV: "production", DATABASE_URL: URL_!, GELISTIRME_IZINLI_DB: new URL(URL_!).pathname.slice(1) });
      expect(u.status).toBe(1);
      expect(u.stderr).toContain("uretimde");
      const d = calistir({ NODE_ENV: "development", DATABASE_URL: URL_! });
      expect(d.status).toBe(1);
      expect(d.stderr).toContain("Hedef veritabani");
    });

    it("override yalnız _test/_test_qa soneki, sunucu yalnız yerel; development/test dışı NODE_ENV reddedilir", () => {
      const yerel = new URL(URL_!);
      yerel.pathname = "/akademi_uretim";
      const ad = calistir({ NODE_ENV: "development", DATABASE_URL: yerel.toString(), GELISTIRME_IZINLI_DB: "akademi_uretim" });
      expect(ad.status).toBe(1);
      expect(ad.stderr).toContain("Hedef veritabani");
      const uzak = new URL(URL_!);
      uzak.hostname = "uzak.example.test";
      const s = calistir({ NODE_ENV: "development", DATABASE_URL: uzak.toString(), GELISTIRME_IZINLI_DB: new URL(URL_!).pathname.slice(1) });
      expect(s.status).toBe(1);
      expect(s.stderr).toContain("Hedef sunucu yerel degil");
      expect(s.stderr).not.toContain("uzak.example.test");
      const v = new URL(URL_!);
      v.searchParams.set("host", "uzak.example.test");
      expect(calistir({ NODE_ENV: "development", DATABASE_URL: v.toString(), GELISTIRME_IZINLI_DB: new URL(URL_!).pathname.slice(1) }).status).toBe(1);
      const st = calistir({ NODE_ENV: "staging", DATABASE_URL: URL_!, GELISTIRME_IZINLI_DB: new URL(URL_!).pathname.slice(1) });
      expect(st.status).toBe(1);
      expect(st.stderr).toContain("uretimde");
    });

    it("rol başına kullanıcı; parola dosyaya yazılır, ekrana basılmaz; her rol giriş yapar; yeniden çalıştırma parolayı yeniler", async () => {
      const dizin = mkdtempSync(join(tmpdir(), "akademi-gk-"));
      const dosya = join(dizin, "env");
      writeFileSync(dosya, "DIGER=1\n");
      const ortam = {
        NODE_ENV: "development", DATABASE_URL: URL_!, GELISTIRME_IZINLI_DB: new URL(URL_!).pathname.slice(1), GELISTIRME_ENV_DOSYASI: dosya,
      };
      try {
        const r = calistir(ortam);
        expect(r.stderr).not.toContain("HATA");
        expect(r.status).toBe(0);
        const oku = () => /^GELISTIRME_PAROLASI=(.+)$/m.exec(readFileSync(dosya, "utf8"))![1]!;
        const parola = oku();
        expect(readFileSync(dosya, "utf8")).toContain("DIGER=1");
        expect(parola.length).toBeGreaterThanOrEqual(32);
        expect(r.stdout + r.stderr).not.toContain(parola);

        const { app: a, gonderici: g } = await uygulama();
        for (const rol of ["super_yonetici", "yonetici", "finans", "planlama", "destek", "ogretmen", "ogrenci", "veli"]) {
          const eposta = `${rol}@gelistirme.test`;
          const bilet = (await girisYap(a, eposta, parola)).json().girisBileti;
          const u = (await kodGir(a, bilet, g.son)).json().kullanici;
          expect(u.roller, rol).toEqual([rol]);
        }
        const h = await (async () => {
          const bilet = (await girisYap(a, "finans@gelistirme.test", parola)).json().girisBileti;
          const y = await kodGir(a, bilet, g.son);
          return { cookie: cerezBasligi(y.headers["set-cookie"]) };
        })();

        expect(calistir(ortam).status).toBe(0);
        const yeni = oku();
        expect(yeni).not.toBe(parola);
        expect((readFileSync(dosya, "utf8").match(/GELISTIRME_PAROLASI=/g) ?? []).length).toBe(1);
        expect((await girisYap(a, "finans@gelistirme.test", parola)).statusCode).toBe(401);
        expect((await a.inject({ method: "GET", url: "/oturum/ben", headers: h })).statusCode).toBe(401);
      } finally {
        rmSync(dizin, { recursive: true, force: true });
      }
    }, 60_000);
  });
});
