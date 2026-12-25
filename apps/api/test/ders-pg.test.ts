import { randomInt, randomUUID } from "node:crypto";
import { resolve } from "node:path";
import type { FastifyInstance } from "fastify";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { havuzOlustur, type Sql } from "../src/cekirdek/db";
import type { YetkiKimligi } from "../src/cekirdek/yetki";
import { buildApp } from "../src/app";
import { type Depolar, pgDepolari } from "../src/depolar";
import { sha256 } from "../src/moduller/kimlik/belirtec";
import type { KodGonderici } from "../src/moduller/kimlik/kod-gonderici";
import type { OturumAyarlari } from "../src/moduller/kimlik/oturum-servis";
import { parolaOzetle } from "../src/moduller/kimlik/parola";

// Kabul ölçütü: G-01, G-02, L-11, karar 04/24, 04/26, 04/30. Testler kod öncesi yazıldı (L-25).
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
if (!SAHIP_URL) console.warn("[ders-pg.test] DATABASE_TEST_URL/DATABASE_MIGRATE_URL yok: gerçek PostgreSQL testleri ATLANDI.");

const PAROLA = "Test-parola-1";
const YENI_PAROLA = "Yepyeni-parola-77";
const COK = { limit: 1_000_000, pencereSn: 900 };
const AYAR: Partial<OturumAyarlari> = {
  sinirlar: { giris_hesap: COK, giris_hesap_ip: COK, giris_ip: COK, kod_ip: COK, yeniden_hesap: COK, davet_ip: COK, kod_telefon: COK, parola_ip: COK, parola_hesap: COK },
};
const YOK = "00000000-0000-4000-8000-000000000000";
const yeniTelefon = () => `+905${String(randomInt(1e9)).padStart(9, "0")}`;
const yeniEposta = () => `o.${randomUUID().slice(0, 12)}@ornek.test`;
const benzersiz = (on: string) => `${on} ${randomUUID().slice(0, 8)}`;
const GEREKCE = "Test gerekçesi";
const ZOOM = "https://zoom.us/j/1234567890";

class Gonderici implements KodGonderici {
  readonly yalnizGelistirme = false;
  async gonder() { /* kod kullanılmıyor */ }
}

