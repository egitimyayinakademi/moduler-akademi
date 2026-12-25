import { randomInt, randomUUID } from "node:crypto";
import { resolve } from "node:path";
import type { FastifyInstance } from "fastify";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { bugunTR, telefonNormalize } from "@akademi/shared";
import { havuzOlustur, type Sql } from "../src/cekirdek/db";
import { buildApp } from "../src/app";
import { pgDepolari } from "../src/depolar";
import type { KodGonderici, KodGonderimi } from "../src/moduller/kimlik/kod-gonderici";
import type { OturumAyarlari } from "../src/moduller/kimlik/oturum-servis";
import { parolaOzetle } from "../src/moduller/kimlik/parola";

// Kabul ölçütü: karar 04/19 (K-2) ve QA koşulları 2-4: kod_kanali, 18. yaş günü, telefon başı kota, numara gösterilmez,
// hedef çözümünde numaralandırma yok. P6-3, kod öncesi yazıldı.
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
if (!SAHIP_URL) console.warn("[oturum-k2-pg.test] DATABASE_TEST_URL/DATABASE_MIGRATE_URL yok: gerçek PostgreSQL testleri ATLANDI.");

const PAROLA = "Test-parola-1";
const COK = { limit: 1_000_000, pencereSn: 900 };
const yeniTelefon = () => `+905${String(randomInt(1e9)).padStart(9, "0")}`;
const yeniEposta = () => `k2.${randomUUID().slice(0, 12)}@ornek.test`;
const dogumYas = (yas: number) => `${Number(bugunTR().slice(0, 4)) - yas}-01-01`;

class Yakalayan implements KodGonderici {
  readonly yalnizGelistirme = false;
  gonderilenler: KodGonderimi[] = [];
  async gonder(g: KodGonderimi) { this.gonderilenler.push(g); }
  son(kullaniciId: string) { return this.gonderilenler.filter((g) => g.kullaniciId === kullaniciId).at(-1); }
}

