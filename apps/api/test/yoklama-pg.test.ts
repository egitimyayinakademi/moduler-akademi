import { randomInt, randomUUID } from "node:crypto";
import { resolve } from "node:path";
import type { FastifyInstance } from "fastify";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { havuzOlustur, type Sql } from "../src/cekirdek/db";
import type { YetkiKimligi } from "../src/cekirdek/yetki";
import { buildApp } from "../src/app";
import { type Depolar, pgDepolari } from "../src/depolar";
import type { KodGonderici } from "../src/moduller/kimlik/kod-gonderici";
import type { OturumAyarlari } from "../src/moduller/kimlik/oturum-servis";
import { parolaOzetle } from "../src/moduller/kimlik/parola";
import { TEST_AKTOR_AYARI, testAktoruHazirla } from "./test-aktor";

// Kabul ölçütü: G-17..G-20, karar 14, L-13, L-28. Gerçek PostgreSQL (akademi_test, uygulama rolü). Her test kendi branş/kurs/öğretmen/öğrenci verisini kurar.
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
if (!SAHIP_URL) console.warn("[yoklama-pg.test] DATABASE_TEST_URL/DATABASE_MIGRATE_URL yok: gerçek PostgreSQL testleri ATLANDI.");

const PAROLA = "Test-parola-1";
const COK = { limit: 1_000_000, pencereSn: 900 };
const AYAR: Partial<OturumAyarlari> = {
  sinirlar: { giris_hesap: COK, giris_hesap_ip: COK, giris_ip: COK, kod_ip: COK, yeniden_hesap: COK, davet_ip: COK, kod_telefon: COK, parola_ip: COK, parola_hesap: COK },
};
const YOK = "00000000-0000-4000-8000-000000000000";
const yeniTelefon = () => `+905${String(randomInt(1e9)).padStart(9, "0")}`;
const yeniEposta = () => `y.${randomUUID().slice(0, 12)}@ornek.test`;
const benzersiz = (on: string) => `${on} ${randomUUID().slice(0, 8)}`;
const GEREKCE = "Test gerekçesi";
const ZOOM = "https://zoom.us/j/1234567890";
const SAAT = 3_600_000;
const sonra = (saat: number) => new Date(Date.now() + saat * SAAT).toISOString();
const istanbulGunu = (iso: string) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: "Europe/Istanbul" });

class Gonderici implements KodGonderici {
  readonly yalnizGelistirme = false;
  async gonder() { /* kod kullanılmıyor */ }
}

type Kayit = { randevuId: string; ogrenciAd: string; yasSinifi: string; durum: string; yoklama: { durum: string; surum: number } | null };
type Ders = { id: string; durum: string; kayitSayisi: number; yoklamaEksik: number; yoklamaBitisAt: string; iptalKaynak: string | null; eylemler: { yoklamaGirilebilir: boolean; yapamadim: boolean; derseGir: boolean } };