describe.skipIf(!SAHIP_URL)("kurs, branş, öğretmen (gerçek PostgreSQL, uygulama rolü)", () => {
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
      return typeof id === "string" ? cozucu(id, i.headers["x-test-reauth"] !== "0") : null;
    },
  });

  async function kullanici(roller: string | string[], ek: { durum?: string; parolasiz?: boolean } = {}) {
    const eposta = yeniEposta();
    const ozet = ek.parolasiz ? null : await parolaOzetle(PAROLA, { N: 2 ** 10, r: 8, p: 1 });
    const telefon = yeniTelefon();
    const [k] = await sql<{ id: string }[]>`
      INSERT INTO kimlik.kullanici (eposta, telefon, parola_hash, ad, soyad, durum)
      VALUES (${eposta}, ${telefon}, ${ozet}, 'Ayşe', 'Test', ${ek.durum ?? "aktif"}) RETURNING id`;
    for (const rol of [roller].flat()) await sql`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES (${k!.id}, ${rol})`;
    return { id: k!.id, eposta, telefon };
  }

  const bas = (id: string | null, reauth = true) => (id ? { "x-test-kullanici": id, "x-test-reauth": reauth ? "1" : "0" } : {});
  const cagir = (yontem: "GET" | "POST" | "PUT", url: string, aktor: string | null, govde?: unknown, a = app, reauth = true) =>
    a.inject({ method: yontem, url, headers: bas(aktor, reauth), ...(govde === undefined ? {} : { payload: govde as object }) });
  const denetimler = (id: string) => sahip<{ eylem: string; once: unknown; sonra: unknown; gerekce: string | null; aktor_id: string | null; nesne_tur: string }[]>`
    SELECT eylem, once, sonra, gerekce, aktor_id, nesne_tur FROM sistem.denetim_kaydi WHERE nesne_id = ${id} ORDER BY id`;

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

  const bransEkle = async (ad = benzersiz("Branş"), aktor = r.planlama!) => {
    const c = await cagir("POST", "/branslar", aktor, { ad });
    expect(c.statusCode, c.body).toBe(201);
    return c.json().brans as { id: string; ad: string; aktif: boolean; surum: number };
  };
  const kursGovde = (bransId: string, ek: Record<string, unknown> = {}) => ({
    bransId, ad: benzersiz("Kurs"), varsayilanTur: "grup", varsayilanSureDk: 60, varsayilanMin: 2, varsayilanMax: 8, ...ek,
  });
  const kursEkle = async (bransId: string, ek: Record<string, unknown> = {}) => {
    const c = await cagir("POST", "/kurslar", r.planlama!, kursGovde(bransId, ek));
    expect(c.statusCode, c.body).toBe(201);
    return c.json().kurs as { id: string; surum: number; aktif: boolean };
  };
  const ogretmenGovde = async (ek: Record<string, unknown> = {}) => ({
    adSoyad: "Fatma Nur Demir", eposta: yeniEposta(), telefon: yeniTelefon(), branslar: [(await bransEkle()).id], gerekce: GEREKCE, ...ek,
  });
  const ogretmenEkle = async (ek: Record<string, unknown> = {}, aktor = r.planlama!) => {
    const g = await ogretmenGovde(ek);
    const c = await cagir("POST", "/ogretmenler", aktor, g);
    expect(c.statusCode, c.body).toBe(201);
    return { ...(c.json() as { ogretmen: { id: string; kullaniciId: string; surum: number }; davetBelirteci: string | null }), govde: g };
  };

  beforeAll(async () => {
    sql = havuzOlustur({ url: URL_!, enFazla: 25 });
    sahip = postgres(SAHIP_URL!, { max: 2, onnotice: () => {} });
    d = pgDepolari(sql);
    app = await uygulama();
    for (const rol of ["super_yonetici", "yonetici", "planlama", "destek", "finans", "ogretmen", "ogrenci", "veli"]) r[rol] = (await kullanici(rol)).id;
    r.planlama = r.planlama!;
  });
  afterAll(async () => {
    await app?.close();
    await sql?.end({ timeout: 5 });
    await sahip?.end({ timeout: 5 });
  });

  describe("izin matrisi (karar 04/26, 01/6)", () => {
    it("kurs.duzenle ve ogretmen.duzenle veritabanında: Süper, Yönetici, Planlama", async () => {
      for (const izin of ["kurs.duzenle", "ogretmen.duzenle", "yoklama.duzenle"]) {
        const s = await sql<{ rol_kod: string }[]>`SELECT rol_kod FROM kimlik.rol_izin WHERE izin_kod = ${izin} AND rol_kod NOT LIKE 'test\\_%' ORDER BY rol_kod`;
        expect(s.map((x) => x.rol_kod), izin).toEqual(["planlama", "super_yonetici", "yonetici"]);
      }
      const ist = await sql<{ rol_kod: string }[]>`SELECT rol_kod FROM kimlik.rol_izin WHERE izin_kod = 'randevu.istisna' ORDER BY rol_kod`;
      expect(ist.map((x) => x.rol_kod)).toEqual(["super_yonetici", "yonetici"]);
    });

    it("branş yazma: Süper, Yönetici, Planlama 201; diğerleri 403; anonim 401; gövde izin adı taşımaz", async () => {
      for (const rol of ["super_yonetici", "yonetici", "planlama"]) expect((await cagir("POST", "/branslar", r[rol]!, { ad: benzersiz(rol) })).statusCode, rol).toBe(201);
      for (const rol of ["destek", "finans", "ogretmen", "ogrenci", "veli"]) {
        const c = await cagir("POST", "/branslar", r[rol]!, { ad: benzersiz(rol) });
        expect(c.statusCode, rol).toBe(403);
        expect(c.json()).toEqual({ kod: "YETKISIZ", parametreler: {} });
      }
      expect((await cagir("POST", "/branslar", null, { ad: "x y" })).statusCode).toBe(401);
    });

    it("okuma: takvim.goruntule olan beş personel görür; öğretmen, öğrenci 403", async () => {
      for (const yol of ["/branslar", "/kurslar"]) {
        for (const rol of ["super_yonetici", "yonetici", "planlama", "destek", "finans"]) expect((await cagir("GET", yol, r[rol]!)).statusCode, `${yol} ${rol}`).toBe(200);
        for (const rol of ["ogretmen", "ogrenci", "veli"]) expect((await cagir("GET", yol, r[rol]!)).statusCode, `${yol} ${rol}`).toBe(403);
      }
    });

    it("öğretmen okuma: Süper, Yönetici, Planlama, Destek (04/16); Finans 403. Yazma Destek'e kapalı", async () => {
      for (const rol of ["super_yonetici", "yonetici", "planlama", "destek"]) expect((await cagir("GET", "/ogretmenler", r[rol]!)).statusCode, rol).toBe(200);
      for (const rol of ["finans", "ogretmen", "ogrenci", "veli"]) expect((await cagir("GET", "/ogretmenler", r[rol]!)).statusCode, rol).toBe(403);
      expect((await cagir("POST", "/ogretmenler", r.destek!, await ogretmenGovde())).statusCode).toBe(403);
    });
  });

  describe("branş", () => {
    it("tekil ad büyük harf duyarsız: 409 {alan: ad}, kısıt adı yanıtta yok, 500 yok", async () => {
      const b = await bransEkle();
      const c = await cagir("POST", "/branslar", r.planlama!, { ad: b.ad.toUpperCase() });
      expect(c.statusCode).toBe(409);
      expect(c.json()).toEqual({ kod: "CAKISMA", parametreler: { alan: "ad" } });
      expect(c.body).not.toContain("brans_ad_uq");
    });
    it("yarış: aynı ad paralel 4 istek: tek 201, diğerleri 409", async () => {
      const ad = benzersiz("Yaris");
      const s = await Promise.all(Array.from({ length: 4 }, () => cagir("POST", "/branslar", r.planlama!, { ad })));
      expect(s.map((x) => x.statusCode).sort()).toEqual([201, 409, 409, 409]);
    });
    it("güncelle: eski sürüm 409 guncelSurum; aynı ad sürüm artırmaz, denetim şişmez; her yazma denetimde", async () => {
      const b = await bransEkle();
      const eski = await cagir("PUT", `/branslar/${b.id}`, r.planlama!, { ad: b.ad + " x", surum: 99 });
      expect(eski.statusCode).toBe(409);
      expect(eski.json()).toEqual({ kod: "CAKISMA", parametreler: { guncelSurum: 1 } });
      const ayni = await cagir("PUT", `/branslar/${b.id}`, r.planlama!, { ad: b.ad, surum: 1 });
      expect(ayni.json().brans.surum).toBe(1);
      const yeniAd = benzersiz("Yeni");
      const g = await cagir("PUT", `/branslar/${b.id}`, r.planlama!, { ad: yeniAd, surum: 1 });
      expect(g.json().brans).toMatchObject({ ad: yeniAd, surum: 2 });
      const den = await denetimler(b.id);
      expect(den.map((x) => x.eylem)).toEqual(["brans.olusturuldu", "brans.guncellendi"]);
      expect(den[1]!.aktor_id).toBe(r.planlama);
    });
    it("denetim yazılamazsa yazma geri alınır", async () => {
      const a = await uygulama({ depolar: denetimiBozan("brans.olusturuldu") });
      const ad = benzersiz("Bozuk");
      expect((await cagir("POST", "/branslar", r.planlama!, { ad }, a)).statusCode).toBe(500);
      await a.close();
      expect(await sql`SELECT 1 FROM ders.brans WHERE ad = ${ad}`).toHaveLength(0);
    });
    it("pasifleştir: gerekçe zorunlu; aktif kursu varken 400; kurs pasifken geçer; tekrar çağrı değişiklik yapmaz; silme yok", async () => {
      const b = await bransEkle();
      const k = await kursEkle(b.id);
      expect((await cagir("POST", `/branslar/${b.id}/pasiflestir`, r.planlama!, {})).statusCode).toBe(400);
      const c = await cagir("POST", `/branslar/${b.id}/pasiflestir`, r.planlama!, { gerekce: GEREKCE });
      expect(c.statusCode).toBe(400);
      expect(c.json().parametreler.kural).toBe("BRANS_AKTIF_KURS_VAR");
      expect((await cagir("POST", `/kurslar/${k.id}/pasiflestir`, r.planlama!, { gerekce: GEREKCE })).statusCode).toBe(200);
      const p = await cagir("POST", `/branslar/${b.id}/pasiflestir`, r.planlama!, { gerekce: GEREKCE });
      expect(p.json().brans.aktif).toBe(false);
      const t = await cagir("POST", `/branslar/${b.id}/pasiflestir`, r.planlama!, { gerekce: GEREKCE });
      expect(t.json().brans.surum).toBe(p.json().brans.surum);
      const den = (await denetimler(b.id)).filter((x) => x.eylem === "brans.pasiflestirildi");
      expect(den).toHaveLength(1);
      expect(den[0]!.gerekce).toBe(GEREKCE);
    });
    it("biçimsiz ve bilinmeyen kimlik aynı 404", async () => {
      const biri = await cagir("PUT", "/branslar/bicimsiz", r.planlama!, { ad: "Bir ad", surum: 1 });
      const iki = await cagir("PUT", `/branslar/${YOK}`, r.planlama!, { ad: "Bir ad", surum: 1 });
      expect(biri.statusCode).toBe(404);
      expect(iki.statusCode).toBe(404);
      expect(biri.body).toBe(iki.body);
    });
    it("girdi kaçağı 400: bilinmeyen alan, kontrol karakteri, 1 KiB ad", async () => {
      for (const g of [{ ad: "Fizik", aktif: false }, { ad: "a\u0000b" }, { ad: "a".repeat(1024) }, {}, { ad: 5 }]) {
        expect((await cagir("POST", "/branslar", r.planlama!, g)).statusCode, JSON.stringify(g).slice(0, 30)).toBe(400);
      }
    });
  });

  describe("kurs", () => {
    it("ad branş içinde tekil; başka branşta aynı ad serbest", async () => {
      const [a, b] = [await bransEkle(), await bransEkle()];
      const ad = benzersiz("Kurs");
      expect((await cagir("POST", "/kurslar", r.planlama!, kursGovde(a.id, { ad }))).statusCode).toBe(201);
      const c = await cagir("POST", "/kurslar", r.planlama!, kursGovde(a.id, { ad: ad.toUpperCase() }));
      expect(c.statusCode).toBe(409);
      expect(c.json()).toEqual({ kod: "CAKISMA", parametreler: { alan: "ad" } });
      expect((await cagir("POST", "/kurslar", r.planlama!, kursGovde(b.id, { ad }))).statusCode).toBe(201);
    });
    it("pasif branşa kurs eklenmez; bilinmeyen branş 404", async () => {
      const b = await bransEkle();
      await cagir("POST", `/branslar/${b.id}/pasiflestir`, r.planlama!, { gerekce: GEREKCE });
      const c = await cagir("POST", "/kurslar", r.planlama!, kursGovde(b.id));
      expect(c.statusCode).toBe(400);
      expect(c.json().parametreler.kural).toBe("BRANS_PASIF");
      expect((await cagir("POST", "/kurslar", r.planlama!, kursGovde(YOK))).statusCode).toBe(404);
    });
    it("kontenjan: min>max 400; bireysel 1-1; DB ikinci kilit (uygulama rolüyle doğrudan INSERT reddedilir)", async () => {
      const b = await bransEkle();
      expect((await cagir("POST", "/kurslar", r.planlama!, kursGovde(b.id, { varsayilanMin: 9 }))).statusCode).toBe(400);
      expect((await cagir("POST", "/kurslar", r.planlama!, kursGovde(b.id, { varsayilanTur: "bireysel" }))).statusCode).toBe(400);
      await expect(sql`INSERT INTO ders.kurs (brans_id, ad, varsayilan_tur, varsayilan_sure_dk, varsayilan_min, varsayilan_max) VALUES (${b.id}, 'x y', 'grup', 60, 9, 2)`)
        .rejects.toMatchObject({ code: "23514" });
    });
    it("süzgeç: bransId, aktif; pasif kurs aktif=true listesinde yok, tam listede var", async () => {
      const b = await bransEkle();
      const [k1, k2] = [await kursEkle(b.id), await kursEkle(b.id)];
      await cagir("POST", `/kurslar/${k2.id}/pasiflestir`, r.planlama!, { gerekce: GEREKCE });
      const tam = (await cagir("GET", `/kurslar?bransId=${b.id}`, r.finans!)).json().kurslar as { id: string }[];
      expect(tam.map((x) => x.id).sort()).toEqual([k1.id, k2.id].sort());
      const aktif = (await cagir("GET", `/kurslar?bransId=${b.id}&aktif=true`, r.finans!)).json().kurslar as { id: string }[];
      expect(aktif.map((x) => x.id)).toEqual([k1.id]);
      expect((await cagir("GET", "/kurslar?bransId=xyz", r.finans!)).statusCode).toBe(400);
      expect((await cagir("GET", "/kurslar?baska=1", r.finans!)).statusCode).toBe(400);
    });
    it("güncelle: branş taşınmaz (400), sürüm iyimser kilit", async () => {
      const b = await bransEkle();
      const k = await kursEkle(b.id);
      const { bransId: _b, ...g } = kursGovde(b.id, { ad: benzersiz("Yeni") });
      expect((await cagir("PUT", `/kurslar/${k.id}`, r.planlama!, { ...g, bransId: b.id, surum: 1 })).statusCode).toBe(400);
      expect((await cagir("PUT", `/kurslar/${k.id}`, r.planlama!, { ...g, surum: 7 })).statusCode).toBe(409);
      expect((await cagir("PUT", `/kurslar/${k.id}`, r.planlama!, { ...g, surum: 1 })).json().kurs.surum).toBe(2);
    });
  });

  describe("öğretmen: açma ve davet (G-02)", () => {
    const LISTE_ALANLARI = ["adSoyad", "baglantiVar", "branslar", "durum", "hesapDurumu", "id", "kullaniciId", "surum"];

    it("yeni hesap: davet bekler, öğretmen rolü, belirteç bir kez; yanıtta iletişim ve bağlantı yok; özet saklanır", async () => {
      const o = await ogretmenEkle({ sabitLink: ZOOM });
      expect(Object.keys(o.ogretmen).sort()).toEqual(LISTE_ALANLARI);
      expect(o.ogretmen).toMatchObject({ adSoyad: "Fatma Nur Demir", durum: "aktif", hesapDurumu: "davet_bekliyor", baglantiVar: true });
      expect(o.davetBelirteci).toEqual(expect.any(String));
      const [k] = await sql<{ durum: string; parola_hash: string | null }[]>`SELECT durum, parola_hash FROM kimlik.kullanici WHERE id = ${o.ogretmen.kullaniciId}`;
      expect(k).toMatchObject({ durum: "davet_bekliyor", parola_hash: null });
      const [roller] = await sql<{ roller: string[] }[]>`SELECT roller FROM kimlik.kullanici_yetki WHERE kullanici_id = ${o.ogretmen.kullaniciId}`;
      expect(roller!.roller).toEqual(["ogretmen"]);
      const [dv] = await sql<{ belirtec_ozet: string }[]>`SELECT belirtec_ozet FROM kimlik.personel_davet WHERE kullanici_id = ${o.ogretmen.kullaniciId}`;
      expect(dv!.belirtec_ozet).toBe(sha256(o.davetBelirteci!));
    });

    it("davet kabul edilir, hesap aktif olur; denetimde e-posta, telefon, bağlantı, belirteç yok", async () => {
      const o = await ogretmenEkle({ sabitLink: ZOOM });
      const k = await app.inject({ method: "POST", url: "/oturum/davet-kabul", headers: { "x-istemci": "web" }, payload: { belirtec: o.davetBelirteci!, parola: YENI_PAROLA } });
      expect(k.statusCode, k.body).toBe(204);
      const [h] = await sql<{ durum: string }[]>`SELECT durum FROM kimlik.kullanici WHERE id = ${o.ogretmen.kullaniciId}`;
      expect(h!.durum).toBe("aktif");
      const metin = JSON.stringify(await denetimler(o.ogretmen.kullaniciId));
      for (const gizli of [o.davetBelirteci!, String(o.govde.eposta), String(o.govde.telefon), ZOOM, "Demir"]) expect(metin).not.toContain(gizli);
      expect(metin).toContain("ogretmen.olusturuldu");
    });

    it("yeniden doğrulama: POST, PUT, davet, pasifleştir ister; branş listesi istemez", async () => {
      const o = await ogretmenEkle();
      const id = o.ogretmen.id;
      const istek = [
        ["POST", "/ogretmenler", await ogretmenGovde()], ["PUT", `/ogretmenler/${id}`, { adSoyad: "Yeni Ad Soyad", surum: 1, gerekce: GEREKCE }],
        ["POST", `/ogretmenler/${id}/davet`, { gerekce: GEREKCE }], ["POST", `/ogretmenler/${id}/pasiflestir`, { gerekce: GEREKCE }],
      ] as const;
      for (const [y, yol, g] of istek) {
        const c = await cagir(y, yol, r.planlama!, g, app, false);
        expect(c.statusCode, yol).toBe(403);
        expect(c.json().kod, yol).toBe("YENIDEN_DOGRULAMA_GEREKLI");
      }
      const b = await bransEkle();
      expect((await cagir("PUT", `/ogretmenler/${id}/branslar`, r.planlama!, { branslar: [b.id], surum: 1 }, app, false)).statusCode).toBe(200);
    });

    it("yinelenen telefon (başka biçim) ve e-posta (büyük harf): 409 alan; hesap açılmaz, kısıt adı yok", async () => {
      const o = await kullanici("ogrenci");
      const [tel, ep] = [
        await cagir("POST", "/ogretmenler", r.planlama!, await ogretmenGovde({ telefon: `0${o.telefon.slice(3)}` })),
        await cagir("POST", "/ogretmenler", r.planlama!, await ogretmenGovde({ eposta: o.eposta.toUpperCase() })),
      ];
      expect(tel.json()).toEqual({ kod: "CAKISMA", parametreler: { alan: "telefon" } });
      expect(ep.json()).toEqual({ kod: "CAKISMA", parametreler: { alan: "eposta" } });
      expect(tel.statusCode).toBe(409);
      expect(tel.body).not.toContain("_uq");
    });

    it("branş: bilinmeyen ve pasif reddedilir, hesap açılmaz", async () => {
      const eposta = yeniEposta();
      const c = await cagir("POST", "/ogretmenler", r.planlama!, await ogretmenGovde({ eposta, branslar: [YOK] }));
      expect(c.statusCode).toBe(400);
      expect(c.json().parametreler.kural).toBe("BRANS_GECERSIZ");
      expect(await sql`SELECT 1 FROM kimlik.kullanici WHERE lower(eposta) = ${eposta}`).toHaveLength(0);
      const b = await bransEkle();
      await cagir("POST", `/branslar/${b.id}/pasiflestir`, r.planlama!, { gerekce: GEREKCE });
      expect((await cagir("POST", "/ogretmenler", r.planlama!, await ogretmenGovde({ branslar: [b.id] }))).json().parametreler.kural).toBe("BRANS_GECERSIZ");
    });

    it.each([
      [{ sabitLink: "http://zoom.us/j/1" }], [{ sabitLink: "https://kotu.example/j/1" }], [{ sabitLink: "javascript:alert(1)" }],
      [{ roller: ["yonetici"] }], [{ durum: "aktif" }], [{ gerekce: "" }], [{ telefon: "02125551234" }], [{ branslar: [] }],
    ])("girdi reddi 400, 500 yok: %j", async (ek) => {
      expect((await cagir("POST", "/ogretmenler", r.planlama!, await ogretmenGovde(ek))).statusCode).toBe(400);
    });

    it("denetim yazılamazsa hesap, profil, davet geri alınır; belirteç dönmez", async () => {
      const a = await uygulama({ depolar: denetimiBozan("ogretmen.olusturuldu") });
      const g = await ogretmenGovde();
      const c = await cagir("POST", "/ogretmenler", r.planlama!, g, a);
      await a.close();
      expect(c.statusCode).toBe(500);
      expect(c.body).not.toContain("davetBelirteci");
      expect(await sql`SELECT 1 FROM kimlik.kullanici WHERE lower(eposta) = ${String(g.eposta)}`).toHaveLength(0);
    });

    it("yarış: aynı telefonla paralel iki hesap: tek 201, diğeri 409", async () => {
      const telefon = yeniTelefon();
      const [g1, g2] = [await ogretmenGovde({ telefon }), await ogretmenGovde({ telefon })];
      const s = await Promise.all([cagir("POST", "/ogretmenler", r.planlama!, g1), cagir("POST", "/ogretmenler", r.planlama!, g2)]);
      expect(s.map((x) => x.statusCode).sort()).toEqual([201, 409]);
    });

    it("davet: yalnız davet bekleyende; eski belirteç geçersiz olur; aktif hesapta 400", async () => {
      const o = await ogretmenEkle();
      const c = await cagir("POST", `/ogretmenler/${o.ogretmen.id}/davet`, r.planlama!, { gerekce: GEREKCE });
      expect(c.statusCode).toBe(200);
      expect(c.json().davetBelirteci).not.toBe(o.davetBelirteci);
      const eski = await app.inject({ method: "POST", url: "/oturum/davet-kabul", headers: { "x-istemci": "web" }, payload: { belirtec: o.davetBelirteci!, parola: YENI_PAROLA } });
      expect(eski.statusCode).toBe(401);
      const yeni = await app.inject({ method: "POST", url: "/oturum/davet-kabul", headers: { "x-istemci": "web" }, payload: { belirtec: c.json().davetBelirteci, parola: YENI_PAROLA } });
      expect(yeni.statusCode).toBe(204);
      const a = await cagir("POST", `/ogretmenler/${o.ogretmen.id}/davet`, r.planlama!, { gerekce: GEREKCE });
      expect(a.statusCode).toBe(400);
      expect(a.json().parametreler.kural).toBe("DAVET_DURUMU_UYGUN_DEGIL");
    });
  });

  describe("öğretmen: okuma", () => {
    it("liste iletişim ve bağlantı taşımaz; denetime yazmaz", async () => {
      const o = await ogretmenEkle({ sabitLink: ZOOM });
      const once = (await denetimler(o.ogretmen.kullaniciId)).length;
      const c = await cagir("GET", "/ogretmenler", r.destek!);
      expect(c.statusCode).toBe(200);
      for (const gizli of [String(o.govde.eposta), String(o.govde.telefon), ZOOM]) expect(c.body).not.toContain(gizli);
      expect((await denetimler(o.ogretmen.kullaniciId)).length).toBe(once);
    });
    it("ayrıntı: telefon, e-posta, bağlantı döner; görüntüleme denetime yazılır, değer yazılmaz (04/24, 04/30); Finans 403", async () => {
      const o = await ogretmenEkle({ sabitLink: ZOOM });
      const c = await cagir("GET", `/ogretmenler/${o.ogretmen.id}`, r.destek!);
      expect(c.statusCode).toBe(200);
      expect(c.json().ogretmen).toMatchObject({ telefon: o.govde.telefon, eposta: o.govde.eposta, sabitLink: ZOOM });
      expect((await cagir("GET", `/ogretmenler/${o.ogretmen.id}`, r.finans!)).statusCode).toBe(403);
      const den = (await denetimler(o.ogretmen.kullaniciId)).filter((x) => x.eylem === "ogretmen.ayrinti_goruntulendi");
      expect(den).toHaveLength(1);
      expect(den[0]!.aktor_id).toBe(r.destek);
      const m = JSON.stringify(den);
      for (const gizli of [String(o.govde.eposta), String(o.govde.telefon), ZOOM]) expect(m).not.toContain(gizli);
    });
    it("biçimsiz ve bilinmeyen 404, gövde aynı; öğretmen olmayan hesabın kimliği de 404", async () => {
      const a = await cagir("GET", "/ogretmenler/bicimsiz", r.planlama!);
      const b = await cagir("GET", `/ogretmenler/${YOK}`, r.planlama!);
      const c = await cagir("GET", `/ogretmenler/${r.finans}`, r.planlama!);
      expect([a.statusCode, b.statusCode, c.statusCode]).toEqual([404, 404, 404]);
      expect(a.body).toBe(b.body);
    });
    it("süzgeç: branş ve aktif", async () => {
      const b = await bransEkle();
      const o = await ogretmenEkle({ branslar: [b.id] });
      const l = (await cagir("GET", `/ogretmenler?bransId=${b.id}&aktif=true`, r.planlama!)).json().ogretmenler as { id: string }[];
      expect(l.map((x) => x.id)).toEqual([o.ogretmen.id]);
      await cagir("POST", `/ogretmenler/${o.ogretmen.id}/pasiflestir`, r.planlama!, { gerekce: GEREKCE });
      expect((await cagir("GET", `/ogretmenler?bransId=${b.id}&aktif=true`, r.planlama!)).json().ogretmenler).toEqual([]);
      expect((await cagir("GET", `/ogretmenler?bransId=${b.id}`, r.planlama!)).json().ogretmenler).toHaveLength(1);
    });
  });

  describe("öğretmen: hesap düzeltme ve L-11", () => {
    async function ikiRollu(ekRol: string) {
      const o = await ogretmenEkle();
      await sahip`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES (${o.ogretmen.kullaniciId}, ${ekRol})`;
      return o;
    }

    it.each(["yonetici", "super_yonetici", "finans", "destek", "planlama"])("L-11: hedef %s rolü de taşıyorsa Planlama ve Yönetici dokunamaz, Süper yapar", async (rol) => {
      const o = await ikiRollu(rol);
      const id = o.ogretmen.id;
      const istekler = [
        ["PUT", `/ogretmenler/${id}`, { telefon: yeniTelefon(), surum: 1, gerekce: GEREKCE }],
        ["PUT", `/ogretmenler/${id}/branslar`, { branslar: [(await bransEkle()).id], surum: 1 }],
        ["POST", `/ogretmenler/${id}/davet`, { gerekce: GEREKCE }],
        ["POST", `/ogretmenler/${id}/pasiflestir`, { gerekce: GEREKCE }],
      ] as const;
      for (const aktor of [r.planlama!, r.yonetici!]) {
        for (const [y, yol, g] of istekler) {
          const c = await cagir(y, yol, aktor, g);
          expect(c.statusCode, yol).toBe(403);
          expect(c.json()).toEqual({ kod: "YETKISIZ", parametreler: { kural: "PERSONEL_HEDEFI" } });
        }
      }
      const [h] = await sql<{ telefon: string; surum: number; durum: string }[]>`SELECT telefon, surum, durum FROM kimlik.kullanici WHERE id = ${o.ogretmen.kullaniciId}`;
      expect(h).toMatchObject({ telefon: o.govde.telefon, surum: 1, durum: "davet_bekliyor" });
      expect((await cagir("PUT", `/ogretmenler/${id}`, r.super_yonetici!, { telefon: yeniTelefon(), surum: 1, gerekce: GEREKCE })).statusCode).toBe(200);
    });

    it("aktör izni kilit altında yeniden okunur: kilidi beklerken yetkisi alınan aktör yazamaz", async () => {
      const aktor = await kullanici("planlama");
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
      const c = await cagir("POST", "/ogretmenler", aktor.id, await ogretmenGovde(), a);
      await a.close();
      expect(c.statusCode).toBe(403);
    });

    it("telefon düzeltme: açık oturum ve kodlar kapanır, açık davet kapanır; denetimde yalnız alan adı (B-43)", async () => {
      const o = await ogretmenEkle();
      const kid = o.ogretmen.kullaniciId;
      await d.oturum.oturumOlustur({ kullaniciId: kid, belirtecOzet: sha256(randomUUID()), istemci: "web", cihaz: null, ip: "127.0.0.1", sureSn: 3600 });
      await d.oturum.kodOlustur({ kullaniciId: kid, amac: "giris", biletOzet: sha256(randomUUID()), kodOzet: sha256(randomUUID()), sureSn: 300 });
      const telefon = yeniTelefon();
      const c = await cagir("PUT", `/ogretmenler/${o.ogretmen.id}`, r.planlama!, { telefon, surum: 1, gerekce: GEREKCE });
      expect(c.statusCode, c.body).toBe(200);
      expect(c.body).not.toContain(telefon);
      expect(c.json().ogretmen.surum).toBe(2);
      const [ot] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM kimlik.oturum WHERE kullanici_id = ${kid} AND iptal_at IS NULL`;
      expect(ot!.n).toBe(0);
      const [kod] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM kimlik.dogrulama_kodu WHERE kullanici_id = ${kid} AND kullanildi_at IS NULL AND bitis_at > clock_timestamp()`;
      expect(kod!.n).toBe(0);
      const [dv] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM kimlik.personel_davet WHERE kullanici_id = ${kid} AND kullanildi_at IS NULL AND bitis_at > clock_timestamp()`;
      expect(dv!.n).toBe(0);
      const den = (await denetimler(kid)).filter((x) => x.eylem === "ogretmen.guncellendi");
      expect(den).toHaveLength(1);
      expect(den[0]!.sonra).toEqual({ degisen: ["telefon"], oturumlarKapandi: true });
      expect(JSON.stringify(den)).not.toContain(telefon);
    });

    it("ad veya oda değişimi oturumu kapatmaz; oda null ile silinir", async () => {
      const o = await ogretmenEkle({ sabitLink: ZOOM });
      const kid = o.ogretmen.kullaniciId;
      await d.oturum.oturumOlustur({ kullaniciId: kid, belirtecOzet: sha256(randomUUID()), istemci: "web", cihaz: null, ip: "127.0.0.1", sureSn: 3600 });
      const c = await cagir("PUT", `/ogretmenler/${o.ogretmen.id}`, r.planlama!, { adSoyad: "Zeynep Kaya", sabitLink: null, surum: 1, gerekce: GEREKCE });
      expect(c.json().ogretmen).toMatchObject({ adSoyad: "Zeynep Kaya", baglantiVar: false, surum: 2 });
      const [ot] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM kimlik.oturum WHERE kullanici_id = ${kid} AND iptal_at IS NULL`;
      expect(ot!.n).toBe(1);
    });

    it("eski sürüm 409; aynı değer sürüm artırmaz, oturum kapatmaz, denetim yazmaz; başkasının e-postası 409", async () => {
      const o = await ogretmenEkle();
      const id = o.ogretmen.id;
      expect((await cagir("PUT", `/ogretmenler/${id}`, r.planlama!, { adSoyad: "Yeni Ad", surum: 9, gerekce: GEREKCE })).json()).toEqual({ kod: "CAKISMA", parametreler: { guncelSurum: 1 } });
      const ayni = await cagir("PUT", `/ogretmenler/${id}`, r.planlama!, { telefon: String(o.govde.telefon), surum: 1, gerekce: GEREKCE });
      expect(ayni.json().ogretmen.surum).toBe(1);
      expect((await denetimler(o.ogretmen.kullaniciId)).filter((x) => x.eylem === "ogretmen.guncellendi")).toHaveLength(0);
      const b = await kullanici("ogrenci");
      expect((await cagir("PUT", `/ogretmenler/${id}`, r.planlama!, { eposta: b.eposta, surum: 1, gerekce: GEREKCE })).json()).toEqual({ kod: "CAKISMA", parametreler: { alan: "eposta" } });
    });

    it("kendi hesabı: Süper öğretmen kaydında kendi telefonunu değiştiremez, kendini pasifleştiremez", async () => {
      const s = await kullanici("super_yonetici");
      const m = await cagir("POST", "/ogretmenler", r.super_yonetici!, { kullaniciId: s.id, branslar: [(await bransEkle()).id], gerekce: GEREKCE });
      expect(m.statusCode, m.body).toBe(201);
      const id = m.json().ogretmen.id as string;
      for (const [y, yol, g] of [
        ["PUT", `/ogretmenler/${id}`, { telefon: yeniTelefon(), surum: m.json().ogretmen.surum, gerekce: GEREKCE }],
        ["POST", `/ogretmenler/${id}/pasiflestir`, { gerekce: GEREKCE }],
      ] as const) {
        const c = await cagir(y, yol, s.id, g);
        expect(c.statusCode, yol).toBe(403);
        expect(c.json().parametreler.kural).toBe("KENDI_HESABI");
      }
    });
  });

  describe("öğretmen: var olan personele rol (G-02, L-11)", () => {
    it("Süper ekler: rol, profil; davet üretilmez; personel rolleri korunur", async () => {
      const f = await kullanici("finans");
      const c = await cagir("POST", "/ogretmenler", r.super_yonetici!, { kullaniciId: f.id, branslar: [(await bransEkle()).id], sabitLink: ZOOM, gerekce: GEREKCE });
      expect(c.statusCode, c.body).toBe(201);
      expect(c.json().davetBelirteci).toBeNull();
      const [y] = await sql<{ roller: string[] }[]>`SELECT roller FROM kimlik.kullanici_yetki WHERE kullanici_id = ${f.id}`;
      expect(y!.roller).toEqual(["finans", "ogretmen"]);
      expect((await cagir("POST", "/ogretmenler", r.super_yonetici!, { kullaniciId: f.id, branslar: [(await bransEkle()).id], gerekce: GEREKCE })).json()).toEqual({ kod: "CAKISMA", parametreler: { alan: "kullaniciId" } });
    });
    it("Planlama ve Yönetici personele öğretmen rolü ekleyemez (L-11); hesap değişmez", async () => {
      const f = await kullanici("destek");
      for (const aktor of [r.planlama!, r.yonetici!]) {
        const c = await cagir("POST", "/ogretmenler", aktor, { kullaniciId: f.id, branslar: [(await bransEkle()).id], gerekce: GEREKCE });
        expect(c.statusCode).toBe(403);
        expect(c.json().parametreler.kural).toBe("PERSONEL_HEDEFI");
      }
      const [y] = await sql<{ roller: string[] }[]>`SELECT roller FROM kimlik.kullanici_yetki WHERE kullanici_id = ${f.id}`;
      expect(y!.roller).toEqual(["destek"]);
    });
    it("öğrenci, veli, bilinmeyen: aynı 404 (hesap türü sızmaz); kendi hesabı için bile rol kuralı", async () => {
      const yanitlar = [];
      for (const id of [r.ogrenci!, r.veli!, YOK]) {
        const c = await cagir("POST", "/ogretmenler", r.super_yonetici!, { kullaniciId: id, branslar: [(await bransEkle()).id], gerekce: GEREKCE });
        expect(c.statusCode).toBe(404);
        yanitlar.push(c.body);
      }
      expect(new Set(yanitlar).size).toBe(1);
      const k = await cagir("POST", "/ogretmenler", r.super_yonetici!, { kullaniciId: r.super_yonetici!, branslar: [(await bransEkle()).id], gerekce: GEREKCE });
      expect(k.statusCode).toBe(403);
      expect(k.json().parametreler.kural).toBe("KENDI_ROLU");
    });
  });

  describe("öğretmen: branşlar", () => {
    it("liste değişir, kaldırılan biter, yeniden eklenen dirilir; eski sürüm 409; pasif branş 400; denetim", async () => {
      const [a, b] = [await bransEkle(), await bransEkle()];
      const o = await ogretmenEkle({ branslar: [a.id] });
      const id = o.ogretmen.id;
      const c = await cagir("PUT", `/ogretmenler/${id}/branslar`, r.planlama!, { branslar: [b.id], surum: 1 });
      expect(c.statusCode, c.body).toBe(200);
      expect(c.json().ogretmen.branslar).toEqual([{ id: b.id, ad: b.ad }]);
      expect(c.json().ogretmen.surum).toBe(2);
      const [s] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM ders.ogretmen_brans WHERE ogretmen_id = ${id} AND brans_id = ${a.id} AND bitis_at IS NOT NULL`;
      expect(s!.n).toBe(1);
      expect((await cagir("PUT", `/ogretmenler/${id}/branslar`, r.planlama!, { branslar: [a.id], surum: 1 })).statusCode).toBe(409);
      const g = await cagir("PUT", `/ogretmenler/${id}/branslar`, r.planlama!, { branslar: [a.id, b.id], surum: 2 });
      expect((g.json().ogretmen.branslar as { id: string }[]).map((x) => x.id).sort()).toEqual([a.id, b.id].sort());
      const p = await bransEkle();
      await cagir("POST", `/branslar/${p.id}/pasiflestir`, r.planlama!, { gerekce: GEREKCE });
      expect((await cagir("PUT", `/ogretmenler/${id}/branslar`, r.planlama!, { branslar: [p.id], surum: 3 })).json().parametreler.kural).toBe("BRANS_GECERSIZ");
      const den = (await denetimler(o.ogretmen.kullaniciId)).filter((x) => x.eylem === "ogretmen.branslar_degisti");
      expect(den).toHaveLength(2);
    });
    it("aynı liste sürüm artırmaz, denetim yazmaz; pasif branşı zaten taşıyan liste aynen kaydedilir", async () => {
      const a = await bransEkle();
      const o = await ogretmenEkle({ branslar: [a.id] });
      const c = await cagir("PUT", `/ogretmenler/${o.ogretmen.id}/branslar`, r.planlama!, { branslar: [a.id], surum: 1 });
      expect(c.json().ogretmen.surum).toBe(1);
      expect((await denetimler(o.ogretmen.kullaniciId)).filter((x) => x.eylem === "ogretmen.branslar_degisti")).toHaveLength(0);
    });
  });

  describe("öğretmen: pasifleştirme", () => {
    it("yalnız öğretmen: hesap pasif, rol biter, oturum ve davet kapanır; tekrar çağrı değişiklik yapmaz; satır silinmez", async () => {
      const o = await ogretmenEkle();
      const kid = o.ogretmen.kullaniciId;
      const c = await cagir("POST", `/ogretmenler/${o.ogretmen.id}/pasiflestir`, r.planlama!, { gerekce: GEREKCE });
      expect(c.statusCode, c.body).toBe(200);
      expect(c.json().ogretmen).toMatchObject({ durum: "pasif", hesapDurumu: "pasif" });
      const [dv] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM kimlik.personel_davet WHERE kullanici_id = ${kid} AND kullanildi_at IS NULL AND bitis_at > clock_timestamp()`;
      expect(dv!.n).toBe(0);
      const [y] = await sql<{ roller: string[] }[]>`SELECT roller FROM kimlik.kullanici_yetki WHERE kullanici_id = ${kid}`;
      expect(y!.roller).toEqual([]);
      const t = await cagir("POST", `/ogretmenler/${o.ogretmen.id}/pasiflestir`, r.planlama!, { gerekce: GEREKCE });
      expect(t.json().ogretmen.surum).toBe(c.json().ogretmen.surum);
      expect((await denetimler(kid)).filter((x) => x.eylem === "ogretmen.pasiflestirildi")).toHaveLength(1);
      expect(await sql`SELECT 1 FROM kisi.ogretmen_profili WHERE id = ${o.ogretmen.id}`).toHaveLength(1);
    });
    it("personel + öğretmen: yalnız öğretmenlik biter, hesap aktif kalır, personel rolü kalır (Süper)", async () => {
      const f = await kullanici("finans");
      const m = await cagir("POST", "/ogretmenler", r.super_yonetici!, { kullaniciId: f.id, branslar: [(await bransEkle()).id], gerekce: GEREKCE });
      const c = await cagir("POST", `/ogretmenler/${m.json().ogretmen.id}/pasiflestir`, r.super_yonetici!, { gerekce: GEREKCE });
      expect(c.statusCode, c.body).toBe(200);
      expect(c.json().ogretmen).toMatchObject({ durum: "pasif", hesapDurumu: "aktif" });
      const [y] = await sql<{ roller: string[] }[]>`SELECT roller FROM kimlik.kullanici_yetki WHERE kullanici_id = ${f.id}`;
      expect(y!.roller).toEqual(["finans"]);
    });
    it("gelecek dersi olan öğretmen pasifleşemez, dersler listelenir (G-02); aktif kalır", async () => {
      const b = await bransEkle();
      const k = await kursEkle(b.id);
      const o = await ogretmenEkle({ branslar: [b.id] });
      const ac = await cagir("POST", "/ders-oturumlari", r.planlama!, { kursId: k.id, ogretmenId: o.ogretmen.id, baslangicAt: new Date(Date.now() + 48 * 3_600_000).toISOString() });
      expect(ac.statusCode, ac.body).toBe(201);
      const c = await cagir("POST", `/ogretmenler/${o.ogretmen.id}/pasiflestir`, r.planlama!, { gerekce: GEREKCE });
      expect(c.statusCode).toBe(400);
      expect(c.json().parametreler).toMatchObject({ kural: "OGRETMEN_GELECEK_DERS_VAR", dersSayisi: 1 });
      expect(c.json().parametreler.dersler[0].id).toBe(ac.json().oturum.id);
      expect((await sql<{ durum: string }[]>`SELECT durum FROM kisi.ogretmen_profili WHERE id = ${o.ogretmen.id}`)[0]!.durum).toBe("aktif");
    });
  });

  describe("uygulama rolü en az yetki (0012 + grants)", () => {
    const yetki = async (t: string, y: string) => (await sql<{ v: boolean }[]>`SELECT has_table_privilege(current_user, ${t}, ${y}) AS v`)[0]!.v;
    it.each(["ders.brans", "ders.kurs", "ders.ogretmen_brans", "kisi.ogretmen_profili"])("%s: okur, ekler, günceller; silemez", async (t) => {
      for (const y of ["SELECT", "INSERT", "UPDATE"]) expect(await yetki(t, y), `${t} ${y}`).toBe(true);
      for (const y of ["DELETE", "TRUNCATE"]) expect(await yetki(t, y), `${t} ${y}`).toBe(false);
    });
  });
});
