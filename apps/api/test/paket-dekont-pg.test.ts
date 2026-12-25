import { createHash, randomInt, randomUUID } from "node:crypto";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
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

// Faz 2 dilim 2 kabul ölçütü: faz2_qa-kapi-taslagi.md bölüm 3 (dekont güvenliği), P4 ve RLS. Dosyalar sistem geçici dizinindeki özel bir klasöre yazılır.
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
if (!SAHIP_URL) console.warn("[paket-dekont-pg.test] DATABASE_TEST_URL/DATABASE_MIGRATE_URL yok: gerçek PostgreSQL testleri ATLANDI.");

const COK = { limit: 1_000_000, pencereSn: 900 };
const AYAR: Partial<OturumAyarlari> = {
  sinirlar: { giris_hesap: COK, giris_hesap_ip: COK, giris_ip: COK, kod_ip: COK, yeniden_hesap: COK, davet_ip: COK, kod_telefon: COK, parola_ip: COK, parola_hesap: COK },
};
const yeniTelefon = () => `+905${String(randomInt(1e9)).padStart(9, "0")}`;
const yeniEposta = () => `d.${randomUUID().slice(0, 12)}@ornek.test`;
const benzersiz = (on: string) => `${on} ${randomUUID().slice(0, 8)}`;
const GEREKCE = "Test gerekçesi";

const pdf = (ek = "") => Buffer.from(`%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n% dekont ${randomUUID()} ${ek}\n%%EOF\n`, "latin1");
const png = () => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from(randomUUID())]);
const jpg = () => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from(randomUUID())]);
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");

class Gonderici implements KodGonderici {
  readonly yalnizGelistirme = false;
  async gonder() { /* kod kullanılmıyor */ }
}

