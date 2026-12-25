import { randomInt, randomUUID } from "node:crypto";
import { resolve } from "node:path";
import type { FastifyInstance } from "fastify";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { bugunTR } from "@akademi/shared";
import { havuzOlustur, type Sql } from "../src/cekirdek/db";
import type { YetkiKimligi } from "../src/cekirdek/yetki";
import { buildApp } from "../src/app";
import { type Depolar, pgDepolari } from "../src/depolar";
import type { KodGonderici } from "../src/moduller/kimlik/kod-gonderici";
import type { OturumAyarlari } from "../src/moduller/kimlik/oturum-servis";
import { parolaOzetle } from "../src/moduller/kimlik/parola";
import { TEST_AKTOR_AYARI, testAktoruHazirla } from "./test-aktor";

// Kabul ölçütü: G-10, G-12..G-15, G-23, karar 04/18-31, karar 13. Gerçek PostgreSQL (akademi_test, uygulama rolü).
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
if (!SAHIP_URL) console.warn("[randevu-pg.test] DATABASE_TEST_URL/DATABASE_MIGRATE_URL yok: gerçek PostgreSQL testleri ATLANDI.");

const PAROLA = "Test-parola-1";
const COK = { limit: 1_000_000, pencereSn: 900 };
const AYAR: Partial<OturumAyarlari> = {
  sinirlar: { giris_hesap: COK, giris_hesap_ip: COK, giris_ip: COK, kod_ip: COK, yeniden_hesap: COK, davet_ip: COK, kod_telefon: COK, parola_ip: COK, parola_hesap: COK },
};
const YOK = "00000000-0000-4000-8000-000000000000";
const yeniTelefon = () => `+905${String(randomInt(1e9)).padStart(9, "0")}`;
const yeniEposta = () => `r.${randomUUID().slice(0, 12)}@ornek.test`;
const benzersiz = (on: string) => `${on} ${randomUUID().slice(0, 8)}`;
const GEREKCE = "Test gerekçesi";
const ZOOM = "https://zoom.us/j/1234567890";
const SAAT = 3_600_000;
const sonra = (saat: number) => new Date(Date.now() + saat * SAAT).toISOString();

class Gonderici implements KodGonderici {
  readonly yalnizGelistirme = false;
  async gonder() { /* kod kullanılmıyor */ }
}

type Rv = { id: string; oturumId: string; durum: string; iptalSonuAt: string; iptalEdilebilir: boolean; telafi: { durum: string; bitisAt: string } | null; katilim: string | null };