describe.skipIf(!SAHIP_URL)("öğretmen dersi: program, yoklama + tamamlama, yapamadım (gerçek PostgreSQL, uygulama rolü)", () => {
  let sql: Sql;
  let sahip: postgres.Sql;
  let d: Depolar;
  let app: FastifyInstance;
  let ozet = "";
  let tanimG = "";
  const r: Record<string, string> = {};

  async function cozucu(id: string, reauth: boolean): Promise<YetkiKimligi | null> {
    const [y] = await sql<{ turler: string[]; personel_roller: string[]; izinler: string[] }[]>`
      SELECT turler, personel_roller, izinler FROM kimlik.kullanici_yetki WHERE kullanici_id = ${id}`;
    return y ? {
      kullaniciId: id, turler: y.turler as YetkiKimligi["turler"], personelRolleri: y.personel_roller as YetkiKimligi["personelRolleri"],
      izinler: y.izinler, yenidenDogrulamaGecerli: reauth,
    } : null;
  }

  async function kullanici(rol: string): Promise<string> {
    const [k] = await sql<{ id: string }[]>`
      INSERT INTO kimlik.kullanici (eposta, telefon, parola_hash, ad, soyad, durum)
      VALUES (${yeniEposta()}, ${yeniTelefon()}, ${ozet}, 'Ayşe', 'Test', 'aktif') RETURNING id`;
    await sql`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES (${k!.id}, ${rol})`;
    return k!.id;
  }

  const bas = (id: string | null | undefined) => (id ? { "x-test-kullanici": id } : {});
  const istek = (yontem: "GET" | "POST", url: string, aktor: string | null | undefined, govde?: unknown, anahtar?: string | null) =>
    app.inject({
      method: yontem, url,
      headers: { ...bas(aktor), ...(yontem === "POST" && anahtar !== null ? { "idempotency-key": anahtar ?? randomUUID() } : {}) },
      ...(govde === undefined ? {} : { payload: govde as object }),
    });

  /** Branş + öğretmen (hesaplı, aktif: kimlik `og.kid`) + grup kursu. */
  async function hazirla() {
    const brans = (await istek("POST", "/branslar", r.planlama!, { ad: benzersiz("Branş") })).json().brans as { id: string };
    const og = await istek("POST", "/ogretmenler", r.planlama!, {
      adSoyad: "Fatma Nur Demir", eposta: yeniEposta(), telefon: yeniTelefon(), branslar: [brans.id], sabitLink: ZOOM, gerekce: GEREKCE,
    });
    expect(og.statusCode, og.body).toBe(201);
    const ogretmen = og.json().ogretmen as { id: string };
    const [k] = await sahip<{ kullanici_id: string }[]>`SELECT kullanici_id FROM kisi.ogretmen_profili WHERE id = ${ogretmen.id}`;
    await sahip`UPDATE kimlik.kullanici SET durum = 'aktif' WHERE id = ${k!.kullanici_id}`;
    const kurs = (await istek("POST", "/kurslar", r.planlama!, {
      bransId: brans.id, ad: benzersiz("Kurs"), varsayilanTur: "grup", varsayilanSureDk: 60, varsayilanMin: 1, varsayilanMax: 8,
    })).json().kurs as { id: string };
    return { brans, ogretmen: { id: ogretmen.id, kid: k!.kullanici_id }, kurs };
  }
  type H = Awaited<ReturnType<typeof hazirla>>;
  const ders = async (h: H, ek: Record<string, unknown> = {}) => {
    const c = await istek("POST", "/ders-oturumlari", r.planlama!, { kursId: h.kurs.id, ogretmenId: h.ogretmen.id, baslangicAt: sonra(100), durum: "yayinda", ...ek });
    expect(c.statusCode, c.body).toBe(201);
    return c.json().oturum as { id: string; baslangicAt: string; bitisAt: string };
  };
  /** Dersin saatini kaydırır: `dkOnce` dakika önce başlamış (negatif: ileride). Süre 60 dk. */
  const zamanla = (oturumId: string, dkOnce: number) => sahip`
    UPDATE ders.ders_oturumu SET baslangic_at = now() - make_interval(mins => ${dkOnce}),
      bitis_at = now() - make_interval(mins => ${dkOnce}) + make_interval(mins => sure_dk),
      rezervasyon_kapanis_at = now() - make_interval(mins => ${dkOnce}) WHERE id = ${oturumId}`;

  async function ogrenci(ek: { dogum?: string; hesap?: boolean } = {}) {
    const kid = ek.hesap === false ? null : await kullanici("ogrenci");
    const [p] = await sahip<{ id: string }[]>`
      INSERT INTO kisi.ogrenci_profili (kullanici_id, ad, soyad, dogum_tarihi, hesap_durumu)
      VALUES (${kid}, ${"Öğr" + randomUUID().slice(0, 6)}, 'Deneme', ${ek.dogum ?? "2005-01-01"}::date, ${kid ? "aktif" : "girissiz"}) RETURNING id`;
    return { kid, id: p!.id };
  }
  async function paket(ogrenciId: string, hak = 3) {
    const [p] = await sahip<{ id: string }[]>`
      INSERT INTO paket.ogrenci_paketi (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, net_tutar_kurus, baslangic_at, bitis_at)
      VALUES (${ogrenciId}, ${tanimG}, ${hak}, ${hak * 10000}, now() - interval '1 day', now() + interval '30 days') RETURNING id`;
    await sahip`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, odeme_id) VALUES (${p!.id}, 'verildi', ${hak}, ${randomUUID()})`;
    return p!.id;
  }
  const bakiye = async (paketId: string) => (await sahip<{ b: number }[]>`SELECT bakiye::int AS b FROM paket.hak_bakiye WHERE ogrenci_paketi_id = ${paketId}`)[0]!.b;
  /** Gelecekteki derse (henüz kaydırılmamış) öğrenci randevusu: hesaplıysa kendi adına, değilse yönetim adına. */
  async function randevu(oturumId: string, og: { kid: string | null; id: string }) {
    const p = await paket(og.id);
    const c = og.kid
      ? await istek("POST", "/randevularim", og.kid, { oturumId })
      : await istek("POST", "/randevular", r.planlama!, { oturumId, ogrenciId: og.id });
    expect(c.statusCode, c.body).toBe(201);
    return { id: c.json().randevu.id as string, paket: p, og };
  }
  /** Hazır ders: `n` hesaplı öğrenci randevulu, `dkOnce` dakika önce başlamış. */
  async function kurulu(n: number, dkOnce: number, ek: { hesapsiz?: boolean } = {}) {
    const h = await hazirla();
    const o = await ders(h);
    const rv: Awaited<ReturnType<typeof randevu>>[] = [];
    for (let i = 0; i < n; i++) rv.push(await randevu(o.id, await ogrenci(ek.hesapsiz && i === 0 ? { hesap: false, dogum: "2016-05-05" } : {})));
    await zamanla(o.id, dkOnce);
    return { h, o, rv };
  }
  const tamamla = (aktor: string, oturumId: string, yoklama: { randevuId: string; durum: string }[], anahtar?: string) =>
    istek("POST", `/ogretmen/dersler/${oturumId}/tamamla`, aktor, { yoklama }, anahtar);
  const hepsiKatildi = (rv: { id: string }[]) => rv.map((x) => ({ randevuId: x.id, durum: "katildi" }));
  const oturumSatiri = async (id: string) => (await sahip<{ durum: string; iptal_kaynak: string | null; tamamlanma_at: Date | null }[]>`SELECT durum, iptal_kaynak, tamamlanma_at FROM ders.ders_oturumu WHERE id = ${id}`)[0]!;
  const randevuDurumu = async (id: string) => (await sahip<{ durum: string }[]>`SELECT durum FROM ders.randevu WHERE id = ${id}`)[0]!.durum;
  const yoklamalar = (oturumId: string) => sahip<{ randevu_id: string; surum: number; durum: string; duzeltme: boolean; giren_id: string }[]>`
    SELECT y.randevu_id, y.surum, y.durum, y.duzeltme, y.giren_id FROM ders.yoklama y JOIN ders.randevu r ON r.id = y.randevu_id WHERE r.oturum_id = ${oturumId} ORDER BY y.olusma_at, y.id`;
  const telafiSayilari = async (oturumId: string) => (await sahip<{ paket: number; defter: number; olay: number }[]>`
    SELECT (SELECT count(*)::int FROM paket.ogrenci_paketi p JOIN ders.randevu r ON r.id = p.kaynak_randevu_id WHERE r.oturum_id = ${oturumId}) AS paket,
           (SELECT count(*)::int FROM paket.hak_defteri h JOIN ders.randevu r ON r.id = h.randevu_id WHERE r.oturum_id = ${oturumId} AND h.tur = 'telafi') AS defter,
           (SELECT count(*)::int FROM ders.iptal_olayi i WHERE i.oturum_id = ${oturumId}) AS olay`)[0]!;
  const defterSayisi = async (oturumId: string) => (await sahip<{ n: number }[]>`
    SELECT count(*)::int AS n FROM paket.hak_defteri h JOIN ders.randevu r ON r.id = h.randevu_id WHERE r.oturum_id = ${oturumId}`)[0]!.n;

  beforeAll(async () => {
    sql = havuzOlustur({ url: URL_!, enFazla: 25, baglantiAyarlari: TEST_AKTOR_AYARI });
    sahip = postgres(SAHIP_URL!, { max: 4, onnotice: () => {} });
    await testAktoruHazirla(sahip as unknown as import("postgres").Sql);
    d = pgDepolari(sql);
    ozet = await parolaOzetle(PAROLA, { N: 2 ** 10, r: 8, p: 1 });
    const [t] = await sahip<{ id: string }[]>`
      INSERT INTO paket.paket_tanimi (kod, ad, tur, ders_sayisi, gecerlilik_gun, fiyat_kurus) VALUES (${`YT-${randomUUID().slice(0, 8)}`}, 'Yoklama test grup', 'grup', 10, 90, 100000) RETURNING id`;
    tanimG = t!.id;
    app = await buildApp({
      sql, depolar: d, oturum: { gonderici: new Gonderici(), sql, ayarlar: AYAR },
      kimlikCozucu: (i) => {
        const id = i.headers["x-test-kullanici"];
        return typeof id === "string" ? cozucu(id, true) : null;
      },
    });
    for (const rol of ["super_yonetici", "yonetici", "planlama", "destek", "finans", "ogretmen"]) r[rol] = await kullanici(rol);
  }, 60_000);
  afterAll(async () => {
    await app?.close();
    await sql?.end({ timeout: 5 });
    await sahip?.end({ timeout: 5 });
  });

  describe("G-17: program ve ayrıntı", () => {
    it("öğretmen kendi dersini gün ve hafta programında görür; taslak ve başkasının dersi yok; yanıtta bağlantı, iletişim, öğrenci kimliği yok", async () => {
      const h = await hazirla();
      const h2 = await hazirla();
      const o = await ders(h, { baslangicAt: sonra(30) });
      const taslak = await ders(h, { baslangicAt: sonra(50), durum: "taslak" });
      const baskasi = await ders(h2, { baslangicAt: sonra(30) });
      const gun = istanbulGunu(o.baslangicAt);

      const g = await istek("GET", `/ogretmen/dersler?gun=${gun}`, h.ogretmen.kid);
      expect(g.statusCode, g.body).toBe(200);
      const idler = (g.json().dersler as Ders[]).map((x) => x.id);
      expect(idler).toContain(o.id);
      expect(idler).not.toContain(baskasi.id);
      expect(idler).not.toContain(taslak.id);
      const hf = await istek("GET", `/ogretmen/dersler?hafta=${gun}`, h.ogretmen.kid);
      expect((hf.json().dersler as Ders[]).map((x) => x.id)).toContain(o.id);
      expect((await istek("GET", "/ogretmen/dersler", h.ogretmen.kid)).statusCode).toBe(200); // varsayılan: bugün
      expect((await istek("GET", `/ogretmen/dersler?gun=${gun}&hafta=${gun}`, h.ogretmen.kid)).statusCode).toBe(400);
      expect((await istek("GET", "/ogretmen/dersler?ogretmenId=" + h2.ogretmen.id, h.ogretmen.kid)).statusCode).toBe(400);
      expect(g.body).not.toMatch(/zoom|https|telefon|eposta|dogum|ogrenciId|paket|odeme/i);
    });

    it("ayrıntıda kayıtlar ad + yaş sınıfı; 13 yaş altı hesapsız öğrenci görünür; telefon, doğum tarihi, veli, paket, bağlantı yok", async () => {
      const { h, o } = await kurulu(2, -50, { hesapsiz: true });
      // İlk öğrenci 13 yaş altı (hesapsız, yönetim adına); ikincisi hesaplı yetişkin.
      const c = await istek("GET", `/ogretmen/dersler/${o.id}`, h.ogretmen.kid);
      expect(c.statusCode, c.body).toBe(200);
      const kayitlar = c.json().kayitlar as Kayit[];
      expect(kayitlar).toHaveLength(2);
      expect(kayitlar.map((k) => k.yasSinifi).sort()).toEqual(["yas_13_alti", "yas_18_ustu"]);
      for (const k of kayitlar) {
        expect(Object.keys(k).sort()).toEqual(["durum", "ogrenciAd", "randevuId", "yasSinifi", "yoklama"]);
        expect(k.ogrenciAd).toMatch(/^Öğr/);
        expect(k.durum).toBe("onaylandi");
        expect(k.yoklama).toBeNull();
      }
      expect(c.json().ders).toMatchObject({ durum: "yayinda", kayitSayisi: 2, yoklamaEksik: 0 }); // ders başlamadı: yoklama henüz eksik sayılmaz
      expect(c.body).not.toMatch(/zoom|https|telefon|eposta|dogum|ogrenciId|veli|paket|odeme|baglanti/i);
    });

    it("başkasının dersi, olmayan ders ve taslak ders bayt bayt aynı 404; yazma uçları da", async () => {
      const h = await hazirla();
      const h2 = await hazirla();
      const baskasi = await ders(h2);
      const taslak = await ders(h, { durum: "taslak" });
      const yok = await istek("GET", `/ogretmen/dersler/${YOK}`, h.ogretmen.kid);
      expect(yok.statusCode).toBe(404);
      for (const id of [baskasi.id, taslak.id]) {
        const c = await istek("GET", `/ogretmen/dersler/${id}`, h.ogretmen.kid);
        expect(c.statusCode).toBe(404);
        expect(c.body).toBe(yok.body);
        expect((await tamamla(h.ogretmen.kid, id, [])).body).toBe((await tamamla(h.ogretmen.kid, YOK, [])).body);
        const y1 = await istek("POST", `/ogretmen/dersler/${id}/yapamadim`, h.ogretmen.kid, { gerekce: GEREKCE });
        const y2 = await istek("POST", `/ogretmen/dersler/${YOK}/yapamadim`, h.ogretmen.kid, { gerekce: GEREKCE });
        expect(y1.statusCode).toBe(404);
        expect(y1.body).toBe(y2.body);
        expect((await istek("GET", `/ogretmen/dersler/${id}/yapamadim-onizleme`, h.ogretmen.kid)).statusCode).toBe(404);
      }
      expect((await oturumSatiri(baskasi.id)).durum).toBe("yayinda");
      // Öğretmen olmayan hesap (öğrenci) izin duvarında 403, öğretmen profili olmayan öğretmen-izinli hesap 404.
      const og = await ogrenci();
      expect((await istek("GET", "/ogretmen/dersler", og.kid)).statusCode).toBe(403);
      expect((await istek("GET", "/ogretmen/dersler", r.ogretmen!)).statusCode).toBe(404);
    });
  });

  describe("G-18 + G-19: yoklama ve tamamlama (tek istek)", () => {
    it("üç durum girilir: randevular Tamamlandı/Katılmadı, ders tamamlandı, yoklama sürüm 1 (düzeltme değil), HAK DEFTERİ YAZILMAZ, bakiye aynı, denetim", async () => {
      const { h, o, rv } = await kurulu(3, 10);
      expect((await istek("GET", `/ogretmen/dersler/${o.id}`, h.ogretmen.kid)).json().ders).toMatchObject({ yoklamaEksik: 3 });
      const dftOnce = await defterSayisi(o.id);
      const bakOnce = await Promise.all(rv.map((x) => bakiye(x.paket)));
      expect(dftOnce).toBe(3);
      const yoklama = [
        { randevuId: rv[0]!.id, durum: "katildi" },
        { randevuId: rv[1]!.id, durum: "gec_katildi" },
        { randevuId: rv[2]!.id, durum: "katilmadi" },
      ];
      const c = await tamamla(h.ogretmen.kid, o.id, yoklama);
      expect(c.statusCode, c.body).toBe(200);
      expect(c.json().ders).toMatchObject({ durum: "tamamlandi", yoklamaEksik: 0, kayitSayisi: 3 });
      expect((c.json().kayitlar as Kayit[]).map((k) => `${k.durum}/${k.yoklama?.durum}/${k.yoklama?.surum}`).sort()).toEqual(
        ["katilmadi/katilmadi/1", "tamamlandi/gec_katildi/1", "tamamlandi/katildi/1"],
      );
      expect(await randevuDurumu(rv[0]!.id)).toBe("tamamlandi");
      expect(await randevuDurumu(rv[1]!.id)).toBe("tamamlandi");
      expect(await randevuDurumu(rv[2]!.id)).toBe("katilmadi");
      const os = await oturumSatiri(o.id);
      expect(os.durum).toBe("tamamlandi");
      expect(os.tamamlanma_at).not.toBeNull();
      const y = await yoklamalar(o.id);
      expect(y).toHaveLength(3);
      expect(y.every((x) => x.surum === 1 && x.duzeltme === false && x.giren_id === h.ogretmen.kid)).toBe(true);
      expect(await defterSayisi(o.id)).toBe(dftOnce);
      expect(await Promise.all(rv.map((x) => bakiye(x.paket)))).toEqual(bakOnce);
      const [den] = await sahip<{ sonra: Record<string, unknown>; aktor_id: string }[]>`SELECT sonra, aktor_id FROM sistem.denetim_kaydi WHERE nesne_id = ${o.id} AND eylem = 'ders_oturumu.tamamlandi'`;
      expect(den!.sonra).toMatchObject({ kaynak: "ogretmen", randevuSayisi: 3, katildi: 1, gec_katildi: 1, katilmadi: 1 });
      expect(JSON.stringify(den!.sonra)).not.toMatch(/Öğr/);
      // Tamamlanan derste ders artık yapamadım edilemez (L-28).
      const yp = await istek("POST", `/ogretmen/dersler/${o.id}/yapamadim`, h.ogretmen.kid, { gerekce: GEREKCE });
      expect(yp.statusCode).toBe(400);
      expect(yp.json()).toMatchObject({ kod: "DOGRULAMA_HATASI", parametreler: { kural: "OTURUM_DURUMU_UYGUN_DEGIL" } });
    });

    it("eksik yoklama: 409 KATILIM_EKSIK + eksik adlar; hiçbir şey yazılmaz; sonra tamamlanır", async () => {
      const { h, o, rv } = await kurulu(3, 10);
      const c = await tamamla(h.ogretmen.kid, o.id, hepsiKatildi(rv.slice(0, 1)));
      expect(c.statusCode, c.body).toBe(409);
      expect(c.json().kod).toBe("KATILIM_EKSIK");
      const eksik = c.json().parametreler.eksik as string[];
      expect(eksik).toHaveLength(2);
      expect(eksik.every((a) => /^Öğr/.test(a))).toBe(true);
      expect(c.body).not.toMatch(/oturum_yoklama_eksik|constraint|ogrenciId/i);
      expect((await oturumSatiri(o.id)).durum).toBe("yayinda");
      expect(await yoklamalar(o.id)).toHaveLength(0);
      expect(await randevuDurumu(rv[0]!.id)).toBe("onaylandi");
      const bos = await tamamla(h.ogretmen.kid, o.id, []);
      expect(bos.json().kod).toBe("KATILIM_EKSIK");
      expect((bos.json().parametreler.eksik as string[]).length).toBe(3);
      expect((await tamamla(h.ogretmen.kid, o.id, hepsiKatildi(rv))).statusCode).toBe(200);
    });

    it("öğrencisiz ders tamamlanabilir; ders sunucudan eylemler taşır", async () => {
      const h = await hazirla();
      const o = await ders(h);
      await zamanla(o.id, 5);
      const g = await istek("GET", `/ogretmen/dersler/${o.id}`, h.ogretmen.kid);
      expect(g.json().ders.eylemler).toEqual({ yoklamaGirilebilir: true, yapamadim: false, derseGir: true }); // Y1: başlamış derste yapamadım yok
      const c = await tamamla(h.ogretmen.kid, o.id, []);
      expect(c.statusCode, c.body).toBe(200);
      expect(c.json().ders.durum).toBe("tamamlandi");
      expect((await istek("GET", `/ogretmen/dersler/${o.id}`, h.ogretmen.kid)).json().ders.eylemler).toEqual({ yoklamaGirilebilir: false, yapamadim: false, derseGir: false });
    });

    it("çift tamamlama: aynı anahtar ilk yanıtı tekrarlar, farklı anahtar değişiklik yazmaz; yoklama ve randevu tek kez", async () => {
      const { h, o, rv } = await kurulu(2, 10);
      const anahtar = randomUUID();
      const ilk = await tamamla(h.ogretmen.kid, o.id, hepsiKatildi(rv), anahtar);
      const tekrar = await tamamla(h.ogretmen.kid, o.id, hepsiKatildi(rv), anahtar);
      expect(ilk.statusCode).toBe(200);
      expect(tekrar.statusCode).toBe(200);
      expect(tekrar.headers["idempotency-replayed"]).toBe("true");
      const farkli = await tamamla(h.ogretmen.kid, o.id, rv.map((x) => ({ randevuId: x.id, durum: "katilmadi" })));
      expect(farkli.statusCode).toBe(200);
      expect(farkli.json().ders.durum).toBe("tamamlandi");
      expect((farkli.json().kayitlar as Kayit[]).every((k) => k.yoklama?.durum === "katildi" && k.yoklama.surum === 1)).toBe(true);
      expect(await yoklamalar(o.id)).toHaveLength(2);
      expect(await randevuDurumu(rv[0]!.id)).toBe("tamamlandi");
      const den = await sahip<{ n: number }[]>`SELECT count(*)::int AS n FROM sistem.denetim_kaydi WHERE nesne_id = ${o.id} AND eylem = 'ders_oturumu.tamamlandi'`;
      expect(den[0]!.n).toBe(1);
    });

    it("anahtarsız ve ek alanlı gövde 400; yabancı/iptal/olmayan/tekrarlı randevu kimliği 400 ve yazı yok", async () => {
      const { h, o, rv } = await kurulu(2, 10);
      const diger = await kurulu(1, 10);
      const anahtarsiz = await istek("POST", `/ogretmen/dersler/${o.id}/tamamla`, h.ogretmen.kid, { yoklama: [] }, null);
      expect(anahtarsiz.statusCode).toBe(400);
      expect(anahtarsiz.json().kod).toBe("IDEMPOTENCY_ANAHTARI_GEREKLI");
      expect((await istek("POST", `/ogretmen/dersler/${o.id}/tamamla`, h.ogretmen.kid, { yoklama: [], ek: 1 })).statusCode).toBe(400);
      expect((await tamamla(h.ogretmen.kid, o.id, [{ randevuId: rv[0]!.id, durum: "geldi" }])).statusCode).toBe(400);
      const tekrarli = await tamamla(h.ogretmen.kid, o.id, [{ randevuId: rv[0]!.id, durum: "katildi" }, { randevuId: rv[0]!.id, durum: "katilmadi" }]);
      expect(tekrarli.statusCode).toBe(400);
      const yabanci = await tamamla(h.ogretmen.kid, o.id, [...hepsiKatildi(rv), { randevuId: diger.rv[0]!.id, durum: "katildi" }]);
      const olmayan = await tamamla(h.ogretmen.kid, o.id, [...hepsiKatildi(rv), { randevuId: YOK, durum: "katildi" }]);
      expect(yabanci.statusCode).toBe(400);
      expect(yabanci.json()).toMatchObject({ kod: "DOGRULAMA_HATASI", parametreler: { kural: "RANDEVU_LISTEDE_YOK" } });
      expect(olmayan.body).toBe(yabanci.body);
      expect((await oturumSatiri(o.id)).durum).toBe("yayinda");
      expect(await yoklamalar(o.id)).toHaveLength(0);
      expect(await yoklamalar(diger.o.id)).toHaveLength(0);
    });

    it("pencere sınırları (İstanbul, anlık ayar): başlamadan önce reddedilir; başlangıçta açılır; bitişten girme_sure_saat sonra kapanır", async () => {
      // Öğretmenin çakışmaması için her ders ayrı öğretmenle kurulur.
      const kur = async (dkOnce: number) => {
        const x = await hazirla();
        const o = await ders(x);
        await zamanla(o.id, dkOnce);
        return { x, o };
      };
      const once = await kur(-5);
      const c1 = await tamamla(once.x.ogretmen.kid, once.o.id, []);
      expect(c1.statusCode).toBe(400);
      expect(c1.json()).toMatchObject({ kod: "DOGRULAMA_HATASI", parametreler: { kural: "DERS_BASLAMADI" } });
      expect((await istek("GET", `/ogretmen/dersler/${once.o.id}`, once.x.ogretmen.kid)).json().ders.eylemler).toEqual({ yoklamaGirilebilir: false, yapamadim: true, derseGir: true });
      // 24 saat ayar varsayılanı: bitişten 23 saat 50 dk sonra hâlâ açık, 24 saat 10 dk sonra kapalı.
      const acik = await kur(60 + 23 * 60 + 50);
      expect((await tamamla(acik.x.ogretmen.kid, acik.o.id, [])).statusCode).toBe(200);
      const kapali = await kur(60 + 24 * 60 + 10);
      const c2 = await tamamla(kapali.x.ogretmen.kid, kapali.o.id, []);
      expect(c2.statusCode).toBe(400);
      expect(c2.json()).toMatchObject({ kod: "DOGRULAMA_HATASI", parametreler: { kural: "YOKLAMA_SURESI_GECTI", saat: 24 } });
      expect((await oturumSatiri(kapali.o.id)).durum).toBe("yayinda");
      expect((await istek("GET", `/ogretmen/dersler/${kapali.o.id}`, kapali.x.ogretmen.kid)).json().ders.eylemler).toEqual({ yoklamaGirilebilir: false, yapamadim: false, derseGir: false });
    });

    it("yönetim tamamlaması: yoklama.duzenle (Planlama) tamamlar, kaynak personel; öğretmen ve Destek bu uca giremez; öğretmen kendi uçta başkasının dersini tamamlayamaz", async () => {
      const { h, o, rv } = await kurulu(2, 10);
      expect((await istek("POST", `/ders-oturumlari/${o.id}/tamamla`, h.ogretmen.kid, { yoklama: hepsiKatildi(rv) })).statusCode).toBe(403);
      expect((await istek("POST", `/ders-oturumlari/${o.id}/tamamla`, r.destek!, { yoklama: hepsiKatildi(rv) })).statusCode).toBe(403);
      expect((await istek("POST", `/ders-oturumlari/${YOK}/tamamla`, r.planlama!, { yoklama: [] })).statusCode).toBe(404);
      const c = await istek("POST", `/ders-oturumlari/${o.id}/tamamla`, r.planlama!, { yoklama: hepsiKatildi(rv) });
      expect(c.statusCode, c.body).toBe(200);
      expect(c.json().ders.durum).toBe("tamamlandi");
      expect((await yoklamalar(o.id)).every((y) => y.giren_id === r.planlama)).toBe(true);
      const [den] = await sahip<{ sonra: Record<string, unknown> }[]>`SELECT sonra FROM sistem.denetim_kaydi WHERE nesne_id = ${o.id} AND eylem = 'ders_oturumu.tamamlandi'`;
      expect(den!.sonra).toMatchObject({ kaynak: "personel" });
      const baskasi = await hazirla();
      expect((await tamamla(baskasi.ogretmen.kid, o.id, [])).statusCode).toBe(404);
    });
  });

  describe("G-20: dersi yapamadım", () => {
    it("ders öncesi: ders iptal (kaynak öğretmen), her randevu telafiye, katılım 'ogretmen_yapamadi', tek telafi paketi ve defter satırı; önizleme sayıyı verir", async () => {
      const { h, o, rv } = await kurulu(2, -30);
      const on = await istek("GET", `/ogretmen/dersler/${o.id}/yapamadim-onizleme`, h.ogretmen.kid);
      expect(on.statusCode, on.body).toBe(200);
      expect(on.json()).toEqual({ etkilenenOgrenciSayisi: 2 });
      expect((await telafiSayilari(o.id))).toEqual({ paket: 0, defter: 0, olay: 0 });
      expect((await istek("POST", `/ogretmen/dersler/${o.id}/yapamadim`, h.ogretmen.kid, {})).statusCode).toBe(400);
      expect((await istek("POST", `/ogretmen/dersler/${o.id}/yapamadim`, h.ogretmen.kid, { gerekce: "ab" })).statusCode).toBe(400);
      expect((await istek("POST", `/ogretmen/dersler/${o.id}/yapamadim`, h.ogretmen.kid, { gerekce: GEREKCE }, null)).statusCode).toBe(400);
      expect((await oturumSatiri(o.id)).durum).toBe("yayinda");

      const c = await istek("POST", `/ogretmen/dersler/${o.id}/yapamadim`, h.ogretmen.kid, { gerekce: GEREKCE });
      expect(c.statusCode, c.body).toBe(200);
      expect(c.json()).toMatchObject({ telafiSayisi: 2, ders: { durum: "iptal", iptalKaynak: "ogretmen", kayitSayisi: 0 } });
      const os = await oturumSatiri(o.id);
      expect(os).toMatchObject({ durum: "iptal", iptal_kaynak: "ogretmen" });
      expect(await telafiSayilari(o.id)).toEqual({ paket: 2, defter: 2, olay: 2 });
      const olaylar = await sahip<{ kaynak: string; gerekce: string }[]>`SELECT kaynak, gerekce FROM ders.iptal_olayi WHERE oturum_id = ${o.id}`;
      expect(olaylar.every((x) => x.kaynak === "ogretmen_yapamadi" && x.gerekce === GEREKCE)).toBe(true);
      for (const x of rv) {
        expect(await randevuDurumu(x.id)).toBe("telafi_bekliyor");
        expect(await bakiye(x.paket)).toBe(2); // özgün paket: harcanan hak telafi ile ayrı pakette geri verilir
        const [tp] = await sahip<{ b: number }[]>`SELECT COALESCE((SELECT sum(adet) FROM paket.hak_defteri WHERE ogrenci_paketi_id = p.id), 0)::int AS b FROM paket.ogrenci_paketi p WHERE p.kaynak_randevu_id = ${x.id}`;
        expect(tp!.b).toBe(1);
        const g = await istek("GET", "/randevularim?kapsam=gecmis", x.og.kid!);
        const satir = (g.json().randevular as { id: string; katilim: string; telafi: { durum: string } | null }[]).find((s) => s.id === x.id)!;
        expect(satir).toMatchObject({ katilim: "ogretmen_yapamadi", telafi: { durum: "bekliyor" } });
      }
      const [den] = await sahip<{ sonra: Record<string, unknown>; gerekce: string | null }[]>`SELECT sonra, gerekce FROM sistem.denetim_kaydi WHERE nesne_id = ${o.id} AND eylem = 'ders_oturumu.yapamadi'`;
      expect(den!.sonra).toMatchObject({ kaynak: "ogretmen", telafiSayisi: 2 });
      expect(den!.gerekce).toBe(GEREKCE);

      // Tekrar çağrı (farklı anahtar): değişiklik ve ikinci telafi yok.
      const tekrar = await istek("POST", `/ogretmen/dersler/${o.id}/yapamadim`, h.ogretmen.kid, { gerekce: GEREKCE });
      expect(tekrar.statusCode).toBe(200);
      expect(tekrar.json().telafiSayisi).toBe(0);
      expect(await telafiSayilari(o.id)).toEqual({ paket: 2, defter: 2, olay: 2 });
      // İptal edilmiş derste yoklama girilmez.
      expect((await tamamla(h.ogretmen.kid, o.id, [])).statusCode).toBe(400);
    });

    it("yoklama penceresinde (bitişten sonra, süre içinde) yapılır; pencere dışı ve yönetim iptali yapılmış ders reddedilir; randevusuz ders de iptal olur", async () => {
      const basladi = await kurulu(1, 90); // Y1: ders başladı, öğretmen yapamadım diyemez (yönetim iptal yolu)
      const bk = await istek("POST", `/ogretmen/dersler/${basladi.o.id}/yapamadim`, basladi.h.ogretmen.kid, { gerekce: GEREKCE });
      expect(bk.statusCode).toBe(400);
      expect(bk.json().parametreler.kural).toBe("DERS_BASLADI_YONETIM_GEREKLI");
      expect(await telafiSayilari(basladi.o.id)).toEqual({ paket: 0, defter: 0, olay: 0 });
      const ic = await kurulu(1, -90);
      expect((await istek("GET", `/ogretmen/dersler/${ic.o.id}/yapamadim-onizleme`, ic.h.ogretmen.kid)).json().etkilenenOgrenciSayisi).toBe(1);
      expect((await istek("POST", `/ogretmen/dersler/${ic.o.id}/yapamadim`, ic.h.ogretmen.kid, { gerekce: GEREKCE })).json().telafiSayisi).toBe(1);

      const dis = await kurulu(1, 60 + 24 * 60 + 10);
      const c = await istek("POST", `/ogretmen/dersler/${dis.o.id}/yapamadim`, dis.h.ogretmen.kid, { gerekce: GEREKCE });
      expect(c.statusCode).toBe(400);
      expect(c.json()).toMatchObject({ parametreler: { kural: "YOKLAMA_SURESI_GECTI", saat: 24 } });
      expect((await istek("GET", `/ogretmen/dersler/${dis.o.id}/yapamadim-onizleme`, dis.h.ogretmen.kid)).statusCode).toBe(400);
      expect(await telafiSayilari(dis.o.id)).toEqual({ paket: 0, defter: 0, olay: 0 });

      const y = await kurulu(1, -20);
      expect((await istek("POST", `/ders-oturumlari/${y.o.id}/iptal`, r.planlama!, { gerekce: GEREKCE })).statusCode).toBe(200);
      const yy = await istek("POST", `/ogretmen/dersler/${y.o.id}/yapamadim`, y.h.ogretmen.kid, { gerekce: GEREKCE });
      expect(yy.statusCode).toBe(400);
      expect(yy.json().parametreler.kural).toBe("OTURUM_DURUMU_UYGUN_DEGIL");
      expect(await telafiSayilari(y.o.id)).toEqual({ paket: 1, defter: 1, olay: 1 }); // yalnız yönetim iptalinin telafisi

      const bos = await hazirla();
      const o = await ders(bos);
      const b = await istek("POST", `/ogretmen/dersler/${o.id}/yapamadim`, bos.ogretmen.kid, { gerekce: GEREKCE });
      expect(b.json()).toMatchObject({ telafiSayisi: 0, ders: { durum: "iptal", iptalKaynak: "ogretmen" } });
    });
  });

  describe("eşzamanlılık", () => {
    it("tamamla ile yapamadım yarışı: tek kazanan, 5xx yok, çift telafi yok; durum tutarlı", async () => {
      for (let tur = 0; tur < 3; tur++) {
        const { h, o, rv } = await kurulu(3, 10);
        const [t, y] = await Promise.all([
          tamamla(h.ogretmen.kid, o.id, hepsiKatildi(rv)),
          istek("POST", `/ogretmen/dersler/${o.id}/yapamadim`, h.ogretmen.kid, { gerekce: GEREKCE }),
        ]);
        expect(t.statusCode).toBeLessThan(500);
        expect(y.statusCode).toBeLessThan(500);
        expect([t.statusCode, y.statusCode].filter((s) => s === 200)).toHaveLength(1);
        const os = await oturumSatiri(o.id);
        const sayi = await telafiSayilari(o.id);
        if (t.statusCode === 200) {
          expect(os.durum).toBe("tamamlandi");
          expect(sayi).toEqual({ paket: 0, defter: 0, olay: 0 });
          expect((await yoklamalar(o.id))).toHaveLength(3);
          // Ders başlamış: "yapamadım" her durumda reddedilir; gerekçe yalnız hangi isteğin önce kilit aldığına bağlıdır.
          expect(["OTURUM_DURUMU_UYGUN_DEGIL", "DERS_BASLADI_YONETIM_GEREKLI"]).toContain(y.json().parametreler.kural);
        } else {
          expect(os.durum).toBe("iptal");
          expect(sayi).toEqual({ paket: 3, defter: 3, olay: 3 });
          expect(await yoklamalar(o.id)).toHaveLength(0);
          expect(t.json().parametreler.kural).toBe("OTURUM_DURUMU_UYGUN_DEGIL");
        }
      }
    }, 60_000);

    it("paralel yapamadım ve paralel tamamla: hepsi 200, telafi/yoklama tek kez", async () => {
      const a = await kurulu(3, -30);
      const ys = await Promise.all(Array.from({ length: 5 }, () => istek("POST", `/ogretmen/dersler/${a.o.id}/yapamadim`, a.h.ogretmen.kid, { gerekce: GEREKCE })));
      expect(ys.map((x) => x.statusCode)).toEqual([200, 200, 200, 200, 200]);
      expect(ys.map((x) => x.json().telafiSayisi).sort()).toEqual([0, 0, 0, 0, 3]);
      expect(await telafiSayilari(a.o.id)).toEqual({ paket: 3, defter: 3, olay: 3 });

      const b = await kurulu(3, 10);
      const ts = await Promise.all(Array.from({ length: 5 }, () => tamamla(b.h.ogretmen.kid, b.o.id, hepsiKatildi(b.rv))));
      expect(ts.map((x) => x.statusCode)).toEqual([200, 200, 200, 200, 200]);
      expect(await yoklamalar(b.o.id)).toHaveLength(3);
      expect(await defterSayisi(b.o.id)).toBe(3);
    }, 60_000);

    it("yönetim ders iptali ile öğretmen yapamadım yarışı: tek telafi kümesi", async () => {
      const { h, o } = await kurulu(2, -30);
      const [y, p] = await Promise.all([
        istek("POST", `/ogretmen/dersler/${o.id}/yapamadim`, h.ogretmen.kid, { gerekce: GEREKCE }),
        istek("POST", `/ders-oturumlari/${o.id}/iptal`, r.planlama!, { gerekce: GEREKCE }),
      ]);
      expect(y.statusCode).toBeLessThan(500);
      expect(p.statusCode).toBeLessThan(500);
      expect(await telafiSayilari(o.id)).toEqual({ paket: 2, defter: 2, olay: 2 });
    }, 60_000);
  });
});
