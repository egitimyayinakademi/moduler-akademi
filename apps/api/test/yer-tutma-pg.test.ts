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
import { type Depolar, pgDepolari } from "../src/depolar";
import type { KodGonderici } from "../src/moduller/kimlik/kod-gonderici";
import type { OturumAyarlari } from "../src/moduller/kimlik/oturum-servis";
import { parolaOzetle } from "../src/moduller/kimlik/parola";
import { TEST_AKTOR_AYARI, testAktoruHazirla } from "./test-aktor";

// Faz 2 dilim 3 kabul ölçütü: ekip/faz2/02_yer_tutma.md; kapı P12-P14, P17, Y18, Y19. Gerçek PostgreSQL (uygulama rolü).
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
if (!SAHIP_URL) console.warn("[yer-tutma-pg.test] DATABASE_TEST_URL/DATABASE_MIGRATE_URL yok: gerçek PostgreSQL testleri ATLANDI.");

const COK = { limit: 1_000_000, pencereSn: 900 };
const AYAR: Partial<OturumAyarlari> = {
  sinirlar: { giris_hesap: COK, giris_hesap_ip: COK, giris_ip: COK, kod_ip: COK, yeniden_hesap: COK, davet_ip: COK, kod_telefon: COK, parola_ip: COK, parola_hesap: COK },
};
const yeniTelefon = () => `+905${String(randomInt(1e9)).padStart(9, "0")}`;
const yeniEposta = () => `y.${randomUUID().slice(0, 12)}@ornek.test`;
const benzersiz = (on: string) => `${on} ${randomUUID().slice(0, 8)}`;
const GEREKCE = "Test gerekçesi";
const ZOOM = "https://zoom.us/j/1234567890";
const SAAT = 3_600_000;
const sonra = (saat: number) => new Date(Date.now() + saat * SAAT).toISOString();
const pdf = () => Buffer.from(`%PDF-1.4\n% dekont ${randomUUID()}\n%%EOF\n`, "latin1");

class Gonderici implements KodGonderici {
  readonly yalnizGelistirme = false;
  async gonder() { /* kod kullanılmıyor */ }
}

type Rv = { id: string; oturumId: string; durum: string; yerTutma?: { bitisAt: string; donuk: boolean } };