describe.skipIf(!SAHIP_URL)("K-2: kod hedefi, kanal, kota (gerçek PostgreSQL)", () => {
  let sql: Sql;
  let sahip: postgres.Sql;
  let g: Yakalayan;
  let app: FastifyInstance;

  async function uygulama(ek: Partial<OturumAyarlari["sinirlar"]> = {}) {
    const gg = new Yakalayan();
    const a = await buildApp({
      sql, depolar: pgDepolari(sql),
      oturum: { gonderici: gg, sql, ayarlar: { sinirlar: { giris_hesap: COK, giris_hesap_ip: COK, giris_ip: COK, kod_ip: COK, yeniden_hesap: COK, davet_ip: COK, kod_telefon: COK, parola_ip: COK, parola_hesap: COK, ...ek } } },
    });
    return { a, gg };
  }

  interface Kayit { ogr: string; profil: string; veliKullanici: string; veliId: string; veliTel: string; eposta: string; ogrTel: string | null }
  /** 13-17 öğrenci + aktif birincil veli (telefonsuz öğrenci K-2'ye girer; tek işlemde, ertelenmiş kısıt işlem sonunda bakar). */
  async function ogrenci(ek: { yas?: number; ogrTel?: string | null; veliTel?: string; veliDurum?: string; veli?: { kullaniciId: string; veliId: string; tel: string } } = {}): Promise<Kayit> {
    const ozet = await parolaOzetle(PAROLA, { N: 2 ** 10, r: 8, p: 1 });
    const eposta = yeniEposta();
    const ogrTel = ek.ogrTel ?? null;
    const veliTel = ek.veliTel ?? yeniTelefon();
    return sahip.begin(async (t) => {
      let vk: string, vid: string, vt: string;
      if (ek.veli) { vk = ek.veli.kullaniciId; vid = ek.veli.veliId; vt = ek.veli.tel; } else {
        const [v] = await t<{ id: string }[]>`
          INSERT INTO kimlik.kullanici (eposta, telefon, ad, soyad, durum) VALUES (${yeniEposta()}, ${veliTel}, 'Veli', 'Test', ${ek.veliDurum ?? "aktif"}) RETURNING id`;
        await t`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES (${v!.id}, 'veli')`;
        const [vv] = await t<{ id: string }[]>`INSERT INTO kisi.veli (kullanici_id) VALUES (${v!.id}) RETURNING id`;
        vk = v!.id; vid = vv!.id; vt = veliTel;
      }
      const [o] = await t<{ id: string }[]>`
        INSERT INTO kimlik.kullanici (eposta, telefon, parola_hash, ad, soyad, durum) VALUES (${eposta}, ${ogrTel}, ${ozet}, 'Deniz', 'Test', 'aktif') RETURNING id`;
      await t`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES (${o!.id}, 'ogrenci')`;
      const [p] = await t<{ id: string }[]>`
        INSERT INTO kisi.ogrenci_profili (kullanici_id, ad, soyad, dogum_tarihi) VALUES (${o!.id}, 'Deniz', ${randomUUID().slice(0, 8)}, ${dogumYas(ek.yas ?? 15)}::date) RETURNING id`;
      await t`INSERT INTO kisi.veli_ogrenci (veli_id, ogrenci_id, birincil) VALUES (${vid}, ${p!.id}, true)`;
      return { ogr: o!.id, profil: p!.id, veliKullanici: vk, veliId: vid, veliTel: vt, eposta, ogrTel };
    });
  }

  const giris = (a: FastifyInstance, eposta: string, parola = PAROLA) =>
    a.inject({ method: "POST", url: "/oturum/giris", payload: { eposta, parola } });
  const kod = (a: FastifyInstance, girisBileti: string, kodu: string) =>
    a.inject({ method: "POST", url: "/oturum/kod", payload: { girisBileti, kod: kodu } });
  const kanal = async (kullaniciId: string) =>
    (await sahip<{ kod_kanali: string }[]>`SELECT kod_kanali FROM kimlik.oturum WHERE kullanici_id = ${kullaniciId} ORDER BY olusma_at DESC LIMIT 1`)[0]?.kod_kanali;

  beforeAll(async () => {
    sql = havuzOlustur({ url: URL_!, enFazla: 10 });
    sahip = postgres(SAHIP_URL!, { max: 2, onnotice: () => {} });
    ({ a: app, gg: g } = await uygulama());
  });
  afterAll(async () => {
    await app?.close();
    await sql?.end({ timeout: 5 });
    await sahip?.end({ timeout: 5 });
  });

  describe("hedef çözümü", () => {
    it("telefonsuz 13-17 öğrenci: kod birincil velinin numarasına gider, oturum kanalı 'veli'", async () => {
      const k = await ogrenci();
      const r = await giris(app, k.eposta);
      expect(r.statusCode).toBe(200);
      const gonderilen = g.son(k.ogr)!;
      expect(gonderilen.telefon).toBe(k.veliTel);
      const o = await kod(app, r.json().girisBileti, gonderilen.kod);
      expect(o.statusCode).toBe(200);
      expect(await kanal(k.ogr)).toBe("veli");
    });

    it("öğrencinin kendi numarası varsa kod kendine gider, kanal 'kendi'", async () => {
      const k = await ogrenci({ ogrTel: yeniTelefon() });
      const r = await giris(app, k.eposta);
      expect(r.statusCode).toBe(200);
      const gonderilen = g.son(k.ogr)!;
      expect(gonderilen.telefon).toBe(k.ogrTel);
      expect((await kod(app, r.json().girisBileti, gonderilen.kod)).statusCode).toBe(200);
      expect(await kanal(k.ogr)).toBe("kendi");
    });

    it("veli numarası ne yanıtta ne denetimde; denetimde yalnız kanal görünür", async () => {
      const k = await ogrenci();
      const r = await giris(app, k.eposta);
      const gonderilen = g.son(k.ogr)!;
      const o = await kod(app, r.json().girisBileti, gonderilen.kod);
      const tumu = r.body + o.body + JSON.stringify(o.headers);
      expect(tumu).not.toContain(telefonNormalize(k.veliTel)!.slice(-7));
      const denetim = await sahip<{ eylem: string; sonra: unknown }[]>`SELECT eylem, sonra FROM sistem.denetim_kaydi WHERE aktor_id = ${k.ogr}`;
      const metin = JSON.stringify(denetim);
      expect(metin).not.toContain(telefonNormalize(k.veliTel)!.slice(-7));
      expect(denetim.find((d) => d.eylem === "oturum.kod_gonderildi")?.sonra).toMatchObject({ kanal: "veli" });
    });

    /** Hedefsiz hesaplar aynı 401'i verir ve KOD GİTMEZ; doğru parola bile hedefin yokluğunu ele vermez. */
    const hedefsiz: [string, () => Promise<Kayit>][] = [
      ["birincil veli pasif", async () => { const k = await ogrenci(); await sahip`UPDATE kimlik.kullanici SET durum = 'pasif' WHERE id = ${k.veliKullanici}`; return k; }],
      ["birincil veli silinmiş", async () => { const k = await ogrenci(); await sahip`UPDATE kisi.veli SET silindi_at = now() WHERE id = ${k.veliId}`; return k; }],
      ["bağ kapalı", async () => { const k = await ogrenci(); await sahip`UPDATE kisi.veli_ogrenci SET bitis_at = now() WHERE ogrenci_id = ${k.profil}`; return k; }],
      ["yalnız ikinci veli var", async () => {
        const k = await ogrenci();
        await sahip`UPDATE kisi.veli_ogrenci SET bitis_at = now() WHERE ogrenci_id = ${k.profil}`;
        const ikinci = await ogrenci();   // başka öğrencinin velisi, burada ikinci veli olarak bağlanır
        await sahip`INSERT INTO kisi.veli_ogrenci (veli_id, ogrenci_id, birincil, gerekce) VALUES (${ikinci.veliId}, ${k.profil}, false, 'ikinci veli')`;
        return k;
      }],
      ["18 yaşında telefonsuz (eski satır)", async () => { const k = await ogrenci(); await sahip`UPDATE kisi.ogrenci_profili SET dogum_tarihi = ${dogumYas(20)}::date WHERE id = ${k.profil}`; return k; }],
    ];
    for (const [ad, kur] of hedefsiz) {
      it(`hedef yok (${ad}): aynı 401, kod gönderilmez`, async () => {
        const k = await kur();
        const once = g.gonderilenler.length;
        const gecerli = await giris(app, k.eposta);
        const yanlis = await giris(app, k.eposta, "Yanlis-parola-9");
        const bilinmeyen = await giris(app, yeniEposta());
        expect(gecerli.statusCode).toBe(401);
        expect(gecerli.body).toBe(yanlis.body);
        expect(gecerli.body).toBe(bilinmeyen.body);
        expect(g.gonderilenler.length).toBe(once);
      });
    }

    it("ikinci veli hedef olmaz: birincil pasifken ikinci veliye kod gitmez", async () => {
      const k = await ogrenci();
      const ikinci = await ogrenci();
      await sahip`INSERT INTO kisi.veli_ogrenci (veli_id, ogrenci_id, birincil, gerekce) VALUES (${ikinci.veliId}, ${k.profil}, false, 'ikinci veli')`;
      await sahip`UPDATE kimlik.kullanici SET durum = 'pasif' WHERE id = ${k.veliKullanici}`;
      const once = g.gonderilenler.length;
      expect((await giris(app, k.eposta)).statusCode).toBe(401);
      expect(g.gonderilenler.length).toBe(once);
    });
  });

  describe("kod ile oturum arası kapanma", () => {
    it("kod gittikten sonra bağ kapanırsa kod geçersiz: oturum doğmaz", async () => {
      const k = await ogrenci();
      const r = await giris(app, k.eposta);
      const gonderilen = g.son(k.ogr)!;
      await sahip`UPDATE kisi.veli_ogrenci SET bitis_at = now() WHERE ogrenci_id = ${k.profil}`;
      const o = await kod(app, r.json().girisBileti, gonderilen.kod);
      expect(o.statusCode).toBe(401);
      expect((await sahip`SELECT 1 FROM kimlik.oturum WHERE kullanici_id = ${k.ogr}`).length).toBe(0);
    });
  });

  describe("18. yaş günü", () => {
    async function oturumAc(k: Kayit): Promise<string> {
      const r = await giris(app, k.eposta);
      const o = await kod(app, r.json().girisBileti, g.son(k.ogr)!.kod);
      expect(o.statusCode).toBe(200);
      return String(o.headers["set-cookie"]).split(";")[0]!;
    }
    const ben = (cookie: string) => app.inject({ method: "GET", url: "/oturum/ben", headers: { cookie } });

    it("veli kanalı oturum 17 yaşında geçerli, 18. gün 00:00'dan sonra reddedilir", async () => {
      const k = await ogrenci({ yas: 17 });
      const cookie = await oturumAc(k);
      expect((await ben(cookie)).statusCode).toBe(200);
      // Doğum günü bugüne çekilir: öğrenci bugün 18 olur.
      const bugun = bugunTR();
      await sahip`UPDATE kisi.ogrenci_profili SET dogum_tarihi = ${`${Number(bugun.slice(0, 4)) - 18}${bugun.slice(4)}`}::date WHERE id = ${k.profil}`;
      expect((await ben(cookie)).statusCode).toBe(401);
    });

    it("yarın 18 olacak öğrencinin veli kanalı oturumu bugün hâlâ geçerli (sınır günü)", async () => {
      const k = await ogrenci({ yas: 17 });
      const cookie = await oturumAc(k);
      const yarin = new Date(Date.now() + 24 * 3600 * 1000 + 3 * 3600 * 1000).toISOString().slice(0, 10);   // TR yarını (UTC+3)
      await sahip`UPDATE kisi.ogrenci_profili SET dogum_tarihi = ${`${Number(yarin.slice(0, 4)) - 18}${yarin.slice(4)}`}::date WHERE id = ${k.profil}`;
      expect((await ben(cookie)).statusCode).toBe(200);
    });

    it("kendi numarasıyla açılan oturum 18 yaşında da geçerli", async () => {
      const k = await ogrenci({ yas: 17, ogrTel: yeniTelefon() });
      const cookie = await oturumAc(k);
      const bugun = bugunTR();
      await sahip`UPDATE kisi.ogrenci_profili SET dogum_tarihi = ${`${Number(bugun.slice(0, 4)) - 18}${bugun.slice(4)}`}::date WHERE id = ${k.profil}`;
      expect((await ben(cookie)).statusCode).toBe(200);
    });
  });

  describe("telefon başı kota", () => {
    it("aynı veli numarasına bağlı kardeşler ortak kota tüketir; sınır aşılınca 429 ve kod gitmez", async () => {
      const { a, gg } = await uygulama({ kod_telefon: { limit: 2, pencereSn: 900 } });
      try {
        const ilk = await ogrenci();
        const ikinci = await ogrenci({ veli: { kullaniciId: ilk.veliKullanici, veliId: ilk.veliId, tel: ilk.veliTel } });
        const ucuncu = await ogrenci({ veli: { kullaniciId: ilk.veliKullanici, veliId: ilk.veliId, tel: ilk.veliTel } });
        expect((await giris(a, ilk.eposta)).statusCode).toBe(200);
        expect((await giris(a, ikinci.eposta)).statusCode).toBe(200);
        const once = gg.gonderilenler.length;
        const r = await giris(a, ucuncu.eposta);
        expect(r.statusCode).toBe(429);
        expect(r.headers["retry-after"]).toBeDefined();
        expect(r.body).not.toContain(telefonNormalize(ilk.veliTel)!.slice(-7));
        expect(gg.gonderilenler.length).toBe(once);
      } finally { await a.close(); }
    });

    it("kota yalnız doğru parolada görünür: yanlış parola 401 kalır, kotayı tüketmez", async () => {
      const { a, gg } = await uygulama({ kod_telefon: { limit: 1, pencereSn: 900 } });
      try {
        const k = await ogrenci();
        for (let i = 0; i < 3; i++) expect((await giris(a, k.eposta, "Yanlis-parola-9")).statusCode).toBe(401);
        expect((await giris(a, k.eposta)).statusCode).toBe(200);
        expect(gg.gonderilenler.length).toBe(1);
      } finally { await a.close(); }
    });
  });
});
