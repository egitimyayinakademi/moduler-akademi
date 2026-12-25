import { randomInt, randomUUID } from "node:crypto";
import { resolve } from "node:path";
import type { FastifyInstance } from "fastify";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { havuzOlustur, type Sql } from "../src/cekirdek/db";
import type { YetkiKimligi } from "../src/cekirdek/yetki";
import { buildApp } from "../src/app";
import { type Depolar, pgDepolari } from "../src/depolar";
import type { DersOturumuDeposu } from "../src/moduller/ders/tipler";
import type { KodGonderici } from "../src/moduller/kimlik/kod-gonderici";
import type { OturumAyarlari } from "../src/moduller/kimlik/oturum-servis";
import { parolaOzetle } from "../src/moduller/kimlik/parola";

// Kabul ölçütü: G-04..G-08, G-16, G-02 kapanışı, 02/3, 02/7, 02/10, 09_data_0013. Gerçek PostgreSQL (akademi_test, uygulama rolü).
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
if (!SAHIP_URL) console.warn("[ders-oturumu-pg.test] DATABASE_TEST_URL/DATABASE_MIGRATE_URL yok: gerçek PostgreSQL testleri ATLANDI.");

const PAROLA = "Test-parola-1";
const COK = { limit: 1_000_000, pencereSn: 900 };
const AYAR: Partial<OturumAyarlari> = {
  sinirlar: { giris_hesap: COK, giris_hesap_ip: COK, giris_ip: COK, kod_ip: COK, yeniden_hesap: COK, davet_ip: COK, kod_telefon: COK, parola_ip: COK, parola_hesap: COK },
};
const YOK = "00000000-0000-4000-8000-000000000000";
const yeniTelefon = () => `+905${String(randomInt(1e9)).padStart(9, "0")}`;
const yeniEposta = () => `d.${randomUUID().slice(0, 12)}@ornek.test`;
const benzersiz = (on: string) => `${on} ${randomUUID().slice(0, 8)}`;
const GEREKCE = "Test gerekçesi";
const ZOOM = "https://zoom.us/j/1234567890";
const OZEL = "https://meet.google.com/abc-defg-hij";
const SAAT = 3_600_000;

class Gonderici implements KodGonderici {
  readonly yalnizGelistirme = false;
  async gonder() { /* kod kullanılmıyor */ }
}

/** Bugünden `n` gün sonrasından başlayan ilk pazartesi (UTC takvim aritmetiği; yalnız test tarihi üretir). */
function pazartesi(n: number): string {
  const d = new Date(Date.now() + n * 86_400_000);
  while (d.getUTCDay() !== 1) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}