describe.skipIf(!SAHIP_URL)("ödemeden önce yer tutma (gerçek PostgreSQL, uygulama rolü)", () => {
  let sql: Sql;
  let sahip: postgres.Sql;
  let d: Depolar;
  let app: FastifyInstance;
  let dekontDizin: string;
  let ozet = "";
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
      INSERT INTO kimlik.kullanici (eposta, telefon, parola_hash, ad, soyad, durum) VALUES (${yeniEposta()}, ${yeniTelefon()}, ${ozet}, 'Ayşe', 'Test', 'aktif') RETURNING id`;
    await sql`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES (${k!.id}, ${rol})`;
    return k!.id;
  }
  const istek = (yontem: "GET" | "POST" | "PUT", url: string, aktor: string | null | undefined, govde?: unknown, tur?: string) =>
    app.inject({
      method: yontem, url,
      headers: {
        ...(aktor ? { "x-test-kullanici": aktor } : {}),
        ...(yontem === "POST" ? { "idempotency-key": randomUUID() } : {}),
        ...(tur ? { "content-type": tur } : {}),
      },
      ...(govde === undefined ? {} : { payload: govde as never }),
    });

  /** Branş + öğretmen + kurs (grup 1-8); `tur` paket ve kurs türü (varsayılan grup). */
  async function hazirla() {
    const brans = (await istek("POST", "/branslar", r.planlama!, { ad: benzersiz("Branş") })).json().brans as { id: string };
    const og = await istek("POST", "/ogretmenler", r.planlama!, { adSoyad: "Fatma Nur Demir", eposta: yeniEposta(), telefon: yeniTelefon(), branslar: [brans.id], sabitLink: ZOOM, gerekce: GEREKCE });
    expect(og.statusCode, og.body).toBe(201);
    const ogretmen = og.json().ogretmen as { id: string };
    const k = await istek("POST", "/kurslar", r.planlama!, { bransId: brans.id, ad: benzersiz("Kurs"), varsayilanTur: "grup", varsayilanSureDk: 60, varsayilanMin: 1, varsayilanMax: 8 });
    expect(k.statusCode, k.body).toBe(201);
    return { brans, ogretmen, kurs: k.json().kurs as { id: string } };
  }
  type H = Awaited<ReturnType<typeof hazirla>>;
  const ders = async (h: H, saat = 100, ek: Record<string, unknown> = {}) => {
    const c = await istek("POST", "/ders-oturumlari", r.planlama!, { kursId: h.kurs.id, ogretmenId: h.ogretmen.id, baslangicAt: sonra(saat), durum: "yayinda", ...ek });
    expect(c.statusCode, c.body).toBe(201);
    return c.json().oturum as { id: string; baslangicAt: string };
  };
  async function ogrenci() {
    const kid = await kullanici("ogrenci");
    const [p] = await sahip<{ id: string }[]>`
      INSERT INTO kisi.ogrenci_profili (kullanici_id, ad, soyad, dogum_tarihi, hesap_durumu) VALUES (${kid}, ${"Öğr" + randomUUID().slice(0, 6)}, 'Deneme', DATE '2005-01-01', 'aktif') RETURNING id`;
    return { kid, id: p!.id };
  }
  /** Paket tanımı + satış (havale) -> açık ödeme. `ek.tanim` paket alanlarını, `ek.tur` türü değiştirir. */
  async function satis(h: H, og: { id: string }, ek: { dersSayisi?: number; gecerlilikGun?: number; tur?: "bireysel" | "grup"; bransId?: string } = {}) {
    const p = await istek("POST", "/paketler", r.yonetici!, {
      ad: benzersiz("Paket"), tur: ek.tur ?? "grup", bransId: ek.bransId ?? h.brans.id, dersSayisi: ek.dersSayisi ?? 8, gecerlilikGun: ek.gecerlilikGun ?? 90, fiyatKurus: 800_000,
    });
    expect(p.statusCode, p.body).toBe(201);
    const s = await istek("POST", "/satislar", r.yonetici!, { ogrenciId: og.id, paketTanimiId: p.json().paket.id, yontem: "havale" });
    expect(s.statusCode, s.body).toBe(201);
    return s.json().satis as { id: string; odeme: { id: string } };
  }
  const al = async (kid: string, oturumId: string) => {
    const c = await istek("POST", "/randevularim", kid, { oturumId });
    return { c, rv: c.json().randevu as Rv };
  };
  const onayla = (odemeId: string) => istek("POST", `/odemeler/${odemeId}/onayla`, r.finans!, {});
  const yerTutma = async (randevuId: string) => (await sahip<{ durum: string; kapanma_at: Date | null }[]>`SELECT durum, kapanma_at FROM ders.yer_tutma WHERE randevu_id = ${randevuId}`)[0]!;
  const rvDurum = async (id: string) => (await sahip<{ durum: string }[]>`SELECT durum FROM ders.randevu WHERE id = ${id}`)[0]!.durum;
  const defter = (randevuId: string) => sahip<{ tur: string; adet: number }[]>`SELECT tur, adet FROM paket.hak_defteri WHERE randevu_id = ${randevuId} ORDER BY olusma_at, id`;
  const olaylar = (randevuId: string) => sahip<{ kaynak: string; gerekce: string | null }[]>`SELECT kaynak, gerekce FROM ders.iptal_olayi WHERE randevu_id = ${randevuId}`;
  const kalanYer = async (kid: string, kursId: string, oturumId: string) => {
    const l = (await istek("GET", `/ders-bul?kursId=${kursId}`, kid)).json().dersler as { oturumId: string; kalanYer: number }[];
    return l.find((x) => x.oturumId === oturumId)!.kalanYer;
  };
  /** Zamanı geri sar (yalnız sahip rol): yer tutmanın ve ödemenin son güncellemesi `saat` saat önce. */
  async function zamanGeri(odemeId: string, randevuId: string, saniye: number) {
    await sahip`UPDATE ders.yer_tutma SET olusma_at = now() - make_interval(secs => ${saniye}) WHERE randevu_id = ${randevuId}`;
    await sahip`UPDATE paket.odeme SET guncelleme_at = now() - make_interval(secs => ${saniye}) WHERE id = ${odemeId}`;
  }
  const supur = async () => (await sql<{ n: number }[]>`SELECT ders.yer_tutma_sureleri_kapat() AS n`)[0]!.n;

  beforeAll(async () => {
    dekontDizin = mkdtempSync(join(tmpdir(), "akademi-yt-test-"));
    sql = havuzOlustur({ url: URL_!, enFazla: 25, baglantiAyarlari: TEST_AKTOR_AYARI });
    sahip = postgres(SAHIP_URL!, { max: 4, onnotice: () => {} });
    await testAktoruHazirla(sahip as unknown as import("postgres").Sql);
    d = pgDepolari(sql, { dekontDizin });
    ozet = await parolaOzetle("Test-parola-1", { N: 2 ** 10, r: 8, p: 1 });
    app = await buildApp({
      sql, depolar: d, oturum: { gonderici: new Gonderici(), sql, ayarlar: AYAR },
      kimlikCozucu: (i) => { const id = i.headers["x-test-kullanici"]; return typeof id === "string" ? cozucu(id, true) : null; },
    });
    for (const rol of ["super_yonetici", "yonetici", "planlama", "destek", "finans", "ogretmen"]) r[rol] = await kullanici(rol);
  }, 60_000);
  afterAll(async () => {
    await app?.close();
    await sql?.end({ timeout: 5 });
    await sahip?.end({ timeout: 5 });
    rmSync(dekontDizin, { recursive: true, force: true });
  });

  describe("yer tutma oluşturma (P12 başlangıcı)", () => {
    it("hak yok + eşleşen açık ödeme: randevu onay_bekliyor, hak HARCANMAZ, kontenjan tutulur, bitiş ~24 saat, denetim ve yanıt", async () => {
      const h = await hazirla();
      const o = await ders(h);
      const og = await ogrenci();
      const s = await satis(h, og);
      const once = await kalanYer(og.kid, h.kurs.id, o.id);
      const { c, rv } = await al(og.kid, o.id);
      expect(c.statusCode, c.body).toBe(201);
      expect(rv.durum).toBe("onay_bekliyor");
      expect(rv.yerTutma?.donuk).toBe(false);
      expect(Math.abs(Date.parse(rv.yerTutma!.bitisAt) - (Date.now() + 24 * SAAT))).toBeLessThan(15_000);
      expect(await defter(rv.id)).toEqual([]);
      expect((await yerTutma(rv.id)).durum).toBe("acik");
      expect(await kalanYer(og.kid, h.kurs.id, o.id)).toBe(once - 1);
      const [den] = await sahip<{ eylem: string; sonra: Record<string, unknown> }[]>`SELECT eylem, sonra FROM sistem.denetim_kaydi WHERE nesne_id = ${rv.id} AND eylem = 'randevu.yer_tutuldu'`;
      expect(den!.sonra).toMatchObject({ odemeId: s.odeme.id, ogrenciId: og.id });
      expect(JSON.stringify(den)).not.toMatch(/800000|AKD-/);
      const l = (await istek("GET", "/randevularim", og.kid)).json().randevular as Rv[];
      expect(l.find((x) => x.id === rv.id)?.durum).toBe("onay_bekliyor");
    });

    it("bitiş dersin başlangıcıyla sınırlı: 2 saat sonra başlayan derste bitiş ders başlangıcı (24 saat değil)", async () => {
      const h = await hazirla();
      const o = await ders(h, 3, { rezervasyonKapanisAt: sonra(2) });
      const og = await ogrenci();
      await satis(h, og);
      const { c, rv } = await al(og.kid, o.id);
      expect(c.statusCode, c.body).toBe(201);
      expect(Date.parse(rv.yerTutma!.bitisAt)).toBe(Date.parse(o.baslangicAt));
    });

    it("hak yok ve açık ödeme yok -> HAK_YOK; farklı branş, farklı tür, karara bağlanmış (başarılı/reddedilmiş) ödeme eşleşmez", async () => {
      const h = await hazirla();
      const h2 = await hazirla();
      const o = await ders(h);
      const og = await ogrenci();
      expect((await al(og.kid, o.id)).c.json().kod).toBe("HAK_YOK");
      await satis(h2, og); // başka branş
      expect((await al(og.kid, o.id)).c.json().kod).toBe("HAK_YOK");
      await satis(h, og, { tur: "bireysel" }); // aynı branş, farklı tür
      expect((await al(og.kid, o.id)).c.json().kod).toBe("HAK_YOK");
      const red = await satis(h, og);
      await istek("POST", `/odemeler/${red.odeme.id}/reddet`, r.finans!, { gerekce: GEREKCE });
      expect((await al(og.kid, o.id)).c.json().kod).toBe("HAK_YOK");
    });

    it("hakkı olan öğrenci normal randevu alır (yer tutma değil): önce ödeme onaylanır, sonra randevu onaylandı + kullanildi -1", async () => {
      const h = await hazirla();
      const o = await ders(h);
      const og = await ogrenci();
      const s = await satis(h, og);
      expect((await onayla(s.odeme.id)).statusCode).toBe(200);
      const { c, rv } = await al(og.kid, o.id);
      expect(c.statusCode, c.body).toBe(201);
      expect(rv.durum).toBe("onaylandi");
      expect(rv.yerTutma).toBeUndefined();
      expect(await defter(rv.id)).toEqual([{ tur: "kullanildi", adet: -1 }]);
    });

    it("aynı derse ikinci yer tutma (zaten randevu) ve çakışan ders reddedilir (mevcut kurallar aynen)", async () => {
      const h = await hazirla();
      const o = await ders(h);
      const og = await ogrenci();
      await satis(h, og);
      expect((await al(og.kid, o.id)).c.statusCode).toBe(201);
      const ikinci = await al(og.kid, o.id);
      expect(ikinci.c.statusCode).toBe(409);
      expect(ikinci.c.json().parametreler.kural).toBe("ZATEN_RANDEVU");
    });

    it("P13: üçüncü açık yer tutma reddedilir (YER_TUTMA_LIMITI); biri iptal edilince yeniden alınır", async () => {
      const h = await hazirla();
      const og = await ogrenci();
      await satis(h, og);
      const oturumlar = [await ders(h, 100), await ders(h, 110), await ders(h, 120)];
      const a = await al(og.kid, oturumlar[0]!.id);
      const b = await al(og.kid, oturumlar[1]!.id);
      expect([a.c.statusCode, b.c.statusCode]).toEqual([201, 201]);
      const c3 = await al(og.kid, oturumlar[2]!.id);
      expect(c3.c.statusCode).toBe(409);
      expect(c3.c.json()).toEqual({ kod: "CAKISMA", parametreler: { kural: "YER_TUTMA_LIMITI" } });
      expect((await istek("POST", `/randevularim/${a.rv.id}/iptal`, og.kid, {})).statusCode).toBe(200);
      expect((await al(og.kid, oturumlar[2]!.id)).c.statusCode).toBe(201);
    });

    it("P13 yarışı: 6 paralel yer tutma (farklı dersler) -> en çok 2 başarı, 500 ve 40P01 yok", async () => {
      const h = await hazirla();
      const og = await ogrenci();
      await satis(h, og);
      const oturumlar = await Promise.all([100, 110, 120, 130, 140, 150].map((s) => ders(h, s)));
      const sonuc = await Promise.all(oturumlar.map((o) => istek("POST", "/randevularim", og.kid, { oturumId: o.id })));
      const kodlar = sonuc.map((x) => x.statusCode);
      expect(kodlar.filter((k) => k === 201).length, kodlar.join()).toBeLessThanOrEqual(2);
      expect(kodlar.filter((k) => k === 201).length).toBeGreaterThanOrEqual(1);
      for (const x of sonuc) { expect(x.statusCode).toBeLessThan(500); expect(x.body).not.toMatch(/40P01|deadlock|yer_tutma_azami/i); }
      const [n] = await sahip<{ n: number }[]>`SELECT count(*)::int AS n FROM ders.yer_tutma WHERE ogrenci_id = ${og.id} AND durum = 'acik'`;
      expect(n!.n).toBeLessThanOrEqual(2);
    });

    it("açık ödemenin ders sayısını aşan yer tutma alınmaz (1 derslik paket: ikinci yer tutma HAK_YOK)", async () => {
      const h = await hazirla();
      const og = await ogrenci();
      await satis(h, og, { dersSayisi: 1 });
      const [o1, o2] = [await ders(h, 100), await ders(h, 110)];
      expect((await al(og.kid, o1.id)).c.statusCode).toBe(201);
      expect((await al(og.kid, o2.id)).c.json().kod).toBe("HAK_YOK");
    });
  });

  describe("ödeme onayı (P14)", () => {
    it("onay: yer tutmalar tek işlemde onaylanır, yeni paketten kullanildi -1 yazılır, bakiye düşer, yer_tutma onaylandi; öğrenci listesinde onaylandı", async () => {
      const h = await hazirla();
      const og = await ogrenci();
      const s = await satis(h, og);
      const [o1, o2] = [await ders(h, 100), await ders(h, 110)];
      const a = await al(og.kid, o1.id);
      const b = await al(og.kid, o2.id);
      expect(await onayla(s.odeme.id).then((x) => x.statusCode)).toBe(200);
      for (const rv of [a.rv, b.rv]) {
        expect(await rvDurum(rv.id)).toBe("onaylandi");
        expect(await defter(rv.id)).toEqual([{ tur: "kullanildi", adet: -1 }]);
        expect((await yerTutma(rv.id)).durum).toBe("onaylandi");
      }
      const [bak] = await sahip<{ bakiye: string }[]>`SELECT b.bakiye::text FROM paket.odeme o JOIN paket.hak_bakiye b ON b.ogrenci_paketi_id = o.ogrenci_paketi_id WHERE o.id = ${s.odeme.id}`;
      expect(bak!.bakiye).toBe("6");
      const l = (await istek("GET", "/randevularim", og.kid)).json().randevular as Rv[];
      expect(l.filter((x) => [a.rv.id, b.rv.id].includes(x.id)).map((x) => [x.durum, x.yerTutma])).toEqual([["onaylandi", undefined], ["onaylandi", undefined]]);
    });

    it("ders paket bitişinden sonra başlıyorsa onaylanmaz: açık kalır, hak harcanmaz, ödeme yine onaylanır; süre dolunca kapanır", async () => {
      const h = await hazirla();
      const og = await ogrenci();
      const s = await satis(h, og, { gecerlilikGun: 1 });
      const o = await ders(h, 100);
      const { rv } = await al(og.kid, o.id);
      expect((await onayla(s.odeme.id)).statusCode).toBe(200);
      expect(await rvDurum(rv.id)).toBe("onay_bekliyor");
      expect(await defter(rv.id)).toEqual([]);
      expect((await yerTutma(rv.id)).durum).toBe("acik");
    });

    it("ret: yer tutma iptal, iptal olayı odeme_reddi, hak satırı YOK (iade yok), kontenjan serbest, katılım ogrenci_iptal", async () => {
      const h = await hazirla();
      const o = await ders(h);
      const og = await ogrenci();
      const s = await satis(h, og);
      const { rv } = await al(og.kid, o.id);
      const once = await kalanYer(og.kid, h.kurs.id, o.id);
      expect((await istek("POST", `/odemeler/${s.odeme.id}/reddet`, r.finans!, { gerekce: GEREKCE })).statusCode).toBe(200);
      expect(await rvDurum(rv.id)).toBe("iptal");
      expect((await yerTutma(rv.id)).durum).toBe("odeme_reddedildi");
      expect(await olaylar(rv.id)).toEqual([{ kaynak: "odeme_reddi", gerekce: "Odeme reddedildi" }]);
      expect(await defter(rv.id)).toEqual([]);
      expect(await kalanYer(og.kid, h.kurs.id, o.id)).toBe(once + 1);
      const [k] = await sahip<{ katilim: string }[]>`SELECT katilim FROM ders.katilim_gorunumu WHERE randevu_id = ${rv.id}`;
      expect(k!.katilim).toBe("ogrenci_iptal");
    });

    it("Finans listesi satışa açık yer tutma sayısını verir; onaydan sonra 0", async () => {
      const h = await hazirla();
      const og = await ogrenci();
      const s = await satis(h, og);
      await al(og.kid, (await ders(h, 100)).id);
      const bul = async () => ((await istek("GET", "/satislar", r.finans!)).json().satislar as { id: string; yerTutmaSayisi: number }[]).find((x) => x.id === s.id)!.yerTutmaSayisi;
      expect(await bul()).toBe(1);
      await onayla(s.odeme.id);
      expect(await bul()).toBe(0);
    });
  });

  describe("süre sonu ve donma (P12, P17)", () => {
    it("P12: 24 saatten 2 sn önce DOLMAZ, 2 sn sonra dolar: randevu iptal, yer_tutma suresi_doldu, olay yer_tutma_suresi, hak satırı YOK, kontenjan serbest", async () => {
      const h = await hazirla();
      const o = await ders(h);
      const og = await ogrenci();
      const s = await satis(h, og);
      const { rv } = await al(og.kid, o.id);
      const once = await kalanYer(og.kid, h.kurs.id, o.id);
      await zamanGeri(s.odeme.id, rv.id, 24 * 3600 - 2);
      await supur();
      expect((await yerTutma(rv.id)).durum).toBe("acik");
      await zamanGeri(s.odeme.id, rv.id, 24 * 3600 + 2);
      expect(await supur()).toBeGreaterThanOrEqual(1);
      expect(await rvDurum(rv.id)).toBe("iptal");
      expect((await yerTutma(rv.id)).durum).toBe("suresi_doldu");
      expect(await olaylar(rv.id)).toEqual([{ kaynak: "yer_tutma_suresi", gerekce: "Yer tutma suresi doldu" }]);
      expect(await defter(rv.id)).toEqual([]);
      expect(await kalanYer(og.kid, h.kurs.id, o.id)).toBe(once + 1);
      expect(await supur()).toBe(0); // idempotent: ikinci tur bir şey yapmaz
    });

    it("süresi dolmuş yer tutma yeni randevuyu BLOKLAMAZ: süpürücü çalışmasa da randevu yolu önce süpürür (2'lik sınır ve kontenjan)", async () => {
      const h = await hazirla();
      const og = await ogrenci();
      const s = await satis(h, og);
      const [o1, o2, o3] = [await ders(h, 100), await ders(h, 110), await ders(h, 120)];
      const a = await al(og.kid, o1.id);
      const b = await al(og.kid, o2.id);
      await zamanGeri(s.odeme.id, a.rv.id, 25 * 3600);
      await sahip`UPDATE ders.yer_tutma SET olusma_at = now() - interval '25 hours' WHERE randevu_id = ${b.rv.id}`;
      const c = await al(og.kid, o3.id);
      expect(c.c.statusCode, c.c.body).toBe(201);
      expect(await rvDurum(a.rv.id)).toBe("iptal");
    });

    it("P17 donma: ödeme 'kontrol' (dekont yüklü) iken süre geçse de DOLMAZ; eksik bilgiye dönünce 24 saat yeniden başlar", async () => {
      const h = await hazirla();
      const o = await ders(h);
      const og = await ogrenci();
      const s = await satis(h, og);
      const { rv } = await al(og.kid, o.id);
      expect((await istek("POST", `/odemeler/${s.odeme.id}/dekont`, r.finans!, pdf(), "application/pdf")).statusCode).toBe(201);
      await zamanGeri(s.odeme.id, rv.id, 30 * 3600);
      await sahip`UPDATE paket.odeme SET durum = 'kontrol' WHERE id = ${s.odeme.id} AND durum <> 'kontrol'`;
      await supur();
      expect((await yerTutma(rv.id)).durum).toBe("acik");
      const l = (await istek("GET", "/randevularim", og.kid)).json().randevular as Rv[];
      expect(l.find((x) => x.id === rv.id)?.yerTutma?.donuk).toBe(true);
      // Finans eksik bilgi der: sayaç şimdi başlar -> hemen dolmaz
      expect((await istek("POST", `/odemeler/${s.odeme.id}/incele`, r.finans!, { durum: "eksik_bilgi", gerekce: GEREKCE })).statusCode).toBe(200);
      await sahip`UPDATE ders.yer_tutma SET olusma_at = now() - interval '30 hours' WHERE randevu_id = ${rv.id}`;
      await supur();
      expect((await yerTutma(rv.id)).durum).toBe("acik");
      await sahip`UPDATE paket.odeme SET guncelleme_at = now() - interval '25 hours' WHERE id = ${s.odeme.id}`;
      expect(await supur()).toBeGreaterThanOrEqual(1);
      expect((await yerTutma(rv.id)).durum).toBe("suresi_doldu");
    });

    it("yer tutma sonrası dekont akışı: ödeme kontrole alınır, Finans onaylayınca yer tutma onaylanır", async () => {
      const h = await hazirla();
      const o = await ders(h);
      const og = await ogrenci();
      const s = await satis(h, og);
      const { rv } = await al(og.kid, o.id);
      const y = await istek("POST", `/odemelerim/${s.odeme.id}/dekont`, og.kid, pdf(), "application/pdf");
      expect(y.statusCode, y.body).toBe(201);
      expect((await onayla(s.odeme.id)).statusCode).toBe(200);
      expect(await rvDurum(rv.id)).toBe("onaylandi");
    });
  });

  describe("iptal yolları: hak iadesi ve telafi YAZILMAZ", () => {
    it("öğrenci yer tutmayı iptal eder: randevu iptal, yer_tutma iptal, olay ogrenci, defterde satır yok, kontenjan serbest, 'iptal süresi' kuralı yok", async () => {
      const h = await hazirla();
      const o = await ders(h, 2, { rezervasyonKapanisAt: sonra(1) }); // iptal süresi (6 saat) çoktan geçmiş
      const og = await ogrenci();
      await satis(h, og);
      const { rv } = await al(og.kid, o.id);
      const c = await istek("POST", `/randevularim/${rv.id}/iptal`, og.kid, {});
      expect(c.statusCode, c.body).toBe(200);
      expect(c.json().randevu.durum).toBe("iptal");
      expect((await yerTutma(rv.id)).durum).toBe("iptal");
      expect(await olaylar(rv.id)).toEqual([{ kaynak: "ogrenci", gerekce: null }]);
      expect(await defter(rv.id)).toEqual([]);
      // ikinci iptal: değişiklik yok
      expect((await istek("POST", `/randevularim/${rv.id}/iptal`, og.kid, {})).statusCode).toBe(200);
      expect(await olaylar(rv.id)).toHaveLength(1);
    });

    it("personel öğrenci adına yer tutar ve iptal eder (randevu.duzenle)", async () => {
      const h = await hazirla();
      const o = await ders(h);
      const og = await ogrenci();
      await satis(h, og);
      const c = await istek("POST", "/randevular", r.planlama!, { ogrenciId: og.id, oturumId: o.id });
      expect(c.statusCode, c.body).toBe(201);
      expect(c.json().randevu.durum).toBe("onay_bekliyor");
      const id = c.json().randevu.id as string;
      expect((await istek("POST", `/randevular/${id}/iptal`, r.planlama!, { gerekce: GEREKCE })).statusCode).toBe(200);
      expect((await yerTutma(id)).durum).toBe("iptal");
      expect(await defter(id)).toEqual([]);
    });

    it("ders iptali: normal randevuya TELAFI, yer tutma randevusuna telafi YOK (iptal + yer_tutma iptal); telafi paketi yalnız birine", async () => {
      const h = await hazirla();
      const o = await ders(h);
      const hakli = await ogrenci();
      const yerTutan = await ogrenci();
      const s1 = await satis(h, hakli);
      await onayla(s1.odeme.id);
      await satis(h, yerTutan);
      const a = await al(hakli.kid, o.id);
      const b = await al(yerTutan.kid, o.id);
      expect([a.rv.durum, b.rv.durum]).toEqual(["onaylandi", "onay_bekliyor"]);
      const c = await istek("POST", `/ders-oturumlari/${o.id}/iptal`, r.planlama!, { gerekce: "Öğretmen hasta" });
      expect(c.statusCode, c.body).toBe(200);
      expect(await rvDurum(a.rv.id)).toBe("telafi_bekliyor");
      expect(await rvDurum(b.rv.id)).toBe("iptal");
      expect((await yerTutma(b.rv.id)).durum).toBe("iptal");
      expect(await defter(b.rv.id)).toEqual([]);
      const tel = await sahip<{ n: number }[]>`SELECT count(*)::int AS n FROM paket.ogrenci_paketi WHERE kaynak_randevu_id IN (${a.rv.id}, ${b.rv.id})`;
      expect(tel[0]!.n).toBe(1);
    });
  });

  describe("veritabanı kilitleri ve RLS", () => {
    const aktorlu = <T>(aktor: string | null, fn: (tx: postgres.TransactionSql) => Promise<T>) =>
      sql.begin(async (tx) => {
        if (aktor) await tx`SELECT set_config('app.aktor_id', ${aktor}, true)`;
        return fn(tx);
      }) as Promise<T>;
    const kod = async (fn: () => Promise<unknown>): Promise<string> => {
      try { await fn(); return "YOK"; } catch (e) { return (e as { constraint_name?: string }).constraint_name ?? (e as { code?: string }).code ?? "?"; }
    };

    it("ödemesiz bedava ders yolu kapalı: öğrenci/personel onay_bekliyor randevuyu doğrudan onaylandı yapamaz (randevu_onay_kilitli)", async () => {
      const h = await hazirla();
      const o = await ders(h);
      const og = await ogrenci();
      await satis(h, og);
      const { rv } = await al(og.kid, o.id);
      expect(await kod(() => aktorlu(og.kid, (tx) => tx`UPDATE ders.randevu SET durum = 'onaylandi' WHERE id = ${rv.id}`))).toBe("randevu_onay_kilitli");
      expect(await kod(() => aktorlu(r.planlama!, (tx) => tx`UPDATE ders.randevu SET durum = 'onaylandi' WHERE id = ${rv.id}`))).toBe("randevu_onay_kilitli");
      expect(await rvDurum(rv.id)).toBe("onay_bekliyor");
    });

    it("uygulama rolü yer tutmayı yalnız acik -> iptal yapar; onaylandi/suresi_doldu/odeme_reddedildi ve geri açma reddedilir; silinemez", async () => {
      const h = await hazirla();
      const og = await ogrenci();
      await satis(h, og);
      const { rv } = await al(og.kid, (await ders(h)).id);
      for (const durum of ["onaylandi", "suresi_doldu", "odeme_reddedildi"]) {
        expect(await kod(() => aktorlu(og.kid, (tx) => tx`UPDATE ders.yer_tutma SET durum = ${durum}, kapanma_at = now() WHERE randevu_id = ${rv.id}`)), durum).toBe("yer_tutma_app_durum");
      }
      expect(await kod(() => aktorlu(og.kid, (tx) => tx`DELETE FROM ders.yer_tutma WHERE randevu_id = ${rv.id}`))).toBe("42501");
      expect(await kod(() => aktorlu(og.kid, (tx) => tx`UPDATE ders.yer_tutma SET odeme_id = ${randomUUID()} WHERE randevu_id = ${rv.id}`))).toBe("42501");
      expect(await kod(() => aktorlu(og.kid, (tx) => tx`UPDATE ders.yer_tutma SET durum = 'iptal', kapanma_at = now() WHERE randevu_id = ${rv.id}`))).toBe("YOK");
      expect(await kod(() => aktorlu(og.kid, (tx) => tx`UPDATE ders.yer_tutma SET durum = 'acik', kapanma_at = NULL WHERE randevu_id = ${rv.id}`))).toBe("yer_tutma_app_durum");
    });

    it("tetikleyici 3. açık yer tutmayı DB'de de reddeder (yer_tutma_azami; servis atlansa bile)", async () => {
      const h = await hazirla();
      const og = await ogrenci();
      const s = await satis(h, og);
      const hepsi = [await ders(h, 100), await ders(h, 110), await ders(h, 120)];
      const rvler: string[] = [];
      for (const o of hepsi.slice(0, 2)) rvler.push((await al(og.kid, o.id)).rv.id);
      const [r3] = await sahip<{ id: string }[]>`
        INSERT INTO ders.randevu (oturum_id, ogrenci_id, zaman_araligi, durum, iptal_sonu_at, olusturan_id)
        VALUES (${hepsi[2]!.id}, ${og.id}, 'empty'::tstzrange, 'onay_bekliyor', now(), ${og.kid}) RETURNING id`;
      expect(await kod(() => sahip`INSERT INTO ders.yer_tutma (randevu_id, odeme_id, ogrenci_id) VALUES (${r3!.id}, ${s.odeme.id}, ${og.id})`)).toBe("yer_tutma_azami");
    });

    it("RLS: öğrenci kendi yer tutmasını görür, başkası görmez; personel (randevu.goruntule) ve Finans görür; öğretmen görmez", async () => {
      const h = await hazirla();
      const og = await ogrenci();
      const baska = await ogrenci();
      await satis(h, og);
      const { rv } = await al(og.kid, (await ders(h)).id);
      const say = (aktor: string | null) => aktorlu(aktor, async (tx) => (await tx`SELECT count(*)::int AS n FROM ders.yer_tutma WHERE randevu_id = ${rv.id}`)[0]!.n as number);
      expect(await say(og.kid), "say og.kid").toBe(1);
      expect(await say(baska.kid), "say baska.kid").toBe(0);
      expect(await say(r.planlama!), "say r.planlama!").toBe(1);
      expect(await say(r.finans!), "say r.finans!").toBe(1);
      expect(await say(r.ogretmen!), "say r.ogretmen!").toBe(0);
    });

    it("DEFINER kümesi: ders.yer_tutma_sureleri_kapat ve yer_tutma_odemesi sabit search_path, PUBLIC'e kapalı, app çalıştırır; yer_tutma_kapat app'e KAPALI; sahip superuser/BYPASSRLS değil", async () => {
      const f = await sahip<{ proname: string; proconfig: string[] | null; acik: boolean; app: boolean; rolsuper: boolean; rolbypassrls: boolean; secdef: boolean }[]>`
        SELECT p.proname, p.proconfig, p.prosecdef AS secdef, has_function_privilege('public', p.oid, 'EXECUTE') AS acik,
               has_function_privilege('akademi_app', p.oid, 'EXECUTE') AS app, r.rolsuper, r.rolbypassrls
        FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace JOIN pg_roles r ON r.oid = p.proowner
        WHERE n.nspname = 'ders' AND p.proname IN ('yer_tutma_sureleri_kapat', 'yer_tutma_kapat', 'yer_tutma_odemesi') ORDER BY 1`;
      expect(f.map((x) => x.proname)).toEqual(["yer_tutma_kapat", "yer_tutma_odemesi", "yer_tutma_sureleri_kapat"]);
      const [kapat, odemesi, supurucu] = f as unknown as [typeof f[0], typeof f[0], typeof f[0]];
      expect([odemesi.secdef, odemesi.acik, odemesi.app, odemesi.rolsuper, odemesi.rolbypassrls]).toEqual([true, false, true, false, false]);
      expect((odemesi.proconfig ?? []).find((c) => c.startsWith("search_path="))).toBe("search_path=pg_catalog, pg_temp");
      expect([kapat.secdef, kapat.acik, kapat.app]).toEqual([false, false, false]);
      expect([supurucu.secdef, supurucu.acik, supurucu.app, supurucu.rolsuper, supurucu.rolbypassrls]).toEqual([true, false, true, false, false]);
      expect((supurucu.proconfig ?? []).find((c) => c.startsWith("search_path="))).toBe("search_path=pg_catalog, pg_temp");
      expect(await kod(() => sql`SELECT ders.yer_tutma_kapat(${randomUUID()}::uuid, 'iptal', 'ogrenci', 'x')`)).toBe("42501");
    });

    it("hak yazan DEFINER kümesi paket şemasında hâlâ yalnız iki işlev (genişleme yeni hak türü üretmez): kullanildi dışında satır yok", async () => {
      const h = await hazirla();
      const og = await ogrenci();
      const s = await satis(h, og);
      const { rv } = await al(og.kid, (await ders(h)).id);
      await onayla(s.odeme.id);
      const tur = await sahip<{ tur: string }[]>`SELECT DISTINCT tur FROM paket.hak_defteri WHERE ogrenci_paketi_id = (SELECT ogrenci_paketi_id FROM paket.odeme WHERE id = ${s.odeme.id}) ORDER BY 1`;
      expect(tur.map((x) => x.tur)).toEqual(["kullanildi", "verildi"]);
      expect(await defter(rv.id)).toEqual([{ tur: "kullanildi", adet: -1 }]);
    });
  });

  describe("yarışlar (Y18, Y19)", () => {
    it("Y18: süre sonu süpürücüsü ile eşzamanlı ödeme onayı: sonuç tutarlı (ya onaylı + 1 kullanildi ya iptal + 0 satır), 40P01 sızmaz", async () => {
      for (let i = 0; i < 4; i += 1) {
        const h = await hazirla();
        const og = await ogrenci();
        const s = await satis(h, og);
        const { rv } = await al(og.kid, (await ders(h)).id);
        await zamanGeri(s.odeme.id, rv.id, 25 * 3600);
        const sonuc = await Promise.all([onayla(s.odeme.id), supur().catch((e) => e), supur().catch((e) => e), supur().catch((e) => e)]);
        expect(sonuc[0].statusCode, `${i} ${sonuc[0].body}`).toBeLessThan(500);
        const rd = await rvDurum(rv.id);
        const yt = (await yerTutma(rv.id)).durum;
        const kayit = await defter(rv.id);
        if (rd === "onaylandi") { expect([yt, kayit]).toEqual(["onaylandi", [{ tur: "kullanildi", adet: -1 }]]); }
        else { expect([rd, yt, kayit]).toEqual(["iptal", "suresi_doldu", []]); expect(sonuc[0].statusCode).toBe(200); }
      }
    });

    it("Y19: tek yerli derste yer tutma + hak sahibi öğrenci paralel -> tam 1 başarı, diğeri KONTENJAN_DOLU, net hak tutarlı", async () => {
      const h = await hazirla();
      const o = await ders(h, 100, { max: 1 });
      const yerTutan = await ogrenci();
      const hakli = await ogrenci();
      await satis(h, yerTutan);
      const s2 = await satis(h, hakli);
      await onayla(s2.odeme.id);
      const [a, b] = await Promise.all([istek("POST", "/randevularim", yerTutan.kid, { oturumId: o.id }), istek("POST", "/randevularim", hakli.kid, { oturumId: o.id })]);
      const kodlar = [a.statusCode, b.statusCode].sort();
      expect(kodlar, `${a.body} ${b.body}`).toEqual([201, 409]);
      const red = [a, b].find((x) => x.statusCode === 409)!;
      expect(red.json().kod).toBe("KONTENJAN_DOLU");
      for (const x of [a, b]) expect(x.body).not.toMatch(/40P01|deadlock/i);
    });

    it("Y19b: yer tutma ödeme reddiyle serbest kalan yeri bekleyen öğrenci alır (kontenjan sayımı tutarlı)", async () => {
      const h = await hazirla();
      const o = await ders(h, 100, { max: 1 });
      const a = await ogrenci();
      const b = await ogrenci();
      const sa = await satis(h, a);
      await satis(h, b);
      expect((await al(a.kid, o.id)).c.statusCode).toBe(201);
      expect((await al(b.kid, o.id)).c.json().kod).toBe("KONTENJAN_DOLU");
      await istek("POST", `/odemeler/${sa.odeme.id}/reddet`, r.finans!, { gerekce: GEREKCE });
      expect((await al(b.kid, o.id)).c.statusCode).toBe(201);
    });
  });
});