describe.skipIf(!SAHIP_URL)("randevu: al, iptal, istisna, telafi, listeler (gerçek PostgreSQL, uygulama rolü)", () => {
  let sql: Sql;
  let sahip: postgres.Sql;
  let d: Depolar;
  let app: FastifyInstance;
  let ozet = "";
  let tanimB = "";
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

  const bir = async <T,>(q: PromiseLike<T[]>): Promise<T> => (await q)[0]!;
  const bas = (id: string | null | undefined) => (id ? { "x-test-kullanici": id } : {});
  /** POST'lara her çağrıda yeni `Idempotency-Key` (anahtar: null -> hiç gönderme; dizge -> aynı anahtarı yinelemek için). */
  const istek = (yontem: "GET" | "POST" | "PUT", url: string, aktor: string | null | undefined, govde?: unknown, anahtar?: string | null) =>
    app.inject({
      method: yontem, url,
      headers: { ...bas(aktor), ...(yontem === "POST" && anahtar !== null ? { "idempotency-key": anahtar ?? randomUUID() } : {}) },
      ...(govde === undefined ? {} : { payload: govde as object }),
    });

  async function hazirla(ek: { sabitLink?: string | null } = {}) {
    const brans = (await istek("POST", "/branslar", r.planlama!, { ad: benzersiz("Branş") })).json().brans as { id: string };
    const og = await istek("POST", "/ogretmenler", r.planlama!, {
      adSoyad: "Fatma Nur Demir", eposta: yeniEposta(), telefon: yeniTelefon(), branslar: [brans.id], sabitLink: ZOOM, gerekce: GEREKCE, ...ek,
    });
    expect(og.statusCode, og.body).toBe(201);
    const ogretmen = og.json().ogretmen as { id: string };
    const k = await istek("POST", "/kurslar", r.planlama!, {
      bransId: brans.id, ad: benzersiz("Kurs"), varsayilanTur: "grup", varsayilanSureDk: 60, varsayilanMin: 1, varsayilanMax: 8,
    });
    expect(k.statusCode, k.body).toBe(201);
    return { brans, ogretmen, kurs: k.json().kurs as { id: string; ad: string } };
  }
  type H = Awaited<ReturnType<typeof hazirla>>;
  /** Yayında ders (varsayılan 100 saat sonra, grup, 1-8). */
  const ders = async (h: H, ek: Record<string, unknown> = {}) => {
    const c = await istek("POST", "/ders-oturumlari", r.planlama!, { kursId: h.kurs.id, ogretmenId: h.ogretmen.id, baslangicAt: sonra(100), durum: "yayinda", ...ek });
    expect(c.statusCode, c.body).toBe(201);
    return c.json().oturum as { id: string; surum: number; baslangicAt: string; bitisAt: string };
  };

  /** Öğrenci: profil + (hesaplı ise) kullanıcı. `kid` oturum kimliği (x-test-kullanici). */
  async function ogrenci(ek: { dogum?: string; hesap?: boolean; durum?: string } = {}) {
    const kid = ek.hesap === false ? null : await kullanici("ogrenci");
    const [p] = await sahip<{ id: string }[]>`
      INSERT INTO kisi.ogrenci_profili (kullanici_id, ad, soyad, dogum_tarihi, hesap_durumu)
      VALUES (${kid}, ${"Öğr" + randomUUID().slice(0, 6)}, 'Deneme', ${ek.dogum ?? "2005-01-01"}::date, ${ek.durum ?? (kid ? "aktif" : "girissiz")}) RETURNING id`;
    return { kid, id: p!.id };
  }
  /** Test tohumu (L-16 ruhu): yalnız sahip bağlantısı hak verir. */
  async function paket(ogrenciId: string, ek: { hak?: number; tur?: "bireysel" | "grup"; bitisGun?: number; bransId?: string | null } = {}) {
    const hak = ek.hak ?? 3;
    const [p] = await sahip<{ id: string }[]>`
      INSERT INTO paket.ogrenci_paketi (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, net_tutar_kurus, baslangic_at, bitis_at, brans_id)
      VALUES (${ogrenciId}, ${ek.tur === "bireysel" ? tanimB : tanimG}, ${hak}, ${hak * 10000}, now() - interval '1 day', now() + make_interval(days => ${ek.bitisGun ?? 30}), ${ek.bransId ?? null})
      RETURNING id`;
    await sahip`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, odeme_id) VALUES (${p!.id}, 'verildi', ${hak}, ${randomUUID()})`;
    return p!.id;
  }
  const bakiye = async (paketId: string) => (await sahip<{ b: number }[]>`SELECT bakiye::int AS b FROM paket.hak_bakiye WHERE ogrenci_paketi_id = ${paketId}`)[0]!.b;
  const defter = (randevuId: string) => sahip<{ tur: string; adet: number; neden: string | null; harcama_no: number; ogrenci_paketi_id: string; iptal_id: string | null }[]>`
    SELECT tur, adet, neden, harcama_no, ogrenci_paketi_id, iptal_id FROM paket.hak_defteri WHERE randevu_id = ${randevuId} ORDER BY olusma_at, id`;
  const denetimler = (id: string) => sahip<{ eylem: string; sonra: Record<string, unknown>; gerekce: string | null }[]>`
    SELECT eylem, sonra, gerekce FROM sistem.denetim_kaydi WHERE nesne_id = ${id} ORDER BY id`;
  const satir = async (id: string) => (await sahip<Record<string, unknown>[]>`SELECT * FROM ders.randevu WHERE id = ${id}`)[0]!;
  // N8: paylasilan akademi_test'te biriken yayindaki derslerden etkilenmemek icin Ders Bul HER ZAMAN kendi kurslarimizla suzulur.
  const bulKurs = async (kid: string | null, ...kursIdler: string[]) => {
    const sonuc: Record<string, unknown>[] = [];
    for (const k of kursIdler) sonuc.push(...((await istek("GET", `/ders-bul?kursId=${k}`, kid!)).json().dersler as Record<string, unknown>[]));
    return sonuc as any[];
  };
  const al = async (kid: string, oturumId: string) => {
    const c = await istek("POST", "/randevularim", kid, { oturumId });
    return { c, rv: c.json().randevu as Rv };
  };

  beforeAll(async () => {
    sql = havuzOlustur({ url: URL_!, enFazla: 25, baglantiAyarlari: TEST_AKTOR_AYARI });
    sahip = postgres(SAHIP_URL!, { max: 4, onnotice: () => {} });
    await testAktoruHazirla(sahip as unknown as import("postgres").Sql);
    d = pgDepolari(sql);
    ozet = await parolaOzetle(PAROLA, { N: 2 ** 10, r: 8, p: 1 });
    const ek = randomUUID().slice(0, 8);
    for (const tur of ["bireysel", "grup"] as const) {
      const [t] = await sahip<{ id: string }[]>`
        INSERT INTO paket.paket_tanimi (kod, ad, tur, ders_sayisi, gecerlilik_gun, fiyat_kurus) VALUES (${`RT-${ek}-${tur}`}, ${`Randevu test ${tur}`}, ${tur}, 10, 90, 100000) RETURNING id`;
      if (tur === "bireysel") tanimB = t!.id; else tanimG = t!.id;
    }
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

  describe("randevu al (G-12, G-13)", () => {
    it("öğrenci alır: onaylandı, iptal_sonu = başlangıç - 6 saat; tek `kullanildi` -1; denetim; yanıtta başka öğrenci alanı ve bağlantı yok", async () => {
      const h = await hazirla();
      const o = await ders(h);
      const og = await ogrenci();
      const p = await paket(og.id);
      const { c, rv } = await al(og.kid!, o.id);
      expect(c.statusCode, c.body).toBe(201);
      expect(rv).toMatchObject({ durum: "onaylandi", oturumId: o.id, iptalEdilebilir: true, telafi: null, katilim: null });
      expect(Date.parse(rv.iptalSonuAt)).toBe(Date.parse(o.baslangicAt) - 6 * SAAT);
      expect(await bakiye(p)).toBe(2);
      const dft = await defter(rv.id);
      expect(dft).toHaveLength(1);
      expect(dft[0]).toMatchObject({ tur: "kullanildi", adet: -1, harcama_no: 1, ogrenci_paketi_id: p });
      const den = (await denetimler(rv.id)).filter((x) => x.eylem === "randevu.olusturuldu");
      expect(den).toHaveLength(1);
      expect(den[0]!.sonra).toMatchObject({ oturumId: o.id, ogrenciId: og.id, kaynak: "ogrenci" });
      expect(Object.keys(c.json().randevu)).not.toEqual(expect.arrayContaining(["ogrenciId"]));
      expect(c.body).not.toMatch(/zoom|https|randevu_|ogrenciAd|dogum/i);
    });

    it("istekte öğrenci/paket kimliği ve ek alan 400; anahtarsız 400; aynı anahtar aynı yanıtı tekrarlar, tek randevu ve tek `kullanildi`", async () => {
      const h = await hazirla();
      const o = await ders(h);
      const og = await ogrenci();
      const p = await paket(og.id);
      expect((await istek("POST", "/randevularim", og.kid, { oturumId: o.id, ogrenciId: og.id })).statusCode).toBe(400);
      expect((await istek("POST", "/randevularim", og.kid, { oturumId: o.id, ogrenciPaketiId: p })).statusCode).toBe(400);
      expect((await istek("POST", "/randevularim", og.kid, {})).statusCode).toBe(400);
      const anahtarsiz = await istek("POST", "/randevularim", og.kid, { oturumId: o.id }, null);
      expect(anahtarsiz.statusCode).toBe(400);
      expect(anahtarsiz.json().kod).toBe("IDEMPOTENCY_ANAHTARI_GEREKLI");
      const anahtar = randomUUID();
      const ilkYanit = await istek("POST", "/randevularim", og.kid, { oturumId: o.id }, anahtar);
      const iki = await istek("POST", "/randevularim", og.kid, { oturumId: o.id }, anahtar);
      expect(ilkYanit.statusCode).toBe(201);
      expect(iki.statusCode).toBe(201);
      expect(iki.headers["idempotency-replayed"]).toBe("true");
      expect(iki.json().randevu.id).toBe(ilkYanit.json().randevu.id);
      const { n } = await bir(sahip<{ n: number }[]>`SELECT count(*)::int AS n FROM ders.randevu WHERE ogrenci_id = ${og.id}`);
      expect(n).toBe(1);
      expect(await bakiye(p)).toBe(2);
    });

    it("hak seçimi: bitişi en yakın; ders başlangıcı hak bitişinden önce olmalı; tür ve branş uyar; hak yoksa HAK_YOK ve randevu yok", async () => {
      const h = await hazirla();
      const o = await ders(h, { baslangicAt: sonra(100) });
      // yakın (2 gün) hak derse yetmez (ders ~4 gün sonra); 20 gün ile 40 gün arasında 20 gün olan seçilir.
      const og = await ogrenci();
      const kisa = await paket(og.id, { bitisGun: 2 });
      const uzun = await paket(og.id, { bitisGun: 40 });
      const yakin = await paket(og.id, { bitisGun: 20 });
      const yanlisTur = await paket(og.id, { bitisGun: 10, tur: "bireysel" });
      const yanlisBrans = await paket(og.id, { bitisGun: 11, bransId: (await istek("POST", "/branslar", r.planlama!, { ad: benzersiz("Başka") })).json().brans.id });
      const bul = (await bulKurs(og.kid, h.kurs.id)) as { oturumId: string; hak: { bitisAt: string } | null }[];
      const satirBul = bul.find((x) => x.oturumId === o.id)!;
      const [yakinBitis] = await sahip<{ bitis_at: Date }[]>`SELECT bitis_at FROM paket.ogrenci_paketi WHERE id = ${yakin}`;
      expect(Date.parse(satirBul.hak!.bitisAt)).toBe(yakinBitis!.bitis_at.getTime());
      const { c, rv } = await al(og.kid!, o.id);
      expect(c.statusCode, c.body).toBe(201);
      expect((await defter(rv.id))[0]!.ogrenci_paketi_id).toBe(yakin);
      for (const p of [kisa, uzun, yanlisTur, yanlisBrans]) expect(await bakiye(p)).toBe(3);
      expect(await bakiye(yakin)).toBe(2);

      const yok = await ogrenci();
      await paket(yok.id, { bitisGun: 2 });
      await paket(yok.id, { tur: "bireysel" });
      const h2 = await istek("POST", "/randevularim", yok.kid, { oturumId: o.id });
      expect(h2.statusCode).toBe(409);
      expect(h2.json()).toEqual({ kod: "HAK_YOK", parametreler: {} });
      const hicYok = await ogrenci();
      expect((await istek("POST", "/randevularim", hicYok.kid, { oturumId: o.id })).json().kod).toBe("HAK_YOK");
      const { n } = await bir(sahip<{ n: number }[]>`SELECT count(*)::int AS n FROM ders.randevu WHERE ogrenci_id = ANY(${[yok.id, hicYok.id]})`);
      expect(n).toBe(0);
    });

    it("hak tükenince HAK_YOK (bakiye 0); kapanış geçmiş ders RANDEVU_KAPALI; taslak: öğrenciye 404, personele RANDEVU_KAPALI; iptal edilmiş RANDEVU_KAPALI", async () => {
      const h = await hazirla();
      const og = await ogrenci();
      await paket(og.id, { hak: 1 });
      const a = await ders(h, { baslangicAt: sonra(100) });
      const b = await ders(h, { baslangicAt: sonra(110) });
      expect((await al(og.kid!, a.id)).c.statusCode).toBe(201);
      expect((await istek("POST", "/randevularim", og.kid, { oturumId: b.id })).json().kod).toBe("HAK_YOK");
      const taslak = await ders(h, { baslangicAt: sonra(120), durum: "taslak" });
      expect((await istek("POST", "/randevularim", og.kid, { oturumId: taslak.id })).statusCode).toBe(404);
      const per = await ogrenci({ hesap: false, dogum: "2016-01-01" });
      await paket(per.id);
      const pt = await istek("POST", "/randevular", r.destek, { oturumId: taslak.id, ogrenciId: per.id });
      expect(pt.statusCode).toBe(400);
      expect(pt.json().parametreler.kural).toBe("RANDEVU_KAPALI");
      const [kapali] = await sahip<{ id: string }[]>`
        INSERT INTO ders.ders_oturumu (kurs_id, ogretmen_id, baslangic_at, sure_dk, bitis_at, tur, min_kontenjan, max_kontenjan, rezervasyon_kapanis_at, durum, yayinlanma_at, link_modu)
        VALUES (${h.kurs.id}, ${h.ogretmen.id}, now() + interval '2 hours', 60, now() + interval '3 hours', 'grup', 1, 5, now() - interval '1 hour', 'yayinda', now(), 'ogretmen_sabit') RETURNING id`;
      const og2 = await ogrenci();
      await paket(og2.id);
      const k = await istek("POST", "/randevularim", og2.kid, { oturumId: kapali!.id });
      expect(k.statusCode).toBe(400);
      expect(k.json().parametreler.kural).toBe("RANDEVU_KAPALI");
      const iptal = await ders(h, { baslangicAt: sonra(130) });
      await istek("POST", `/ders-oturumlari/${iptal.id}/iptal`, r.planlama!, { gerekce: GEREKCE });
      expect((await istek("POST", "/randevularim", og2.kid, { oturumId: iptal.id })).json().parametreler.kural).toBe("RANDEVU_KAPALI");
      expect((await istek("POST", "/randevularim", og2.kid, { oturumId: YOK })).statusCode).toBe(404);
      const bul = (await bulKurs(og2.kid, h.kurs.id)) as { oturumId: string }[];
      const idler = bul.map((x) => x.oturumId);
      expect(idler).not.toContain(taslak.id);
      expect(idler).not.toContain(iptal.id);
      expect(idler).not.toContain(kapali!.id);
    });

    it("100 paralel istek, son yer: tek kazanan, 99 KONTENJAN_DOLU, kaybedenlerin hakkı düşmez; 5xx ve SUNUCU_MESGUL yok", async () => {
      const h = await hazirla();
      const o = await ders(h, { min: 1, max: 1 });
      const ogrenciler = [];
      for (let i = 0; i < 100; i++) {
        const og = await ogrenci();
        const p = await paket(og.id, { hak: 1 });
        ogrenciler.push({ ...og, p });
      }
      const sonuc = await Promise.all(ogrenciler.map((s) => istek("POST", "/randevularim", s.kid, { oturumId: o.id })));
      const durumlar = sonuc.map((x) => x.statusCode);
      expect(durumlar.filter((x) => x === 201)).toHaveLength(1);
      expect(sonuc.filter((x) => x.statusCode === 409).every((x) => x.json().kod === "KONTENJAN_DOLU")).toBe(true);
      expect(durumlar.filter((x) => x === 409)).toHaveLength(99);
      const { n } = await bir(sahip<{ n: number }[]>`SELECT count(*)::int AS n FROM ders.randevu WHERE oturum_id = ${o.id}`);
      expect(n).toBe(1);
      const bakiyeler = await Promise.all(ogrenciler.map((s) => bakiye(s.p)));
      expect(bakiyeler.filter((b) => b === 0)).toHaveLength(1);
      expect(bakiyeler.filter((b) => b === 1)).toHaveLength(99);
      const { k } = await bir(sahip<{ k: number }[]>`SELECT count(*)::int AS k FROM paket.hak_defteri hd JOIN ders.randevu rr ON rr.id = hd.randevu_id WHERE rr.oturum_id = ${o.id}`);
      expect(k).toBe(1);
    }, 120_000);

    it("aynı öğrenci aynı derse paralel çift gönderim (farklı anahtar): tek randevu, tek `kullanildi`, diğeri ZATEN_RANDEVU", async () => {
      const h = await hazirla();
      const o = await ders(h);
      const og = await ogrenci();
      const p = await paket(og.id);
      const s = await Promise.all([1, 2, 3, 4, 5].map(() => istek("POST", "/randevularim", og.kid, { oturumId: o.id })));
      expect(s.filter((x) => x.statusCode === 201)).toHaveLength(1);
      for (const x of s.filter((y) => y.statusCode !== 201)) {
        expect(x.statusCode).toBe(409);
        expect(x.json()).toEqual({ kod: "CAKISMA", parametreler: { kural: "ZATEN_RANDEVU" } });
      }
      expect(await bakiye(p)).toBe(2);
    });

    it("öğrenci çakışması: kesişen saat OGRENCI_CAKISMA (yalnız kendi dersinin adı ve saati); bitişik ders çakışmaz; hak düşmez", async () => {
      const h1 = await hazirla();
      const h2 = await hazirla();
      const bas1 = sonra(100);
      const a = await ders(h1, { baslangicAt: bas1 });
      const kesisen = await ders(h2, { baslangicAt: new Date(Date.parse(bas1) + 30 * 60_000).toISOString() });
      const bitisik = await ders(h2, { baslangicAt: new Date(Date.parse(bas1) + 60 * 60_000 + 3 * SAAT).toISOString() });
      const bitisik2 = await ders(h1, { baslangicAt: new Date(Date.parse(bas1) + 60 * 60_000).toISOString() });
      const og = await ogrenci();
      const p = await paket(og.id, { hak: 5 });
      expect((await al(og.kid!, a.id)).c.statusCode).toBe(201);
      const c = await istek("POST", "/randevularim", og.kid, { oturumId: kesisen.id });
      expect(c.statusCode).toBe(409);
      expect(c.json().kod).toBe("OGRENCI_CAKISMA");
      expect(c.json().parametreler).toEqual({ dersAd: h1.kurs.ad, baslangicAt: a.baslangicAt, bitisAt: a.bitisAt });
      const bul = (await bulKurs(og.kid, h1.kurs.id, h2.kurs.id)) as { oturumId: string; cakisiyor: boolean; benimRandevum: boolean }[];
      expect(bul.find((x) => x.oturumId === kesisen.id)!.cakisiyor).toBe(true);
      expect(bul.find((x) => x.oturumId === a.id)!.benimRandevum).toBe(true);
      expect((await al(og.kid!, bitisik2.id)).c.statusCode).toBe(201);
      expect((await al(og.kid!, bitisik.id)).c.statusCode).toBe(201);
      expect(await bakiye(p)).toBe(2);
    });

    it("13 yaş altı: kendi adına 403 (al, iptal, liste, Ders Bul); personel adına alır; pasif hesap OGRENCI_PASIF; 13 yaş günü İstanbul gününe göre", async () => {
      const h = await hazirla();
      const o = await ders(h);
      const bugun = bugunTR();
      const yil = Number(bugun.slice(0, 4));
      const on13 = `${yil - 13}${bugun.slice(4)}`;
      const gunSonra = new Date(Date.parse(`${on13}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
      // 13 yaşını bugün dolduran: 13-17 (kendi alabilir). Yarın dolduracak: 13 altı.
      const tam13 = await ogrenci({ dogum: on13 });
      await paket(tam13.id);
      expect((await al(tam13.kid!, o.id)).c.statusCode).toBe(201);
      const kucuk = await ogrenci({ dogum: gunSonra });
      await paket(kucuk.id);
      for (const [y, u, g] of [["POST", "/randevularim", { oturumId: o.id }], ["POST", `/randevularim/${YOK}/iptal`, {}], ["GET", "/randevularim", undefined], ["GET", "/ders-bul", undefined]] as const) {
        const c = await istek(y, u, kucuk.kid, g);
        expect(c.statusCode, u).toBe(403);
        expect(c.json().kod).toBe("YETKISIZ");
      }
      // Girişsiz çocuk: yönetim adına
      const cocuk = await ogrenci({ hesap: false, dogum: "2016-03-01" });
      const p = await paket(cocuk.id);
      const c = await istek("POST", "/randevular", r.destek, { oturumId: o.id, ogrenciId: cocuk.id });
      expect(c.statusCode, c.body).toBe(201);
      expect(c.json().randevu).toMatchObject({ ogrenciId: cocuk.id, yasSinifi: "yas_13_alti", durum: "onaylandi" });
      expect(await bakiye(p)).toBe(2);
      const pasif = await ogrenci({ hesap: false, dogum: "2016-03-01", durum: "pasif" });
      await paket(pasif.id);
      const ps = await istek("POST", "/randevular", r.destek, { oturumId: o.id, ogrenciId: pasif.id });
      expect(ps.statusCode).toBe(400);
      expect(ps.json().parametreler.kural).toBe("OGRENCI_PASIF");
      expect((await istek("POST", "/randevular", r.destek, { oturumId: o.id, ogrenciId: YOK })).statusCode).toBe(404);
    });

    it("personel adına: Destek/Planlama/Yönetici alır, Finans 403; denetim yapanı ve öğrenciyi yazar; yanıtta öğrenci adı ve yaş sınıfı var, doğum tarihi/telefon yok", async () => {
      const h = await hazirla();
      const o = await ders(h);
      const og = await ogrenci();
      await paket(og.id, { hak: 5 });
      expect((await istek("POST", "/randevular", r.finans, { oturumId: o.id, ogrenciId: og.id })).statusCode).toBe(403);
      expect((await istek("POST", "/randevular", r.ogretmen, { oturumId: o.id, ogrenciId: og.id })).statusCode).toBe(403);
      expect((await istek("POST", "/randevular", null, { oturumId: o.id, ogrenciId: og.id })).statusCode).toBe(401);
      const c = await istek("POST", "/randevular", r.destek, { oturumId: o.id, ogrenciId: og.id });
      expect(c.statusCode, c.body).toBe(201);
      expect(c.json().randevu).toMatchObject({ ogrenciId: og.id, yasSinifi: "yas_18_ustu" });
      expect(c.body).not.toMatch(/dogum|telefon|eposta/i);
      const den = (await denetimler(c.json().randevu.id)).find((x) => x.eylem === "randevu.olusturuldu")!;
      expect(den.sonra).toMatchObject({ ogrenciId: og.id, kaynak: "personel" });
      const [dk] = await sahip<{ aktor_id: string }[]>`SELECT aktor_id FROM sistem.denetim_kaydi WHERE nesne_id = ${c.json().randevu.id} LIMIT 1`;
      expect(dk!.aktor_id).toBe(r.destek);
      // Aynı öğrenci için ikinci ders: planlama
      const o2 = await ders(h, { baslangicAt: sonra(110) });
      expect((await istek("POST", "/randevular", r.planlama, { oturumId: o2.id, ogrenciId: og.id })).statusCode).toBe(201);
    });
  });

  describe("iptal (G-14)", () => {
    it("süre içi iptal: iade +1 özgün pakete, bitiş korunur; durum iptal; tekrar çağrı (farklı anahtar) ikinci iade yazmaz; denetim ve olay tek", async () => {
      const h = await hazirla();
      const o = await ders(h);
      const og = await ogrenci();
      const p = await paket(og.id);
      const { bitis_at: once } = await bir(sahip<{ bitis_at: Date }[]>`SELECT bitis_at FROM paket.ogrenci_paketi WHERE id = ${p}`);
      const { rv } = await al(og.kid!, o.id);
      expect(await bakiye(p)).toBe(2);
      const c = await istek("POST", `/randevularim/${rv.id}/iptal`, og.kid, {});
      expect(c.statusCode, c.body).toBe(200);
      expect(c.json().randevu).toMatchObject({ durum: "iptal", iptalEdilebilir: false, katilim: "ogrenci_iptal" });
      expect(await bakiye(p)).toBe(3);
      const { bitis_at: sonraki } = await bir(sahip<{ bitis_at: Date }[]>`SELECT bitis_at FROM paket.ogrenci_paketi WHERE id = ${p}`);
      expect(sonraki.getTime()).toBe(once.getTime());
      const dft = await defter(rv.id);
      expect(dft.map((x) => [x.tur, x.adet, x.harcama_no])).toEqual([["kullanildi", -1, 1], ["iade", 1, 1]]);
      expect(dft[1]!.ogrenci_paketi_id).toBe(p);
      expect((await satir(rv.id)).iptal_at).not.toBeNull();
      // çift iptal
      const iki = await istek("POST", `/randevularim/${rv.id}/iptal`, og.kid, {});
      expect(iki.statusCode).toBe(200);
      expect(iki.json().randevu.durum).toBe("iptal");
      expect(await bakiye(p)).toBe(3);
      expect(await defter(rv.id)).toHaveLength(2);
      expect((await denetimler(rv.id)).filter((x) => x.eylem === "randevu.iptal_edildi")).toHaveLength(1);
      const { n } = await bir(sahip<{ n: number }[]>`SELECT count(*)::int AS n FROM ders.iptal_olayi WHERE randevu_id = ${rv.id}`);
      expect(n).toBe(1);
    });

    it("paralel çift iptal: tek iade; iptal + yeniden randevu zinciri: net hak her turda tutarlı, her randevu kendi satırı", async () => {
      const h = await hazirla();
      const o = await ders(h);
      const og = await ogrenci();
      const p = await paket(og.id);
      const ilk = (await al(og.kid!, o.id)).rv;
      const s = await Promise.all([1, 2, 3, 4].map(() => istek("POST", `/randevularim/${ilk.id}/iptal`, og.kid, {})));
      expect(s.every((x) => x.statusCode === 200)).toBe(true);
      expect(await bakiye(p)).toBe(3);
      expect((await defter(ilk.id)).filter((x) => x.tur === "iade")).toHaveLength(1);
      const ikinci = (await al(og.kid!, o.id)).rv;
      expect(ikinci.id).not.toBe(ilk.id);
      expect(await bakiye(p)).toBe(2);
      expect((await istek("POST", `/randevularim/${ikinci.id}/iptal`, og.kid, {})).statusCode).toBe(200);
      const ucuncu = (await al(og.kid!, o.id)).rv;
      expect(await bakiye(p)).toBe(2);
      const durumlar = await sahip<{ durum: string }[]>`SELECT durum FROM ders.randevu WHERE ogrenci_id = ${og.id} ORDER BY olusma_at, id`;
      expect(durumlar.map((x) => x.durum)).toEqual(["iptal", "iptal", "onaylandi"]);
      for (const rv of [ilk, ikinci]) expect((await defter(rv.id)).map((x) => x.tur)).toEqual(["kullanildi", "iade"]);
      expect((await defter(ucuncu.id)).map((x) => x.tur)).toEqual(["kullanildi"]);
      const { net } = await bir(sahip<{ net: number }[]>`SELECT sum(adet)::int AS net FROM paket.hak_defteri WHERE ogrenci_paketi_id = ${p}`);
      expect(net).toBe(2);
    });

    it("süre sınırı: iptal_sonu geçmişse 409 IPTAL_SURESI_GECTI {saat}; alım anında zaten geçmişse randevu alınır ama iptalEdilebilir=false; hak değişmez", async () => {
      const h = await hazirla();
      const yakin = await ders(h, { baslangicAt: sonra(5) });
      const uzak = await ders(h, { baslangicAt: sonra(100) });
      const og = await ogrenci();
      const p = await paket(og.id);
      const a = await al(og.kid!, yakin.id);
      expect(a.c.statusCode).toBe(201);
      expect(a.rv.iptalEdilebilir).toBe(false);
      const c = await istek("POST", `/randevularim/${a.rv.id}/iptal`, og.kid, {});
      expect(c.statusCode).toBe(409);
      expect(c.json()).toEqual({ kod: "IPTAL_SURESI_GECTI", parametreler: { saat: 6 } });
      expect(await bakiye(p)).toBe(2);
      const b = (await al(og.kid!, uzak.id)).rv;
      expect(b.iptalEdilebilir).toBe(true);
      // sınır: iptal_sonu_at şimdinin 1 saniye gerisine çekilince reddedilir, 1 saat ilerisine çekilince geçer
      await sahip`UPDATE ders.randevu SET iptal_sonu_at = clock_timestamp() - interval '1 second' WHERE id = ${b.id}`;
      expect((await istek("POST", `/randevularim/${b.id}/iptal`, og.kid, {})).json().kod).toBe("IPTAL_SURESI_GECTI");
      await sahip`UPDATE ders.randevu SET iptal_sonu_at = clock_timestamp() + interval '1 hour' WHERE id = ${b.id}`;
      expect((await istek("POST", `/randevularim/${b.id}/iptal`, og.kid, {})).statusCode).toBe(200);
      expect(await bakiye(p)).toBe(2);
    });

    it("İstanbul saati: 00:30 TR dersi (önceki gün 21:30Z) Ders Bul penceresinde ve iptal_sonu İstanbul'a göre; ayar değişince eski randevunun iptal_sonu'su değişmez", async () => {
      const h = await hazirla();
      const gun = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
      const bas = `${gun}T00:30:00+03:00`;
      const o = await ders(h, { baslangicAt: bas });
      expect(o.baslangicAt).toBe(new Date(Date.parse(`${gun}T00:00:00Z`) - 3 * SAAT + 30 * 60_000).toISOString());
      const og = await ogrenci();
      await paket(og.id);
      const trGunBasi = `${gun}T00:00:00+03:00`;
      const trGunSonu = `${new Date(Date.parse(`${gun}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10)}T00:00:00+03:00`;
      const pencere = encodeURI(`/ders-bul?kursId=${h.kurs.id}&baslangic=${trGunBasi}&bitis=${trGunSonu}`).replace(/\+/g, "%2B");
      const bul = (await istek("GET", pencere, og.kid)).json().dersler as { oturumId: string; iptalSonuAt: string }[];
      expect(bul.map((x) => x.oturumId)).toContain(o.id);
      const { rv } = await al(og.kid!, o.id);
      expect(Date.parse(rv.iptalSonuAt)).toBe(Date.parse(o.baslangicAt) - 6 * SAAT);
      await sahip`UPDATE sistem.ayar SET deger = '12'::jsonb WHERE anahtar = 'iptal.ucretsiz_sure_saat' AND kapsam = 'genel'`;
      try {
        expect(Date.parse((await satir(rv.id)).iptal_sonu_at as unknown as string)).toBe(Date.parse(o.baslangicAt) - 6 * SAAT);
        const og2 = await ogrenci();
        await paket(og2.id);
        const yeni = (await al(og2.kid!, o.id)).rv;
        expect(Date.parse(yeni.iptalSonuAt)).toBe(Date.parse(o.baslangicAt) - 12 * SAAT);
      } finally {
        await sahip`UPDATE sistem.ayar SET deger = '6'::jsonb WHERE anahtar = 'iptal.ucretsiz_sure_saat' AND kapsam = 'genel'`;
      }
    });

    it("sahiplik: yabancı öğrencinin randevusu ve olmayan kimlik bayt bayt aynı 404; personel iptali (Destek) iade yazar, Finans 403", async () => {
      const h = await hazirla();
      const o = await ders(h);
      const a = await ogrenci();
      const b = await ogrenci();
      const p = await paket(a.id);
      await paket(b.id);
      const { rv } = await al(a.kid!, o.id);
      const yabanci = await istek("POST", `/randevularim/${rv.id}/iptal`, b.kid, {});
      const yok = await istek("POST", `/randevularim/${YOK}/iptal`, b.kid, {});
      expect(yabanci.statusCode).toBe(404);
      expect(yabanci.body).toBe(yok.body);
      expect((await istek("POST", `/randevularim/${rv.id}/iptal`, b.kid, { gerekce: "x" })).statusCode).toBe(400);
      expect((await istek("POST", `/randevular/${rv.id}/iptal`, r.finans, {})).statusCode).toBe(403);
      expect((await istek("POST", `/randevular/${rv.id}/iptal`, a.kid, {})).statusCode).toBe(403);
      const c = await istek("POST", `/randevular/${rv.id}/iptal`, r.destek, { gerekce: "Veli aradı" });
      expect(c.statusCode, c.body).toBe(200);
      expect(c.json().randevu).toMatchObject({ durum: "iptal", ogrenciId: a.id });
      expect(await bakiye(p)).toBe(3);
      const den = (await denetimler(rv.id)).find((x) => x.eylem === "randevu.iptal_edildi")!;
      expect(den.gerekce).toBe("Veli aradı");
      expect((await istek("POST", `/randevular/${YOK}/iptal`, r.destek, {})).statusCode).toBe(404);
    });
  });

  describe("istisna (G-15, karar 04/21)", () => {
    async function kurulu(ek: { dogum?: string } = {}) {
      const h = await hazirla();
      const o = await ders(h);
      const og = await ogrenci(ek);
      const p = await paket(og.id);
      const { rv } = await al(og.kid!, o.id);
      return { h, o, og, p, rv };
    }

    it("süre dışı iptal: gerekçe zorunlu; Süper/Yönetici iade yazar (neden istisna, olay kaynak istisna), denetim gerekçeli; tekrar çağrı 400; Planlama/Destek 403", async () => {
      const { og, p, rv } = await kurulu();
      await sahip`UPDATE ders.randevu SET iptal_sonu_at = clock_timestamp() - interval '1 minute' WHERE id = ${rv.id}`;
      expect((await istek("POST", `/randevularim/${rv.id}/iptal`, og.kid, {})).statusCode).toBe(409);
      expect((await istek("POST", `/randevular/${rv.id}/istisna`, r.yonetici, {})).statusCode).toBe(400);
      expect((await istek("POST", `/randevular/${rv.id}/istisna`, r.yonetici, { gerekce: "ab" })).statusCode).toBe(400);
      for (const rol of ["planlama", "destek", "finans", "ogretmen"]) expect((await istek("POST", `/randevular/${rv.id}/istisna`, r[rol], { gerekce: GEREKCE })).statusCode, rol).toBe(403);
      expect((await istek("POST", `/randevular/${rv.id}/istisna`, og.kid, { gerekce: GEREKCE })).statusCode).toBe(403);
      const c = await istek("POST", `/randevular/${rv.id}/istisna`, r.super_yonetici, { gerekce: "Velinin sağlık raporu var" });
      expect(c.statusCode, c.body).toBe(200);
      expect(c.json().randevu).toMatchObject({ durum: "iptal", ogrenciId: og.id });
      expect(await bakiye(p)).toBe(3);
      const dft = await defter(rv.id);
      expect(dft[1]).toMatchObject({ tur: "iade", adet: 1, neden: "istisna", ogrenci_paketi_id: p });
      const [olay] = await sahip<{ kaynak: string; gerekce: string; olusturan_id: string }[]>`SELECT kaynak, gerekce, olusturan_id FROM ders.iptal_olayi WHERE randevu_id = ${rv.id}`;
      expect(olay).toMatchObject({ kaynak: "istisna", gerekce: "Velinin sağlık raporu var", olusturan_id: r.super_yonetici });
      const den = (await denetimler(rv.id)).find((x) => x.eylem === "randevu.istisna_iade")!;
      expect(den.gerekce).toBe("Velinin sağlık raporu var");
      const tekrar = await istek("POST", `/randevular/${rv.id}/istisna`, r.super_yonetici, { gerekce: GEREKCE });
      expect(tekrar.statusCode).toBe(400);
      expect(await bakiye(p)).toBe(3);
    });

    it("Katılmadı randevusuna istisna iadesi; tamamlanmış randevuya 400; telafi bekleyene 400", async () => {
      const a = await kurulu();
      await sahip`UPDATE ders.randevu SET durum = 'katilmadi' WHERE id = ${a.rv.id}`;
      expect((await istek("POST", `/randevular/${a.rv.id}/istisna`, r.yonetici, { gerekce: GEREKCE })).statusCode).toBe(200);
      expect(await bakiye(a.p)).toBe(3);
      const b = await kurulu();
      await sahip`UPDATE ders.randevu SET durum = 'tamamlandi' WHERE id = ${b.rv.id}`;
      const c = await istek("POST", `/randevular/${b.rv.id}/istisna`, r.yonetici, { gerekce: GEREKCE });
      expect(c.statusCode).toBe(400);
      expect(c.json().parametreler.kural).toBe("RANDEVU_DURUMU_UYGUN_DEGIL");
      expect(await bakiye(b.p)).toBe(2);
      const t = await istek("POST", `/randevularim/${b.rv.id}/iptal`, b.og.kid, {});
      expect(t.json().parametreler.kural).toBe("RANDEVU_DURUMU_UYGUN_DEGIL");
    });

    it("kendi kaydına ve velisi olduğu öğrenciye istisna verilemez (403 KENDI_KAYDI); başkasına verilir", async () => {
      const a = await kurulu();
      // Yönetici hesabı aynı zamanda bu öğrencinin velisi
      const veliKid = await kullanici("yonetici");
      const [v] = await sahip<{ id: string }[]>`INSERT INTO kisi.veli (kullanici_id) VALUES (${veliKid}) RETURNING id`;
      await sahip`INSERT INTO kisi.veli_ogrenci (veli_id, ogrenci_id) VALUES (${v!.id}, ${a.og.id})`;
      const c = await istek("POST", `/randevular/${a.rv.id}/istisna`, veliKid, { gerekce: GEREKCE });
      expect(c.statusCode).toBe(403);
      expect(c.json()).toEqual({ kod: "YETKISIZ", parametreler: { kural: "KENDI_KAYDI" } });
      // Yönetici hesabı aynı zamanda öğrencinin kendisi
      const b = await kurulu();
      await sahip`UPDATE kisi.ogrenci_profili SET kullanici_id = ${r.yonetici!} WHERE id = ${b.og.id}`;
      const k = await istek("POST", `/randevular/${b.rv.id}/istisna`, r.yonetici, { gerekce: GEREKCE });
      expect(k.statusCode).toBe(403);
      expect(k.json().parametreler.kural).toBe("KENDI_KAYDI");
      await sahip`UPDATE kisi.ogrenci_profili SET kullanici_id = NULL WHERE id = ${b.og.id}`;
      expect((await istek("POST", `/randevular/${b.rv.id}/istisna`, r.yonetici, { gerekce: GEREKCE })).statusCode).toBe(200);
      expect(await bakiye(a.p)).toBe(2);
    });
  });

  describe("ders iptali ve telafi (G-11, L-2, L-7, L-8)", () => {
    it("randevulu ders iptali: her randevu telafi_bekliyor, olay (akademi) + 0 TL telafi paketi + `telafi` +1; özgün paket bakiyesi değişmez; tekrar çağrı ikinci telafi yazmaz", async () => {
      const h = await hazirla();
      const o = await ders(h);
      const ogs = [await ogrenci(), await ogrenci(), await ogrenci()];
      const paketler = await Promise.all(ogs.map((x) => paket(x.id)));
      const rvs: Rv[] = [];
      for (const x of ogs) rvs.push((await al(x.kid!, o.id)).rv);
      expect((await istek("GET", `/ders-oturumlari/${o.id}`, r.planlama)).json().oturum.randevuSayisi).toBe(3);
      const c = await istek("POST", `/ders-oturumlari/${o.id}/iptal`, r.planlama, { gerekce: "Öğretmen hasta" });
      expect(c.statusCode, c.body).toBe(200);
      expect(c.json()).toMatchObject({ oturum: { durum: "iptal", randevuSayisi: 0 }, telafiSayisi: 3 });
      for (let i = 0; i < 3; i++) {
        expect((await satir(rvs[i]!.id)).durum).toBe("telafi_bekliyor");
        expect(await bakiye(paketler[i]!)).toBe(2);
        const dft = await defter(rvs[i]!.id);
        expect(dft.map((x) => [x.tur, x.adet, x.harcama_no, x.neden])).toEqual([["kullanildi", -1, 1, null], ["telafi", 1, 1, "ders_iptali"]]);
        const telafiPaketi = dft[1]!.ogrenci_paketi_id;
        expect(telafiPaketi).not.toBe(paketler[i]);
        const [tp] = await sahip<{ net_tutar_kurus: string; kaynak_randevu_id: string; ders_turu: string; brans_id: string; bitis_at: Date; baslangic_at: Date; durum: string }[]>`
          SELECT net_tutar_kurus, kaynak_randevu_id, ders_turu, brans_id, bitis_at, baslangic_at, durum FROM paket.ogrenci_paketi WHERE id = ${telafiPaketi}`;
        expect(tp).toMatchObject({ net_tutar_kurus: "0", kaynak_randevu_id: rvs[i]!.id, ders_turu: "grup", brans_id: h.brans.id, durum: "aktif" });
        const gun = (tp!.bitis_at.getTime() - Date.now()) / 86_400_000;
        expect(gun).toBeGreaterThan(59.9);
        expect(gun).toBeLessThan(60.1);
        expect(await bakiye(telafiPaketi)).toBe(1);
        const [olay] = await sahip<{ kaynak: string; gerekce: string }[]>`SELECT kaynak, gerekce FROM ders.iptal_olayi WHERE randevu_id = ${rvs[i]!.id}`;
        expect(olay).toMatchObject({ kaynak: "akademi", gerekce: "Öğretmen hasta" });
        const lst = (await istek("GET", "/randevularim?kapsam=gecmis", ogs[i]!.kid)).json().randevular as Rv[];
        const x = lst.find((y) => y.id === rvs[i]!.id)!;
        expect(x).toMatchObject({ durum: "telafi_bekliyor", katilim: "akademi_iptal", telafi: { durum: "bekliyor" } });
      }
      const { n: once } = await bir(sahip<{ n: number }[]>`SELECT count(*)::int AS n FROM paket.hak_defteri WHERE tur = 'telafi' AND randevu_id = ANY(${rvs.map((x) => x.id)})`);
      const tekrar = await istek("POST", `/ders-oturumlari/${o.id}/iptal`, r.planlama, { gerekce: "Öğretmen hasta" });
      expect(tekrar.statusCode).toBe(200);
      expect(tekrar.json().telafiSayisi).toBe(0);
      const { n: sonraki } = await bir(sahip<{ n: number }[]>`SELECT count(*)::int AS n FROM paket.hak_defteri WHERE tur = 'telafi' AND randevu_id = ANY(${rvs.map((x) => x.id)})`);
      expect([once, sonraki]).toEqual([3, 3]);
      expect((await denetimler(o.id)).filter((x) => x.eylem === "ders_oturumu.iptal_edildi")).toHaveLength(1);
    });

    it("telafi hakkı Ders Bul'da bitişiyle görünür (aynı branş ve tür, öğretmen serbest) ve kullanılır: eski randevu telafi.durum=kullanildi; yeni randevu iptal edilirse hak geri döner", async () => {
      const h = await hazirla();
      const o = await ders(h);
      const og = await ogrenci();
      const p = await paket(og.id, { hak: 1 });
      const { rv } = await al(og.kid!, o.id);
      expect(await bakiye(p)).toBe(0);
      await istek("POST", `/ders-oturumlari/${o.id}/iptal`, r.planlama, { gerekce: GEREKCE });
      const baska = await hazirla(); // farklı branş: telafi uymaz
      const bo = await ders(baska, { baslangicAt: sonra(120) });
      const ayni = await ders(h, { baslangicAt: sonra(130) });
      const bul = (await bulKurs(og.kid, h.kurs.id, baska.kurs.id)) as { oturumId: string; hak: { telafi: boolean; bitisAt: string } | null }[];
      expect(bul.find((x) => x.oturumId === bo.id)!.hak).toBeNull();
      expect(bul.find((x) => x.oturumId === ayni.id)!.hak).toMatchObject({ telafi: true });
      expect((await istek("POST", "/randevularim", og.kid, { oturumId: bo.id })).json().kod).toBe("HAK_YOK");
      const yeni = await al(og.kid!, ayni.id);
      expect(yeni.c.statusCode, yeni.c.body).toBe(201);
      const eski = ((await istek("GET", "/randevularim?kapsam=gecmis", og.kid)).json().randevular as Rv[]).find((x) => x.id === rv.id)!;
      expect(eski.telafi?.durum).toBe("kullanildi");
      expect((await defter(yeni.rv.id))[0]!.tur).toBe("kullanildi");
      expect((await istek("POST", `/randevularim/${yeni.rv.id}/iptal`, og.kid, {})).statusCode).toBe(200);
      const eski2 = ((await istek("GET", "/randevularim?kapsam=gecmis", og.kid)).json().randevular as Rv[]).find((x) => x.id === rv.id)!;
      expect(eski2.telafi?.durum).toBe("bekliyor");
    });

    it("ders iptali ile eşzamanlı randevular: onaylı randevu kalmaz; her `kullanildi` için tam bir `telafi`; geç kalan RANDEVU_KAPALI alır; kilitlenme/5xx yok", async () => {
      const h = await hazirla();
      const o = await ders(h, { min: 1, max: 30 });
      const ogs = [];
      for (let i = 0; i < 20; i++) {
        const og = await ogrenci();
        await paket(og.id);
        ogs.push(og);
      }
      const hepsi = await Promise.all([
        ...ogs.map((x) => istek("POST", "/randevularim", x.kid, { oturumId: o.id })),
        istek("POST", `/ders-oturumlari/${o.id}/iptal`, r.planlama, { gerekce: GEREKCE }),
      ]);
      expect(hepsi.every((x) => x.statusCode < 500), hepsi.map((x) => x.statusCode).join(",")).toBe(true);
      for (const x of hepsi.slice(0, 20)) {
        if (x.statusCode !== 201) expect(x.json().parametreler.kural).toBe("RANDEVU_KAPALI");
      }
      const { onayli } = await bir(sahip<{ onayli: number }[]>`SELECT count(*)::int AS onayli FROM ders.randevu WHERE oturum_id = ${o.id} AND durum = 'onaylandi'`);
      expect(onayli).toBe(0);
      const { k, t } = await bir(sahip<{ k: number; t: number }[]>`
        SELECT count(*) FILTER (WHERE hd.tur = 'kullanildi')::int AS k, count(*) FILTER (WHERE hd.tur = 'telafi')::int AS t
        FROM paket.hak_defteri hd JOIN ders.randevu rr ON rr.id = hd.randevu_id WHERE rr.oturum_id = ${o.id}`);
      expect(t).toBe(k);
      expect(hepsi[20]!.statusCode).toBe(200);
    }, 120_000);
  });

  describe("kancalar: max, saat, yayından al (G-07)", () => {
    it("gerçek randevuyla: max randevu sayısının altına inmez; randevulu dersin saati/öğretmeni değişmez; yayından alınamaz (RANDEVU_VAR); randevu iptalinden sonra yayından alınır", async () => {
      const h = await hazirla();
      const o = await ders(h, { min: 1, max: 5 });
      const ogs = [await ogrenci(), await ogrenci()];
      const rvs: Rv[] = [];
      for (const x of ogs) { await paket(x.id); rvs.push((await al(x.kid!, o.id)).rv); }
      const dus = await istek("PUT", `/ders-oturumlari/${o.id}`, r.planlama, { surum: o.surum, max: 1 });
      expect(dus.statusCode).toBe(400);
      expect(dus.json().parametreler).toMatchObject({ kural: "MAX_RANDEVUDAN_AZ", mevcut: 2 });
      expect((await istek("PUT", `/ders-oturumlari/${o.id}`, r.planlama, { surum: o.surum, max: 2 })).statusCode).toBe(200);
      // P9b: randevulu ders saati artık değişir (kapı gerçek akışla değişti, ayrıntı: duzeltme-is-listesi-pg.test.ts); plan değişti rozeti düşer.
      const saat = await istek("PUT", `/ders-oturumlari/${o.id}`, r.planlama, { surum: o.surum + 1, baslangicAt: sonra(120), gerekce: GEREKCE });
      expect(saat.statusCode, saat.body).toBe(200);
      expect(saat.json().oturum.planDegistiAt).not.toBeNull();
      const ya = await istek("POST", `/ders-oturumlari/${o.id}/yayindan-al`, r.planlama, { surum: saat.json().oturum.surum });
      expect(ya.statusCode).toBe(400);
      expect(ya.json().parametreler).toEqual({ kural: "RANDEVU_VAR", mevcut: 2 });
      const liste = (await istek("GET", `/ders-oturumlari?baslangic=${encodeURIComponent(sonra(119))}&bitis=${encodeURIComponent(sonra(121))}`, r.destek)).json().oturumlar as { id: string; randevuSayisi: number }[];
      expect(liste.find((x) => x.id === o.id)!.randevuSayisi).toBe(2);
      for (const rv of rvs) expect((await istek("POST", `/randevularim/${rv.id}/iptal`, ogs[rvs.indexOf(rv)]!.kid, {})).statusCode).toBe(200);
      const gerekli = (await istek("GET", `/ders-oturumlari/${o.id}`, r.planlama)).json().oturum;
      expect(gerekli.randevuSayisi).toBe(0);
      const tamam = await istek("POST", `/ders-oturumlari/${o.id}/yayindan-al`, r.planlama, { surum: gerekli.surum });
      expect(tamam.statusCode, tamam.body).toBe(200);
      expect(tamam.json().oturum).toMatchObject({ durum: "taslak", surum: gerekli.surum + 1 });
      expect((await sahip<{ y: Date | null }[]>`SELECT yayinlanma_at AS y FROM ders.ders_oturumu WHERE id = ${o.id}`)[0]!.y).toBeNull();
      // tekrar çağrı: değişiklik yok; denetim tek
      const tekrar = await istek("POST", `/ders-oturumlari/${o.id}/yayindan-al`, r.planlama, { surum: gerekli.surum + 1 });
      expect(tekrar.json().oturum.surum).toBe(gerekli.surum + 1);
      expect((await denetimler(o.id)).filter((x) => x.eylem === "ders_oturumu.yayindan_alindi")).toHaveLength(1);
      // taslak: öğrenci göremez, yeniden yayınlanınca alır
      expect((await istek("POST", "/randevularim", ogs[0]!.kid, { oturumId: o.id })).statusCode).toBe(404);
      expect((await istek("POST", `/ders-oturumlari/${o.id}/yayinla`, r.planlama, { surum: gerekli.surum + 1 })).statusCode).toBe(200);
      expect((await istek("POST", "/randevularim", ogs[0]!.kid, { oturumId: o.id })).statusCode).toBe(201);
      // yetki ve durum
      expect((await istek("POST", `/ders-oturumlari/${o.id}/yayindan-al`, r.destek, { surum: 1 })).statusCode).toBe(403);
      expect((await istek("POST", `/ders-oturumlari/${YOK}/yayindan-al`, r.planlama, { surum: 1 })).statusCode).toBe(404);
      const [gecmis] = await sahip<{ id: string }[]>`
        INSERT INTO ders.ders_oturumu (kurs_id, ogretmen_id, baslangic_at, sure_dk, bitis_at, tur, min_kontenjan, max_kontenjan, rezervasyon_kapanis_at, durum, yayinlanma_at, link_modu)
        VALUES (${h.kurs.id}, ${h.ogretmen.id}, now() - interval '3 hours', 60, now() - interval '2 hours', 'grup', 1, 5, now() - interval '3 hours', 'yayinda', now(), 'ogretmen_sabit') RETURNING id`;
      expect((await istek("POST", `/ders-oturumlari/${gecmis!.id}/yayindan-al`, r.planlama, { surum: 1 })).json().parametreler.kural).toBe("OTURUM_BASLAMIS");
      const iptal = await ders(h, { baslangicAt: sonra(140) });
      await istek("POST", `/ders-oturumlari/${iptal.id}/iptal`, r.planlama, { gerekce: GEREKCE });
      expect((await istek("POST", `/ders-oturumlari/${iptal.id}/yayindan-al`, r.planlama, { surum: iptal.surum + 1 })).json().parametreler.kural).toBe("OTURUM_DURUMU_UYGUN_DEGIL");
    });
  });

  describe("listeler (G-10, G-23)", () => {
    it("Randevularım: yaklaşan/geçmiş; iptal geçmişe geçer; sunucu saati ve iptalEdilebilir sunucudan; yabancı randevu görünmez; personel listesi öğrenci adı ve yaş sınıfı taşır", async () => {
      const h = await hazirla();
      const o1 = await ders(h, { baslangicAt: sonra(100) });
      const o2 = await ders(h, { baslangicAt: sonra(110) });
      const a = await ogrenci();
      const b = await ogrenci();
      await paket(a.id);
      await paket(b.id);
      const r1 = (await al(a.kid!, o1.id)).rv;
      const r2 = (await al(a.kid!, o2.id)).rv;
      await al(b.kid!, o1.id);
      await istek("POST", `/randevularim/${r2.id}/iptal`, a.kid, {});
      const yk = (await istek("GET", "/randevularim", a.kid)).json();
      expect(yk.randevular.map((x: Rv) => x.id)).toEqual([r1.id]);
      expect(Math.abs(Date.parse(yk.sunucuSaati) - Date.now())).toBeLessThan(10_000);
      expect(yk.randevular[0]).toMatchObject({ iptalEdilebilir: true, durum: "onaylandi" });
      const gc = (await istek("GET", "/randevularim?kapsam=gecmis", a.kid)).json().randevular as Rv[];
      expect(gc.map((x) => x.id)).toEqual([r2.id]);
      expect(JSON.stringify(yk)).not.toMatch(/ogrenciAd|ogrenciId|dogum/);
      expect((await istek("GET", "/randevularim?kapsam=hepsi", a.kid)).statusCode).toBe(400);
      expect((await istek("GET", "/randevularim?x=1", a.kid)).statusCode).toBe(400);
      const pl = await istek("GET", `/randevular?oturumId=${o1.id}`, r.planlama);
      expect(pl.statusCode, pl.body).toBe(200);
      expect(pl.json().randevular).toHaveLength(2);
      expect(pl.json().randevular[0]).toMatchObject({ ogrenciAd: expect.any(String), yasSinifi: "yas_18_ustu" });
      expect(pl.body).not.toMatch(/dogum|telefon|eposta|zoom/i);
      const og = (await istek("GET", `/randevular?ogrenciId=${a.id}`, r.finans)).json().randevular as Rv[];
      expect(og.map((x) => x.id).sort()).toEqual([r1.id, r2.id].sort());
      expect((await istek("GET", "/randevular", r.planlama)).statusCode).toBe(400);
      expect((await istek("GET", "/randevular?oturumId=bozuk", r.planlama)).statusCode).toBe(400);
      expect((await istek("GET", "/randevular?oturumId=" + o1.id, a.kid)).statusCode).toBe(403);
      expect((await istek("GET", "/randevularim", r.planlama)).statusCode).toBe(403);
    });

    it("Ders Bul: kalan yer ve benim randevum; aralık kuralları (42 gün, bitiş > başlangıç, ek alan 400); öğrencinin profili olmayan kullanıcı 404", async () => {
      const h = await hazirla();
      const o = await ders(h, { min: 1, max: 3 });
      const a = await ogrenci();
      const b = await ogrenci();
      await paket(a.id);
      await paket(b.id);
      await al(a.kid!, o.id);
      const bul = (await bulKurs(b.kid, h.kurs.id)) as { oturumId: string; kalanYer: number; benimRandevum: boolean; max: number; hak: unknown }[];
      expect(bul.find((x) => x.oturumId === o.id)).toMatchObject({ kalanYer: 2, benimRandevum: false, max: 3 });
      expect(bul.find((x) => x.oturumId === o.id)!.hak).not.toBeNull();
      expect(JSON.stringify(bul)).not.toMatch(/ogrenci|zoom/i);
      expect((await istek("GET", `/ders-bul?baslangic=${encodeURIComponent(sonra(10))}&bitis=${encodeURIComponent(sonra(5))}`, b.kid)).statusCode).toBe(400);
      expect((await istek("GET", `/ders-bul?baslangic=${encodeURIComponent(sonra(1))}&bitis=${encodeURIComponent(sonra(24 * 50))}`, b.kid)).statusCode).toBe(400);
      expect((await istek("GET", "/ders-bul?ogrenciId=" + a.id, b.kid)).statusCode).toBe(400);
      const profilsiz = await kullanici("ogrenci");
      expect((await istek("GET", "/ders-bul", profilsiz)).statusCode).toBe(404);
    });

    it("haftalık ders (kararlar/22): sonraki tarihler ve kullanılabilir haklar; her hafta ayrı randevu; başkasının hakkı, kapalı ders ve tekil ders", async () => {
      const h = await hazirla();
      const ilkGun = bugunTR(new Date(Date.now() + 5 * 24 * SAAT));
      const s = await istek("POST", "/ders-serileri", r.planlama!, {
        kursId: h.kurs.id, ogretmenId: h.ogretmen.id, ilkGun, yerelSaat: "17:00", haftaSayisi: 4, durum: "yayinda",
      });
      expect(s.statusCode, s.body).toBe(201);
      const seri = s.json().oturumlar as { id: string; surum: number; baslangicAt: string }[];
      const tekil = await ders(h, { baslangicAt: sonra(30) });
      const a = await ogrenci();
      const b = await ogrenci();
      const pa = await paket(a.id, { hak: 2, bitisGun: 15 });
      await paket(a.id, { hak: 5, tur: "bireysel" });
      await paket(b.id, { hak: 9 });
      const bul = await bulKurs(a.kid, h.kurs.id);
      expect(bul.find((x) => x.oturumId === seri[0]!.id).haftalik).toBe(true);
      expect(bul.find((x) => x.oturumId === tekil.id).haftalik).toBe(false);

      const haftalar = (id: string, kid: string | null) => istek("GET", `/ders-bul/${id}/haftalar`, kid);
      const c = await haftalar(seri[1]!.id, a.kid);
      expect(c.statusCode, c.body).toBe(200);
      expect(c.json().dersler.map((x: { oturumId: string }) => x.oturumId)).toEqual(seri.slice(1).map((x) => x.id));
      // Yalnız kendi, türü uyan ve bakiyesi olan paket; kimlik yok.
      expect(c.json().haklar).toEqual([{ bitisAt: expect.any(String), kalan: 2 }]);
      expect(c.body).not.toMatch(/ogrenci|zoom|paketId/i);
      expect(c.json().haklar[0].bitisAt < seri[2]!.baslangicAt).toBe(true);

      // İlk iki hafta alınır, üçüncüsü paket bitişinden sonra: önizlemenin dediği gibi HAK_YOK; alınanlar etkilenmez.
      const alinan = [await al(a.kid!, seri[0]!.id), await al(a.kid!, seri[1]!.id), await al(a.kid!, seri[2]!.id)];
      expect(alinan.map((x) => x.c.statusCode)).toEqual([201, 201, alinan[2]!.c.statusCode]);
      expect(alinan[2]!.c.json().kod).toBe("HAK_YOK");
      expect(await bakiye(pa)).toBe(0);
      const sonraki = (await haftalar(seri[0]!.id, a.kid)).json();
      expect(sonraki.dersler.map((x: { benimRandevum: boolean }) => x.benimRandevum)).toEqual([true, true, false, false]);
      expect(sonraki.haklar).toEqual([]);
      expect((await istek("POST", `/randevularim/${alinan[0]!.rv.id}/iptal`, a.kid, {})).statusCode).toBe(200);
      expect(await bakiye(pa)).toBe(1);
      expect((await satir(alinan[1]!.rv.id)).durum).toBe("onaylandi");

      const taslak = await ders(h, { baslangicAt: sonra(50), durum: "taslak" });
      for (const [id, kod] of [[YOK, 404], [taslak.id, 404], ["x", 404]] as const) expect((await haftalar(id, a.kid)).statusCode).toBe(kod);
      expect((await haftalar(seri[0]!.id, r.ogretmen!)).statusCode).toBe(403);
      expect((await haftalar(seri[0]!.id, null)).statusCode).toBe(401);
    });
  });
});
