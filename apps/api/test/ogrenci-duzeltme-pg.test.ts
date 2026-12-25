import { randomBytes, randomInt, randomUUID } from "node:crypto";
import { resolve } from "node:path";
import type { FastifyInstance } from "fastify";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { bugunTR } from "@akademi/shared";
import { havuzOlustur, type Sql } from "../src/cekirdek/db";
import type { YetkiKimligi } from "../src/cekirdek/yetki";
import { buildApp } from "../src/app";
import { pgDepolari } from "../src/depolar";
import type { KodGonderici } from "../src/moduller/kimlik/kod-gonderici";
import type { OturumAyarlari } from "../src/moduller/kimlik/oturum-servis";
import { parolaOzetle } from "../src/moduller/kimlik/parola";

// Kabul ölçütü: K-P6-1 (kod hedefi değişimi yalnız Süper/Yönetici), B-43 öğrenci, G-27, L-12, karar 04/19. P6-3b, kod öncesi yazıldı.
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
if (!SAHIP_URL) console.warn("[ogrenci-duzeltme-pg.test] DATABASE_TEST_URL/DATABASE_MIGRATE_URL yok: gerçek PostgreSQL testleri ATLANDI.");

const PAROLA = "Test-parola-1";
const COK = { limit: 1_000_000, pencereSn: 900 };
const AYAR: Partial<OturumAyarlari> = {
  sinirlar: { giris_hesap: COK, giris_hesap_ip: COK, giris_ip: COK, kod_ip: COK, yeniden_hesap: COK, davet_ip: COK, kod_telefon: COK, parola_ip: COK, parola_hesap: COK },
};
const yeniTelefon = () => `+905${String(randomInt(1e9)).padStart(9, "0")}`;
const yeniEposta = () => `d.${randomUUID().slice(0, 12)}@ornek.test`;
const GEREKCE = "Veli talebi üzerine düzeltildi";
const yil = Number(bugunTR().slice(0, 4));
const dogumYas = (yas: number) => `${yil - yas}-01-01`;
const gunKaydir = (tarih: string, gun: number) => new Date(Date.parse(`${tarih}T12:00:00Z`) + gun * 86_400_000).toISOString().slice(0, 10);

class Gonderici implements KodGonderici {
  readonly yalnizGelistirme = false;
  async gonder() { /* kullanılmıyor */ }
}

