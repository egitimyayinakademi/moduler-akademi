import { randomInt, randomUUID } from "node:crypto";
import { resolve } from "node:path";
import type { FastifyInstance } from "fastify";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { bugunTR, VELI_NUMARA_SINIRI } from "@akademi/shared";
import { havuzOlustur, type Sql } from "../src/cekirdek/db";
import type { YetkiKimligi } from "../src/cekirdek/yetki";
import { buildApp } from "../src/app";
import { type Depolar, pgDepolari } from "../src/depolar";
import type { KodGonderici } from "../src/moduller/kimlik/kod-gonderici";
import type { OturumAyarlari } from "../src/moduller/kimlik/oturum-servis";
import { parolaOzetle } from "../src/moduller/kimlik/parola";

// Kabul ölçütü: G-24, G-25, G-26, karar 04/19, 04/28, 04/30, QA İ-6. P6-2, kod öncesi yazıldı.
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
if (!SAHIP_URL) console.warn("[ogrenci-pg.test] DATABASE_TEST_URL/DATABASE_MIGRATE_URL yok: gerçek PostgreSQL testleri ATLANDI.");

const PAROLA = "Test-parola-1";
const COK = { limit: 1_000_000, pencereSn: 900 };
const AYAR: Partial<OturumAyarlari> = {
  sinirlar: { giris_hesap: COK, giris_hesap_ip: COK, giris_ip: COK, kod_ip: COK, yeniden_hesap: COK, davet_ip: COK, kod_telefon: COK, parola_ip: COK, parola_hesap: COK },
};
const YOK = "00000000-0000-4000-8000-000000000000";
const yeniTelefon = () => `+905${String(randomInt(1e9)).padStart(9, "0")}`;
const yeniEposta = () => `o.${randomUUID().slice(0, 12)}@ornek.test`;
/** Harf-only, tam entropili benzersiz soyad (sayı içeren ad doğrulamada reddedilebilir; ad + doğum tarihi yinelenmesin). */
const ad = (on: string) => `${on} ${randomUUID().replace(/-/g, "").slice(0, 10).replace(/\d/g, (d) => "ghijklmnop"[Number(d)]!)}`;
/** Doğum günü 1 Ocak: yıl farkı kadar yaşında (yıl içinde her gün için). */
const dogumYas = (yas: number) => `${Number(bugunTR().slice(0, 4)) - yas}-01-01`;
const TARIH = bugunTR();

class Gonderici implements KodGonderici {
  readonly yalnizGelistirme = false;
  async gonder() { /* kullanılmıyor */ }
}