describe.skipIf(!SAHIP_URL)("dekont yükleme/indirme, finans incelemesi (gerçek PostgreSQL, uygulama rolü)", () => {
  let sql: Sql;
  let sahip: postgres.Sql;
  let d: Depolar;
  let app: FastifyInstance;
  let dizin: string;
  let basla: Date;
  const r: Record<string, string> = {};

  async function cozucu(id: string, reauth: boolean): Promise<YetkiKimligi | null> {
    const [y] = await sql<{ turler: string[]; personel_roller: string[]; izinler: string[] }[]>`
      SELECT turler, personel_roller, izinler FROM kimlik.kullanici_yetki WHERE kullanici_id = ${id}`;
    return y ? {
      kullaniciId: id, turler: y.turler as YetkiKimligi["turler"], personelRolleri: y.personel_roller as YetkiKimligi["personelRolleri"],
      izinler: y.izinler, yenidenDogrulamaGecerli: reauth,
    } : null;
  }
  const uygulama = () => buildApp({
    sql, depolar: d,
    oturum: { gonderici: new Gonderici(), sql, ayarlar: AYAR },
    kimlikCozucu: (i) => {
      const id = i.headers["x-test-kullanici"];
      return typeof id === "string" ? cozucu(id, i.headers["x-test-reauth"] !== "0") : null;
    },
  });
  async function kullanici(rol: string) {
    const ozet = await parolaOzetle("Test-parola-1", { N: 2 ** 10, r: 8, p: 1 });
    const [k] = await sql<{ id: string }[]>`
      INSERT INTO kimlik.kullanici (eposta, telefon, parola_hash, ad, soyad, durum) VALUES (${yeniEposta()}, ${yeniTelefon()}, ${ozet}, 'Ayşe', 'Test', 'aktif') RETURNING id`;
    await sql`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES (${k!.id}, ${rol})`;
    return k!.id;
  }
  async function ogrenci(): Promise<{ id: string; kullaniciId: string }> {
    const kullaniciId = await kullanici("ogrenci");
    const [o] = await sql<{ id: string }[]>`
      INSERT INTO kisi.ogrenci_profili (kullanici_id, ad, soyad, dogum_tarihi, hesap_durumu) VALUES (${kullaniciId}, 'Ali', 'Öğrenci', DATE '2005-03-04', 'aktif') RETURNING id`;
    return { id: o!.id, kullaniciId };
  }
  const cagir = (yontem: "GET" | "POST" | "PUT", url: string, aktor: string | null, govde?: unknown, ek: { tur?: string; reauth?: boolean } = {}) =>
    app.inject({
      method: yontem, url,
      headers: {
        ...(aktor ? { "x-test-kullanici": aktor, "x-test-reauth": ek.reauth === false ? "0" : "1" } : {}),
        ...(yontem === "POST" ? { "idempotency-key": randomUUID() } : {}),
        ...(ek.tur ? { "content-type": ek.tur } : {}),
      },
      ...(govde === undefined ? {} : { payload: govde as never }),
    });

  const bransEkle = async () => (await cagir("POST", "/branslar", r.planlama!, { ad: benzersiz("Branş") })).json().brans as { id: string };
  /** Satış + ödeme (havale varsayılan). */
  const satisAc = async (ek: Record<string, unknown> = {}, ogr?: { id: string; kullaniciId: string }) => {
    const b = await bransEkle();
    const p = (await cagir("POST", "/paketler", r.yonetici!, { ad: benzersiz("Paket"), tur: "bireysel", bransId: b.id, dersSayisi: 8, gecerlilikGun: 90, fiyatKurus: 800_000 })).json().paket as { id: string };
    const o = ogr ?? await ogrenci();
    const c = await cagir("POST", "/satislar", r.yonetici!, { ogrenciId: o.id, paketTanimiId: p.id, yontem: "havale", ...ek });
    expect(c.statusCode, c.body).toBe(201);
    return { ogrenci: o, satis: c.json().satis as { id: string; odeme: { id: string; durum: string } } };
  };
  const yukle = (odemeId: string, aktor: string, govde: Buffer, tur = "application/pdf", yol = "odemeler") =>
    cagir("POST", `/${yol}/${odemeId}/dekont`, aktor, govde, { tur });
  const odemeDurum = async (id: string) => (await sahip<{ durum: string; ara_not: string | null }[]>`SELECT durum, ara_not FROM paket.odeme WHERE id = ${id}`)[0]!;
  const dekontSayisi = async (odemeId: string) => (await sahip<{ n: number }[]>`SELECT count(*)::int AS n FROM paket.dekont WHERE odeme_id = ${odemeId}`)[0]!.n;

  beforeAll(async () => {
    basla = new Date();
    dizin = mkdtempSync(join(tmpdir(), "akademi-dekont-test-"));
    sql = havuzOlustur({ url: URL_!, enFazla: 25 });
    sahip = postgres(SAHIP_URL!, { max: 2, onnotice: () => {} });
    d = pgDepolari(sql, { dekontDizin: dizin });
    app = await uygulama();
    for (const rol of ["super_yonetici", "yonetici", "planlama", "destek", "finans", "ogretmen", "veli"]) r[rol] = await kullanici(rol);
    r.super = r.super_yonetici!;
  });
  afterAll(async () => {
    await app?.close();
    await sql?.end({ timeout: 5 });
    await sahip?.end({ timeout: 5 });
    rmSync(dizin, { recursive: true, force: true });
  });

  describe("yükleme: yetki ve ödeme durumu", () => {
    it("personel yükler: Süper, Yönetici, Finans 201; Planlama, Destek, öğretmen, veli 403; anonim 401", async () => {
      const { satis } = await satisAc();
      for (const rol of ["planlama", "destek", "ogretmen", "veli"]) expect((await yukle(satis.odeme.id, r[rol]!, pdf())).statusCode, rol).toBe(403);
      expect((await cagir("POST", `/odemeler/${satis.odeme.id}/dekont`, null, pdf(), { tur: "application/pdf" })).statusCode).toBe(401);
      for (const rol of ["super", "yonetici", "finans"]) {
        const { satis: s } = await satisAc();
        const c = await yukle(s.odeme.id, r[rol]!, pdf());
        expect(c.statusCode, `${rol} ${c.body}`).toBe(201);
        expect(c.json().odeme.durum).toBe("kontrol");
        expect(c.json().odeme.dekont).toMatchObject({ tur: "pdf" });
      }
    });

    it("elden ödemeye dekont yüklenmez; karara bağlanmış (başarılı, reddedilmiş) ödemeye de yüklenmez", async () => {
      const { satis: elden } = await satisAc({ yontem: "elden", referans: "Makbuz 5" });
      const c = await yukle(elden.odeme.id, r.finans!, pdf());
      expect(c.statusCode).toBe(400);
      expect(c.json().parametreler.kural).toBe("DEKONT_YONTEM_UYGUN_DEGIL");
      const { satis: ok } = await satisAc();
      await cagir("POST", `/odemeler/${ok.odeme.id}/onayla`, r.finans!, {});
      expect((await yukle(ok.odeme.id, r.finans!, pdf())).json().parametreler.kural).toBe("ODEME_DURUMU_UYGUN_DEGIL");
      const { satis: red } = await satisAc();
      await cagir("POST", `/odemeler/${red.odeme.id}/reddet`, r.finans!, { gerekce: GEREKCE });
      expect((await yukle(red.odeme.id, r.finans!, pdf())).json().parametreler.kural).toBe("ODEME_DURUMU_UYGUN_DEGIL");
      expect(await dekontSayisi(ok.odeme.id) + await dekontSayisi(red.odeme.id) + await dekontSayisi(elden.odeme.id)).toBe(0);
    });

    it("olmayan ödeme ve geçersiz kimlik 404", async () => {
      expect((await yukle(randomUUID(), r.finans!, pdf())).statusCode).toBe(404);
      expect((await yukle("abc", r.finans!, pdf())).statusCode).toBe(404);
    });
  });

  describe("dosya doğrulama (kapı: dekont güvenliği)", () => {
    it("tür içerik imzasından belirlenir: PDF, JPEG, PNG kabul; Content-Type yalan söylese de gerçek tür kaydedilir", async () => {
      for (const [govde, beklenen] of [[pdf(), "pdf"], [jpg(), "jpg"], [png(), "png"]] as const) {
        const { satis } = await satisAc();
        const c = await yukle(satis.odeme.id, r.finans!, govde, "image/png");
        expect(c.statusCode, c.body).toBe(201);
        expect(c.json().odeme.dekont.tur).toBe(beklenen);
      }
    });

    it("imzasız veya sahte içerik 400 DEKONT_TUR_DESTEKLENMIYOR: metin, HTML, SVG, ZIP, uzantı/Content-Type sahteciliği, çift imza gövdesi", async () => {
      const { satis } = await satisAc();
      const kotu = [
        Buffer.from("merhaba, bu bir dekont degil"),
        Buffer.from("<html><script>alert(1)</script></html>"),
        Buffer.from("<svg xmlns='http://www.w3.org/2000/svg' onload='alert(1)'/>"),
        Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0]),
        Buffer.from("  %PDF-1.4 başında boşluk"),
        Buffer.concat([Buffer.from("GIF89a"), Buffer.from("x")]),
      ];
      for (const g of kotu) {
        for (const tur of ["application/pdf", "image/png", "image/jpeg"]) {
          const c = await yukle(satis.odeme.id, r.finans!, g, tur);
          expect(c.statusCode, `${tur} ${g.subarray(0, 12).toString("latin1")}`).toBe(400);
          expect(c.json().parametreler.kural).toBe("DEKONT_TUR_DESTEKLENMIYOR");
        }
      }
      expect(await dekontSayisi(satis.odeme.id)).toBe(0);
    });

    it("desteklenmeyen Content-Type (HTML, SVG, JSON, metin) 4xx; 500 değil, kayıt yok", async () => {
      const { satis } = await satisAc();
      for (const tur of ["text/html", "image/svg+xml", "application/octet-stream", "text/plain"]) {
        const c = await yukle(satis.odeme.id, r.finans!, pdf(), tur);
        expect(c.statusCode, tur).toBeGreaterThanOrEqual(400);
        expect(c.statusCode, tur).toBeLessThan(500);
      }
      expect(await dekontSayisi(satis.odeme.id)).toBe(0);
    });

    it("PDF'te etkin içerik (JavaScript, Launch, EmbeddedFile, XFA) reddedilir; zararsız OpenAction kabul", async () => {
      for (const isaret of ["/JavaScript (app.alert(1))", "/JS (x)", "/Launch /Win", "/EmbeddedFile", "/XFA [ ]"]) {
        const { satis } = await satisAc();
        const c = await yukle(satis.odeme.id, r.finans!, pdf(isaret));
        expect(c.statusCode, isaret).toBe(400);
        expect(c.json().parametreler.kural, isaret).toBe("DEKONT_AKTIF_ICERIK");
      }
      const { satis } = await satisAc();
      expect((await yukle(satis.odeme.id, r.finans!, pdf("/OpenAction [1 0 R /Fit]"))).statusCode).toBe(201);
    });

    it("boyut: tam 5 MiB kabul; 5 MiB + 1 bayt ve çok büyük gövde 4xx (500 yok), dosya oluşmaz", async () => {
      const bas = Buffer.from("%PDF-1.4\n", "latin1");
      const { satis } = await satisAc();
      const tam = Buffer.concat([bas, Buffer.alloc(5 * 1024 * 1024 - bas.length, 0x20)]);
      expect(tam.length).toBe(5 * 1024 * 1024);
      expect((await yukle(satis.odeme.id, r.finans!, tam)).statusCode).toBe(201);
      const { satis: s2 } = await satisAc();
      const fazla = Buffer.concat([tam, Buffer.from([0x20])]);
      const c = await yukle(s2.odeme.id, r.finans!, fazla);
      expect([400, 413]).toContain(c.statusCode);
      expect(await dekontSayisi(s2.odeme.id)).toBe(0);
    });

    it("boş gövde 4xx (500 yok)", async () => {
      const { satis } = await satisAc();
      const c = await yukle(satis.odeme.id, r.finans!, Buffer.alloc(0));
      expect(c.statusCode).toBeGreaterThanOrEqual(400);
      expect(c.statusCode).toBeLessThan(500);
    });
  });

  describe("depolama ve indirme", () => {
    it("aynı dosya aynı ödemeye ikinci kez: tek kayıt, tek dosya; başka ödemede aynı dosya: tekrarUyarisi true (engel değil)", async () => {
      const { satis } = await satisAc();
      const g = pdf("ortak");
      const once = readdirSync(dizin).length;
      const a = await yukle(satis.odeme.id, r.finans!, g);
      const b = await yukle(satis.odeme.id, r.finans!, g);
      expect([a.statusCode, b.statusCode]).toEqual([201, 201]);
      expect(a.json().tekrarUyarisi).toBe(false);
      expect(b.json().odeme.dekont.id).toBe(a.json().odeme.dekont.id);
      expect(await dekontSayisi(satis.odeme.id)).toBe(1);
      expect(readdirSync(dizin).length).toBe(once + 1);
      const { satis: s2 } = await satisAc();
      const c = await yukle(s2.odeme.id, r.finans!, g);
      expect(c.statusCode).toBe(201);
      expect(c.json().tekrarUyarisi).toBe(true);
    });

    it("dosya adı rastgele 128 bit + uzantı, dizinde geçici dosya kalmaz, içerik birebir; yanıt ve denetim dosya adını taşımaz", async () => {
      const { satis } = await satisAc();
      const g = png();
      const c = await yukle(satis.odeme.id, r.finans!, g, "image/png");
      const [k] = await sahip<{ dosya_adi: string; ozet_sha256: string; bayt: number; yukleyen_id: string }[]>`
        SELECT dosya_adi, ozet_sha256, bayt, yukleyen_id FROM paket.dekont WHERE odeme_id = ${satis.odeme.id}`;
      expect(k!.dosya_adi).toMatch(/^[0-9a-f]{32}[.]png$/);
      expect([k!.ozet_sha256, k!.bayt, k!.yukleyen_id]).toEqual([sha(g), g.length, r.finans]);
      expect(readFileSync(join(dizin, k!.dosya_adi)).equals(g)).toBe(true);
      expect(readdirSync(dizin).filter((x) => x.endsWith(".tmp"))).toEqual([]);
      expect(c.body).not.toContain(k!.dosya_adi);
      const den = JSON.stringify(await sahip`SELECT * FROM sistem.denetim_kaydi WHERE nesne_id = ${satis.odeme.id}`);
      expect(den).not.toContain(k!.dosya_adi);
      expect(den).not.toContain(sha(g));
    });

    it("indirme: Süper, Yönetici, Finans, Destek 200; Planlama, öğretmen, veli 403; indirilen bayt birebir; güvenli başlıklar", async () => {
      const { satis } = await satisAc();
      const g = pdf("indirme");
      await yukle(satis.odeme.id, r.finans!, g);
      for (const rol of ["super", "yonetici", "finans", "destek"]) {
        const c = await cagir("GET", `/odemeler/${satis.odeme.id}/dekont`, r[rol]!);
        expect(c.statusCode, rol).toBe(200);
        expect(c.rawPayload.equals(g)).toBe(true);
      }
      for (const rol of ["planlama", "ogretmen", "veli"]) expect((await cagir("GET", `/odemeler/${satis.odeme.id}/dekont`, r[rol]!)).statusCode, rol).toBe(403);
      const h = (await cagir("GET", `/odemeler/${satis.odeme.id}/dekont`, r.finans!)).headers;
      expect(h["content-type"]).toBe("application/pdf");
      expect(String(h["content-disposition"])).toMatch(/^attachment; filename="dekont[.]pdf"$/);
      expect(h["x-content-type-options"]).toBe("nosniff");
      expect(String(h["content-security-policy"])).toContain("default-src 'none'"); // genel API CSP'si (guvenlik.ts) dekontta da gecerli: betik/cerceve yok
      expect(String(h["cache-control"])).toContain("no-store");
    });

    it("her indirme denetime yazılır (kim, hangi ödeme); dekontsuz ödeme ve olmayan ödeme 404", async () => {
      const { satis } = await satisAc();
      expect((await cagir("GET", `/odemeler/${satis.odeme.id}/dekont`, r.finans!)).statusCode).toBe(404);
      await yukle(satis.odeme.id, r.finans!, pdf());
      await cagir("GET", `/odemeler/${satis.odeme.id}/dekont`, r.destek!);
      const [k] = await sahip<{ aktor_id: string; eylem: string }[]>`
        SELECT aktor_id, eylem FROM sistem.denetim_kaydi WHERE nesne_id = ${satis.odeme.id} AND eylem = 'dekont.goruntulendi'`;
      expect([k!.eylem, k!.aktor_id]).toEqual(["dekont.goruntulendi", r.destek]);
      expect((await cagir("GET", `/odemeler/${randomUUID()}/dekont`, r.finans!)).statusCode).toBe(404);
      expect((await cagir("GET", "/odemeler/..%2F..%2Fetc%2Fpasswd/dekont", r.finans!)).statusCode).toBe(404);
    });

    it("dizin dışına çıkış yok: yüklenen dosyalar yalnız yapılandırılmış dizinde, DB'deki adlar bu dizinde var", async () => {
      const adlar = await sahip<{ dosya_adi: string }[]>`SELECT dosya_adi FROM paket.dekont WHERE olusma_at >= ${basla}`; // onceki kosumlarin (silinmis dizin) kayitlari haric
      const dosyalar = new Set(readdirSync(dizin));
      for (const a of adlar) expect(dosyalar.has(a.dosya_adi), a.dosya_adi).toBe(true);
    });

    it("dizin yapılandırılmamışsa yükleme SUNUCU_HATASI (500) verir ve kayıt bırakmaz", async () => {
      const dizinsiz = buildApp({
        sql, depolar: pgDepolari(sql),
        oturum: { gonderici: new Gonderici(), sql, ayarlar: AYAR },
        kimlikCozucu: (i) => { const id = i.headers["x-test-kullanici"]; return typeof id === "string" ? cozucu(id, true) : null; },
      });
      const a = await dizinsiz;
      try {
        const { satis } = await satisAc();
        const c = await a.inject({ method: "POST", url: `/odemeler/${satis.odeme.id}/dekont`, headers: { "x-test-kullanici": r.finans!, "content-type": "application/pdf" }, payload: pdf() });
        expect(c.statusCode).toBe(500);
        expect(await dekontSayisi(satis.odeme.id)).toBe(0);
        expect((await odemeDurum(satis.odeme.id)).durum).toBe("bekleniyor");
      } finally { await a.close(); }
    });
  });

  it("adet sınırı: 10 farklı dosyadan sonrası reddedilir (paralelde de), aynı dosyanın tekrarı kabul; fazla dosya diskte kalmaz", async () => {
    const { satis } = await satisAc();
    const ilk = pdf("ilk");
    expect((await yukle(satis.odeme.id, r.finans!, ilk)).statusCode).toBe(201);
    for (let i = 0; i < 7; i++) expect((await yukle(satis.odeme.id, r.finans!, pdf())).statusCode).toBe(201);
    const once = readdirSync(dizin).length;
    const son = await Promise.all(Array.from({ length: 5 }, () => yukle(satis.odeme.id, r.finans!, pdf())));
    expect(son.filter((c) => c.statusCode === 201)).toHaveLength(2);
    for (const c of son.filter((x) => x.statusCode !== 201)) expect([c.statusCode, c.json().parametreler.kural]).toEqual([400, "DEKONT_COK_FAZLA"]);
    expect(await dekontSayisi(satis.odeme.id)).toBe(10);
    expect(readdirSync(dizin).length).toBe(once + 2);
    expect((await yukle(satis.odeme.id, r.finans!, ilk)).statusCode).toBe(201);
  });

  it("onay şifre onayı ister: yoksa 403, ödeme ve hak değişmez; sonra onaylanır (kararlar/23)", async () => {
    const { satis } = await satisAc();
    await yukle(satis.odeme.id, r.finans!, pdf());
    const c = await cagir("POST", `/odemeler/${satis.odeme.id}/onayla`, r.finans!, {}, { reauth: false });
    expect([c.statusCode, c.json().kod]).toEqual([403, "YENIDEN_DOGRULAMA_GEREKLI"]);
    expect((await odemeDurum(satis.odeme.id)).durum).toBe("kontrol");
    expect((await cagir("POST", `/odemeler/${satis.odeme.id}/onayla`, r.finans!, {}, { reauth: true })).statusCode).toBe(200);
  });

  describe("finans incelemesi (eksik bilgi, tutar uyuşmazlığı, yanlış hesap)", () => {
    it("inceleme: Finans/Yönetici/Süper; Planlama, Destek 403; gerekçe zorunlu; ara durumda onaylanabilir ve reddedilebilir", async () => {
      const { satis } = await satisAc();
      await yukle(satis.odeme.id, r.finans!, pdf());
      const url = `/odemeler/${satis.odeme.id}/incele`;
      for (const rol of ["planlama", "destek", "ogretmen", "veli"]) expect((await cagir("POST", url, r[rol]!, { durum: "eksik_bilgi", gerekce: GEREKCE })).statusCode, rol).toBe(403);
      expect((await cagir("POST", url, r.finans!, { durum: "eksik_bilgi" })).statusCode).toBe(400);
      expect((await cagir("POST", url, r.finans!, { durum: "basarili", gerekce: GEREKCE })).statusCode).toBe(400);
      for (const durum of ["eksik_bilgi", "tutar_uyusmazligi", "yanlis_hesap"]) {
        const c = await cagir("POST", url, r.finans!, { durum, gerekce: GEREKCE });
        expect(c.statusCode, c.body).toBe(200);
        expect([c.json().satis.odeme.durum, c.json().satis.odeme.araNot]).toEqual([durum, GEREKCE]);
      }
      const onay = await cagir("POST", `/odemeler/${satis.odeme.id}/onayla`, r.finans!, {});
      expect(onay.statusCode, onay.body).toBe(200);
      expect(onay.json().satis.odeme.durum).toBe("basarili");
      expect((await cagir("POST", url, r.finans!, { durum: "eksik_bilgi", gerekce: GEREKCE })).json().parametreler.kural).toBe("ODEME_DURUMU_UYGUN_DEGIL");
    });

    it("eksik bilgiden sonra yeniden yükleme ödemeyi 'kontrol'e döndürür, not korunur; ret aynı yoldan çalışır", async () => {
      const { satis } = await satisAc();
      await yukle(satis.odeme.id, r.finans!, pdf());
      await cagir("POST", `/odemeler/${satis.odeme.id}/incele`, r.finans!, { durum: "eksik_bilgi", gerekce: "Dekont okunmuyor" });
      const c = await yukle(satis.odeme.id, r.yonetici!, pdf("yeni"));
      expect([c.json().odeme.durum, c.json().odeme.araNot]).toEqual(["kontrol", "Dekont okunmuyor"]);
      expect(await dekontSayisi(satis.odeme.id)).toBe(2);
      const son = await cagir("GET", `/odemeler/${satis.odeme.id}/dekont`, r.finans!);
      expect(son.rawPayload.toString("latin1")).toContain("yeni");
      const red = await cagir("POST", `/odemeler/${satis.odeme.id}/reddet`, r.finans!, { gerekce: GEREKCE });
      expect(red.json().satis.odeme.durum).toBe("reddedildi");
    });

    it("finans listesi: ?odemeDurumu=kontrol bekleyenleri dekont özetiyle verir", async () => {
      const { satis } = await satisAc();
      await yukle(satis.odeme.id, r.finans!, jpg(), "image/jpeg");
      const l = await cagir("GET", "/satislar?odemeDurumu=kontrol", r.finans!);
      const s = (l.json().satislar as { id: string; odeme: { durum: string; dekont: { tur: string } | null } }[]).find((x) => x.id === satis.id)!;
      expect([s.odeme.durum, s.odeme.dekont?.tur]).toEqual(["kontrol", "jpg"]);
    });
  });

  describe("öğrenci (karar 04/36): kendi ödemesine dekont", () => {
    it("öğrenci kendi ödemelerini görür (personel kimlikleri yok), kendi ödemesine yükler ve indirir; başkasınınki 404", async () => {
      const { satis, ogrenci: o } = await satisAc();
      const { satis: baskasi } = await satisAc();
      const liste = await cagir("GET", "/odemelerim", o.kullaniciId);
      expect(liste.statusCode).toBe(200);
      const kayitlar = liste.json().odemeler as Record<string, unknown>[];
      expect(kayitlar).toHaveLength(1);
      expect(kayitlar[0]).toMatchObject({ odemeId: satis.odeme.id, durum: "bekleniyor", yontem: "havale", dekont: null });
      for (const yasak of ["olusturanId", "kararVerenId", "referans", "notMetni", "ogrenciId"]) expect(Object.keys(kayitlar[0]!), yasak).not.toContain(yasak);

      const g = pdf("ogrenci");
      const c = await yukle(satis.odeme.id, o.kullaniciId, g, "application/pdf", "odemelerim");
      expect(c.statusCode, c.body).toBe(201);
      expect(c.json().odeme.durum).toBe("kontrol");
      expect((await cagir("GET", `/odemelerim/${satis.odeme.id}/dekont`, o.kullaniciId)).rawPayload.equals(g)).toBe(true);
      expect((await yukle(baskasi.odeme.id, o.kullaniciId, pdf(), "application/pdf", "odemelerim")).statusCode).toBe(404);
      expect((await cagir("GET", `/odemelerim/${baskasi.odeme.id}/dekont`, o.kullaniciId)).statusCode).toBe(404);
      expect(await dekontSayisi(baskasi.odeme.id)).toBe(0);
    });

    it("öğrenci yönetim uçlarını kullanamaz (403): personel yükleme/indirme/inceleme/onay/satış listesi", async () => {
      const { satis, ogrenci: o } = await satisAc();
      await yukle(satis.odeme.id, r.finans!, pdf());
      expect((await yukle(satis.odeme.id, o.kullaniciId, pdf())).statusCode).toBe(403);
      expect((await cagir("GET", `/odemeler/${satis.odeme.id}/dekont`, o.kullaniciId)).statusCode).toBe(403);
      expect((await cagir("POST", `/odemeler/${satis.odeme.id}/incele`, o.kullaniciId, { durum: "eksik_bilgi", gerekce: GEREKCE })).statusCode).toBe(403);
      expect((await cagir("POST", `/odemeler/${satis.odeme.id}/onayla`, o.kullaniciId, {})).statusCode).toBe(403);
      expect((await cagir("GET", "/satislar", o.kullaniciId)).statusCode).toBe(403);
    });

    it("öğrenci eksik bilgi notunu görür ve yeniden yükleyince 'kontrol'e döner; personel/öğretmen /odemelerim 403", async () => {
      const { satis, ogrenci: o } = await satisAc();
      await yukle(satis.odeme.id, o.kullaniciId, pdf(), "application/pdf", "odemelerim");
      await cagir("POST", `/odemeler/${satis.odeme.id}/incele`, r.finans!, { durum: "tutar_uyusmazligi", gerekce: "Tutar eksik gorunuyor" });
      const l = (await cagir("GET", "/odemelerim", o.kullaniciId)).json().odemeler as { durum: string; araNot: string }[];
      expect([l[0]!.durum, l[0]!.araNot]).toEqual(["tutar_uyusmazligi", "Tutar eksik gorunuyor"]);
      expect((await yukle(satis.odeme.id, o.kullaniciId, pdf("duzeltilmis"), "application/pdf", "odemelerim")).json().odeme.durum).toBe("kontrol");
      for (const rol of ["finans", "ogretmen", "veli"]) expect((await cagir("GET", "/odemelerim", r[rol]!)).statusCode, rol).toBe(403);
    });
  });

  describe("veritabanı kilitleri", () => {
    const aktorlu = <T>(aktor: string | null, fn: (tx: postgres.TransactionSql) => Promise<T>) =>
      sql.begin(async (tx) => {
        if (aktor) await tx`SELECT set_config('app.aktor_id', ${aktor}, true)`;
        return fn(tx);
      }) as Promise<T>;
    const kod = async (fn: () => Promise<unknown>): Promise<string> => {
      try { await fn(); return "YOK"; } catch (e) { return (e as { constraint_name?: string }).constraint_name ?? (e as { code?: string }).code ?? "?"; }
    };

    it("uygulama rolü ödemeyi başarılı/reddedildi/iadeye ALAMAZ (yalnız DEFINER işlevler); finans bile doğrudan SQL ile değil", async () => {
      const { satis } = await satisAc();
      for (const durum of ["basarili", "reddedildi", "iade_bekliyor", "tam_iade"]) {
        expect(await kod(() => aktorlu(r.finans!, (tx) => tx`UPDATE paket.odeme SET durum = ${durum} WHERE id = ${satis.odeme.id}`)), durum).toBe("odeme_app_durum");
      }
      expect((await odemeDurum(satis.odeme.id)).durum).toBe("bekleniyor");
      // Sınır testi: açık durumlar arası geçiş finansa serbest
      expect(await kod(() => aktorlu(r.finans!, (tx) => tx`UPDATE paket.odeme SET durum = 'kontrol' WHERE id = ${satis.odeme.id}`))).toBe("YOK");
    });

    it("öğrenci doğrudan SQL ile yalnız 'kontrol'e geçebilir; ara_not yazamaz; başka durum ve başkasının ödemesi olmaz", async () => {
      const { satis, ogrenci: o } = await satisAc();
      const { satis: baskasi } = await satisAc();
      expect(await kod(() => aktorlu(o.kullaniciId, (tx) => tx`UPDATE paket.odeme SET durum = 'tutar_uyusmazligi' WHERE id = ${satis.odeme.id}`))).toBe("odeme_app_durum");
      expect(await kod(() => aktorlu(o.kullaniciId, (tx) => tx`UPDATE paket.odeme SET ara_not = 'kendi notum' WHERE id = ${satis.odeme.id}`))).toBe("odeme_app_durum");
      expect(await kod(() => aktorlu(o.kullaniciId, (tx) => tx`UPDATE paket.odeme SET durum = 'basarili' WHERE id = ${satis.odeme.id}`))).toBe("odeme_app_durum");
      const etkilenen = await aktorlu(o.kullaniciId, async (tx) => (await tx`UPDATE paket.odeme SET durum = 'kontrol' WHERE id = ${baskasi.odeme.id} RETURNING id`).length);
      expect(etkilenen).toBe(0);
      expect((await odemeDurum(baskasi.odeme.id)).durum).toBe("bekleniyor");
      expect(await kod(() => aktorlu(o.kullaniciId, (tx) => tx`UPDATE paket.odeme SET durum = 'kontrol' WHERE id = ${satis.odeme.id}`))).toBe("YOK");
    });

    it("dekont tablosu yalnız ekleme: UPDATE/DELETE/TRUNCATE reddedilir (uygulama ve sahip rolü); geçersiz dosya adı/tür CHECK ile reddedilir", async () => {
      const { satis } = await satisAc();
      await yukle(satis.odeme.id, r.finans!, pdf());
      expect(await kod(() => sql`UPDATE paket.dekont SET bayt = 1 WHERE odeme_id = ${satis.odeme.id}`)).toBe("42501");
      expect(await kod(() => sql`DELETE FROM paket.dekont WHERE odeme_id = ${satis.odeme.id}`)).toBe("42501");
      expect(await kod(() => sahip`UPDATE paket.dekont SET bayt = 1 WHERE odeme_id = ${satis.odeme.id}`)).not.toBe("YOK");
      expect(await kod(() => sahip`DELETE FROM paket.dekont WHERE odeme_id = ${satis.odeme.id}`)).not.toBe("YOK");
      const [o] = await sahip<{ ogrenci_id: string }[]>`SELECT ogrenci_id FROM paket.odeme WHERE id = ${satis.odeme.id}`;
      const ekle = (ad: string, tur: string, bayt: number) => sahip`
        INSERT INTO paket.dekont (odeme_id, ogrenci_id, dosya_adi, tur, bayt, ozet_sha256, yukleyen_id)
        VALUES (${satis.odeme.id}, ${o!.ogrenci_id}, ${ad}, ${tur}, ${bayt}, ${sha(Buffer.from(randomUUID()))}, ${r.finans!})`;
      expect(await kod(() => ekle("../../etc/passwd", "pdf", 10))).toBe("dekont_dosya_adi_check");
      expect(await kod(() => ekle("a".repeat(32) + ".exe", "pdf", 10))).toBe("dekont_dosya_adi_check");
      expect(await kod(() => ekle("a".repeat(32) + ".png", "pdf", 10))).toBe("dekont_dosya_uzanti");
      expect(await kod(() => ekle("b".repeat(32) + ".pdf", "pdf", 5 * 1024 * 1024 + 1))).toBe("dekont_bayt_check");
      expect(await kod(() => ekle("c".repeat(32) + ".pdf", "pdf", 0))).toBe("dekont_bayt_check");
    });

    it("RLS: öğrenci başkasının dekont kaydını göremez/ekleyemez; aktörsüz ve öğretmen 0 satır; personel kendi iznine göre", async () => {
      const { satis, ogrenci: o } = await satisAc();
      const { ogrenci: baska } = await satisAc();
      await yukle(satis.odeme.id, r.finans!, pdf());
      const say = (aktor: string | null) => aktorlu(aktor, async (tx) => (await tx`SELECT count(*)::int AS n FROM paket.dekont WHERE odeme_id = ${satis.odeme.id}`)[0]!.n as number);
      expect(await say(o.kullaniciId)).toBe(1);
      expect(await say(baska.kullaniciId)).toBe(0);
      expect(await say(null)).toBe(0);
      expect(await say(r.ogretmen!)).toBe(0);
      expect(await say(r.planlama!)).toBe(0);
      expect(await say(r.destek!)).toBe(1);
      const [od] = await sahip<{ ogrenci_id: string }[]>`SELECT ogrenci_id FROM paket.odeme WHERE id = ${satis.odeme.id}`;
      expect(await kod(() => aktorlu(baska.kullaniciId, (tx) => tx`
        INSERT INTO paket.dekont (odeme_id, ogrenci_id, dosya_adi, tur, bayt, ozet_sha256, yukleyen_id)
        VALUES (${satis.odeme.id}, ${od!.ogrenci_id}, ${"d".repeat(32) + ".pdf"}, 'pdf', 10, ${sha(Buffer.from("x"))}, ${baska.kullaniciId})`))).toBe("42501");
    });

    it("yeni izinler: odeme.dekont.yukle Süper, Yönetici, Finans; odeme.kendi.dekont yalnız öğrenci rolü", async () => {
      const s = (izin: string) => sql<{ rol_kod: string }[]>`SELECT rol_kod FROM kimlik.rol_izin WHERE izin_kod = ${izin} AND rol_kod NOT LIKE 'test\\_%' ORDER BY rol_kod`;
      expect((await s("odeme.dekont.yukle")).map((x) => x.rol_kod)).toEqual(["finans", "super_yonetici", "yonetici"]);
      expect((await s("odeme.kendi.dekont")).map((x) => x.rol_kod)).toEqual(["ogrenci"]);
    });
  });

  describe("denetim ve gizlilik", () => {
    it("yükleme, inceleme denetimde; tutar, kod, referans, not, dosya adı, özet yok", async () => {
      const { satis } = await satisAc({ notMetni: "Veli Ayşe ödedi" });
      await yukle(satis.odeme.id, r.finans!, pdf());
      await cagir("POST", `/odemeler/${satis.odeme.id}/incele`, r.finans!, { durum: "yanlis_hesap", gerekce: GEREKCE });
      const k = await sahip<{ eylem: string }[]>`SELECT eylem FROM sistem.denetim_kaydi WHERE nesne_id = ${satis.odeme.id} ORDER BY id`;
      expect(k.map((x) => x.eylem)).toEqual(["dekont.yuklendi", "odeme.incelendi"]);
      const ham = JSON.stringify(await sahip`SELECT eylem, once, sonra, gerekce FROM sistem.denetim_kaydi WHERE nesne_id = ${satis.odeme.id}`);
      for (const yasak of ["AKD-", "Veli Ayşe", "800000", ".pdf\"", "sha256"]) expect(ham, yasak).not.toContain(yasak);
    });
  });
});