const gunEkle = (g: string, n: number) => new Date(Date.parse(`${g}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** Girdi anı: ofsetli ISO. Türkiye'de yaz saati yok; kural değişirse yalnız bu testin girdisi değişir, üretim kodu IANA adı kullanır. */
const trAn = (gun: string, saat: string) => `${gun}T${saat}:00+03:00`;
const sonra = (saat: number) => new Date(Date.now() + saat * SAAT).toISOString();

type Oturum = { id: string; surum: number; durum: string; baslangicAt: string; bitisAt: string; seriId: string | null; seriSira: number | null; ogretmenId: string; planDegistiAt: string | null; seridenAyrildi: boolean; min: number; max: number; rezervasyonKapanisAt: string };

describe.skipIf(!SAHIP_URL)("ders oturumu, seri, takvim (gerçek PostgreSQL, uygulama rolü)", () => {
  let sql: Sql;
  let sahip: postgres.Sql;
  let d: Depolar;
  let app: FastifyInstance;
  const r: Record<string, string> = {};

  async function cozucu(id: string, reauth: boolean): Promise<YetkiKimligi | null> {
    const [y] = await sql<{ turler: string[]; personel_roller: string[]; izinler: string[] }[]>`
      SELECT turler, personel_roller, izinler FROM kimlik.kullanici_yetki WHERE kullanici_id = ${id}`;
    return y ? {
      kullaniciId: id, turler: y.turler as YetkiKimligi["turler"], personelRolleri: y.personel_roller as YetkiKimligi["personelRolleri"],
      izinler: y.izinler, yenidenDogrulamaGecerli: reauth,
    } : null;
  }

  const uygulama = (ek: { depolar?: Depolar } = {}) => buildApp({
    sql, depolar: ek.depolar ?? d,
    oturum: { gonderici: new Gonderici(), sql, ayarlar: AYAR },
    kimlikCozucu: (i) => {
      const id = i.headers["x-test-kullanici"];
      return typeof id === "string" ? cozucu(id, true) : null;
    },
  });

  async function kullanici(rol: string) {
    const ozet = await parolaOzetle(PAROLA, { N: 2 ** 10, r: 8, p: 1 });
    const [k] = await sql<{ id: string }[]>`
      INSERT INTO kimlik.kullanici (eposta, telefon, parola_hash, ad, soyad, durum)
      VALUES (${yeniEposta()}, ${yeniTelefon()}, ${ozet}, 'Ayşe', 'Test', 'aktif') RETURNING id`;
    await sql`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES (${k!.id}, ${rol})`;
    return k!.id;
  }

  const bas = (id: string | null) => (id ? { "x-test-kullanici": id } : {});
  const cagir = (yontem: "GET" | "POST" | "PUT", url: string, aktor: string | null, govde?: unknown, a = app) =>
    a.inject({ method: yontem, url, headers: bas(aktor), ...(govde === undefined ? {} : { payload: govde as object }) });
  const denetimler = (id: string) => sahip<{ eylem: string; sonra: unknown; gerekce: string | null; nesne_tur: string }[]>`
    SELECT eylem, sonra, gerekce, nesne_tur FROM sistem.denetim_kaydi WHERE nesne_id = ${id} ORDER BY id`;

  /** Gerçek depoyu sarar; verilen yöntemleri değiştirir. Diğerleri gerçek `this` ile çalışır. */
  function depoSar(degisiklik: Partial<Record<keyof DersOturumuDeposu, (...a: never[]) => unknown>>): Depolar {
    const g = pgDepolari(sql);
    const sarmal = new Proxy(g.dersOturumu, {
      get(hedef, ad) {
        const o = (degisiklik as Record<string | symbol, unknown>)[ad];
        if (o !== undefined) return o;
        const v = Reflect.get(hedef, ad) as unknown;
        return typeof v === "function" ? v.bind(hedef) : v;
      },
    });
    return { ...g, dersOturumu: sarmal };
  }

  async function hazirla(ogretmenEk: Record<string, unknown> = {}) {
    const brans = (await cagir("POST", "/branslar", r.planlama!, { ad: benzersiz("Branş") })).json().brans as { id: string };
    const og = await cagir("POST", "/ogretmenler", r.planlama!, {
      adSoyad: "Fatma Nur Demir", eposta: yeniEposta(), telefon: yeniTelefon(), branslar: [brans.id], sabitLink: ZOOM, gerekce: GEREKCE, ...ogretmenEk,
    });
    expect(og.statusCode, og.body).toBe(201);
    const ogretmen = og.json().ogretmen as { id: string; kullaniciId: string; surum: number };
    const k = await cagir("POST", "/kurslar", r.planlama!, {
      bransId: brans.id, ad: benzersiz("Kurs"), varsayilanTur: "grup", varsayilanSureDk: 60, varsayilanMin: 2, varsayilanMax: 8,
    });
    expect(k.statusCode, k.body).toBe(201);
    return { brans, ogretmen, kurs: k.json().kurs as { id: string; ad: string } };
  }
  type H = Awaited<ReturnType<typeof hazirla>>;
  const govde = (h: H, ek: Record<string, unknown> = {}) => ({ kursId: h.kurs.id, ogretmenId: h.ogretmen.id, baslangicAt: trAn(pazartesi(60), "10:00"), ...ek });
  const olustur = async (h: H, ek: Record<string, unknown> = {}, aktor = r.planlama!) => {
    const c = await cagir("POST", "/ders-oturumlari", aktor, govde(h, ek));
    expect(c.statusCode, c.body).toBe(201);
    return c.json().oturum as Oturum;
  };
  const satir = async (id: string) => (await sahip<Record<string, unknown>[]>`SELECT * FROM ders.ders_oturumu WHERE id = ${id}`)[0]!;

  beforeAll(async () => {
    sql = havuzOlustur({ url: URL_!, enFazla: 25 });
    sahip = postgres(SAHIP_URL!, { max: 2, onnotice: () => {} });
    d = pgDepolari(sql);
    app = await uygulama();
    for (const rol of ["super_yonetici", "yonetici", "planlama", "destek", "finans", "ogretmen", "ogrenci"]) r[rol] = await kullanici(rol);
  });
  afterAll(async () => {
    await app?.close();
    await sql?.end({ timeout: 5 });
    await sahip?.end({ timeout: 5 });
  });

  describe("oluşturma (G-04)", () => {
    it("kurs varsayılanları dolar; taslak; denetim yazılır, bağlantı ve kişi verisi yazılmaz", async () => {
      const h = await hazirla();
      const o = await olustur(h);
      expect(o).toMatchObject({ durum: "taslak", min: 2, max: 8, sureDk: 60, tur: "grup", seriId: null, planDegistiAt: null, surum: 1 });
      expect(Date.parse(o.bitisAt) - Date.parse(o.baslangicAt)).toBe(SAAT);
      expect(Date.parse(o.rezervasyonKapanisAt)).toBe(Date.parse(o.baslangicAt));
      const den = (await denetimler(o.id)).filter((x) => x.eylem === "ders_oturumu.olusturuldu");
      expect(den).toHaveLength(1);
      expect(JSON.stringify(den)).not.toMatch(/zoom|meet\.google|https/);
    });

    it("bireysel: min=max=1 kendiliğinden; 2 verilirse 400; yayında bağlantı çözülemezse 400", async () => {
      const h = await hazirla();
      const o = await olustur(h, { tur: "bireysel" });
      expect(o).toMatchObject({ tur: "bireysel", min: 1, max: 1 });
      const t = await cagir("POST", "/ders-oturumlari", r.planlama!, govde(h, { tur: "bireysel", min: 2, max: 2, baslangicAt: trAn(pazartesi(61), "10:00") }));
      expect(t.statusCode).toBe(400);
      expect(t.json().parametreler.kural).toBe("KONTENJAN_TUTARSIZ");
      const mm = await cagir("POST", "/ders-oturumlari", r.planlama!, govde(h, { min: 5, max: 3, baslangicAt: trAn(pazartesi(61), "10:00") }));
      expect(mm.json().parametreler.kural).toBe("KONTENJAN_TUTARSIZ");
      const bos = await hazirla({ sabitLink: null });
      const y = await cagir("POST", "/ders-oturumlari", r.planlama!, govde(bos, { durum: "yayinda" }));
      expect(y.statusCode).toBe(400);
      expect(y.json().parametreler.kural).toBe("BAGLANTI_YOK");
      const ozel = await olustur(bos, { durum: "yayinda", linkModu: "derse_ozel", ozelLink: OZEL });
      expect(ozel).toMatchObject({ durum: "yayinda", linkModu: "derse_ozel", baglantiVar: true });
    });

    it("geçmişe açılmaz; bilinmeyen alan, kötü kimlik, kötü alan adı, yanlış kapanış 400; bilinmeyen kurs/öğretmen 404", async () => {
      const h = await hazirla();
      const gec = await cagir("POST", "/ders-oturumlari", r.planlama!, govde(h, { baslangicAt: sonra(-1) }));
      expect(gec.statusCode).toBe(400);
      expect(gec.json().parametreler.kural).toBe("GECMIS_ZAMAN");
      expect((await cagir("POST", "/ders-oturumlari", r.planlama!, govde(h, { ekstra: 1 }))).statusCode).toBe(400);
      expect((await cagir("POST", "/ders-oturumlari", r.planlama!, govde(h, { baslangicAt: "yarin" }))).statusCode).toBe(400);
      expect((await cagir("POST", "/ders-oturumlari", r.planlama!, govde(h, { baslangicAt: "2030-01-01T10:00:00" }))).statusCode).toBe(400);
      expect((await cagir("POST", "/ders-oturumlari", r.planlama!, govde(h, { linkModu: "derse_ozel", ozelLink: "https://evil.example/j/1" }))).statusCode).toBe(400);
      expect((await cagir("POST", "/ders-oturumlari", r.planlama!, govde(h, { linkModu: "derse_ozel" }))).statusCode).toBe(400);
      expect((await cagir("POST", "/ders-oturumlari", r.planlama!, govde(h, { ozelLink: OZEL }))).statusCode).toBe(400);
      expect((await cagir("POST", "/ders-oturumlari", r.planlama!, govde(h, { rezervasyonKapanisAt: trAn(pazartesi(60), "11:00") }))).statusCode).toBe(400);
      expect((await cagir("POST", "/ders-oturumlari", r.planlama!, govde(h, { kursId: YOK }))).statusCode).toBe(404);
      expect((await cagir("POST", "/ders-oturumlari", r.planlama!, govde(h, { ogretmenId: YOK }))).statusCode).toBe(404);
    });

    it("öğretmen branşta yetkin değil -> 409 OGRETMEN_YETKIN_DEGIL; pasif kurs ve pasif öğretmen 400", async () => {
      const h = await hazirla();
      const baska = await hazirla();
      const y = await cagir("POST", "/ders-oturumlari", r.planlama!, govde(h, { ogretmenId: baska.ogretmen.id }));
      expect(y.statusCode).toBe(409);
      expect(y.json()).toEqual({ kod: "OGRETMEN_YETKIN_DEGIL", parametreler: {} });
      const p = await hazirla();
      expect((await cagir("POST", `/kurslar/${p.kurs.id}/pasiflestir`, r.planlama!, { gerekce: GEREKCE })).statusCode).toBe(200);
      expect((await cagir("POST", "/ders-oturumlari", r.planlama!, govde(p))).json().parametreler.kural).toBe("KURS_PASIF");
      const q = await hazirla();
      expect((await cagir("POST", `/ogretmenler/${q.ogretmen.id}/pasiflestir`, r.planlama!, { gerekce: GEREKCE })).statusCode).toBe(200);
      expect((await cagir("POST", "/ders-oturumlari", r.planlama!, govde(q))).json().parametreler.kural).toBe("OGRETMEN_PASIF");
    });

    it("yetki: Süper, Yönetici, Planlama yazar; Destek, Finans, öğretmen, öğrenci 403; anonim 401", async () => {
      const h = await hazirla();
      let n = 0;
      for (const rol of ["super_yonetici", "yonetici", "planlama"]) {
        expect((await cagir("POST", "/ders-oturumlari", r[rol]!, govde(h, { baslangicAt: trAn(pazartesi(70 + 7 * n++), "10:00") }))).statusCode, rol).toBe(201);
      }
      for (const rol of ["destek", "finans", "ogretmen", "ogrenci"]) expect((await cagir("POST", "/ders-oturumlari", r[rol]!, govde(h))).statusCode, rol).toBe(403);
      expect((await cagir("POST", "/ders-oturumlari", null, govde(h))).statusCode).toBe(401);
    });
  });

  describe("çakışma (G-05, 02/3)", () => {
    it("kesişen 409 OGRETMEN_CAKISMA ve çakışan dersin adı/saati; bitişik [) çakışmaz; taslak tutar; iptal bırakır", async () => {
      const h = await hazirla();
      const g = pazartesi(80);
      const a = await olustur(h, { baslangicAt: trAn(g, "10:00") });
      const c = await cagir("POST", "/ders-oturumlari", r.planlama!, govde(h, { baslangicAt: trAn(g, "10:30") }));
      expect(c.statusCode).toBe(409);
      expect(c.json()).toEqual({ kod: "OGRETMEN_CAKISMA", parametreler: { dersAd: h.kurs.ad, baslangicAt: a.baslangicAt, bitisAt: a.bitisAt } });
      expect((await cagir("POST", "/ders-oturumlari", r.planlama!, govde(h, { baslangicAt: trAn(g, "11:00") }))).statusCode).toBe(201);
      expect((await cagir("POST", "/ders-oturumlari", r.planlama!, govde(h, { baslangicAt: trAn(g, "09:00") }))).statusCode).toBe(201);
      const i = await cagir("POST", `/ders-oturumlari/${a.id}/iptal`, r.planlama!, { gerekce: GEREKCE });
      expect(i.statusCode, i.body).toBe(200);
      expect((await cagir("POST", "/ders-oturumlari", r.planlama!, govde(h, { baslangicAt: trAn(g, "10:00") }))).statusCode).toBe(201);
    });

    it("eşzamanlı iki aynı oluşturma: biri kazanır, diğeri 409 OGRETMEN_CAKISMA; kilitlenme/503 yok", async () => {
      const h = await hazirla();
      const g = trAn(pazartesi(90), "10:00");
      const s = await Promise.all(Array.from({ length: 6 }, () => cagir("POST", "/ders-oturumlari", r.planlama!, govde(h, { baslangicAt: g }))));
      expect(s.filter((x) => x.statusCode === 201)).toHaveLength(1);
      for (const x of s.filter((y) => y.statusCode !== 201)) expect(x.json().kod, x.body).toBe("OGRETMEN_CAKISMA");
      const [n] = await sahip<{ n: number }[]>`SELECT count(*)::int AS n FROM ders.ders_oturumu WHERE ogretmen_id = ${h.ogretmen.id}`;
      expect(n!.n).toBe(1);
    });

    it("ön denetim atlansa bile veritabanı EXCLUDE son kapıdır: 409 OGRETMEN_CAKISMA, kısıt adı ve öğrenci verisi yanıtta yok", async () => {
      const h = await hazirla();
      const g = trAn(pazartesi(100), "10:00");
      await olustur(h, { baslangicAt: g });
      const a = await uygulama({ depolar: depoSar({ cakismalar: (async () => []) as never }) });
      const c = await cagir("POST", "/ders-oturumlari", r.planlama!, govde(h, { baslangicAt: g }), a);
      await a.close();
      expect(c.statusCode).toBe(409);
      expect(c.json()).toEqual({ kod: "OGRETMEN_CAKISMA", parametreler: {} });
    });

    it("farklı öğretmenin aynı saati çakışmaz", async () => {
      const a = await hazirla();
      const b = await hazirla();
      const g = trAn(pazartesi(110), "10:00");
      await olustur(a, { baslangicAt: g });
      await olustur(b, { baslangicAt: g });
    });
  });

  describe("güncelleme (G-07)", () => {
    it("24 saatten uzakta saat serbest: planDegistiAt, seriden ayrılma, kapanış kayar, sürüm artar; aynı değer sürüm artırmaz", async () => {
      const h = await hazirla();
      const o = await olustur(h, { baslangicAt: sonra(100), durum: "yayinda" });
      const yeni = sonra(130);
      const c = await cagir("PUT", `/ders-oturumlari/${o.id}`, r.planlama!, { surum: o.surum, baslangicAt: yeni });
      expect(c.statusCode, c.body).toBe(200);
      const u = c.json().oturum as Oturum;
      expect(u).toMatchObject({ surum: 2, baslangicAt: new Date(yeni).toISOString(), durum: "yayinda" });
      expect(u.planDegistiAt).not.toBeNull();
      expect(Date.parse(u.bitisAt) - Date.parse(u.baslangicAt)).toBe(SAAT);
      expect(Date.parse(u.rezervasyonKapanisAt)).toBe(Date.parse(u.baslangicAt));
      const t = await cagir("PUT", `/ders-oturumlari/${o.id}`, r.planlama!, { surum: 2, baslangicAt: yeni });
      expect(t.json().oturum.surum).toBe(2);
      expect((await denetimler(o.id)).filter((x) => x.eylem === "ders_oturumu.guncellendi")).toHaveLength(1);
    });

    it("24 saatten yakın yayındaki dersin saati gerekçesiz 400 GEREKCE_GEREKLI, gerekçeyle 200; taslakta serbest", async () => {
      const h = await hazirla();
      const o = await olustur(h, { baslangicAt: sonra(20), durum: "yayinda" });
      const yeni = sonra(22);
      const k = await cagir("PUT", `/ders-oturumlari/${o.id}`, r.planlama!, { surum: 1, baslangicAt: yeni });
      expect(k.statusCode).toBe(400);
      expect(k.json().parametreler.kural).toBe("GEREKCE_GEREKLI");
      const c = await cagir("PUT", `/ders-oturumlari/${o.id}`, r.planlama!, { surum: 1, baslangicAt: yeni, gerekce: "Öğretmen talebi" });
      expect(c.statusCode, c.body).toBe(200);
      expect((await denetimler(o.id)).find((x) => x.eylem === "ders_oturumu.guncellendi")?.gerekce).toBe("Öğretmen talebi");
      const t = await olustur(h, { baslangicAt: sonra(30) });
      expect((await cagir("PUT", `/ders-oturumlari/${t.id}`, r.planlama!, { surum: 1, baslangicAt: sonra(31) })).statusCode).toBe(200);
      // 24 saat dışı ders, yakın saate taşınırsa kural eski saate bakar: taşıma serbest, geçmişe taşıma yasak.
      expect((await cagir("PUT", `/ders-oturumlari/${t.id}`, r.planlama!, { surum: 2, baslangicAt: sonra(-2) })).json().parametreler.kural).toBe("GECMIS_ZAMAN");
    });

    it("başlamış yayındaki dersin saati değişmez; iyimser kilit; iptal edilmiş ders güncellenmez", async () => {
      const h = await hazirla();
      const [b] = await sahip<{ id: string }[]>`
        INSERT INTO ders.ders_oturumu (kurs_id, ogretmen_id, baslangic_at, sure_dk, bitis_at, tur, min_kontenjan, max_kontenjan, rezervasyon_kapanis_at, durum, yayinlanma_at)
        VALUES (${h.kurs.id}, ${h.ogretmen.id}, now() - interval '10 minutes', 60, now() + interval '50 minutes', 'grup', 2, 8, now() - interval '10 minutes', 'yayinda', now())
        RETURNING id`;
      const bs = await cagir("PUT", `/ders-oturumlari/${b!.id}`, r.planlama!, { surum: 1, baslangicAt: sonra(50), gerekce: GEREKCE });
      expect(bs.json().parametreler.kural).toBe("OTURUM_BASLAMIS");
      const o = await olustur(h, { baslangicAt: sonra(100) });
      const eski = await cagir("PUT", `/ders-oturumlari/${o.id}`, r.planlama!, { surum: 9, max: 5 });
      expect(eski.statusCode).toBe(409);
      expect(eski.json()).toEqual({ kod: "CAKISMA", parametreler: { guncelSurum: 1 } });
      await cagir("POST", `/ders-oturumlari/${o.id}/iptal`, r.planlama!, { gerekce: GEREKCE });
      const ip = await cagir("PUT", `/ders-oturumlari/${o.id}`, r.planlama!, { surum: 2, max: 5 });
      expect(ip.json().parametreler.kural).toBe("OTURUM_DURUMU_UYGUN_DEGIL");
      expect((await cagir("PUT", `/ders-oturumlari/${YOK}`, r.planlama!, { surum: 1, max: 5 })).statusCode).toBe(404);
      expect((await cagir("PUT", `/ders-oturumlari/${o.id}`, r.planlama!, { surum: 2 })).statusCode).toBe(400);
    });

    it("kontenjan kuralları: max < min ve bireyselde değişim 400; öğretmen değişimi yetkinlik ve çakışmayı denetler", async () => {
      const h = await hazirla();
      const o = await olustur(h, { baslangicAt: sonra(100) });
      expect((await cagir("PUT", `/ders-oturumlari/${o.id}`, r.planlama!, { surum: 1, max: 1 })).json().parametreler.kural).toBe("KONTENJAN_TUTARSIZ");
      const bir = await olustur(h, { baslangicAt: sonra(200), tur: "bireysel" });
      expect((await cagir("PUT", `/ders-oturumlari/${bir.id}`, r.planlama!, { surum: 1, max: 3 })).statusCode).toBe(400);
      const k = await cagir("PUT", `/ders-oturumlari/${o.id}`, r.planlama!, { surum: 1, max: 12, min: 3 });
      expect(k.json().oturum).toMatchObject({ min: 3, max: 12, surum: 2, planDegistiAt: null });

      const baska = await cagir("POST", "/ogretmenler", r.planlama!, {
        adSoyad: "Mert Kaya", eposta: yeniEposta(), telefon: yeniTelefon(), branslar: [h.brans.id], sabitLink: ZOOM, gerekce: GEREKCE,
      });
      const bId = baska.json().ogretmen.id as string;
      const yok = await hazirla();
      expect((await cagir("PUT", `/ders-oturumlari/${o.id}`, r.planlama!, { surum: 2, ogretmenId: yok.ogretmen.id })).json().kod).toBe("OGRETMEN_YETKIN_DEGIL");
      // Yeni öğretmenin aynı saatte dersi var.
      const bd = await cagir("POST", "/ders-oturumlari", r.planlama!, { kursId: h.kurs.id, ogretmenId: bId, baslangicAt: o.baslangicAt });
      expect(bd.statusCode).toBe(201);
      expect((await cagir("PUT", `/ders-oturumlari/${o.id}`, r.planlama!, { surum: 2, ogretmenId: bId })).json().kod).toBe("OGRETMEN_CAKISMA");
      await cagir("POST", `/ders-oturumlari/${bd.json().oturum.id}/iptal`, r.planlama!, { gerekce: GEREKCE });
      const t = await cagir("PUT", `/ders-oturumlari/${o.id}`, r.planlama!, { surum: 2, ogretmenId: bId });
      expect(t.statusCode, t.body).toBe(200);
      expect(t.json().oturum.ogretmenId).toBe(bId);
    });

    it("randevuSayisi kancası (sahte sayım): max randevu sayısının altına inmez; randevulu dersin saati artık önizleme akışıyla değişir (sahte sayım: gerçek randevu yok, çakışan yok; gerçek akış: duzeltme-is-listesi-pg.test.ts)", async () => {
      const h = await hazirla();
      const o = await olustur(h, { baslangicAt: sonra(100), durum: "yayinda" });
      const a = await uygulama({ depolar: depoSar({ randevuSayisi: (async () => 3) as never }) });
      const dus = await cagir("PUT", `/ders-oturumlari/${o.id}`, r.planlama!, { surum: 1, max: 2, min: 1 }, a);
      expect(dus.statusCode).toBe(400);
      expect(dus.json().parametreler).toMatchObject({ kural: "MAX_RANDEVUDAN_AZ", mevcut: 3 });
      expect((await cagir("PUT", `/ders-oturumlari/${o.id}`, r.planlama!, { surum: 1, max: 3 }, a)).statusCode).toBe(200);
      const saat = await cagir("PUT", `/ders-oturumlari/${o.id}`, r.planlama!, { surum: 2, baslangicAt: sonra(120) }, a);
      expect(saat.statusCode, saat.body).toBe(200);
      expect(saat.json().telafiSayisi).toBe(0);
      await a.close();
    });
  });

  describe("yayınlama ve iptal (G-07, G-11, 01/4)", () => {
    it("bağlantı çözülmeden yayınlanmaz; çözülünce yayında; tekrar çağrı değişiklik yapmaz; geçmiş taslak yayınlanmaz", async () => {
      const h = await hazirla({ sabitLink: null });
      const o = await olustur(h);
      const y = await cagir("POST", `/ders-oturumlari/${o.id}/yayinla`, r.planlama!, { surum: 1 });
      expect(y.statusCode).toBe(400);
      expect(y.json().parametreler.kural).toBe("BAGLANTI_YOK");
      const g = await cagir("PUT", `/ders-oturumlari/${o.id}`, r.planlama!, { surum: 1, linkModu: "derse_ozel", ozelLink: OZEL });
      expect(g.statusCode, g.body).toBe(200);
      const c = await cagir("POST", `/ders-oturumlari/${o.id}/yayinla`, r.planlama!, { surum: 2 });
      expect(c.statusCode, c.body).toBe(200);
      expect(c.json().oturum).toMatchObject({ durum: "yayinda", surum: 3 });
      expect((await satir(o.id)).yayinlanma_at).not.toBeNull();
      const t = await cagir("POST", `/ders-oturumlari/${o.id}/yayinla`, r.planlama!, { surum: 3 });
      expect(t.json().oturum.surum).toBe(3);
      expect((await denetimler(o.id)).filter((x) => x.eylem === "ders_oturumu.yayinlandi")).toHaveLength(1);
      expect((await cagir("POST", `/ders-oturumlari/${o.id}/yayinla`, r.planlama!, { surum: 1 })).statusCode).toBe(409);
      const [gecmis] = await sahip<{ id: string }[]>`
        INSERT INTO ders.ders_oturumu (kurs_id, ogretmen_id, baslangic_at, sure_dk, bitis_at, tur, min_kontenjan, max_kontenjan, rezervasyon_kapanis_at, link_modu, ozel_link)
        VALUES (${h.kurs.id}, ${h.ogretmen.id}, now() - interval '3 hours', 60, now() - interval '2 hours', 'grup', 2, 8, now() - interval '3 hours', 'derse_ozel', ${OZEL}) RETURNING id`;
      expect((await cagir("POST", `/ders-oturumlari/${gecmis!.id}/yayinla`, r.planlama!, { surum: 1 })).json().parametreler.kural).toBe("GECMIS_ZAMAN");
    });

    it("taslak yazılırken yetkinlik kapandıysa yayın 409 OGRETMEN_YETKIN_DEGIL (veritabanı tetikleyicisi)", async () => {
      const h = await hazirla();
      const o = await olustur(h);
      const diger = (await cagir("POST", "/branslar", r.planlama!, { ad: benzersiz("Diğer") })).json().brans as { id: string };
      const bd = await cagir("PUT", `/ogretmenler/${h.ogretmen.id}/branslar`, r.planlama!, { branslar: [diger.id], surum: h.ogretmen.surum });
      expect(bd.statusCode, bd.body).toBe(200);
      const y = await cagir("POST", `/ders-oturumlari/${o.id}/yayinla`, r.planlama!, { surum: 1 });
      expect(y.statusCode).toBe(409);
      expect(y.json()).toEqual({ kod: "OGRETMEN_YETKIN_DEGIL", parametreler: {} });
    });

    it("iptal: gerekçe zorunlu; durum + kaynak + gerekçe yazılır; tekrar çağrı ikinci denetim yazmaz; geri dönüş yok", async () => {
      const h = await hazirla();
      const o = await olustur(h, { durum: "yayinda" });
      expect((await cagir("POST", `/ders-oturumlari/${o.id}/iptal`, r.planlama!, {})).statusCode).toBe(400);
      expect((await cagir("POST", `/ders-oturumlari/${o.id}/iptal`, r.planlama!, { gerekce: "  " })).statusCode).toBe(400);
      const c = await cagir("POST", `/ders-oturumlari/${o.id}/iptal`, r.planlama!, { gerekce: "Öğretmen hasta" });
      expect(c.statusCode, c.body).toBe(200);
      expect(c.json().oturum).toMatchObject({ durum: "iptal", surum: 2 });
      expect(await satir(o.id)).toMatchObject({ iptal_kaynak: "yonetim", iptal_gerekce: "Öğretmen hasta" });
      const t = await cagir("POST", `/ders-oturumlari/${o.id}/iptal`, r.planlama!, { gerekce: "Öğretmen hasta" });
      expect(t.json().oturum.surum).toBe(2);
      expect((await denetimler(o.id)).filter((x) => x.eylem === "ders_oturumu.iptal_edildi")).toHaveLength(1);
      expect((await cagir("POST", `/ders-oturumlari/${o.id}/yayinla`, r.planlama!, { surum: 2 })).json().parametreler.kural).toBe("OTURUM_DURUMU_UYGUN_DEGIL");
      expect((await cagir("POST", `/ders-oturumlari/${YOK}/iptal`, r.planlama!, { gerekce: GEREKCE })).statusCode).toBe(404);
      const [tm] = await sahip<{ id: string }[]>`
        INSERT INTO ders.ders_oturumu (kurs_id, ogretmen_id, baslangic_at, sure_dk, bitis_at, tur, min_kontenjan, max_kontenjan, rezervasyon_kapanis_at, durum, yayinlanma_at, tamamlanma_at)
        VALUES (${h.kurs.id}, ${h.ogretmen.id}, now() - interval '3 hours', 60, now() - interval '2 hours', 'grup', 2, 8, now() - interval '3 hours', 'tamamlandi', now() - interval '4 hours', now()) RETURNING id`;
      expect((await cagir("POST", `/ders-oturumlari/${tm!.id}/iptal`, r.planlama!, { gerekce: GEREKCE })).json().parametreler.kural).toBe("OTURUM_DURUMU_UYGUN_DEGIL");
    });
  });

  describe("haftalık seri (G-06, 02/7)", () => {
    const seriGovde = (h: H, ek: Record<string, unknown> = {}) => ({
      kursId: h.kurs.id, ogretmenId: h.ogretmen.id, ilkGun: pazartesi(120), yerelSaat: "10:00", haftaSayisi: 4, ...ek,
    });

    it("önizleme yan etkisiz; 4 tarih İstanbul duvar saatinde (10:00 TR = 07:00Z); çakışan tarih işaretli", async () => {
      const h = await hazirla();
      const ilk = pazartesi(120);
      const cak = await olustur(h, { baslangicAt: trAn(gunEkle(ilk, 14), "10:30") });
      const once = (await sahip<{ n: number }[]>`SELECT count(*)::int AS n FROM ders.ders_serisi WHERE ogretmen_id = ${h.ogretmen.id}`)[0]!.n;
      const c = await cagir("POST", "/ders-serileri/onizleme", r.planlama!, seriGovde(h));
      expect(c.statusCode, c.body).toBe(200);
      const o = c.json() as { sureDk: number; tarihler: { sira: number; baslangicAt: string; cakisma: { dersAd: string } | null }[] };
      expect(o.tarihler.map((t) => t.sira)).toEqual([1, 2, 3, 4]);
      expect(o.tarihler[0]!.baslangicAt).toBe(`${ilk}T07:00:00.000Z`);
      expect(o.tarihler[3]!.baslangicAt).toBe(`${gunEkle(ilk, 21)}T07:00:00.000Z`);
      expect(o.tarihler.map((t) => t.cakisma !== null)).toEqual([false, false, true, false]);
      expect(o.tarihler[2]!.cakisma).toMatchObject({ dersAd: h.kurs.ad, baslangicAt: cak.baslangicAt });
      expect((await sahip<{ n: number }[]>`SELECT count(*)::int AS n FROM ders.ders_serisi WHERE ogretmen_id = ${h.ogretmen.id}`)[0]!.n).toBe(once);
      expect((await denetimler(h.ogretmen.id)).filter((x) => x.eylem.startsWith("ders_serisi"))).toHaveLength(0);
    });

    it("çakışanlar atlanır, kalanı tek seri kimliğiyle oluşur (seri_sira boşluklu); tek denetim", async () => {
      const h = await hazirla();
      const ilk = pazartesi(130);
      await olustur(h, { baslangicAt: trAn(gunEkle(ilk, 14), "10:00") });
      const c = await cagir("POST", "/ders-serileri", r.planlama!, seriGovde(h, { ilkGun: ilk, kapanisOnceDk: 60 }));
      expect(c.statusCode, c.body).toBe(201);
      const s = c.json() as { seriId: string; oturumlar: Oturum[]; atlananlar: { sira: number; neden: string }[] };
      expect(s.oturumlar.map((x) => x.seriSira)).toEqual([1, 2, 4]);
      expect(s.atlananlar).toMatchObject([{ sira: 3, neden: "CAKISMA" }]);
      expect(new Set(s.oturumlar.map((x) => x.seriId))).toEqual(new Set([s.seriId]));
      expect(s.oturumlar.every((x) => x.durum === "taslak" && !x.seridenAyrildi)).toBe(true);
      expect(Date.parse(s.oturumlar[0]!.baslangicAt) - Date.parse(s.oturumlar[0]!.rezervasyonKapanisAt)).toBe(SAAT);
      const [sr] = await sahip<{ hafta_sayisi: number; sure_dk: number }[]>`SELECT hafta_sayisi, sure_dk FROM ders.ders_serisi WHERE id = ${s.seriId}`;
      expect(sr).toMatchObject({ hafta_sayisi: 4, sure_dk: 60 });
      const den = (await denetimler(s.seriId)).filter((x) => x.eylem === "ders_serisi.olusturuldu");
      expect(den).toHaveLength(1);
      expect(den[0]!.sonra).toMatchObject({ oturumSayisi: 3, atlananSayisi: 1 });
    });

    it("siralar yalnız seçilenleri yazar; hepsi çakışırsa 409; 1 ve 17 hafta 400; geçmiş başlangıç 400", async () => {
      const h = await hazirla();
      const ilk = pazartesi(140);
      const c = await cagir("POST", "/ders-serileri", r.planlama!, seriGovde(h, { ilkGun: ilk, siralar: [2, 4] }));
      expect(c.json().oturumlar.map((x: Oturum) => x.seriSira)).toEqual([2, 4]);
      const hepsi = await cagir("POST", "/ders-serileri", r.planlama!, seriGovde(h, { ilkGun: ilk, siralar: [2, 4] }));
      expect(hepsi.statusCode).toBe(409);
      expect(hepsi.json().kod).toBe("OGRETMEN_CAKISMA");
      expect((await cagir("POST", "/ders-serileri", r.planlama!, seriGovde(h, { haftaSayisi: 1 }))).statusCode).toBe(400);
      expect((await cagir("POST", "/ders-serileri", r.planlama!, seriGovde(h, { haftaSayisi: 17 }))).statusCode).toBe(400);
      expect((await cagir("POST", "/ders-serileri", r.planlama!, seriGovde(h, { siralar: [] }))).statusCode).toBe(400);
      expect((await cagir("POST", "/ders-serileri", r.planlama!, seriGovde(h, { yerelSaat: "25:00" }))).statusCode).toBe(400);
      const gec = await cagir("POST", "/ders-serileri/onizleme", r.planlama!, seriGovde(h, { ilkGun: gunEkle(new Date().toISOString().slice(0, 10), -3) }));
      expect(gec.json().parametreler.kural).toBe("GECMIS_ZAMAN");
    });

    it("tek işlem: ortada hata olursa seri ve tüm oturumlar geri alınır", async () => {
      const h = await hazirla();
      let n = 0;
      const gercek = d.dersOturumu;
      const a = await uygulama({
        depolar: depoSar({ ekle: ((...x: Parameters<DersOturumuDeposu["ekle"]>) => (++n === 3 ? Promise.reject(new Error("deneme hatası")) : gercek.ekle(...x))) as never }),
      });
      const c = await cagir("POST", "/ders-serileri", r.planlama!, seriGovde(h, { ilkGun: pazartesi(150) }), a);
      await a.close();
      expect(c.statusCode).toBe(500);
      expect((await sahip<{ n: number }[]>`SELECT count(*)::int AS n FROM ders.ders_serisi WHERE ogretmen_id = ${h.ogretmen.id}`)[0]!.n).toBe(0);
      expect((await sahip<{ n: number }[]>`SELECT count(*)::int AS n FROM ders.ders_oturumu WHERE ogretmen_id = ${h.ogretmen.id}`)[0]!.n).toBe(0);
    });

    it("yayında seri: bağlantı yoksa 400; seride tek dersin saati değişince seriden ayrılır, seri kimliği izde kalır", async () => {
      const bos = await hazirla({ sabitLink: null });
      expect((await cagir("POST", "/ders-serileri", r.planlama!, seriGovde(bos, { durum: "yayinda" }))).json().parametreler.kural).toBe("BAGLANTI_YOK");
      const h = await hazirla();
      const s = (await cagir("POST", "/ders-serileri", r.planlama!, seriGovde(h, { ilkGun: pazartesi(160), durum: "yayinda" }))).json() as { seriId: string; oturumlar: Oturum[] };
      expect(s.oturumlar.every((x) => x.durum === "yayinda")).toBe(true);
      const o = s.oturumlar[1]!;
      const c = await cagir("PUT", `/ders-oturumlari/${o.id}`, r.planlama!, { surum: o.surum, baslangicAt: new Date(Date.parse(o.baslangicAt) + SAAT).toISOString() });
      expect(c.statusCode, c.body).toBe(200);
      expect(c.json().oturum).toMatchObject({ seriId: s.seriId, seridenAyrildi: true });
    });

    it("yetki: önizleme ve oluşturma yalnız takvim.duzenle", async () => {
      const h = await hazirla();
      for (const rol of ["destek", "finans", "ogretmen", "ogrenci"]) {
        expect((await cagir("POST", "/ders-serileri/onizleme", r[rol]!, seriGovde(h))).statusCode, rol).toBe(403);
        expect((await cagir("POST", "/ders-serileri", r[rol]!, seriGovde(h))).statusCode, rol).toBe(403);
      }
      expect((await cagir("POST", "/ders-serileri/onizleme", null, seriGovde(h))).statusCode).toBe(401);
    });
  });

  describe("takvim (G-08, 02/10)", () => {
    it("İstanbul gün sınırı: 23:30 TR bugüne, 00:30 TR (UTC'de önceki gün) ertesi güne düşer; hafta pazartesi başlar", async () => {
      const h = await hazirla();
      const pzt = pazartesi(170);
      const pazar = gunEkle(pzt, -1);
      const a = await olustur(h, { baslangicAt: trAn(pazar, "23:30") });
      const b = await olustur(h, { baslangicAt: trAn(pzt, "00:30") });
      const sorgu = async (q: string) => {
        const c = await cagir("GET", `/ders-oturumlari?ogretmenId=${h.ogretmen.id}&${q}`, r.finans!);
        expect(c.statusCode, c.body).toBe(200);
        return c.json() as { oturumlar: Oturum[]; baslangicAt: string; bitisAt: string; kesildi: boolean };
      };
      const pg = await sorgu(`gun=${pazar}`);
      expect(pg.oturumlar.map((x) => x.id)).toEqual([a.id]);
      expect(pg.baslangicAt).toBe(`${gunEkle(pazar, -1)}T21:00:00.000Z`);
      expect(pg.bitisAt).toBe(`${pazar}T21:00:00.000Z`);
      expect((await sorgu(`gun=${pzt}`)).oturumlar.map((x) => x.id)).toEqual([b.id]);
      expect((await sorgu(`hafta=${pazar}`)).oturumlar.map((x) => x.id)).toEqual([a.id]);
      expect((await sorgu(`hafta=${gunEkle(pzt, 3)}`)).oturumlar.map((x) => x.id)).toEqual([b.id]);
      const aralik = await sorgu(`baslangic=${encodeURIComponent(a.baslangicAt)}&bitis=${encodeURIComponent(new Date(Date.parse(b.baslangicAt) + 1).toISOString())}`);
      expect(aralik.oturumlar.map((x) => x.id)).toEqual([a.id, b.id]);
      // Başlangıç dahil, bitiş hariç.
      expect((await sorgu(`baslangic=${encodeURIComponent(a.baslangicAt)}&bitis=${encodeURIComponent(b.baslangicAt)}`)).oturumlar.map((x) => x.id)).toEqual([a.id]);
    });

    it("süzgeçler: öğretmen, kurs, durum; aralık hataları 400; okuma yetkisi", async () => {
      const h = await hazirla();
      const pzt = pazartesi(180);
      const yay = await olustur(h, { baslangicAt: trAn(pzt, "10:00"), durum: "yayinda" });
      const tas = await olustur(h, { baslangicAt: trAn(pzt, "12:00") });
      const q = (s: string) => cagir("GET", `/ders-oturumlari?gun=${pzt}&ogretmenId=${h.ogretmen.id}${s}`, r.destek!);
      expect((await q("")).json().oturumlar.map((x: Oturum) => x.id)).toEqual([yay.id, tas.id]);
      expect((await q("&durum=taslak")).json().oturumlar.map((x: Oturum) => x.id)).toEqual([tas.id]);
      expect((await q(`&kursId=${YOK}`)).json().oturumlar).toEqual([]);
      expect((await q("&durum=bilinmez")).statusCode).toBe(400);
      expect((await q("&baska=1")).statusCode).toBe(400);
      for (const kotu of ["", `?gun=${pzt}&hafta=${pzt}`, "?baslangic=2030-01-01T00:00:00Z", `?baslangic=2030-01-01T00:00:00Z&bitis=2030-04-01T00:00:00Z`, "?gun=2030-13-40"]) {
        const c = await cagir("GET", `/ders-oturumlari${kotu}`, r.planlama!);
        expect(c.statusCode, kotu).toBe(400);
      }
      expect((await cagir("GET", "/ders-oturumlari", r.planlama!)).json().parametreler.kural).toBe("ARALIK_GECERSIZ");
      for (const rol of ["ogretmen", "ogrenci"]) expect((await cagir("GET", `/ders-oturumlari?gun=${pzt}`, r[rol]!)).statusCode, rol).toBe(403);
      expect((await cagir("GET", `/ders-oturumlari?gun=${pzt}`, null)).statusCode).toBe(401);
    });
  });

  describe("bağlantı (G-16, karar 04/24)", () => {
    it("derse özel bağlantı sabit odadan önce gelir; değer yalnız ayrıntıda ve ogretmen.goruntule sahibine; Finans göremez; liste/yazma yanıtı değer taşımaz; görüntüleme denetime yazılır, değer yazılmaz", async () => {
      const h = await hazirla();
      const sabit = await olustur(h, { baslangicAt: trAn(pazartesi(190), "10:00") });
      const ozel = await olustur(h, { baslangicAt: trAn(pazartesi(190), "12:00"), linkModu: "derse_ozel", ozelLink: OZEL });
      const l = await cagir("GET", `/ders-oturumlari?gun=${pazartesi(190)}&ogretmenId=${h.ogretmen.id}`, r.planlama!);
      expect(l.body).not.toMatch(/zoom\.us|meet\.google/);
      expect(l.json().oturumlar.every((x: Oturum & { baglantiVar: boolean }) => x.baglantiVar)).toBe(true);
      for (const rol of ["super_yonetici", "yonetici", "planlama", "destek"]) {
        expect((await cagir("GET", `/ders-oturumlari/${sabit.id}`, r[rol]!)).json().oturum.baglanti, rol).toBe(ZOOM);
        expect((await cagir("GET", `/ders-oturumlari/${ozel.id}`, r[rol]!)).json().oturum.baglanti, rol).toBe(OZEL);
      }
      const f = await cagir("GET", `/ders-oturumlari/${ozel.id}`, r.finans!);
      expect(f.statusCode).toBe(200);
      expect(f.json().oturum).toMatchObject({ baglanti: null, baglantiVar: true });
      expect(f.body).not.toMatch(/meet\.google/);
      const den = (await denetimler(ozel.id)).filter((x) => x.eylem === "ders_oturumu.baglanti_goruntulendi");
      expect(den).toHaveLength(4);
      expect(JSON.stringify(den)).not.toMatch(/meet\.google|https/);
      expect((await cagir("GET", `/ders-oturumlari/${YOK}`, r.planlama!)).statusCode).toBe(404);
      expect((await cagir("GET", "/ders-oturumlari/xyz", r.planlama!)).statusCode).toBe(404);
    });

    it("sabit oda değişince gelecek derslere yansır (okumada çözülür)", async () => {
      const h = await hazirla();
      const o = await olustur(h);
      const yeni = "https://us02web.zoom.us/j/999";
      const pu = await cagir("PUT", `/ogretmenler/${h.ogretmen.id}`, r.planlama!, { sabitLink: yeni, surum: h.ogretmen.surum, gerekce: GEREKCE });
      expect(pu.statusCode, pu.body).toBe(200);
      expect((await cagir("GET", `/ders-oturumlari/${o.id}`, r.planlama!)).json().oturum.baglanti).toBe(yeni);
    });

    it("güncellemede özel bağlantıya geçiş seriden ayırır, kötü alan adı 400, mod olmadan değer 400", async () => {
      const h = await hazirla();
      const o = await olustur(h);
      expect((await cagir("PUT", `/ders-oturumlari/${o.id}`, r.planlama!, { surum: 1, ozelLink: OZEL })).statusCode).toBe(400);
      expect((await cagir("PUT", `/ders-oturumlari/${o.id}`, r.planlama!, { surum: 1, linkModu: "derse_ozel", ozelLink: "http://zoom.us/j/1" })).statusCode).toBe(400);
      const c = await cagir("PUT", `/ders-oturumlari/${o.id}`, r.planlama!, { surum: 1, linkModu: "derse_ozel", ozelLink: OZEL });
      expect(c.json().oturum).toMatchObject({ linkModu: "derse_ozel", surum: 2 });
      const g = await cagir("PUT", `/ders-oturumlari/${o.id}`, r.planlama!, { surum: 2, linkModu: "ogretmen_sabit" });
      expect(g.json().oturum.linkModu).toBe("ogretmen_sabit");
      expect((await satir(o.id)).ozel_link).toBeNull();
      expect(JSON.stringify(await denetimler(o.id))).not.toMatch(/meet\.google|https/);
    });
  });

  describe("öğretmen pasifleştirme kapanışı (G-02)", () => {
    it("başlangıcı gelecekte taslak/yayında dersi olan öğretmen pasifleşemez, dersler listelenir; iptalden sonra pasifleşir; geçmiş ders engellemez", async () => {
      const h = await hazirla();
      const y = await olustur(h, { baslangicAt: sonra(100), durum: "yayinda" });
      const t = await olustur(h, { baslangicAt: sonra(200) });
      await sahip`
        INSERT INTO ders.ders_oturumu (kurs_id, ogretmen_id, baslangic_at, sure_dk, bitis_at, tur, min_kontenjan, max_kontenjan, rezervasyon_kapanis_at, durum, yayinlanma_at, tamamlanma_at)
        VALUES (${h.kurs.id}, ${h.ogretmen.id}, now() - interval '3 hours', 60, now() - interval '2 hours', 'grup', 2, 8, now() - interval '3 hours', 'tamamlandi', now() - interval '4 hours', now())`;
      const c = await cagir("POST", `/ogretmenler/${h.ogretmen.id}/pasiflestir`, r.planlama!, { gerekce: GEREKCE });
      expect(c.statusCode).toBe(400);
      expect(c.json().parametreler).toMatchObject({ kural: "OGRETMEN_GELECEK_DERS_VAR", dersSayisi: 2 });
      expect((c.json().parametreler.dersler as { id: string }[]).map((x) => x.id)).toEqual([y.id, t.id]);
      expect((await sahip<{ durum: string }[]>`SELECT durum FROM kisi.ogretmen_profili WHERE id = ${h.ogretmen.id}`)[0]!.durum).toBe("aktif");
      for (const o of [y, t]) await cagir("POST", `/ders-oturumlari/${o.id}/iptal`, r.planlama!, { gerekce: GEREKCE });
      const p = await cagir("POST", `/ogretmenler/${h.ogretmen.id}/pasiflestir`, r.planlama!, { gerekce: GEREKCE });
      expect(p.statusCode, p.body).toBe(200);
      expect(p.json().ogretmen.durum).toBe("pasif");
    });

    it("yarış: ders açma ile pasifleştirme eşzamanlı; ikisi birden başarılı olamaz", async () => {
      for (let i = 0; i < 4; i += 1) {
        const h = await hazirla();
        const [ac, pas] = await Promise.all([
          cagir("POST", "/ders-oturumlari", r.planlama!, govde(h, { baslangicAt: sonra(100) })),
          cagir("POST", `/ogretmenler/${h.ogretmen.id}/pasiflestir`, r.planlama!, { gerekce: GEREKCE }),
        ]);
        expect([201, 400], `${ac.body}`).toContain(ac.statusCode);
        expect([200, 400], `${pas.body}`).toContain(pas.statusCode);
        expect(ac.statusCode === 201 && pas.statusCode === 200, "ders açıldı ve öğretmen pasifleşti").toBe(false);
        if (ac.statusCode === 400) expect(ac.json().parametreler.kural).toBe("OGRETMEN_PASIF");
        else expect(pas.json().parametreler.kural).toBe("OGRETMEN_GELECEK_DERS_VAR");
      }
    });
  });

  describe("uygulama rolü en az yetki (0013 + grants)", () => {
    const yetki = async (t: string, y: string) => (await sql<{ v: boolean }[]>`SELECT has_table_privilege(current_user, ${t}, ${y}) AS v`)[0]!.v;
    const sutunYetki = async (t: string, y: string) => (await sql<{ v: boolean }[]>`SELECT has_any_column_privilege(current_user, ${t}, ${y}) AS v`)[0]!.v;
    it("ders_oturumu: okur, ekler; yalnız izinli sütunları günceller (tür, oluşturan, seri_id yok); silemez", async () => {
      expect(await yetki("ders.ders_oturumu", "SELECT")).toBe(true);
      expect(await yetki("ders.ders_oturumu", "INSERT")).toBe(true);
      expect(await sutunYetki("ders.ders_oturumu", "UPDATE")).toBe(true);
      for (const kolon of ["tur", "olusturan_id", "seri_id"]) {
        expect((await sql<{ v: boolean }[]>`SELECT has_column_privilege(current_user, 'ders.ders_oturumu'::regclass, ${kolon}::text, 'UPDATE') AS v`)[0]!.v, kolon).toBe(false);
      }
      for (const y of ["DELETE", "TRUNCATE"]) expect(await yetki("ders.ders_oturumu", y), y).toBe(false);
    });
    it("ders_serisi: okur, ekler; güncellemez, silemez", async () => {
      for (const y of ["SELECT", "INSERT"]) expect(await yetki("ders.ders_serisi", y), y).toBe(true);
      for (const y of ["UPDATE", "DELETE", "TRUNCATE"]) expect(await yetki("ders.ders_serisi", y), y).toBe(false);
    });
  });
});