describe.skipIf(!SAHIP_URL)("öğrenci ve veli kaydı (gerçek PostgreSQL, uygulama rolü)", () => {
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

  const uygulama = (depolar?: Depolar) => buildApp({
    sql, depolar: depolar ?? pgDepolari(sql),
    oturum: { gonderici: new Gonderici(), sql, ayarlar: AYAR },
    kimlikCozucu: (i) => {
      const id = i.headers["x-test-kullanici"];
      return typeof id === "string" ? cozucu(id, true) : null;
    },
  });

  async function kullanici(rol: string, telefon: string | null = yeniTelefon()) {
    const ozet = await parolaOzetle(PAROLA, { N: 2 ** 10, r: 8, p: 1 });
    const [k] = await sql<{ id: string }[]>`
      INSERT INTO kimlik.kullanici (eposta, telefon, parola_hash, ad, soyad, durum)
      VALUES (${yeniEposta()}, ${telefon}, ${ozet}, 'Ayşe', 'Test', 'aktif') RETURNING id`;
    await sql`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES (${k!.id}, ${rol})`;
    return { id: k!.id, telefon };
  }

  const cagir = (yontem: "GET" | "POST", url: string, aktor: string | null, govde?: unknown) =>
    app.inject({ method: yontem, url, headers: aktor ? { "x-test-kullanici": aktor } : {}, ...(govde === undefined ? {} : { payload: govde as object }) });
  const sayi = async (tablo: "kullanici" | "ogrenci", alan: string, deger: string): Promise<number> => {
    const rows = tablo === "kullanici"
      ? await sahip`SELECT count(*)::int AS n FROM kimlik.kullanici WHERE eposta = ${deger} OR telefon = ${deger}`
      : await sahip`SELECT count(*)::int AS n FROM kisi.ogrenci_profili WHERE ad || ' ' || soyad = ${deger}`;
    void alan;
    return rows[0]!.n as number;
  };

  const ogrGovde = (ek: Record<string, unknown> = {}) => ({
    adSoyad: ad("Deniz Kaya"), dogumTarihi: dogumYas(20), eposta: yeniEposta(), telefon: yeniTelefon(), kvkkOnay: true, kvkkTarihi: TARIH, ...ek,
  });
  const veliYeni = (ek: Record<string, unknown> = {}): { adSoyad: string; telefon: string; eposta?: string; iliski: string } => ({ adSoyad: ad("Ayşe Veli"), telefon: yeniTelefon(), iliski: "anne", ...ek });
  const kaydet = async (ek: Record<string, unknown> = {}, aktor = r.destek!) => {
    const c = await cagir("POST", "/ogrenciler", aktor, ogrGovde(ek));
    return c;
  };
  const kayitli = async (yas: number, ek: Record<string, unknown> = {}) => {
    const veliGerek = yas < 18;
    const govde = ogrGovde({
      dogumTarihi: dogumYas(yas),
      ...(yas < 13 ? { eposta: undefined, telefon: undefined } : {}),
      ...(yas >= 13 && yas < 18 ? { telefon: undefined } : {}),
      ...(veliGerek ? { veliler: [veliYeni()] } : {}),
      ...ek,
    });
    const c = await cagir("POST", "/ogrenciler", r.destek!, govde);
    expect(c.statusCode, c.body).toBe(201);
    return { ...(c.json() as { ogrenci: { id: string }; davetBelirteci: string | null }), govde };
  };

  beforeAll(async () => {
    sql = havuzOlustur({ url: URL_!, enFazla: 25 });
    sahip = postgres(SAHIP_URL!, { max: 2, onnotice: () => {} });
    app = await uygulama();
    for (const rol of ["super_yonetici", "yonetici", "planlama", "destek", "finans", "ogretmen", "ogrenci", "veli"]) r[rol] = (await kullanici(rol)).id;
  });
  afterAll(async () => {
    await app?.close();
    await sql?.end({ timeout: 5 });
    await sahip?.end({ timeout: 5 });
  });

  describe("izin matrisi (01/6)", () => {
    it("okuma: Süper, Yönetici, Planlama, Finans, Destek; öğretmen, öğrenci, veli, anonim 403/401", async () => {
      for (const rol of ["super_yonetici", "yonetici", "planlama", "finans", "destek"]) expect((await cagir("GET", "/ogrenciler", r[rol]!)).statusCode, rol).toBe(200);
      for (const rol of ["ogretmen", "ogrenci", "veli"]) expect((await cagir("GET", "/ogrenciler", r[rol]!)).statusCode, rol).toBe(403);
      expect((await cagir("GET", "/ogrenciler", null)).statusCode).toBe(401);
    });

    it("kayıt: Süper, Yönetici, Destek; Planlama ve Finans 403, kayıt yazılmaz", async () => {
      for (const rol of ["planlama", "finans", "ogretmen", "ogrenci", "veli"]) {
        const g = ogrGovde();
        expect((await cagir("POST", "/ogrenciler", r[rol]!, g)).statusCode, rol).toBe(403);
        expect(await sayi("kullanici", "eposta", g.eposta), rol).toBe(0);
      }
      for (const rol of ["super_yonetici", "yonetici", "destek"]) expect((await kaydet({}, r[rol]!)).statusCode, rol).toBe(201);
    });

    it("veli arama ve bağlama: veli.baglanti (Süper, Yönetici, Destek); Planlama ve Finans 403", async () => {
      for (const rol of ["planlama", "finans", "ogretmen"]) {
        expect((await cagir("POST", "/veliler/ara", r[rol]!, { telefon: yeniTelefon() })).statusCode, rol).toBe(403);
        expect((await cagir("POST", `/ogrenciler/${YOK}/veliler`, r[rol]!, { veli: veliYeni() })).statusCode, rol).toBe(403);
      }
      expect((await cagir("POST", "/veliler/ara", r.destek!, { telefon: yeniTelefon() })).statusCode).toBe(200);
    });

    it("Veliler listesi: veli.goruntule (Süper, Yönetici, Destek, Finans); Planlama ve öğretmen 403", async () => {
      for (const rol of ["super_yonetici", "yonetici", "destek", "finans"]) expect((await cagir("GET", "/veliler", r[rol]!)).statusCode, rol).toBe(200);
      for (const rol of ["planlama", "ogretmen", "ogrenci", "veli"]) expect((await cagir("GET", "/veliler", r[rol]!)).statusCode, rol).toBe(403);
    });
  });

  describe("yaş sınıfına göre kayıt (G-25, karar 19)", () => {
    it("18+: e-posta ve telefon zorunlu, veli yasak; hesap davet bekler, davet belirteci bir kez döner", async () => {
      const { ogrenci, davetBelirteci, govde } = await kayitli(20);
      expect(davetBelirteci).toMatch(/\S{20,}/);
      const [k] = await sahip`SELECT k.durum, k.telefon, (SELECT count(*)::int FROM kimlik.personel_davet d WHERE d.kullanici_id = k.id) AS davet
                               FROM kisi.ogrenci_profili o JOIN kimlik.kullanici k ON k.id = o.kullanici_id WHERE o.id = ${ogrenci.id}`;
      expect(k).toMatchObject({ durum: "davet_bekliyor", davet: 1 });
      expect(k!.telefon).toBe(govde.telefon);
      const eksik = await cagir("POST", "/ogrenciler", r.destek!, ogrGovde({ telefon: undefined }));
      expect(eksik.statusCode).toBe(400);
      expect(eksik.json().parametreler.kural).toBe("TELEFON_GEREKLI");
      const epostasiz = await cagir("POST", "/ogrenciler", r.destek!, ogrGovde({ eposta: undefined }));
      expect(epostasiz.json().parametreler.kural).toBe("EPOSTA_GEREKLI");
      const veli = await cagir("POST", "/ogrenciler", r.destek!, ogrGovde({ veliler: [veliYeni()] }));
      expect(veli.statusCode).toBe(400);
      expect(veli.json().parametreler.kural).toBe("VELI_BAGLANAMAZ");
    });

    it("13-17: e-posta ve veli zorunlu; telefon yoksa hesap telefonsuz açılır (K-2) ve veli hesabı davet üretmez", async () => {
      const { ogrenci, davetBelirteci } = await kayitli(15);
      expect(davetBelirteci).not.toBeNull();
      const [k] = await sahip`SELECT k.durum, k.telefon FROM kisi.ogrenci_profili o JOIN kimlik.kullanici k ON k.id = o.kullanici_id WHERE o.id = ${ogrenci.id}`;
      expect(k).toMatchObject({ durum: "davet_bekliyor", telefon: null });
      const [v] = await sahip`SELECT k.durum, (SELECT count(*)::int FROM kimlik.personel_davet d WHERE d.kullanici_id = k.id) AS davet
                              FROM kisi.veli_ogrenci vo JOIN kisi.veli ve ON ve.id = vo.veli_id JOIN kimlik.kullanici k ON k.id = ve.kullanici_id WHERE vo.ogrenci_id = ${ogrenci.id}`;
      expect(v).toMatchObject({ durum: "davet_bekliyor", davet: 0 });
      const velisiz = await cagir("POST", "/ogrenciler", r.destek!, ogrGovde({ dogumTarihi: dogumYas(15), telefon: undefined }));
      expect(velisiz.statusCode).toBe(400);
      expect(velisiz.json().parametreler.kural).toBe("VELI_GEREKLI");
      const epostasiz = await cagir("POST", "/ogrenciler", r.destek!, ogrGovde({ dogumTarihi: dogumYas(15), eposta: undefined, veliler: [veliYeni()] }));
      expect(epostasiz.json().parametreler.kural).toBe("EPOSTA_GEREKLI");
    });

    it("13-17 kendi numarasıyla: telefon hesapta yazılır", async () => {
      const t = yeniTelefon();
      const { ogrenci } = await kayitli(16, { telefon: t });
      const [k] = await sahip`SELECT k.telefon FROM kisi.ogrenci_profili o JOIN kimlik.kullanici k ON k.id = o.kullanici_id WHERE o.id = ${ogrenci.id}`;
      expect(k!.telefon).toBe(t);
    });

    it("13 altı: girişsiz profil, hesap yok, davet yok; e-posta ya da telefon verilirse 400", async () => {
      const { ogrenci, davetBelirteci } = await kayitli(10);
      expect(davetBelirteci).toBeNull();
      const [o] = await sahip`SELECT kullanici_id, hesap_durumu FROM kisi.ogrenci_profili WHERE id = ${ogrenci.id}`;
      expect(o).toMatchObject({ kullanici_id: null, hesap_durumu: "girissiz" });
      const e = await cagir("POST", "/ogrenciler", r.destek!, ogrGovde({ dogumTarihi: dogumYas(10), telefon: undefined, veliler: [veliYeni()] }));
      expect(e.statusCode).toBe(400);
      expect(e.json().parametreler.kural).toBe("GIRISSIZ_HESAP");
    });

    it("sınır günleri: bugün 13 ve 18 olan; yarın 13 ve 18 olacak (sunucu TR günü)", async () => {
      const bugun = new Date(`${TARIH}T00:00:00Z`);
      const gun = (yil: number, kay: number) => { const d = new Date(bugun); d.setUTCFullYear(d.getUTCFullYear() - yil); d.setUTCDate(d.getUTCDate() + kay); return d.toISOString().slice(0, 10); };
      const sinif = async (dogum: string) => {
        const c = await cagir("POST", "/ogrenciler", r.destek!, ogrGovde({ dogumTarihi: dogum, eposta: undefined, telefon: undefined, veliler: [] }));
        return c.json().parametreler?.kural as string | undefined;
      };
      expect(await sinif(gun(18, 0))).toBe("EPOSTA_GEREKLI");                // bugün 18: e-posta ister, veli yasağı yok
      const g18 = await cagir("POST", "/ogrenciler", r.destek!, ogrGovde({ dogumTarihi: gun(18, 0), telefon: undefined }));
      expect(g18.json().parametreler.kural).toBe("TELEFON_GEREKLI");
      const y18 = await cagir("POST", "/ogrenciler", r.destek!, ogrGovde({ dogumTarihi: gun(18, 1), telefon: undefined, veliler: [] }));
      expect(y18.json().parametreler.kural).toBe("VELI_GEREKLI");           // yarın 18: hâlâ 17
      expect(await sinif(gun(13, 0))).toBe("EPOSTA_GEREKLI");               // bugün 13: hesaplı (girişsiz olsaydı GIRISSIZ_HESAP)
      const y13 = await cagir("POST", "/ogrenciler", r.destek!, ogrGovde({ dogumTarihi: gun(13, 1), veliler: [veliYeni()] }));
      expect(y13.json().parametreler.kural).toBe("GIRISSIZ_HESAP");         // yarın 13: hâlâ 12
    });

    it("girdi: gelecek ve geçersiz tarih, KVKK onaysız, bilinmeyen alan, 3 veli, kötü kimlik 400", async () => {
      const yarin = new Date(`${TARIH}T00:00:00Z`); yarin.setUTCDate(yarin.getUTCDate() + 1);
      for (const ek of [
        { dogumTarihi: yarin.toISOString().slice(0, 10) }, { dogumTarihi: "2010-02-30" }, { dogumTarihi: "1899-12-31" }, { dogumTarihi: "20.01.2000" },
        { kvkkOnay: false }, { kvkkOnay: undefined }, { kvkkTarihi: yarin.toISOString().slice(0, 10) }, { not: "x" },
        { dogumTarihi: dogumYas(10), eposta: undefined, telefon: undefined, veliler: [veliYeni(), veliYeni(), veliYeni()] },
        { adSoyad: "Tek" },
      ]) {
        const c = await cagir("POST", "/ogrenciler", r.destek!, ogrGovde(ek));
        expect(c.statusCode, JSON.stringify(ek)).toBe(400);
      }
      expect((await cagir("GET", "/ogrenciler/kotu-kimlik", r.destek!)).statusCode).toBe(404);
    });

    it("aynı ad + doğum tarihi uyarı verir (409 YINELENEN_KAYIT), yinelenenOnay ile sürer; aynı e-posta ve telefon 409 alan", async () => {
      const g = ogrGovde();
      expect((await cagir("POST", "/ogrenciler", r.destek!, g)).statusCode).toBe(201);
      const ayni = await cagir("POST", "/ogrenciler", r.destek!, ogrGovde({ adSoyad: g.adSoyad.toUpperCase(), dogumTarihi: g.dogumTarihi }));
      expect(ayni.statusCode).toBe(409);
      expect(ayni.json().parametreler.kural).toBe("YINELENEN_KAYIT");
      expect((await cagir("POST", "/ogrenciler", r.destek!, ogrGovde({ adSoyad: g.adSoyad, dogumTarihi: g.dogumTarihi, yinelenenOnay: true }))).statusCode).toBe(201);
      const ep = await cagir("POST", "/ogrenciler", r.destek!, ogrGovde({ eposta: g.eposta }));
      expect(ep.statusCode).toBe(409);
      expect(ep.json().parametreler.alan).toBe("eposta");
      const tl = await cagir("POST", "/ogrenciler", r.destek!, ogrGovde({ telefon: g.telefon }));
      expect(tl.statusCode).toBe(409);
      expect(tl.json().parametreler.alan).toBe("telefon");
    });

    it("atomik: veli telefonu başkasına aitse (personel) hiçbir satır yazılmaz", async () => {
      const personel = await kullanici("destek");
      const g = ogrGovde({ dogumTarihi: dogumYas(10), eposta: undefined, telefon: undefined, veliler: [veliYeni({ telefon: personel.telefon })] });
      const c = await cagir("POST", "/ogrenciler", r.destek!, g);
      expect(c.statusCode, c.body).toBe(409);
      expect(c.json().parametreler.alan, c.body).toBe("telefon");
      expect(await sayi("ogrenci", "ad", g.adSoyad.replace(/ (\S+)$/, " $1"))).toBe(0);
    });

    it("denetim kişi verisi taşımaz; yanıt ve denetimde veli numarası yok", async () => {
      const veli = veliYeni();
      const { ogrenci, govde } = await kayitli(15, { veliler: [veli] });
      const rows = await sahip<{ eylem: string; sonra: unknown }[]>`SELECT eylem, sonra FROM sistem.denetim_kaydi WHERE nesne_id = ${ogrenci.id} ORDER BY id`;
      expect(rows.map((x) => x.eylem)).toEqual(["veli.baglandi", "ogrenci.olusturuldu"]);
      const metin = JSON.stringify(rows);
      for (const gizli of [govde.eposta, veli.telefon, veli.adSoyad, govde.adSoyad, govde.dogumTarihi]) if (gizli) expect(metin).not.toContain(gizli);
    });
  });

  describe("veli arama ve bağlama (G-26, QA İ-6)", () => {
    it("tam telefonla bulur: yalnız maskeli ad döner; numara, hesap türü, ek alan yok", async () => {
      const veli = veliYeni({ adSoyad: "Zeynep Arslan" });
      await kayitli(10, { veliler: [veli] });
      const c = await cagir("POST", "/veliler/ara", r.destek!, { telefon: veli.telefon.replace("+90", "0") });
      expect(c.statusCode).toBe(200);
      expect(c.json().sonuc).toEqual({ bulundu: true, veliId: expect.any(String), maskeliAd: "Z*** A." });
      expect(c.body).not.toContain(veli.telefon.slice(-7));
    });

    it("kısmi numara, bilinmeyen ve veli olmayan hesap aynı yanıt: bulunamadı", async () => {
      const personel = await kullanici("destek");
      const veli = veliYeni();
      await kayitli(10, { veliler: [veli] });
      for (const telefon of [yeniTelefon(), personel.telefon!, veli.telefon.slice(0, -1) + (veli.telefon.endsWith("9") ? "0" : "9")]) {
        const c = await cagir("POST", "/veliler/ara", r.destek!, { telefon });
        expect(c.json().sonuc, telefon).toEqual({ bulundu: false });
      }
      expect((await cagir("POST", "/veliler/ara", r.destek!, { telefon: "abc" })).statusCode).toBe(400);
      expect((await cagir("POST", "/veliler/ara", r.destek!, { telefon: veli.telefon, ek: 1 })).statusCode).toBe(400);
    });

    it("var olan veli teyitle bağlanır (iki kardeş, tek hesap); teyitsiz 400; bilinmeyen veli 404", async () => {
      const veli = veliYeni();
      const a = await kayitli(10, { veliler: [veli] });
      const bul = (await cagir("POST", "/veliler/ara", r.destek!, { telefon: veli.telefon })).json().sonuc.veliId as string;
      const g = (ek: Record<string, unknown>) => ogrGovde({ dogumTarihi: dogumYas(9), eposta: undefined, telefon: undefined, veliler: [ek] });
      expect((await cagir("POST", "/ogrenciler", r.destek!, g({ veliId: bul, iliski: "anne" }))).statusCode).toBe(400);
      expect((await cagir("POST", "/ogrenciler", r.destek!, g({ veliId: YOK, teyit: true }))).statusCode).toBe(404);
      const ok = await cagir("POST", "/ogrenciler", r.destek!, g({ veliId: bul, teyit: true, iliski: "anne" }));
      expect(ok.statusCode, ok.body).toBe(201);
      const [n] = await sahip`SELECT count(*)::int AS n FROM kisi.veli_ogrenci WHERE veli_id = ${bul} AND bitis_at IS NULL`;
      expect(n!.n).toBe(2);
      expect(a.ogrenci.id).toBeTruthy();
    });

    it("ikinci veli gerekçe ister; üçüncü 409; aynı veli iki kez 400; 18+ öğrenciye veli bağlanamaz; yabancı öğrenci 404", async () => {
      const { ogrenci } = await kayitli(12);
      const url = `/ogrenciler/${ogrenci.id}/veliler`;
      const g1 = await cagir("POST", url, r.destek!, { veli: veliYeni() });
      expect(g1.statusCode).toBe(400);
      expect(g1.json().parametreler.kural).toBe("IKINCI_VELI_GEREKCE");
      const veli2 = veliYeni({ gerekce: "Baba ayrı yaşıyor" });
      const ok = await cagir("POST", url, r.destek!, { veli: veli2 });
      expect(ok.statusCode, ok.body).toBe(201);
      expect(ok.json().veliler).toHaveLength(2);
      expect(ok.json().veliler[0].birincil).toBe(true);
      const bul = (await cagir("POST", "/veliler/ara", r.destek!, { telefon: veli2.telefon })).json().sonuc.veliId as string;
      const ayni = await cagir("POST", url, r.destek!, { veli: { veliId: bul, teyit: true, gerekce: "tekrar" } });
      expect([400, 409]).toContain(ayni.statusCode);
      const ucuncu = await cagir("POST", url, r.destek!, { veli: veliYeni({ gerekce: "Üçüncü" }) });
      expect(ucuncu.statusCode).toBe(409);
      expect(ucuncu.json().parametreler.kural).toBe("EN_FAZLA_IKI_VELI");
      const yetiskin = await kayitli(20);
      const y = await cagir("POST", `/ogrenciler/${yetiskin.ogrenci.id}/veliler`, r.destek!, { veli: veliYeni({ gerekce: "Yetişkin" }) });
      expect(y.statusCode).toBe(400);
      expect(y.json().parametreler.kural).toBe("VELI_BAGLANAMAZ");
      expect((await cagir("POST", `/ogrenciler/${YOK}/veliler`, r.destek!, { veli: veliYeni() })).statusCode).toBe(404);
    });

    it("yarış: aynı öğrenciye 8 paralel veli ekleme: tam 2 aktif bağ, 500 yok", async () => {
      const o = (await kayitli(11)).ogrenci.id;
      await sahip`UPDATE kisi.veli_ogrenci SET bitis_at = now() WHERE ogrenci_id = ${o}`;
      const sonuc = await Promise.all(Array.from({ length: 8 }, () => cagir("POST", `/ogrenciler/${o}/veliler`, r.destek!, { veli: veliYeni({ gerekce: "Paralel" }) })));
      const kodlar = sonuc.map((x) => x.statusCode);
      expect(kodlar.filter((k) => k === 201).length).toBe(2);
      expect(kodlar.filter((k) => k >= 500)).toEqual([]);
      const [n] = await sahip`SELECT count(*)::int AS n, count(*) FILTER (WHERE birincil)::int AS b FROM kisi.veli_ogrenci WHERE ogrenci_id = ${o} AND bitis_at IS NULL`;
      expect(n).toMatchObject({ n: 2, b: 1 });
    });
  });

  describe("okuma ve alan filtresi (G-24, karar 28, 30)", () => {
    it("liste: telefon, e-posta, doğum tarihi yok; arama ad ile; joker karakter kalıp olmaz", async () => {
      const { ogrenci, govde } = await kayitli(20);
      const soyad = govde.adSoyad.split(" ").slice(-1)[0]!;
      const c = await cagir("GET", `/ogrenciler?ara=${encodeURIComponent(soyad)}`, r.planlama!);
      expect(c.statusCode).toBe(200);
      const satir = (c.json().ogrenciler as { id: string }[]).find((x) => x.id === ogrenci.id) as Record<string, unknown>;
      expect(Object.keys(satir).sort()).toEqual(["adSoyad", "bekleyenOdeme", "bitenHak", "hakBitisAt", "hesapDurumu", "id", "kalanHak", "yaklasanDers", "yasSinifi"]);
      expect(satir.yasSinifi).toBe("yas_18_ustu");
      const joker = await cagir("GET", `/ogrenciler?ara=${encodeURIComponent("%")}`, r.planlama!);
      expect(joker.json().ogrenciler).toHaveLength(0);
      expect((await cagir("GET", "/ogrenciler?limit=1000", r.planlama!)).statusCode).toBe(400);
    });

    it("ayrıntı: Planlama ve Finans iletişim görmez; Destek e-posta ve telefon görür, doğum tarihi yok; Yönetici doğum tarihini de görür; okuma denetime yazılır, değer yazılmaz", async () => {
      const { ogrenci, govde } = await kayitli(20);
      const al = async (rol: string) => (await cagir("GET", `/ogrenciler/${ogrenci.id}`, r[rol]!)).json().ogrenci as Record<string, unknown>;
      for (const rol of ["planlama", "finans"]) {
        const o = await al(rol);
        expect(o, rol).toMatchObject({ eposta: null, telefon: null, dogumTarihi: null });
      }
      expect(await al("destek")).toMatchObject({ eposta: govde.eposta, telefon: govde.telefon, dogumTarihi: null });
      expect(await al("yonetici")).toMatchObject({ eposta: govde.eposta, telefon: govde.telefon, dogumTarihi: govde.dogumTarihi, kvkkOnayTarihi: TARIH });
      const okumalar = await sahip<{ sonra: unknown }[]>`SELECT sonra FROM sistem.denetim_kaydi WHERE nesne_id = ${ogrenci.id} AND eylem = 'ogrenci.ayrinti_goruntulendi'`;
      expect(okumalar.length).toBe(2);
      expect(JSON.stringify(okumalar)).not.toContain(govde.telefon);
      expect((await cagir("GET", `/ogrenciler/${YOK}`, r.destek!)).statusCode).toBe(404);
    });

    it("ayrıntıda veli numarası ve e-postası hiçbir rolde yok; veli ad + ilişki + birincil görünür", async () => {
      const veli = veliYeni({ adSoyad: "Melek Yılmaz", eposta: yeniEposta() });
      const { ogrenci } = await kayitli(12, { veliler: [veli] });
      for (const rol of ["super_yonetici", "yonetici", "destek", "finans", "planlama"]) {
        const c = await cagir("GET", `/ogrenciler/${ogrenci.id}`, r[rol]!);
        expect(c.body, rol).not.toContain(veli.telefon.slice(-8));
        expect(c.body, rol).not.toContain(veli.eposta);
        expect(c.json().ogrenci.veliler, rol).toEqual([{ veliId: expect.any(String), adSoyad: "Melek Yılmaz", iliski: "anne", birincil: true, davetBekliyor: true, epostaVar: true }]);
      }
    });

    it("Veliler listesi: her rolde maskeli ve doğum tarihsiz; numara yalnız ayrı istekle, Finans açamaz, her açış denetlenir", async () => {
      const nesrin = ad("Nesrin Çelik");
      const veli = veliYeni({ adSoyad: nesrin, eposta: yeniEposta() });
      const { govde } = await kayitli(10, { veliler: [veli] });
      const al = async (rol: string, ara: string) => (await cagir("GET", `/veliler?ara=${encodeURIComponent(ara)}`, r[rol]!)).json().veliler as Record<string, unknown>[];
      for (const [rol, acilir] of [["super_yonetici", true], ["yonetici", true], ["destek", true], ["finans", false]] as const) {
        const k = (await al(rol, nesrin))[0]!;
        expect(k.numaraAcilabilir, rol).toBe(acilir);
        expect(String(k.telefon), rol).toContain("*");
        const metin = JSON.stringify(k);
        for (const sizinti of [veli.telefon, veli.eposta, govde.dogumTarihi, "dogumTarihi"]) expect(metin, rol).not.toContain(sizinti);
      }
      expect(await al("finans", veli.telefon)).toHaveLength(0);

      const veliId = String((await al("destek", nesrin))[0]!.id);
      const yol = `/veliler/${veliId}/iletisim`;
      for (const rol of ["destek", "yonetici", "super_yonetici"]) {
        const c = await cagir("GET", yol, r[rol]!);
        expect(c.statusCode, rol).toBe(200);
        expect(c.json().iletisim, rol).toEqual({ telefon: veli.telefon, eposta: veli.eposta });
      }
      for (const rol of ["finans", "planlama"]) expect((await cagir("GET", yol, r[rol]!)).statusCode, rol).toBe(403);
      const acilislar = await sahip<{ sonra: unknown }[]>`SELECT sonra FROM sistem.denetim_kaydi WHERE nesne_id = ${veliId} AND eylem = 'veli.numara_goruntulendi'`;
      expect(acilislar).toHaveLength(3);
      for (const a of acilislar) for (const sizinti of [veli.telefon, veli.eposta]) expect(JSON.stringify(a.sonra)).not.toContain(sizinti);
      expect((await cagir("GET", "/veliler/00000000-0000-4000-8000-000000000000/iletisim", r.destek!)).statusCode).toBe(404);
    });

    it("numara açma: bağı kapanmış ya da tüm çocukları 18 yaşını geçmiş velinin numarası açılmaz (olmayan veliyle aynı 404); 18 yaş altı çocuklu veli açılır", async () => {
      const veliAd = ad("Kapsam Veli");
      const veli = veliYeni({ adSoyad: veliAd, eposta: yeniEposta() });
      await kayitli(10, { veliler: [veli] });
      const veliId = String((await cagir("GET", `/veliler?ara=${encodeURIComponent(veliAd)}`, r.destek!)).json().veliler[0].id);
      const yol = `/veliler/${veliId}/iletisim`;
      expect((await cagir("GET", yol, r.destek!)).statusCode).toBe(200);
      const listeAc = async () => (await cagir("GET", `/veliler?ara=${encodeURIComponent(veliAd)}`, r.destek!)).json().veliler[0].numaraAcilabilir as boolean;
      expect(await listeAc()).toBe(true);

      // Tüm çocukları 18 yaşını geçti: liste bayrağı kapanır, uç olmayan veliyle aynı 404.
      const ogrenciler = await sahip<{ id: string; dogum: string }[]>`SELECT o.id, o.dogum_tarihi::text AS dogum FROM kisi.veli_ogrenci vo JOIN kisi.ogrenci_profili o ON o.id = vo.ogrenci_id WHERE vo.veli_id = ${veliId}`;
      try {
        for (const o of ogrenciler) await sahip`UPDATE kisi.ogrenci_profili SET dogum_tarihi = DATE '2000-01-01' WHERE id = ${o.id}`;
        expect(await listeAc()).toBe(false);
        const yetim = await cagir("GET", yol, r.destek!);
        const yok = await cagir("GET", "/veliler/00000000-0000-4000-8000-000000000000/iletisim", r.destek!);
        expect(yetim.statusCode).toBe(404);
        expect(yetim.body).toBe(yok.body);
      } finally {
        for (const o of ogrenciler) await sahip`UPDATE kisi.ogrenci_profili SET dogum_tarihi = ${o.dogum}::date WHERE id = ${o.id}`;
      }
      expect((await cagir("GET", yol, r.destek!)).statusCode).toBe(200);
    });

    it("numara açma hız sınırı: aktör başına pencerede 60 açış, 61. COK_FAZLA_DENEME 429 + Retry-After; sınır başka aktörü etkilemez", async () => {
      const veliAd = ad("Sinir Veli");
      await kayitli(10, { veliler: [veliYeni({ adSoyad: veliAd, eposta: yeniEposta() })] });
      const veliId = String((await cagir("GET", `/veliler?ara=${encodeURIComponent(veliAd)}`, r.destek!)).json().veliler[0].id);
      const yol = `/veliler/${veliId}/iletisim`;
      await sahip`DELETE FROM kimlik.giris_siniri WHERE kapsam = 'veli_numara'`;
      try {
        for (let i = 0; i < VELI_NUMARA_SINIRI.limit; i++) expect((await cagir("GET", yol, r.destek!)).statusCode, `açış ${i + 1}`).toBe(200);
        const asan = await cagir("GET", yol, r.destek!);
        expect(asan.statusCode).toBe(429);
        expect(asan.json().kod).toBe("COK_FAZLA_DENEME");
        expect(Number(asan.headers["retry-after"])).toBeGreaterThan(0);
        expect(asan.body).not.toMatch(/[+]90|@/);
        expect((await cagir("GET", yol, r.yonetici!)).statusCode).toBe(200);
      } finally {
        await sahip`DELETE FROM kimlik.giris_siniri WHERE kapsam = 'veli_numara'`;
      }
    });
  });
});