describe.skipIf(!SAHIP_URL)("öğrenci düzeltme: hedef değişimi, iletişim, doğum tarihi (gerçek PostgreSQL)", () => {
  let sql: Sql;
  let sahip: postgres.Sql;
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

  async function personel(rol: string) {
    const ozet = await parolaOzetle(PAROLA, { N: 2 ** 10, r: 8, p: 1 });
    const [k] = await sql<{ id: string }[]>`
      INSERT INTO kimlik.kullanici (eposta, telefon, parola_hash, ad, soyad, durum) VALUES (${yeniEposta()}, ${yeniTelefon()}, ${ozet}, 'Ayşe', 'Test', 'aktif') RETURNING id`;
    await sql`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES (${k!.id}, ${rol})`;
    return k!.id;
  }

  const cagir = (url: string, aktor: string | null, govde?: unknown, reauth = true) =>
    app.inject({
      method: "POST", url, payload: (govde ?? {}) as object,
      headers: { ...(aktor ? { "x-test-kullanici": aktor } : {}), ...(reauth ? {} : { "x-test-reauth": "0" }) },
    });
  const oku = (url: string, aktor: string) => app.inject({ method: "GET", url, headers: { "x-test-kullanici": aktor } });

  interface Veli { kullaniciId: string; veliId: string; tel: string }
  async function veli(tel = yeniTelefon()): Promise<Veli> {
    const [v] = await sahip<{ id: string }[]>`INSERT INTO kimlik.kullanici (eposta, telefon, ad, soyad, durum) VALUES (${yeniEposta()}, ${tel}, 'Veli', 'Test', 'aktif') RETURNING id`;
    await sahip`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES (${v!.id}, 'veli')`;
    const [vv] = await sahip<{ id: string }[]>`INSERT INTO kisi.veli (kullanici_id) VALUES (${v!.id}) RETURNING id`;
    return { kullaniciId: v!.id, veliId: vv!.id, tel };
  }
  interface Ogr { kullanici: string | null; profil: string; eposta: string | null }
  /** Hesaplı öğrenci (13-17 telefonsuz K-2 ya da kendi numaralı), tek işlemde: ertelenmiş B-49 kısıtı işlem sonunda bakar. */
  async function ogrenci(ek: { yas?: number; dogum?: string; tel?: string | null; birincil?: Veli; ikinci?: Veli; hesap?: boolean } = {}): Promise<Ogr> {
    const ozet = await parolaOzetle(PAROLA, { N: 2 ** 10, r: 8, p: 1 });
    const dogum = ek.dogum ?? dogumYas(ek.yas ?? 15);
    const hesap = ek.hesap ?? true;
    const eposta = hesap ? yeniEposta() : null;
    return sahip.begin(async (t) => {
      let kid: string | null = null;
      if (hesap) {
        const [o] = await t<{ id: string }[]>`
          INSERT INTO kimlik.kullanici (eposta, telefon, parola_hash, ad, soyad, durum) VALUES (${eposta}, ${ek.tel ?? null}, ${ozet}, 'Deniz', 'Test', 'aktif') RETURNING id`;
        await t`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES (${o!.id}, 'ogrenci')`;
        kid = o!.id;
      }
      const [p] = await t<{ id: string }[]>`
        INSERT INTO kisi.ogrenci_profili (kullanici_id, ad, soyad, dogum_tarihi, hesap_durumu) VALUES (${kid}, 'Deniz', ${randomUUID().slice(0, 8)}, ${dogum}::date, ${hesap ? "aktif" : "girissiz"}) RETURNING id`;
      if (ek.birincil) await t`INSERT INTO kisi.veli_ogrenci (veli_id, ogrenci_id, birincil) VALUES (${ek.birincil.veliId}, ${p!.id}, true)`;
      if (ek.ikinci) await t`INSERT INTO kisi.veli_ogrenci (veli_id, ogrenci_id, birincil, gerekce) VALUES (${ek.ikinci.veliId}, ${p!.id}, false, 'ikinci veli')`;
      return { kullanici: kid, profil: p!.id, eposta };
    });
  }
  /** Açık oturum + bekleyen kod: kapanmalarını sınamak için doğrudan DB'ye yazılır. */
  async function oturumVeKod(kullaniciId: string): Promise<void> {
    await sahip`INSERT INTO kimlik.oturum (kullanici_id, belirtec_ozet, istemci, bitis_at, kod_kanali) VALUES (${kullaniciId}, ${randomBytes(32).toString("hex")}, 'web', now() + interval '1 day', 'veli')`;
    await sahip`INSERT INTO kimlik.dogrulama_kodu (kullanici_id, amac, bilet_ozet, kod_ozet, bitis_at) VALUES (${kullaniciId}, 'giris', ${randomBytes(32).toString("hex")}, ${randomBytes(32).toString("hex")}, now() + interval '5 minutes')`;
  }
  async function acik(kullaniciId: string): Promise<{ oturum: number; kod: number }> {
    const [o] = await sahip<{ n: number }[]>`SELECT count(*)::int AS n FROM kimlik.oturum WHERE kullanici_id = ${kullaniciId} AND iptal_at IS NULL`;
    const [k] = await sahip<{ n: number }[]>`SELECT count(*)::int AS n FROM kimlik.dogrulama_kodu WHERE kullanici_id = ${kullaniciId} AND kullanildi_at IS NULL AND bitis_at > now()`;
    return { oturum: o!.n, kod: k!.n };
  }
  const denetimMetni = async (nesne: string) =>
    JSON.stringify(await sahip`SELECT eylem, sonra, gerekce FROM sistem.denetim_kaydi WHERE nesne_id = ${nesne}`);
  const veliler = async (profil: string) =>
    sahip<{ veli_id: string; birincil: boolean; bitis_at: Date | null }[]>`SELECT veli_id, birincil, bitis_at FROM kisi.veli_ogrenci WHERE ogrenci_id = ${profil} ORDER BY eklenme_at, id`;

  beforeAll(async () => {
    sql = havuzOlustur({ url: URL_!, enFazla: 15 });
    sahip = postgres(SAHIP_URL!, { max: 2, onnotice: () => {} });
    app = await buildApp({
      sql, depolar: pgDepolari(sql), oturum: { gonderici: new Gonderici(), sql, ayarlar: AYAR },
      kimlikCozucu: (i) => {
        const id = i.headers["x-test-kullanici"];
        return typeof id === "string" ? cozucu(id, i.headers["x-test-reauth"] !== "0") : null;
      },
    });
    for (const rol of ["super_yonetici", "yonetici", "planlama", "destek", "finans", "ogretmen"]) r[rol] = await personel(rol);
  });
  afterAll(async () => {
    await app?.close();
    await sql?.end({ timeout: 5 });
    await sahip?.end({ timeout: 5 });
  });

  describe("K-P6-1: kod hedefini değiştiren işlemler yalnız Süper/Yönetici", () => {
    it("bağ kapat, birincil yap, veli telefonu: Destek, Planlama, Finans, öğretmen 403 ve hiçbir şey değişmez", async () => {
      const v1 = await veli(); const v2 = await veli();
      const o = await ogrenci({ birincil: v1, ikinci: v2 });
      await oturumVeKod(o.kullanici!);
      const telefonOnce = (await sahip`SELECT telefon FROM kimlik.kullanici WHERE id = ${v1.kullaniciId}`)[0]!.telefon;
      for (const rol of ["destek", "planlama", "finans", "ogretmen"]) {
        expect((await cagir(`/ogrenciler/${o.profil}/veliler/${v2.veliId}/birincil`, r[rol]!, { gerekce: GEREKCE })).statusCode, rol).toBe(403);
        expect((await cagir(`/ogrenciler/${o.profil}/veliler/${v2.veliId}/kapat`, r[rol]!, { gerekce: GEREKCE })).statusCode, rol).toBe(403);
        expect((await cagir(`/veliler/${v1.veliId}/telefon`, r[rol]!, { telefon: yeniTelefon(), gerekce: GEREKCE })).statusCode, rol).toBe(403);
      }
      expect((await veliler(o.profil)).map((x) => [x.veli_id, x.birincil, x.bitis_at]).sort((x, y) => Number(y[1]) - Number(x[1]))).toEqual([[v1.veliId, true, null], [v2.veliId, false, null]]);
      expect((await sahip`SELECT telefon FROM kimlik.kullanici WHERE id = ${v1.kullaniciId}`)[0]!.telefon).toBe(telefonOnce);
      expect(await acik(o.kullanici!)).toEqual({ oturum: 1, kod: 1 });
    });

    it("yeniden doğrulama yoksa 403 YENIDEN_DOGRULAMA_GEREKLI, değişiklik yok", async () => {
      const v1 = await veli(); const v2 = await veli();
      const o = await ogrenci({ birincil: v1, ikinci: v2 });
      const c = await cagir(`/ogrenciler/${o.profil}/veliler/${v2.veliId}/birincil`, r.yonetici!, { gerekce: GEREKCE }, false);
      expect(c.statusCode).toBe(403);
      expect(c.json().kod ?? c.json().code ?? JSON.stringify(c.json())).toMatch(/YENIDEN_DOGRULAMA_GEREKLI/);
      expect((await veliler(o.profil)).find((x) => x.veli_id === v1.veliId)!.birincil).toBe(true);
    });

    it("birincil yap: eski ikinciye iner, yeni birincil olur; K-2 öğrencinin oturum ve kodları kapanır; denetimde gerekçe, numara yok", async () => {
      const v1 = await veli(); const v2 = await veli();
      const o = await ogrenci({ birincil: v1, ikinci: v2 });
      await oturumVeKod(o.kullanici!);
      for (const rol of ["yonetici", "super_yonetici"]) {
        const c = await cagir(`/ogrenciler/${o.profil}/veliler/${v2.veliId}/birincil`, r[rol]!, { gerekce: GEREKCE });
        expect(c.statusCode, c.body).toBe(200);
        // Geri döndür: ikinci tur Süper ile aynı işlemi tersinden dener.
        const geri = await cagir(`/ogrenciler/${o.profil}/veliler/${v1.veliId}/birincil`, r[rol]!, { gerekce: GEREKCE });
        expect(geri.statusCode, geri.body).toBe(200);
      }
      const c = await cagir(`/ogrenciler/${o.profil}/veliler/${v2.veliId}/birincil`, r.yonetici!, { gerekce: GEREKCE });
      expect(c.statusCode).toBe(200);
      const satirlar = await veliler(o.profil);
      expect(satirlar.find((x) => x.veli_id === v2.veliId)!.birincil).toBe(true);
      expect(satirlar.find((x) => x.veli_id === v1.veliId)!.birincil).toBe(false);
      expect(await acik(o.kullanici!)).toEqual({ oturum: 0, kod: 0 });
      const iz = await denetimMetni(o.profil);
      expect(iz).toContain("veli.birincil_degisti");
      expect(iz).toContain(GEREKCE);
      expect(iz).not.toContain(v1.tel.slice(-7));
      expect(JSON.stringify(c.json())).not.toContain(v2.tel.slice(-7));
    });

    it("zaten birincil olan veliyi birincil yapmak 400; gerekçesiz 400; başka öğrencinin velisi 404", async () => {
      const v1 = await veli(); const v2 = await veli();
      const o = await ogrenci({ birincil: v1, ikinci: v2 });
      expect((await cagir(`/ogrenciler/${o.profil}/veliler/${v1.veliId}/birincil`, r.yonetici!, { gerekce: GEREKCE })).statusCode).toBe(400);
      expect((await cagir(`/ogrenciler/${o.profil}/veliler/${v2.veliId}/birincil`, r.yonetici!, {})).statusCode).toBe(400);
      const baska = await veli();
      expect((await cagir(`/ogrenciler/${o.profil}/veliler/${baska.veliId}/birincil`, r.yonetici!, { gerekce: GEREKCE })).statusCode).toBe(404);
    });

    it("öğrencinin kendi numarası varsa hedef değişmez: birincil yapınca oturumları açık kalır", async () => {
      const v1 = await veli(); const v2 = await veli();
      const o = await ogrenci({ birincil: v1, ikinci: v2, tel: yeniTelefon() });
      await oturumVeKod(o.kullanici!);
      expect((await cagir(`/ogrenciler/${o.profil}/veliler/${v2.veliId}/birincil`, r.yonetici!, { gerekce: GEREKCE })).statusCode).toBe(200);
      expect(await acik(o.kullanici!)).toEqual({ oturum: 1, kod: 1 });
    });

    it("bağ kapat: 18 altında son veli kapatılamaz (400); ikinci veli kapanır; birincil kapanınca K-2 öğrencinin oturumları kapanır", async () => {
      const v1 = await veli(); const v2 = await veli();
      const o = await ogrenci({ birincil: v1, ikinci: v2 });
      await oturumVeKod(o.kullanici!);
      // ikinci veli: hedef değişmez, oturum açık
      expect((await cagir(`/ogrenciler/${o.profil}/veliler/${v2.veliId}/kapat`, r.yonetici!, { gerekce: GEREKCE })).statusCode).toBe(200);
      expect(await acik(o.kullanici!)).toEqual({ oturum: 1, kod: 1 });
      // son veli: reddedilir
      const son = await cagir(`/ogrenciler/${o.profil}/veliler/${v1.veliId}/kapat`, r.yonetici!, { gerekce: GEREKCE });
      expect(son.statusCode).toBe(400);
      expect((await veliler(o.profil)).filter((x) => x.bitis_at === null).length).toBe(1);
      // yeni birincil gelsin, sonra eskiyi kapat: hedef değişir
      const v3 = await veli();
      await sahip`INSERT INTO kisi.veli_ogrenci (veli_id, ogrenci_id, birincil, gerekce) VALUES (${v3.veliId}, ${o.profil}, false, 'ikinci veli')`;
      const kapat = await cagir(`/ogrenciler/${o.profil}/veliler/${v1.veliId}/kapat`, r.super_yonetici!, { gerekce: GEREKCE });
      expect(kapat.statusCode, kapat.body).toBe(200);
      expect(await acik(o.kullanici!)).toEqual({ oturum: 0, kod: 0 });
      expect(await denetimMetni(o.profil)).toContain("veli.bag_kapandi");
    });

    it("veli telefonu düzelt: velinin hedef olduğu tüm kardeşlerin oturum ve kodları kapanır; numara denetimde ve yanıtta yok", async () => {
      const v = await veli();
      const a = await ogrenci({ birincil: v });
      const b = await ogrenci({ birincil: v });
      const kendiNumarali = await ogrenci({ birincil: v, tel: yeniTelefon() });
      for (const x of [a, b, kendiNumarali]) await oturumVeKod(x.kullanici!);
      const yeni = yeniTelefon();
      const c = await cagir(`/veliler/${v.veliId}/telefon`, r.yonetici!, { telefon: yeni, gerekce: GEREKCE });
      expect(c.statusCode, c.body).toBe(200);
      expect(c.json().etkilenenOgrenci).toBe(2);
      expect((await sahip`SELECT telefon FROM kimlik.kullanici WHERE id = ${v.kullaniciId}`)[0]!.telefon).toBe(yeni);
      expect(await acik(a.kullanici!)).toEqual({ oturum: 0, kod: 0 });
      expect(await acik(b.kullanici!)).toEqual({ oturum: 0, kod: 0 });
      expect(await acik(kendiNumarali.kullanici!)).toEqual({ oturum: 1, kod: 1 });
      expect(c.body).not.toContain(yeni.slice(-7));
      expect(await denetimMetni(v.veliId)).not.toContain(yeni.slice(-7));
    });

    it("veli telefonu: aynı numara 400; başka hesapta kayıtlı numara 409 ve hiçbir şey kapanmaz", async () => {
      const v = await veli(); const baska = await veli();
      const o = await ogrenci({ birincil: v });
      await oturumVeKod(o.kullanici!);
      expect((await cagir(`/veliler/${v.veliId}/telefon`, r.yonetici!, { telefon: v.tel, gerekce: GEREKCE })).statusCode).toBe(400);
      const c = await cagir(`/veliler/${v.veliId}/telefon`, r.yonetici!, { telefon: baska.tel, gerekce: GEREKCE });
      expect(c.statusCode).toBe(409);
      expect(c.body).not.toContain(baska.tel.slice(-7));
      expect(await acik(o.kullanici!)).toEqual({ oturum: 1, kod: 1 });
    });
  });

  describe("G-27, B-43: iletişim düzeltme ve davet yenileme", () => {
    it("18+ e-posta düzeltme: Destek yapabilir; açık oturum ve kodlar kapanır; değerler denetimde yok; gerekçe zorunlu", async () => {
      const o = await ogrenci({ yas: 20, tel: yeniTelefon() });
      await oturumVeKod(o.kullanici!);
      const yeni = yeniEposta();
      expect((await cagir(`/ogrenciler/${o.profil}/iletisim`, r.destek!, { eposta: yeni })).statusCode).toBe(400);
      const c = await cagir(`/ogrenciler/${o.profil}/iletisim`, r.destek!, { eposta: yeni, gerekce: GEREKCE });
      expect(c.statusCode, c.body).toBe(200);
      expect(c.json().degisen).toEqual(["eposta"]);
      expect((await sahip`SELECT eposta FROM kimlik.kullanici WHERE id = ${o.kullanici!}`)[0]!.eposta).toBe(yeni);
      expect(await acik(o.kullanici!)).toEqual({ oturum: 0, kod: 0 });
      expect(await denetimMetni(o.profil)).not.toContain(yeni);
    });

    it("yetkisiz roller 403; yeniden doğrulama yoksa 403; hesapsız (13 altı) öğrenci 400", async () => {
      const o = await ogrenci({ yas: 20, tel: yeniTelefon() });
      for (const rol of ["planlama", "finans", "ogretmen"]) expect((await cagir(`/ogrenciler/${o.profil}/iletisim`, r[rol]!, { eposta: yeniEposta(), gerekce: GEREKCE })).statusCode, rol).toBe(403);
      expect((await cagir(`/ogrenciler/${o.profil}/iletisim`, r.destek!, { eposta: yeniEposta(), gerekce: GEREKCE }, false)).statusCode).toBe(403);
      const v = await veli();
      const kucuk = await ogrenci({ yas: 9, hesap: false, birincil: v });
      expect((await cagir(`/ogrenciler/${kucuk.profil}/iletisim`, r.destek!, { eposta: yeniEposta(), gerekce: GEREKCE })).statusCode).toBe(400);
    });

    it("13-17 öğrencinin numarasına dokunmak kod hedefini değiştirir: Destek 403, Yönetici yapar", async () => {
      const v = await veli();
      const o = await ogrenci({ birincil: v });
      await oturumVeKod(o.kullanici!);
      const yeni = yeniTelefon();
      expect((await cagir(`/ogrenciler/${o.profil}/iletisim`, r.destek!, { telefon: yeni, gerekce: GEREKCE })).statusCode).toBe(403);
      expect((await sahip`SELECT telefon FROM kimlik.kullanici WHERE id = ${o.kullanici!}`)[0]!.telefon).toBeNull();
      expect(await acik(o.kullanici!)).toEqual({ oturum: 1, kod: 1 });
      expect((await cagir(`/ogrenciler/${o.profil}/iletisim`, r.yonetici!, { telefon: yeni, gerekce: GEREKCE })).statusCode).toBe(200);
      expect(await acik(o.kullanici!)).toEqual({ oturum: 0, kod: 0 });
      // e-posta düzeltme Destek'te serbest (hedef değişmez)
      expect((await cagir(`/ogrenciler/${o.profil}/iletisim`, r.destek!, { eposta: yeniEposta(), gerekce: GEREKCE })).statusCode).toBe(200);
    });

    it("telefon boşaltılamaz: dolu numara silinemez (null şemada yok, 400); numara değiştirilebilir", async () => {
      const v = await veli();
      const k = await ogrenci({ birincil: v, tel: yeniTelefon() });
      const once = (await sahip`SELECT telefon FROM kimlik.kullanici WHERE id = ${k.kullanici!}`)[0]!.telefon;
      expect((await cagir(`/ogrenciler/${k.profil}/iletisim`, r.yonetici!, { telefon: null, gerekce: GEREKCE })).statusCode).toBe(400);
      expect((await sahip`SELECT telefon FROM kimlik.kullanici WHERE id = ${k.kullanici!}`)[0]!.telefon).toBe(once);
      const yeni = yeniTelefon();
      expect((await cagir(`/ogrenciler/${k.profil}/iletisim`, r.yonetici!, { telefon: yeni, gerekce: GEREKCE })).statusCode).toBe(200);
      expect((await sahip`SELECT telefon FROM kimlik.kullanici WHERE id = ${k.kullanici!}`)[0]!.telefon).toBe(yeni);
    });

    it("çakışan e-posta ve telefon 409, kısıt adı ve değer sızmaz; aynı değer 400", async () => {
      const a = await ogrenci({ yas: 20, tel: yeniTelefon() });
      const b = await ogrenci({ yas: 20, tel: yeniTelefon() });
      const [bk] = await sahip`SELECT eposta, telefon FROM kimlik.kullanici WHERE id = ${b.kullanici!}`;
      const ce = await cagir(`/ogrenciler/${a.profil}/iletisim`, r.destek!, { eposta: bk!.eposta, gerekce: GEREKCE });
      expect(ce.statusCode).toBe(409);
      expect(ce.body).not.toContain(String(bk!.eposta));
      expect(ce.body).not.toMatch(/kullanici_.*_uq/);
      const ct = await cagir(`/ogrenciler/${a.profil}/iletisim`, r.destek!, { telefon: bk!.telefon, gerekce: GEREKCE });
      expect(ct.statusCode).toBe(409);
      expect((await cagir(`/ogrenciler/${a.profil}/iletisim`, r.destek!, { eposta: a.eposta, gerekce: GEREKCE })).statusCode).toBe(400);
    });

    it("davet yenile: eski belirteç kapanır, yeni belirteç bir kez döner; yalnız davet bekleyen hesap", async () => {
      const ilk = await cagir("/ogrenciler", r.destek!, {
        adSoyad: `Deniz ${randomUUID().replace(/-/g, "").slice(0, 10).replace(/\d/g, (d) => "ghijklmnop"[Number(d)]!)}`, dogumTarihi: dogumYas(20),
        eposta: yeniEposta(), telefon: yeniTelefon(), kvkkOnay: true, kvkkTarihi: bugunTR(),
      });
      expect(ilk.statusCode, ilk.body).toBe(201);
      const id = ilk.json().ogrenci.id as string;
      const kid = (await sahip`SELECT kullanici_id FROM kisi.ogrenci_profili WHERE id = ${id}`)[0]!.kullanici_id as string;
      const c = await cagir(`/ogrenciler/${id}/davet`, r.destek!);
      expect(c.statusCode, c.body).toBe(201);
      expect(c.json().davetBelirteci).toMatch(/\S{20,}/);
      expect(c.json().davetBelirteci).not.toBe(ilk.json().davetBelirteci);
      const [n] = await sahip<{ n: number }[]>`SELECT count(*)::int AS n FROM kimlik.personel_davet WHERE kullanici_id = ${kid} AND kullanildi_at IS NULL AND bitis_at > now()`;
      expect(n!.n).toBe(1);
      expect(await denetimMetni(id)).not.toContain(c.json().davetBelirteci);
      // aktif hesaba davet yenilenmez
      await sahip`UPDATE kimlik.kullanici SET durum = 'aktif' WHERE id = ${kid}`;
      expect((await cagir(`/ogrenciler/${id}/davet`, r.destek!)).statusCode).toBe(400);
      for (const rol of ["planlama", "finans"]) expect((await cagir(`/ogrenciler/${id}/davet`, r[rol]!)).statusCode, rol).toBe(403);
    });
  });

  describe("L-12: doğum tarihi düzeltme", () => {
    it("yalnız Süper/Yönetici (ogrenci.tam); Destek, Planlama, Finans 403 ve tarih değişmez", async () => {
      const o = await ogrenci({ yas: 20, tel: yeniTelefon() });
      for (const rol of ["destek", "planlama", "finans", "ogretmen"]) {
        expect((await cagir(`/ogrenciler/${o.profil}/dogum-tarihi`, r[rol]!, { dogumTarihi: dogumYas(21), gerekce: GEREKCE })).statusCode, rol).toBe(403);
      }
      expect((await sahip`SELECT dogum_tarihi::text AS d FROM kisi.ogrenci_profili WHERE id = ${o.profil}`)[0]!.d).toBe(dogumYas(20));
      expect((await cagir(`/ogrenciler/${o.profil}/dogum-tarihi`, r.yonetici!, { dogumTarihi: dogumYas(21), gerekce: GEREKCE }, false)).statusCode).toBe(403);
    });

    it("sınıf değişmeyen düzeltme: oturumlar açık kalır; gerekçe zorunlu; aynı tarih 400; denetimde tarih yok", async () => {
      const v = await veli();
      const o = await ogrenci({ yas: 15, birincil: v });
      await oturumVeKod(o.kullanici!);
      expect((await cagir(`/ogrenciler/${o.profil}/dogum-tarihi`, r.yonetici!, { dogumTarihi: dogumYas(16) })).statusCode).toBe(400);
      expect((await cagir(`/ogrenciler/${o.profil}/dogum-tarihi`, r.yonetici!, { dogumTarihi: dogumYas(15), gerekce: GEREKCE })).statusCode).toBe(400);
      const c = await cagir(`/ogrenciler/${o.profil}/dogum-tarihi`, r.yonetici!, { dogumTarihi: dogumYas(16), gerekce: GEREKCE });
      expect(c.statusCode, c.body).toBe(200);
      expect(await acik(o.kullanici!)).toEqual({ oturum: 1, kod: 1 });
      expect(await denetimMetni(o.profil)).not.toContain(dogumYas(16));
    });

    it("sınıf değişirse oturum ve kodlar kapanır: 17 -> 18+ (kendi numarası var)", async () => {
      const v = await veli();
      const o = await ogrenci({ yas: 17, birincil: v, tel: yeniTelefon() });
      await oturumVeKod(o.kullanici!);
      const c = await cagir(`/ogrenciler/${o.profil}/dogum-tarihi`, r.super_yonetici!, { dogumTarihi: dogumYas(19), gerekce: GEREKCE });
      expect(c.statusCode, c.body).toBe(200);
      expect(await acik(o.kullanici!)).toEqual({ oturum: 0, kod: 0 });
      const iz = await denetimMetni(o.profil);
      expect(iz).toContain("yas_13_17");
      expect(iz).toContain("yas_18_ustu");
    });

    it("hesabı bozacak değişimler reddedilir: kendi numarası yokken 18+ (400), hesaplıyken 13 altı (400), velisizken 13-17 (400)", async () => {
      const v = await veli();
      const telefonsuz = await ogrenci({ yas: 17, birincil: v });
      expect((await cagir(`/ogrenciler/${telefonsuz.profil}/dogum-tarihi`, r.yonetici!, { dogumTarihi: dogumYas(19), gerekce: GEREKCE })).statusCode).toBe(400);
      expect((await cagir(`/ogrenciler/${telefonsuz.profil}/dogum-tarihi`, r.yonetici!, { dogumTarihi: dogumYas(10), gerekce: GEREKCE })).statusCode).toBe(400);
      const yetiskin = await ogrenci({ yas: 20, tel: yeniTelefon() });
      expect((await cagir(`/ogrenciler/${yetiskin.profil}/dogum-tarihi`, r.yonetici!, { dogumTarihi: dogumYas(15), gerekce: GEREKCE })).statusCode).toBe(400);
      for (const x of [telefonsuz, yetiskin]) {
        const [d] = await sahip`SELECT dogum_tarihi::text AS d FROM kisi.ogrenci_profili WHERE id = ${x.profil}`;
        expect(d!.d).toBe(x === telefonsuz ? dogumYas(17) : dogumYas(20));
      }
    });

    it("gelecek tarih, 1900 öncesi ve geçersiz takvim günü 400", async () => {
      const o = await ogrenci({ yas: 20, tel: yeniTelefon() });
      for (const t of [gunKaydir(bugunTR(), 1), "1899-12-31", "2001-02-30"]) {
        expect((await cagir(`/ogrenciler/${o.profil}/dogum-tarihi`, r.yonetici!, { dogumTarihi: t, gerekce: GEREKCE })).statusCode, t).toBe(400);
      }
    });
  });

  describe("öğrenci iş listesi kalemleri", () => {
    it("hesap açılabilir, 18'e giriyor, kod gönderilemiyor; yetki ogrenci.duzenle", async () => {
      const v = await veli();
      const girissiz = await ogrenci({ yas: 14, hesap: false, birincil: v });                         // 13'ü geçti, hesap yok
      const kucuk = await ogrenci({ yas: 8, hesap: false, birincil: v });                              // henüz 13 altı: kalem yok
      const yaklasan = await ogrenci({ dogum: gunKaydir(`${yil - 18}${bugunTR().slice(4)}`, 10), birincil: v });   // 10 gün sonra 18
      const uzak = await ogrenci({ dogum: gunKaydir(`${yil - 18}${bugunTR().slice(4)}`, 90), birincil: v });       // 90 gün sonra: kalem yok
      const hedefsiz = await ogrenci({ yas: 15, birincil: v });
      await sahip`UPDATE kisi.veli_ogrenci SET bitis_at = now() WHERE ogrenci_id = ${hedefsiz.profil}`;
      const saglam = await ogrenci({ yas: 15, birincil: v });                                         // hedefi var: kalem yok
      for (const rol of ["planlama", "finans", "ogretmen"]) expect((await oku("/ogrenciler/is-kalemleri", r[rol]!)).statusCode, rol).toBe(403);
      const c = await oku("/ogrenciler/is-kalemleri", r.destek!);
      expect(c.statusCode, c.body).toBe(200);
      const kalemler = c.json().kalemler as { tur: string; ogrenciId: string; kalanGun: number | null }[];
      const bul = (profil: string) => kalemler.filter((k) => k.ogrenciId === profil).map((k) => k.tur);
      expect(bul(girissiz.profil)).toEqual(["hesap_acilabilir"]);
      expect(bul(kucuk.profil)).toEqual([]);
      expect(bul(yaklasan.profil)).toEqual(["on_sekize_giriyor"]);
      expect(kalemler.find((k) => k.ogrenciId === yaklasan.profil)!.kalanGun).toBe(10);
      expect(bul(uzak.profil)).toEqual([]);
      expect(bul(hedefsiz.profil)).toEqual(["kod_gonderilemiyor"]);
      expect(bul(saglam.profil)).toEqual([]);
      // numara ve e-posta kalemde yok
      expect(c.body).not.toContain(v.tel.slice(-7));
    });
  });
  describe("veli arama hız sınırı ve denetim (QA İ-6)", () => {
    it("aktör başına 30 arama / 15 dk: 31. istek 429 Retry-After; başka aktör etkilenmez; arama denetime girer, numara girmez", async () => {
      const aktor = await personel("destek");
      const diger = await personel("destek");
      const v = await veli();
      const ara = (a: string, tel: string) => app.inject({ method: "POST", url: "/veliler/ara", payload: { telefon: tel }, headers: { "x-test-kullanici": a } });
      for (let i = 0; i < 30; i++) expect((await ara(aktor, i === 0 ? v.tel : yeniTelefon())).statusCode, `istek ${i + 1}`).toBe(200);
      const asan = await ara(aktor, v.tel);
      expect(asan.statusCode).toBe(429);
      expect(Number(asan.headers["retry-after"])).toBeGreaterThan(0);
      expect(asan.body).not.toContain(v.tel.slice(-7));
      expect((await ara(diger, v.tel)).statusCode).toBe(200);
      const iz = JSON.stringify(await sahip`SELECT eylem, sonra FROM sistem.denetim_kaydi WHERE aktor_id = ${aktor} AND eylem = 'veli.arandi'`);
      expect(iz).toContain("veli.arandi");
      expect(iz).toContain("\"bulundu\":true");
      expect(iz).not.toContain(v.tel.slice(-7));
    });
  });
  describe("personel rolü olan hesap: giriş kimliğine yalnız Süper yönetici dokunur (hesap ele geçirme)", () => {
    it("öğrenci hesabı aynı zamanda personelse: iletişim, davet ve doğum dışı hedef işlemleri Yönetici/Destek için 400, Süper için serbest; hiçbir şey değişmez", async () => {
      const v = await veli();
      const o = await ogrenci({ yas: 20, tel: yeniTelefon(), birincil: undefined });
      await sahip`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES (${o.kullanici!}, 'finans')`;
      const once = (await sahip`SELECT telefon, eposta FROM kimlik.kullanici WHERE id = ${o.kullanici!}`)[0]!;
      for (const rol of ["destek", "yonetici"]) {
        const c = await cagir(`/ogrenciler/${o.profil}/iletisim`, r[rol]!, { telefon: yeniTelefon(), gerekce: GEREKCE });
        expect(c.statusCode, rol).toBe(400);
        expect(c.json().parametreler.kural).toBe("PERSONEL_HEDEFI");
      }
      expect((await sahip`SELECT telefon, eposta FROM kimlik.kullanici WHERE id = ${o.kullanici!}`)[0]).toEqual(once);
      expect((await cagir(`/ogrenciler/${o.profil}/iletisim`, r.super_yonetici!, { eposta: yeniEposta(), gerekce: GEREKCE })).statusCode).toBe(200);
      void v;
    });

    it("veli hesabı aynı zamanda personelse: numara düzeltmeyi Yönetici yapamaz (400), numara ve oturumlar değişmez; Süper yapar", async () => {
      const v = await veli();
      await sahip`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES (${v.kullaniciId}, 'destek')`;
      const o = await ogrenci({ birincil: v });
      await oturumVeKod(o.kullanici!);
      const c = await cagir(`/veliler/${v.veliId}/telefon`, r.yonetici!, { telefon: yeniTelefon(), gerekce: GEREKCE });
      expect(c.statusCode).toBe(400);
      expect((await sahip`SELECT telefon FROM kimlik.kullanici WHERE id = ${v.kullaniciId}`)[0]!.telefon).toBe(v.tel);
      expect(await acik(o.kullanici!)).toEqual({ oturum: 1, kod: 1 });
      expect((await cagir(`/veliler/${v.veliId}/telefon`, r.super_yonetici!, { telefon: yeniTelefon(), gerekce: GEREKCE })).statusCode).toBe(200);
    });
  });
});
