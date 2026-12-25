import { randomInt, randomUUID } from "node:crypto";
import { resolve } from "node:path";
import type { FastifyInstance } from "fastify";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { aktorIslemiKur } from "../src/cekirdek/db/aktor";
import { havuzOlustur, type Sql } from "../src/cekirdek/db";
import type { YetkiKimligi } from "../src/cekirdek/yetki";
import { buildApp } from "../src/app";
import { type Depolar, pgDepolari } from "../src/depolar";
import type { KodGonderici } from "../src/moduller/kimlik/kod-gonderici";
import type { OturumAyarlari } from "../src/moduller/kimlik/oturum-servis";
import { parolaOzetle } from "../src/moduller/kimlik/parola";
import { TEST_AKTOR_AYARI, testAktoruHazirla } from "./test-aktor";

// Kabul ölçütü: G-21, G-22, G-11 önizleme + etkilenenler, G-07 randevulu değişiklik + plan itirazı (karar 15). Gerçek PostgreSQL (akademi_test, uygulama rolü).
// Her test kendi branş/kurs/öğretmen/öğrenci verisini kurar; paylaşılan veritabanındaki birikmiş derslere bağımlı değildir (içerik doğrulaması kendi ders kimliğiyle).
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
if (!SAHIP_URL) console.warn("[duzeltme-is-listesi-pg.test] DATABASE_TEST_URL/DATABASE_MIGRATE_URL yok: gerçek PostgreSQL testleri ATLANDI.");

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
const SAAT = 3_600_000;
const sonra = (saat: number) => new Date(Date.now() + saat * SAAT).toISOString();

class Gonderici implements KodGonderici {
  readonly yalnizGelistirme = false;
  async gonder() { /* kod kullanılmıyor */ }
}

type Ogr = { kid: string | null; id: string; ad: string };
type Rv = { id: string; paket: string; og: Ogr };

describe.skipIf(!SAHIP_URL)("P9b: yoklama düzeltme, iş listesi, iptal önizleme, plan değişikliği + plan itirazı (gerçek PostgreSQL, uygulama rolü)", () => {
  let sql: Sql;
  let sahip: postgres.Sql;
  let d: Depolar;
  let app: FastifyInstance;
  let ozet = "";
  let tanimG = "";
  const r: Record<string, string> = {};
  const gecici = { rol: "", kid: "" };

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
  const istek = (yontem: "GET" | "POST" | "PUT", url: string, aktor: string | null | undefined, govde?: unknown, anahtar?: string | null) =>
    app.inject({
      method: yontem, url,
      headers: { ...bas(aktor), ...(yontem === "POST" && anahtar !== null ? { "idempotency-key": anahtar ?? randomUUID() } : {}) },
      ...(govde === undefined ? {} : { payload: govde as object }),
    });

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
    return c.json().oturum as { id: string; baslangicAt: string; bitisAt: string; surum: number };
  };
  const surum = async (id: string) => ((await istek("GET", `/ders-oturumlari/${id}`, r.planlama)).json().oturum as { surum: number }).surum;
  const zamanla = (oturumId: string, dkOnce: number) => sahip`
    UPDATE ders.ders_oturumu SET baslangic_at = now() - make_interval(mins => ${dkOnce}),
      bitis_at = now() - make_interval(mins => ${dkOnce}) + make_interval(mins => sure_dk),
      rezervasyon_kapanis_at = now() - make_interval(mins => ${dkOnce}) WHERE id = ${oturumId}`;

  async function ogrenci(ek: { dogum?: string; hesap?: boolean } = {}): Promise<Ogr> {
    const kid = ek.hesap === false ? null : await kullanici("ogrenci");
    const ad = "Öğr" + randomUUID().slice(0, 6);
    const [p] = await sahip<{ id: string }[]>`
      INSERT INTO kisi.ogrenci_profili (kullanici_id, ad, soyad, dogum_tarihi, hesap_durumu)
      VALUES (${kid}, ${ad}, 'Deneme', ${ek.dogum ?? "2005-01-01"}::date, ${kid ? "aktif" : "girissiz"}) RETURNING id`;
    return { kid, id: p!.id, ad };
  }
  async function paket(ogrenciId: string, hak = 4) {
    const [p] = await sahip<{ id: string }[]>`
      INSERT INTO paket.ogrenci_paketi (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, net_tutar_kurus, baslangic_at, bitis_at)
      VALUES (${ogrenciId}, ${tanimG}, ${hak}, ${hak * 10000}, now() - interval '1 day', now() + interval '30 days') RETURNING id`;
    await sahip`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, odeme_id) VALUES (${p!.id}, 'verildi', ${hak}, ${randomUUID()})`;
    return p!.id;
  }
  async function randevu(oturumId: string, og: Ogr, paketId?: string): Promise<Rv> {
    const p = paketId ?? (await paket(og.id));
    const c = og.kid
      ? await istek("POST", "/randevularim", og.kid, { oturumId })
      : await istek("POST", "/randevular", r.planlama!, { oturumId, ogrenciId: og.id });
    expect(c.statusCode, c.body).toBe(201);
    return { id: c.json().randevu.id as string, paket: p, og };
  }
  async function kurulu(n: number, dkOnce: number) {
    const h = await hazirla();
    const o = await ders(h);
    const rv: Rv[] = [];
    for (let i = 0; i < n; i++) rv.push(await randevu(o.id, await ogrenci()));
    await zamanla(o.id, dkOnce);
    return { h, o, rv };
  }
  const tamamla = (aktor: string, oturumId: string, yoklama: { randevuId: string; durum: string }[]) =>
    istek("POST", `/ogretmen/dersler/${oturumId}/tamamla`, aktor, { yoklama });
  const duzelt = (aktor: string | null, oturumId: string, yoklama: { randevuId: string; durum: string }[], gerekce: string | null = GEREKCE, anahtar?: string | null) =>
    istek("POST", `/ders-oturumlari/${oturumId}/yoklama-duzelt`, aktor, { ...(gerekce === null ? {} : { gerekce }), yoklama }, anahtar);
  const hepsi = (rv: { id: string }[], durum = "katildi") => rv.map((x) => ({ randevuId: x.id, durum }));

  const oturumSatiri = async (id: string) => (await sahip<{ durum: string; iptal_kaynak: string | null; plan_degisti_at: Date | null; baslangic_at: Date }[]>`
    SELECT durum, iptal_kaynak, plan_degisti_at, baslangic_at FROM ders.ders_oturumu WHERE id = ${id}`)[0]!;
  const randevuSatiri = async (id: string) => (await sahip<{ durum: string; iptal_sonu_at: Date }[]>`SELECT durum, iptal_sonu_at FROM ders.randevu WHERE id = ${id}`)[0]!;
  const yoklamalar = (randevuId: string) => sahip<{ surum: number; durum: string; duzeltme: boolean; gerekce: string | null }[]>`
    SELECT surum, durum, duzeltme, gerekce FROM ders.yoklama WHERE randevu_id = ${randevuId} ORDER BY surum`;
  /** Dersin tüm hak defteri satırları (tür bazında) ve paket bakiyeleri: düzeltmede ikisi de değişmez. */
  const defter = async (oturumId: string) => (await sahip<{ satir: number; toplam: number; tur: string[] }[]>`
    SELECT count(*)::int AS satir, COALESCE(sum(h.adet), 0)::int AS toplam, COALESCE(array_agg(h.tur ORDER BY h.tur), '{}') AS tur
    FROM paket.hak_defteri h JOIN ders.randevu rr ON rr.id = h.randevu_id WHERE rr.oturum_id = ${oturumId}`)[0]!;
  const paketDefteri = async (ogrenciIdler: string[]) => (await sahip<{ satir: number; toplam: number }[]>`
    SELECT count(*)::int AS satir, COALESCE(sum(h.adet), 0)::int AS toplam FROM paket.hak_defteri h JOIN paket.ogrenci_paketi p ON p.id = h.ogrenci_paketi_id
    WHERE p.ogrenci_id = ANY(${ogrenciIdler}::uuid[])`)[0]!;
  const telafiSayilari = async (oturumId: string) => (await sahip<{ paket: number; defter: number; olay: number }[]>`
    SELECT (SELECT count(*)::int FROM paket.ogrenci_paketi p JOIN ders.randevu rr ON rr.id = p.kaynak_randevu_id WHERE rr.oturum_id = ${oturumId}) AS paket,
           (SELECT count(*)::int FROM paket.hak_defteri h JOIN ders.randevu rr ON rr.id = h.randevu_id WHERE rr.oturum_id = ${oturumId} AND h.tur = 'telafi') AS defter,
           (SELECT count(*)::int FROM ders.iptal_olayi i WHERE i.oturum_id = ${oturumId}) AS olay`)[0]!;
  const denetimSayisi = async (eylem: string, id: string) => (await sahip<{ n: number }[]>`
    SELECT count(*)::int AS n FROM sistem.denetim_kaydi WHERE nesne_id = ${id} AND eylem = ${eylem}`)[0]!.n;
  /** Derin dosya yolu: kendi derslerimizi sınırsız limitle doğrular (paylaşılan veritabanında birikmiş kalemler 100 sınırını aşabilir). */
  const kalemler = (turler: ("yoklama_eksik" | "min_alti" | "yapamadi" | "plan_degisti")[]) =>
    aktorIslemiKur(sql)({ aktorId: r.planlama! }, (tx) => d.isListesi.kalemler({ turler, girmeSaat: 24, minKontrolSaat: 24, geriGun: 14, yoklamaGeriGun: 30, limit: 1_000_000 }, tx));

  beforeAll(async () => {
    sql = havuzOlustur({ url: URL_!, enFazla: 25, baglantiAyarlari: TEST_AKTOR_AYARI });
    sahip = postgres(SAHIP_URL!, { max: 4, onnotice: () => {} });
    await testAktoruHazirla(sahip as unknown as import("postgres").Sql);
    d = pgDepolari(sql);
    ozet = await parolaOzetle(PAROLA, { N: 2 ** 10, r: 8, p: 1 });
    const [t] = await sahip<{ id: string }[]>`
      INSERT INTO paket.paket_tanimi (kod, ad, tur, ders_sayisi, gecerlilik_gun, fiyat_kurus) VALUES (${`DT-${randomUUID().slice(0, 8)}`}, 'Düzeltme test grup', 'grup', 10, 90, 100000) RETURNING id`;
    tanimG = t!.id;
    app = await buildApp({
      sql, depolar: d, oturum: { gonderici: new Gonderici(), sql, ayarlar: AYAR },
      kimlikCozucu: (i) => {
        const id = i.headers["x-test-kullanici"];
        return typeof id === "string" ? cozucu(id, true) : null;
      },
    });
    for (const rol of ["super_yonetici", "yonetici", "planlama", "destek", "finans", "ogretmen"]) r[rol] = await kullanici(rol);
    // Yalnız takvim.goruntule olan geçici personel rolü ("yetkisiz kalem görünmez" ve "randevu verisi yok" için); afterAll siler.
    gecici.rol = `test_takvim_${randomUUID().slice(0, 8)}`;
    await sahip`INSERT INTO kimlik.rol (kod, ad, hesap_turu, personel) VALUES (${gecici.rol}, 'Test takvim okuyucu', 'yonetici', true)`;
    await sahip`INSERT INTO kimlik.rol_izin (rol_kod, izin_kod) VALUES (${gecici.rol}, 'takvim.goruntule')`;
    gecici.kid = await kullanici(gecici.rol);
  }, 60_000);
  afterAll(async () => {
    if (gecici.rol) {
      await sahip`DELETE FROM kimlik.kullanici_rol WHERE rol_kod = ${gecici.rol}`.catch(() => undefined);
      await sahip`DELETE FROM kimlik.rol_izin WHERE rol_kod = ${gecici.rol}`.catch(() => undefined);
      await sahip`DELETE FROM kimlik.rol WHERE kod = ${gecici.rol}`.catch(() => undefined);
    }
    await app?.close();
    await sql?.end({ timeout: 5 });
    await sahip?.end({ timeout: 5 });
  });

  describe("G-21: yoklama düzeltme", () => {
    it("tamamlanmış yoklama: Katıldı <-> Katılmadı <-> Geç yeni sürüm yazar, hak defterine HİÇBİR satır yazmaz (satır sayısı, toplam ve türler aynı); aynı durum değişiklik sayılmaz", async () => {
      const { h, o, rv } = await kurulu(2, 30);
      expect((await tamamla(h.ogretmen.kid, o.id, hepsi(rv))).statusCode).toBe(200);
      const once = await defter(o.id);
      const paketOnce = await paketDefteri(rv.map((x) => x.og.id));
      expect(once.satir).toBe(2); // yalnız `kullanildi` -1 (randevu anında)

      const a = await duzelt(r.planlama!, o.id, [{ randevuId: rv[0]!.id, durum: "katilmadi" }]);
      expect(a.statusCode, a.body).toBe(200);
      expect(a.json().degisenSayisi).toBe(1);
      expect(a.json().ders.durum).toBe("tamamlandi");
      expect((await randevuSatiri(rv[0]!.id)).durum).toBe("katilmadi");
      expect((await randevuSatiri(rv[1]!.id)).durum).toBe("tamamlandi");
      const z = await yoklamalar(rv[0]!.id);
      expect(z.map((x) => [x.surum, x.durum, x.duzeltme])).toEqual([[1, "katildi", false], [2, "katilmadi", true]]);
      expect(z[1]!.gerekce).toBe(GEREKCE);

      const b = await duzelt(r.yonetici!, o.id, [{ randevuId: rv[0]!.id, durum: "gec_katildi" }, { randevuId: rv[1]!.id, durum: "katilmadi" }], "İkinci düzeltme");
      expect(b.statusCode, b.body).toBe(200);
      expect(b.json().degisenSayisi).toBe(2);
      expect((await randevuSatiri(rv[0]!.id)).durum).toBe("tamamlandi");
      expect((await randevuSatiri(rv[1]!.id)).durum).toBe("katilmadi");
      expect((await yoklamalar(rv[0]!.id)).map((x) => x.surum)).toEqual([1, 2, 3]);

      // Aynı durumu yeniden göndermek değişiklik değildir: yeni sürüm ve denetim yok.
      const ayni = await duzelt(r.planlama!, o.id, [{ randevuId: rv[0]!.id, durum: "gec_katildi" }]);
      expect(ayni.statusCode).toBe(200);
      expect(ayni.json().degisenSayisi).toBe(0);
      expect((await yoklamalar(rv[0]!.id)).length).toBe(3);

      expect(await defter(o.id)).toEqual(once);
      expect(await paketDefteri(rv.map((x) => x.og.id))).toEqual(paketOnce);
      expect(await denetimSayisi("ders_oturumu.yoklama_duzeltildi", o.id)).toBe(2);
      const [den] = await sahip<{ gerekce: string; sonra: { degisenSayisi: number } }[]>`
        SELECT gerekce, sonra FROM sistem.denetim_kaydi WHERE nesne_id = ${o.id} AND eylem = 'ders_oturumu.yoklama_duzeltildi' ORDER BY id LIMIT 1`;
      expect(den!.gerekce).toBe(GEREKCE);
      expect(den!.sonra.degisenSayisi).toBe(1);
    });

    it("yetki ve girdi: öğretmen/destek/finans 403; gerekçe zorunlu; anahtar zorunlu; olmayan ve taslak ders 404; yabancı randevu RANDEVU_LISTEDE_YOK; yanıtta öğrenci kimliği ve kısıt adı yok", async () => {
      const { h, o, rv } = await kurulu(1, 30);
      await tamamla(h.ogretmen.kid, o.id, hepsi(rv));
      for (const rol of [h.ogretmen.kid, r.destek!, r.finans!]) {
        expect((await duzelt(rol, o.id, [{ randevuId: rv[0]!.id, durum: "katilmadi" }])).statusCode).toBe(403);
      }
      expect((await duzelt(null, o.id, [])).statusCode).toBe(401);
      const gerekcesiz = await duzelt(r.planlama!, o.id, [{ randevuId: rv[0]!.id, durum: "katilmadi" }], null);
      expect(gerekcesiz.statusCode).toBe(400);
      const kisa = await duzelt(r.planlama!, o.id, [{ randevuId: rv[0]!.id, durum: "katilmadi" }], "x");
      expect(kisa.statusCode).toBe(400);
      expect((await duzelt(r.planlama!, o.id, [{ randevuId: rv[0]!.id, durum: "katilmadi" }], GEREKCE, null)).json().kod).toBe("IDEMPOTENCY_ANAHTARI_GEREKLI");
      const kotu = await duzelt(r.planlama!, o.id, [{ randevuId: rv[0]!.id, durum: "ogretmen_yapamadi" }]);
      expect(kotu.statusCode).toBe(400);
      const tekrar = await duzelt(r.planlama!, o.id, [{ randevuId: rv[0]!.id, durum: "katildi" }, { randevuId: rv[0]!.id, durum: "katilmadi" }]);
      expect(tekrar.statusCode).toBe(400);
      expect((await yoklamalar(rv[0]!.id)).length).toBe(1);

      const olmayan = await duzelt(r.planlama!, YOK, []);
      const taslak = await ders(await hazirla(), { durum: "taslak" });
      const taslakYanit = await duzelt(r.planlama!, taslak.id, []);
      expect(olmayan.statusCode).toBe(404);
      expect(taslakYanit.statusCode).toBe(404);
      expect(taslakYanit.body).toBe(olmayan.body);

      const yabanci = await kurulu(1, 30);
      const bir = await duzelt(r.planlama!, o.id, [{ randevuId: yabanci.rv[0]!.id, durum: "katilmadi" }]);
      const iki = await duzelt(r.planlama!, o.id, [{ randevuId: YOK, durum: "katilmadi" }]);
      expect(bir.statusCode).toBe(400);
      expect(bir.json().parametreler).toEqual({ kural: "RANDEVU_LISTEDE_YOK" });
      expect(iki.body).toBe(bir.body);

      const ok = await duzelt(r.planlama!, o.id, [{ randevuId: rv[0]!.id, durum: "katilmadi" }]);
      expect(ok.statusCode).toBe(200);
      expect(ok.body).not.toMatch(/ogrenciId|constraint|kisit|_uq|_fk/);
    });

    it("süre geçince öğretmen yazamaz (YOKLAMA_SURESI_GECTI), ders Tamamlandı sayılmaz ve iş listesine düşer; yönetim gerekçeyle girer, ders tamamlanır, hak satırı yazılmaz", async () => {
      const { h, o, rv } = await kurulu(2, 3000); // 50 saat önce başladı: pencere (24 saat) kapandı
      const kapali = await tamamla(h.ogretmen.kid, o.id, hepsi(rv));
      expect(kapali.statusCode).toBe(400);
      expect(kapali.json().parametreler).toMatchObject({ kural: "YOKLAMA_SURESI_GECTI" });
      expect((await oturumSatiri(o.id)).durum).toBe("yayinda");
      const isDers = (await kalemler(["yoklama_eksik"])).find((k) => k.oturumId === o.id);
      expect(isDers).toMatchObject({ tur: "yoklama_eksik", sayi: 2, sureGecti: true, durum: "yayinda" });

      const defterOnce = await defter(o.id);
      const eksik = await duzelt(r.planlama!, o.id, [{ randevuId: rv[0]!.id, durum: "katildi" }]);
      expect(eksik.statusCode).toBe(409);
      expect(eksik.json().kod).toBe("KATILIM_EKSIK");
      expect((await oturumSatiri(o.id)).durum).toBe("yayinda");
      expect((await yoklamalar(rv[0]!.id)).length).toBe(0);

      const ok = await duzelt(r.planlama!, o.id, [{ randevuId: rv[0]!.id, durum: "katildi" }, { randevuId: rv[1]!.id, durum: "katilmadi" }]);
      expect(ok.statusCode, ok.body).toBe(200);
      expect(ok.json().ders.durum).toBe("tamamlandi");
      expect(ok.json().degisenSayisi).toBe(2);
      expect((await randevuSatiri(rv[0]!.id)).durum).toBe("tamamlandi");
      expect((await randevuSatiri(rv[1]!.id)).durum).toBe("katilmadi");
      const z = await yoklamalar(rv[1]!.id);
      expect(z.map((x) => [x.surum, x.duzeltme, x.gerekce])).toEqual([[1, true, GEREKCE]]);
      expect(await defter(o.id)).toEqual(defterOnce);
      expect((await kalemler(["yoklama_eksik"])).some((k) => k.oturumId === o.id)).toBe(false);
    });

    it("ders başlamadıysa DERS_BASLAMADI; iptal ders OTURUM_DURUMU_UYGUN_DEGIL; öğrencisiz süresi geçmiş ders boş listeyle tamamlanır", async () => {
      const h = await hazirla();
      const gelecek = await ders(h);
      const hdr = await duzelt(r.planlama!, gelecek.id, []);
      expect(hdr.statusCode).toBe(400);
      expect(hdr.json().parametreler).toEqual({ kural: "DERS_BASLAMADI" });

      const iptal = await ders(h, { baslangicAt: sonra(200) });
      await istek("POST", `/ders-oturumlari/${iptal.id}/iptal`, r.planlama!, { gerekce: GEREKCE });
      const durumHata = await duzelt(r.planlama!, iptal.id, []);
      expect(durumHata.json().parametreler).toMatchObject({ kural: "OTURUM_DURUMU_UYGUN_DEGIL" });

      const bos = await ders(h, { baslangicAt: sonra(300) });
      await zamanla(bos.id, 3000);
      const ok = await duzelt(r.planlama!, bos.id, []);
      expect(ok.statusCode, ok.body).toBe(200);
      expect(ok.json().ders.durum).toBe("tamamlandi");
    });

    it("paralel iki yönetim düzeltmesi (aynı değişiklik): 5xx yok, tek yeni sürüm, hak satırı değişmez; öğretmen tamamlaması ile yönetim girişi yarışında tek sonuç", async () => {
      const { h, o, rv } = await kurulu(2, 30);
      expect((await tamamla(h.ogretmen.kid, o.id, hepsi(rv))).statusCode).toBe(200);
      const once = await defter(o.id);
      const sonuc = await Promise.all([1, 2, 3, 4].map(() => duzelt(r.planlama!, o.id, [{ randevuId: rv[0]!.id, durum: "katilmadi" }])));
      for (const s of sonuc) expect(s.statusCode, s.body).toBe(200);
      expect(sonuc.map((s) => s.json().degisenSayisi).sort()).toEqual([0, 0, 0, 1]);
      expect((await yoklamalar(rv[0]!.id)).map((x) => x.surum)).toEqual([1, 2]);
      expect(await defter(o.id)).toEqual(once);

      const y = await kurulu(2, 3000);
      // pencere kapalı: öğretmen reddedilir, yönetim girer; ikisi aynı anda gelse de 5xx ve çift yoklama yok
      const [ogr, yon] = await Promise.all([
        tamamla(y.h.ogretmen.kid, y.o.id, hepsi(y.rv)),
        duzelt(r.planlama!, y.o.id, hepsi(y.rv)),
      ]);
      // Öğretmen önce gelirse reddedilir; yönetimden sonra gelirse ders zaten tamamlanmıştır ve kayıtlı durum döner (yazma yok).
      expect([400, 200], ogr.body).toContain(ogr.statusCode);
      expect(yon.statusCode, yon.body).toBe(200);
      expect((await yoklamalar(y.rv[0]!.id)).length).toBe(1);
    }, 60_000);
  });

  describe("G-22: iş listesi", () => {
    it("dört kalem türü (yoklaması eksik, min altı, yapılamadı, planı değişti) kendi derslerimizle doğru sayı ve alanla çıkar; yeni 'yoklama eksik' yönetimin girişiyle düşer", async () => {
      // 1) yoklaması eksik
      const e = await kurulu(2, 3000);
      // 2) min altı: grup min 3, 1 randevu, 10 saat sonra (eşik 24 saat)
      const hm = await hazirla();
      const m = await ders(hm, { min: 3, max: 8, baslangicAt: sonra(10) });
      await randevu(m.id, await ogrenci());
      // 3) yapamadı
      const hy = await hazirla();
      const y = await ders(hy, { baslangicAt: sonra(60) });
      const yRv = [await randevu(y.id, await ogrenci()), await randevu(y.id, await ogrenci())];
      expect((await istek("POST", `/ogretmen/dersler/${y.id}/yapamadim`, hy.ogretmen.kid, { gerekce: GEREKCE })).statusCode).toBe(200);
      // 4) planı değişti
      const hp = await hazirla();
      const p = await ders(hp, { baslangicAt: sonra(80) });
      await randevu(p.id, await ogrenci());
      const pg = await istek("PUT", `/ders-oturumlari/${p.id}`, r.planlama!, { surum: p.surum, baslangicAt: sonra(90) });
      expect(pg.statusCode, pg.body).toBe(200);

      const l = await kalemler(["yoklama_eksik", "min_alti", "yapamadi", "plan_degisti"]);
      const bul = (id: string, tur: string) => l.find((k) => k.oturumId === id && k.tur === tur);
      expect(bul(e.o.id, "yoklama_eksik")).toMatchObject({ sayi: 2, sureGecti: true, min: null });
      expect(bul(m.id, "min_alti")).toMatchObject({ sayi: 1, min: 3, durum: "yayinda" });
      expect(bul(y.id, "yapamadi")).toMatchObject({ sayi: 2, durum: "iptal" });
      expect(bul(p.id, "plan_degisti")).toMatchObject({ sayi: 1, durum: "yayinda" });
      expect(bul(y.id, "yapamadi")!.olayAt).not.toBeNull();
      // başka türde yanlış sınıflama yok
      expect(bul(m.id, "yoklama_eksik")).toBeUndefined();
      expect(bul(y.id, "plan_degisti")).toBeUndefined();
      expect(yRv.length).toBe(2);

      // API yolu: aynı kalemler, kişi verisi yok (öğrenci adı, telefon, kimlik)
      const api = await istek("GET", "/is-listesi", r.planlama!);
      expect(api.statusCode, api.body).toBe(200);
      const govde = api.body;
      expect(govde).not.toMatch(/Öğr[0-9a-f]{6}/);
      expect(govde).not.toMatch(/\+905\d{9}/);
      expect(govde).not.toContain("ogrenciId");
      const turler = new Set((api.json().kalemler as { tur: string }[]).map((k) => k.tur));
      expect([...turler].sort()).toEqual(["min_alti", "plan_degisti", "yapamadi", "yoklama_eksik"]);

      // yönetimin G-21 girişi eksik kalemi düşürür
      expect((await duzelt(r.planlama!, e.o.id, hepsi(e.rv))).statusCode).toBe(200);
      expect((await kalemler(["yoklama_eksik"])).some((k) => k.oturumId === e.o.id)).toBe(false);
    }, 90_000);

    it("yetkisiz kalem görünmez: yalnız takvim.goruntule olan rol randevu verisi taşıyan türleri (yapılamadı, planı değişti) hiç görmez; öğrenci/öğretmen 403", async () => {
      await kurulu(1, 3000); // en az bir yoklaması eksik kalem
      const tam = await istek("GET", "/is-listesi", r.finans!);
      expect(tam.statusCode, tam.body).toBe(200);
      const dar = await istek("GET", "/is-listesi", gecici.kid);
      expect(dar.statusCode, dar.body).toBe(200);
      const darTurler = new Set((dar.json().kalemler as { tur: string }[]).map((k) => k.tur));
      expect(darTurler.has("yapamadi")).toBe(false);
      expect(darTurler.has("plan_degisti")).toBe(false);
      expect(dar.json().kalemler.length).toBeGreaterThan(0);
      for (const k of dar.json().kalemler as { tur: string }[]) expect(["yoklama_eksik", "min_alti"]).toContain(k.tur);
      const o = await ogrenci();
      expect((await istek("GET", "/is-listesi", o.kid)).statusCode).toBe(403);
      expect((await istek("GET", "/is-listesi", r.ogretmen!)).statusCode).toBe(403);
      expect((await istek("GET", "/is-listesi", null)).statusCode).toBe(401);
    });

    it("min altı yalnız eşik içinde ve yalnız grup: 30 saat sonraki ders ve yeterli katılımlı ders listede yok", async () => {
      const h = await hazirla();
      const uzak = await ders(h, { min: 3, max: 8, baslangicAt: sonra(30) });
      await randevu(uzak.id, await ogrenci());
      const hy = await hazirla();
      const yeterli = await ders(hy, { min: 2, max: 8, baslangicAt: sonra(12) });
      await randevu(yeterli.id, await ogrenci());
      await randevu(yeterli.id, await ogrenci());
      const l = await kalemler(["min_alti"]);
      expect(l.some((k) => k.oturumId === uzak.id)).toBe(false);
      expect(l.some((k) => k.oturumId === yeterli.id)).toBe(false);
    });
  });

  describe("G-11: iptal önizleme ve etkilenenler", () => {
    it("önizleme yan etkisiz (durum, defter, denetim aynı); sonra iptal telafi sayısıyla uyuşur; zaten iptal sıfır, tamamlanmış 400", async () => {
      const h = await hazirla();
      const o = await ders(h);
      const rv = [await randevu(o.id, await ogrenci()), await randevu(o.id, await ogrenci())];
      const defterOnce = await defter(o.id);
      const denetimOnce = await sahip<{ n: number }[]>`SELECT count(*)::int AS n FROM sistem.denetim_kaydi WHERE nesne_id = ${o.id}`;
      const on = await istek("GET", `/ders-oturumlari/${o.id}/iptal-onizleme`, r.planlama!);
      expect(on.statusCode, on.body).toBe(200);
      expect(on.json()).toEqual({ durum: "yayinda", etkilenenOgrenciSayisi: 2, telafiSayisi: 2 });
      expect((await oturumSatiri(o.id)).durum).toBe("yayinda");
      expect(await defter(o.id)).toEqual(defterOnce);
      expect((await sahip<{ n: number }[]>`SELECT count(*)::int AS n FROM sistem.denetim_kaydi WHERE nesne_id = ${o.id}`)[0]!.n).toBe(denetimOnce[0]!.n);

      const iptal = await istek("POST", `/ders-oturumlari/${o.id}/iptal`, r.planlama!, { gerekce: GEREKCE });
      expect(iptal.json().telafiSayisi).toBe(on.json().telafiSayisi);
      expect((await telafiSayilari(o.id)).defter).toBe(2);
      const sonra_ = await istek("GET", `/ders-oturumlari/${o.id}/iptal-onizleme`, r.planlama!);
      expect(sonra_.json()).toEqual({ durum: "iptal", etkilenenOgrenciSayisi: 0, telafiSayisi: 0 });
      expect(rv.length).toBe(2);

      const t = await kurulu(1, 30);
      await tamamla(t.h.ogretmen.kid, t.o.id, hepsi(t.rv));
      const tm = await istek("GET", `/ders-oturumlari/${t.o.id}/iptal-onizleme`, r.planlama!);
      expect(tm.statusCode).toBe(400);
      expect(tm.json().parametreler).toMatchObject({ kural: "OTURUM_DURUMU_UYGUN_DEGIL" });
      expect((await istek("GET", `/ders-oturumlari/${YOK}/iptal-onizleme`, r.planlama!)).statusCode).toBe(404);
      for (const rol of [r.destek!, r.finans!, r.ogretmen!]) expect((await istek("GET", `/ders-oturumlari/${o.id}/iptal-onizleme`, rol)).statusCode).toBe(403);
    });

    it("etkilenenler: iptalden sonra telafiye alınanlar ad + yaş sınıfıyla; telefon yalnız ogretmen.goruntule sahibine (18+ kendi, 18 altı birincil veli), yetkisizde anahtar yok; telefon görüntüleme denetimde, değeri yok", async () => {
      const h = await hazirla();
      const o = await ders(h);
      const yetiskin = await ogrenci();
      const kucuk = await ogrenci({ dogum: new Date(Date.now() - 15 * 365.25 * 86_400_000).toISOString().slice(0, 10) });
      const [kullaniciTel] = await sahip<{ telefon: string }[]>`SELECT k.telefon FROM kisi.ogrenci_profili p JOIN kimlik.kullanici k ON k.id = p.kullanici_id WHERE p.id = ${yetiskin.id}`;
      const veliKid = await kullanici("veli");
      const [veli] = await sahip<{ id: string }[]>`INSERT INTO kisi.veli (kullanici_id) VALUES (${veliKid}) RETURNING id`;
      await sahip`INSERT INTO kisi.veli_ogrenci (veli_id, ogrenci_id, birincil) VALUES (${veli!.id}, ${kucuk.id}, true)`;
      const [veliTel] = await sahip<{ telefon: string }[]>`SELECT telefon FROM kimlik.kullanici WHERE id = ${veliKid}`;
      await randevu(o.id, yetiskin);
      await randevu(o.id, kucuk);
      await istek("POST", `/ders-oturumlari/${o.id}/iptal`, r.planlama!, { gerekce: GEREKCE });

      const bakilan = await Promise.all([r.planlama!, r.destek!, r.yonetici!, r.super_yonetici!].map((a) => istek("GET", `/ders-oturumlari/${o.id}/etkilenenler`, a)));
      for (const b of bakilan) {
        expect(b.statusCode, b.body).toBe(200);
        const l = b.json().ogrenciler as { ogrenciAd: string; yasSinifi: string; kaynak: string; durum: string; telefon?: string | null; telefonKaynagi?: string }[];
        expect(l.length).toBe(2);
        expect(l.every((x) => x.durum === "telafi_bekliyor" && x.kaynak === "akademi")).toBe(true);
        const y = l.find((x) => x.ogrenciAd === yetiskin.ad + " Deneme")!;
        const k = l.find((x) => x.ogrenciAd === kucuk.ad + " Deneme")!;
        expect(y.yasSinifi).toBe("yas_18_ustu");
        expect(k.yasSinifi).toBe("yas_13_17");
        expect([y.telefon, y.telefonKaynagi]).toEqual([kullaniciTel!.telefon, "ogrenci"]);
        expect([k.telefon, k.telefonKaynagi]).toEqual([veliTel!.telefon, "veli"]);
      }
      // Finans: takvim + randevu okur, ama ogretmen.goruntule yok: telefon anahtarı hiç yok, değer yanıtta geçmez
      const f = await istek("GET", `/ders-oturumlari/${o.id}/etkilenenler`, r.finans!);
      expect(f.statusCode, f.body).toBe(200);
      for (const x of f.json().ogrenciler as Record<string, unknown>[]) {
        expect("telefon" in x).toBe(false);
        expect("telefonKaynagi" in x).toBe(false);
      }
      expect(f.body).not.toContain(kullaniciTel!.telefon);
      expect(f.body).not.toContain(veliTel!.telefon);
      // yalnız takvim.goruntule (randevu yok): 403; öğretmen/öğrenci 403
      expect((await istek("GET", `/ders-oturumlari/${o.id}/etkilenenler`, gecici.kid)).statusCode).toBe(403);
      expect((await istek("GET", `/ders-oturumlari/${o.id}/etkilenenler`, yetiskin.kid)).statusCode).toBe(403);
      expect((await istek("GET", `/ders-oturumlari/${YOK}/etkilenenler`, r.planlama!)).statusCode).toBe(404);
      // Denetim: telefon görüntüleme yazılır (4 telefonlu istek), değer yazılmaz
      expect(await denetimSayisi("ders_oturumu.etkilenenler_goruntulendi", o.id)).toBe(4);
      const kayitlar = await sahip<{ sonra: unknown }[]>`SELECT sonra FROM sistem.denetim_kaydi WHERE nesne_id = ${o.id} AND eylem = 'ders_oturumu.etkilenenler_goruntulendi'`;
      expect(JSON.stringify(kayitlar)).not.toContain(kullaniciTel!.telefon);
      expect(JSON.stringify(kayitlar)).not.toContain(veliTel!.telefon);
    }, 60_000);

    it("yapamadım (öğretmen iptali) dersi de etkilenenlerde görünür; öğrenci kendi iptal ettiyse listede yok", async () => {
      const h = await hazirla();
      const o = await ders(h);
      const a = await randevu(o.id, await ogrenci());
      const b = await randevu(o.id, await ogrenci());
      expect((await istek("POST", `/randevularim/${b.id}/iptal`, b.og.kid, {})).statusCode).toBe(200);
      expect((await istek("POST", `/ogretmen/dersler/${o.id}/yapamadim`, h.ogretmen.kid, { gerekce: GEREKCE })).statusCode).toBe(200);
      const l = (await istek("GET", `/ders-oturumlari/${o.id}/etkilenenler`, r.planlama!)).json().ogrenciler as { kaynak: string; ogrenciAd: string }[];
      expect(l.length).toBe(1);
      expect(l[0]).toMatchObject({ kaynak: "ogretmen_yapamadi", ogrenciAd: a.og.ad + " Deneme" });
    });
  });

  describe("G-07: randevulu ders saati/öğretmen değişikliği", () => {
    /** Ders `o` (h) iki öğrenciyle; A öğrencisi ayrıca `x` dersinde de randevulu (x saati yeni saat olacak). */
    async function cakismali() {
      const h = await hazirla();
      const o = await ders(h, { baslangicAt: sonra(100) });
      const h2 = await hazirla();
      const x = await ders(h2, { baslangicAt: sonra(130) });
      const A = await ogrenci();
      const B = await ogrenci();
      const pA = await paket(A.id);
      const rA = await randevu(o.id, A, pA);
      const rB = await randevu(o.id, B);
      const rAx = await randevu(x.id, A, pA);
      return { h, o, h2, x, A, B, rA, rB, rAx };
    }

    it("önizleme (önce/sonra, etkilenen, çakışan işaretli, yan etkisiz) -> eski önizlemeyle PUT PLAN_ONIZLEME_ESKI -> doğru telafiyeAlinacak ile tek işlemde: çakışan telafiye, diğeri kalır, iptal_sonu kayar, ders Planlama değişti", async () => {
      const k = await cakismali();
      const sv = await surum(k.o.id);
      const bSonuOnce = (await randevuSatiri(k.rB.id)).iptal_sonu_at;
      const defterOnce = await defter(k.o.id);

      const on = await istek("POST", `/ders-oturumlari/${k.o.id}/degisiklik-onizleme`, r.planlama!, { baslangicAt: k.x.baslangicAt });
      expect(on.statusCode, on.body).toBe(200);
      const ob = on.json();
      expect(ob.once.baslangicAt).toBe(k.o.baslangicAt);
      expect(ob.sonra.baslangicAt).toBe(k.x.baslangicAt);
      expect(ob.sonra.ogretmenId).toBe(k.h.ogretmen.id);
      expect(ob.gerekceGerekli).toBe(false);
      expect(ob.etkilenenOgrenciSayisi).toBe(2);
      expect(ob.cakisanOgrenciSayisi).toBe(1);
      expect(ob.telafiyeAlinacak).toEqual([k.rA.id]);
      const sat = ob.ogrenciler as { randevuId: string; ogrenciAd: string; cakisiyor: boolean }[];
      expect(sat.find((s) => s.randevuId === k.rA.id)).toMatchObject({ ogrenciAd: k.A.ad + " Deneme", cakisiyor: true });
      expect(sat.find((s) => s.randevuId === k.rB.id)!.cakisiyor).toBe(false);
      // yan etkisiz
      expect((await randevuSatiri(k.rA.id)).durum).toBe("onaylandi");
      expect((await oturumSatiri(k.o.id)).plan_degisti_at).toBeNull();
      expect(await surum(k.o.id)).toBe(sv);
      // önizleme izinleri: Destek takvim.duzenle yok, ogretmen/öğrenci yok
      for (const rol of [r.destek!, r.finans!, r.ogretmen!, k.B.kid]) expect((await istek("POST", `/ders-oturumlari/${k.o.id}/degisiklik-onizleme`, rol, { baslangicAt: k.x.baslangicAt })).statusCode).toBe(403);
      expect((await istek("POST", `/ders-oturumlari/${k.o.id}/degisiklik-onizleme`, gecici.kid, { baslangicAt: k.x.baslangicAt })).statusCode).toBe(403);

      // telafiyeAlinacak yok/eski: hiçbir şey yazılmaz
      const eski = await istek("PUT", `/ders-oturumlari/${k.o.id}`, r.planlama!, { surum: sv, baslangicAt: k.x.baslangicAt });
      expect(eski.statusCode).toBe(409);
      expect(eski.json().kod).toBe("PLAN_ONIZLEME_ESKI");
      const fazla = await istek("PUT", `/ders-oturumlari/${k.o.id}`, r.planlama!, { surum: sv, baslangicAt: k.x.baslangicAt, telafiyeAlinacak: [k.rA.id, k.rB.id] });
      expect(fazla.json().kod).toBe("PLAN_ONIZLEME_ESKI");
      expect((await randevuSatiri(k.rA.id)).durum).toBe("onaylandi");
      expect((await oturumSatiri(k.o.id)).plan_degisti_at).toBeNull();

      const yaz = await istek("PUT", `/ders-oturumlari/${k.o.id}`, r.planlama!, { surum: sv, baslangicAt: k.x.baslangicAt, telafiyeAlinacak: ob.telafiyeAlinacak });
      expect(yaz.statusCode, yaz.body).toBe(200);
      expect(yaz.json().telafiSayisi).toBe(1);
      expect(yaz.json().oturum.baslangicAt).toBe(k.x.baslangicAt);
      expect(yaz.json().oturum.planDegistiAt).not.toBeNull();
      expect(yaz.json().oturum.randevuSayisi).toBe(1);
      expect((await randevuSatiri(k.rA.id)).durum).toBe("telafi_bekliyor");
      expect((await randevuSatiri(k.rAx.id)).durum).toBe("onaylandi");
      expect((await randevuSatiri(k.rB.id)).durum).toBe("onaylandi");
      const delta = new Date(k.x.baslangicAt).getTime() - new Date(k.o.baslangicAt).getTime();
      expect((await randevuSatiri(k.rB.id)).iptal_sonu_at.getTime() - bSonuOnce.getTime()).toBe(delta);
      const t = await telafiSayilari(k.o.id);
      expect(t).toEqual({ paket: 1, defter: 1, olay: 1 });
      const d2 = await defter(k.o.id);
      expect(d2.satir).toBe(defterOnce.satir + 1);
      const [olay] = await sahip<{ kaynak: string }[]>`SELECT kaynak FROM ders.iptal_olayi WHERE randevu_id = ${k.rA.id}`;
      expect(olay!.kaynak).toBe("akademi");
      expect(await denetimSayisi("ders_oturumu.guncellendi", k.o.id)).toBe(1);
      // Öğrenci B için plan itirazı hakkı görünür, A için (telafisi alındı) görünmez
      const bl = (await istek("GET", "/randevularim", k.B.kid)).json().randevular as { id: string; planItirazEdilebilir: boolean }[];
      expect(bl.find((x) => x.id === k.rB.id)!.planItirazEdilebilir).toBe(true);
      // Etkilenenler: A (telafi, akademi) ve B (plan değişti, kaynak null)
      const et = (await istek("GET", `/ders-oturumlari/${k.o.id}/etkilenenler`, r.planlama!)).json().ogrenciler as { randevuId: string; kaynak: string | null; durum: string }[];
      expect(et.find((x) => x.randevuId === k.rA.id)).toMatchObject({ kaynak: "akademi", durum: "telafi_bekliyor" });
      expect(et.find((x) => x.randevuId === k.rB.id)).toMatchObject({ kaynak: null, durum: "onaylandi" });
      // Tekrar çağrı: sürüm eskidi, ikinci telafi yok
      const tekrar = await istek("PUT", `/ders-oturumlari/${k.o.id}`, r.planlama!, { surum: sv, baslangicAt: k.x.baslangicAt, telafiyeAlinacak: ob.telafiyeAlinacak });
      expect(tekrar.statusCode).toBe(409);
      expect(await telafiSayilari(k.o.id)).toEqual(t);
    }, 90_000);

    it("24 saat kuralı randevulu derste: önizleme gerekceGerekli, PUT gerekçesiz 400 GEREKCE_GEREKLI, gerekçeyle 200; başlamış ders OTURUM_BASLAMIS; max altına/öğretmen yetkinliği kuralları sürer", async () => {
      const h = await hazirla();
      const o = await ders(h, { baslangicAt: sonra(10) });
      await randevu(o.id, await ogrenci());
      const on = await istek("POST", `/ders-oturumlari/${o.id}/degisiklik-onizleme`, r.planlama!, { baslangicAt: sonra(12) });
      expect(on.json().gerekceGerekli).toBe(true);
      const sv = await surum(o.id);
      const g1 = await istek("PUT", `/ders-oturumlari/${o.id}`, r.planlama!, { surum: sv, baslangicAt: sonra(12) });
      expect(g1.statusCode).toBe(400);
      expect(g1.json().parametreler).toMatchObject({ kural: "GEREKCE_GEREKLI" });
      const g2 = await istek("PUT", `/ders-oturumlari/${o.id}`, r.planlama!, { surum: sv, baslangicAt: sonra(12), gerekce: GEREKCE });
      expect(g2.statusCode, g2.body).toBe(200);
      expect(g2.json().telafiSayisi).toBe(0);

      const b = await ders(h, { baslangicAt: sonra(150) });
      await randevu(b.id, await ogrenci());
      await zamanla(b.id, 10);
      const bs = await istek("PUT", `/ders-oturumlari/${b.id}`, r.planlama!, { surum: await surum(b.id), baslangicAt: sonra(200), gerekce: GEREKCE });
      expect(bs.json().parametreler).toMatchObject({ kural: "OTURUM_BASLAMIS" });
      const bo = await istek("POST", `/ders-oturumlari/${b.id}/degisiklik-onizleme`, r.planlama!, { baslangicAt: sonra(200) });
      expect(bo.json().parametreler).toMatchObject({ kural: "OTURUM_BASLAMIS" });

      // öğretmen değişimi: yetkin olmayan öğretmene geçiş reddedilir, randevular yerinde kalır
      const bas2 = await ders(h, { baslangicAt: sonra(170) });
      const rr = await randevu(bas2.id, await ogrenci());
      const baska = await hazirla();
      const yb = await istek("PUT", `/ders-oturumlari/${bas2.id}`, r.planlama!, { surum: await surum(bas2.id), ogretmenId: baska.ogretmen.id });
      expect(yb.json().kod).toBe("OGRETMEN_YETKIN_DEGIL");
      expect((await randevuSatiri(rr.id)).durum).toBe("onaylandi");
      expect(await oturumSatiri(bas2.id)).toMatchObject({ plan_degisti_at: null });
    }, 60_000);

    it("öğretmen değişimi randevuları korur, planı değişti rozeti ve plan itirazı hakkı doğar; ayarlar değişse de eski randevunun gördüğü iptal süresi saat kaymasıyla korunur", async () => {
      const h = await hazirla();
      const o = await ders(h, { baslangicAt: sonra(100) });
      const A = await ogrenci();
      const rA = await randevu(o.id, A);
      // aynı branşta ikinci öğretmen
      const og2 = await istek("POST", "/ogretmenler", r.planlama!, { adSoyad: "Zeynep Kaya", eposta: yeniEposta(), telefon: yeniTelefon(), branslar: [h.brans.id], sabitLink: ZOOM, gerekce: GEREKCE });
      const ogr2 = og2.json().ogretmen as { id: string };
      const on = await istek("POST", `/ders-oturumlari/${o.id}/degisiklik-onizleme`, r.planlama!, { ogretmenId: ogr2.id });
      expect(on.statusCode, on.body).toBe(200);
      expect(on.json().once.ogretmenId).toBe(h.ogretmen.id);
      expect(on.json().sonra.ogretmenId).toBe(ogr2.id);
      expect(on.json().sonra.ogretmenAd).toContain("Zeynep");
      expect(on.json().cakisanOgrenciSayisi).toBe(0);
      const y = await istek("PUT", `/ders-oturumlari/${o.id}`, r.planlama!, { surum: await surum(o.id), ogretmenId: ogr2.id, telafiyeAlinacak: [] });
      expect(y.statusCode, y.body).toBe(200);
      expect(y.json().oturum.ogretmenId).toBe(ogr2.id);
      expect((await randevuSatiri(rA.id)).durum).toBe("onaylandi");
      const lr = (await istek("GET", "/randevularim", A.kid)).json().randevular as { id: string; planItirazEdilebilir: boolean; ogretmenAd: string }[];
      expect(lr.find((x) => x.id === rA.id)).toMatchObject({ planItirazEdilebilir: true });
      expect(lr.find((x) => x.id === rA.id)!.ogretmenAd).toContain("Zeynep");
    }, 60_000);
  });

  describe("G-07: plan itirazı (öğrenci)", () => {
    async function degismis() {
      const h = await hazirla();
      const o = await ders(h, { baslangicAt: sonra(100) });
      const A = await ogrenci();
      const B = await ogrenci();
      const rA = await randevu(o.id, A);
      const rB = await randevu(o.id, B);
      const pg = await istek("PUT", `/ders-oturumlari/${o.id}`, r.planlama!, { surum: await surum(o.id), baslangicAt: sonra(110) });
      expect(pg.statusCode, pg.body).toBe(200);
      return { h, o, A, B, rA, rB };
    }
    const itiraz = (aktor: string | null, id: string, anahtar?: string | null) => istek("POST", `/randevularim/${id}/plan-itirazi`, aktor, {}, anahtar);

    it("itiraz telafi üretir (iade değil): olay plan_itirazi, 0 TL telafi paketi, defter telafi +1, özgün paket bakiyesi değişmez; tekrar çağrı ve yeni anahtar ikinci telafi yazmaz; iptal_sonu geçmiş olsa da çalışır", async () => {
      const k = await degismis();
      const bakiyeOnce = (await sahip<{ b: number }[]>`SELECT bakiye::int AS b FROM paket.hak_bakiye WHERE ogrenci_paketi_id = ${k.rA.paket}`)[0]!.b;
      await sahip`UPDATE ders.randevu SET iptal_sonu_at = now() - interval '1 hour' WHERE id = ${k.rA.id}`;
      // iptal süresi geçti: normal iptal reddedilir, plan itirazı yapılır
      const normal = await istek("POST", `/randevularim/${k.rA.id}/iptal`, k.A.kid, {});
      expect(normal.json().kod).toBe("IPTAL_SURESI_GECTI");

      const a = await itiraz(k.A.kid, k.rA.id);
      expect(a.statusCode, a.body).toBe(200);
      expect(a.json().randevu).toMatchObject({ durum: "telafi_bekliyor", planItirazEdilebilir: false });
      expect(a.json().randevu.telafi).toMatchObject({ durum: "bekliyor" });
      const [olay] = await sahip<{ kaynak: string; gerekce: string }[]>`SELECT kaynak, gerekce FROM ders.iptal_olayi WHERE randevu_id = ${k.rA.id}`;
      expect(olay!.kaynak).toBe("plan_itirazi");
      expect(olay!.gerekce.length).toBeGreaterThan(2);
      const tur = await sahip<{ tur: string; adet: number; ogrenci_paketi_id: string }[]>`
        SELECT h.tur, h.adet, h.ogrenci_paketi_id FROM paket.hak_defteri h WHERE h.randevu_id = ${k.rA.id} ORDER BY h.olusma_at, h.id`;
      expect(tur.map((x) => x.tur)).toEqual(["kullanildi", "telafi"]);
      const [tp] = await sahip<{ net_tutar_kurus: string; ders_sayisi_anlik: number; kaynak_randevu_id: string }[]>`
        SELECT p.net_tutar_kurus, p.ders_sayisi_anlik, p.kaynak_randevu_id FROM paket.ogrenci_paketi p WHERE p.id = ${tur[1]!.ogrenci_paketi_id}`;
      expect(tp).toMatchObject({ net_tutar_kurus: "0", ders_sayisi_anlik: 1, kaynak_randevu_id: k.rA.id });
      expect(tur[1]!.ogrenci_paketi_id).not.toBe(k.rA.paket);
      expect((await sahip<{ b: number }[]>`SELECT bakiye::int AS b FROM paket.hak_bakiye WHERE ogrenci_paketi_id = ${k.rA.paket}`)[0]!.b).toBe(bakiyeOnce);

      const sayi = await telafiSayilari(k.o.id);
      const t2 = await itiraz(k.A.kid, k.rA.id);
      const t3 = await itiraz(k.A.kid, k.rA.id, null);
      expect(t2.statusCode).toBe(200);
      expect(t3.statusCode).toBe(400); // anahtar zorunlu
      expect(t3.json().kod).toBe("IDEMPOTENCY_ANAHTARI_GEREKLI");
      expect(await telafiSayilari(k.o.id)).toEqual(sayi);
      const ayniAnahtar = randomUUID();
      const i1 = await itiraz(k.B.kid, k.rB.id, ayniAnahtar);
      const i2 = await itiraz(k.B.kid, k.rB.id, ayniAnahtar);
      expect(i1.statusCode).toBe(200);
      expect(i2.body).toBe(i1.body);
      expect((await telafiSayilari(k.o.id)).defter).toBe(2);
      expect(await denetimSayisi("randevu.plan_itirazi", k.rA.id)).toBe(1);
    }, 60_000);

    it("koşullar: plan değişmediyse PLAN_DEGISMEDI; değişiklikten sonra alınan randevu itiraz edemez; ders başladıysa OTURUM_BASLAMIS; yabancı ve olmayan randevu bayt bayt aynı 404; 13 yaş altı 403; iptal edilmiş 400", async () => {
      const h = await hazirla();
      const o = await ders(h, { baslangicAt: sonra(100) });
      const A = await ogrenci();
      const rA = await randevu(o.id, A);
      const d0 = await itiraz(A.kid, rA.id);
      expect(d0.statusCode).toBe(400);
      expect(d0.json().parametreler).toEqual({ kural: "PLAN_DEGISMEDI" });

      expect((await istek("PUT", `/ders-oturumlari/${o.id}`, r.planlama!, { surum: await surum(o.id), baslangicAt: sonra(105) })).statusCode).toBe(200);
      const gec = await ogrenci();
      const rGec = await randevu(o.id, gec); // değişiklikten sonra: yeni plana göre aldı
      const dg = await itiraz(gec.kid, rGec.id);
      expect(dg.json().parametreler).toEqual({ kural: "PLAN_DEGISMEDI" });
      expect((await randevuSatiri(rGec.id)).durum).toBe("onaylandi");
      const listede = (await istek("GET", "/randevularim", gec.kid)).json().randevular as { id: string; planItirazEdilebilir: boolean }[];
      expect(listede.find((x) => x.id === rGec.id)!.planItirazEdilebilir).toBe(false);

      // yabancı öğrenci ve olmayan kimlik aynı 404
      const baskasi = await ogrenci();
      const yb = await itiraz(baskasi.kid, rA.id);
      const olmayan = await itiraz(baskasi.kid, YOK);
      expect(yb.statusCode).toBe(404);
      expect(olmayan.statusCode).toBe(404);
      expect(yb.body).toBe(olmayan.body);
      expect((await randevuSatiri(rA.id)).durum).toBe("onaylandi");
      // personel/öğretmen bu uca giremez
      expect((await itiraz(r.planlama!, rA.id)).statusCode).toBe(403);
      expect((await itiraz(h.ogretmen.kid, rA.id)).statusCode).toBe(403);

      // ders başladı
      await zamanla(o.id, 5);
      const bas2 = await itiraz(A.kid, rA.id);
      expect(bas2.statusCode).toBe(400);
      expect(bas2.json().parametreler).toMatchObject({ kural: "OTURUM_BASLAMIS" });

      // öğrenci iptal ettiyse
      const o2 = await ders(h, { baslangicAt: sonra(120) });
      const B = await ogrenci();
      const rB = await randevu(o2.id, B);
      await istek("PUT", `/ders-oturumlari/${o2.id}`, r.planlama!, { surum: await surum(o2.id), baslangicAt: sonra(125) });
      expect((await istek("POST", `/randevularim/${rB.id}/iptal`, B.kid, {})).statusCode).toBe(200);
      const ip = await itiraz(B.kid, rB.id);
      expect(ip.statusCode).toBe(400);
      expect(ip.json().parametreler).toMatchObject({ kural: "RANDEVU_DURUMU_UYGUN_DEGIL" });

      // 13 yaş altı kendi adına yapamaz (kendi iptali ile aynı)
      const kucuk = await ogrenci({ dogum: new Date(Date.now() - 10 * 365.25 * 86_400_000).toISOString().slice(0, 10) });
      expect((await itiraz(kucuk.kid, rA.id)).statusCode).toBe(403);
    }, 60_000);

    it("yarış: aynı randevuya paralel iki plan itirazı tek telafi; plan itirazı ile öğrenci iptali yarışı tek sonuç (5xx yok, çift hak yok); plan itirazı ile yönetim ders iptali yarışı tek telafi", async () => {
      const k = await degismis();
      const [a1, a2] = await Promise.all([itiraz(k.A.kid, k.rA.id), itiraz(k.A.kid, k.rA.id)]);
      expect([a1.statusCode, a2.statusCode]).toEqual([200, 200]);
      expect(a1.json().randevu.durum).toBe("telafi_bekliyor");
      const hakA = await sahip<{ tur: string }[]>`SELECT tur FROM paket.hak_defteri WHERE randevu_id = ${k.rA.id} ORDER BY tur`;
      expect(hakA.map((x) => x.tur)).toEqual(["kullanildi", "telafi"]);

      // plan itirazı <-> öğrenci iptali (B): tam bir sonuç, ya iade ya telafi
      const [it, ip] = await Promise.all([itiraz(k.B.kid, k.rB.id), istek("POST", `/randevularim/${k.rB.id}/iptal`, k.B.kid, {})]);
      for (const s of [it, ip]) expect(s.statusCode, s.body).toBeLessThan(500);
      expect([it.statusCode, ip.statusCode].sort()).toEqual([200, 400]);
      const hakB = await sahip<{ tur: string }[]>`SELECT tur FROM paket.hak_defteri WHERE randevu_id = ${k.rB.id} ORDER BY tur`;
      expect(hakB.length).toBe(2);
      expect(hakB.map((x) => x.tur).filter((t) => t === "iade" || t === "telafi").length).toBe(1);
      const durum = (await randevuSatiri(k.rB.id)).durum;
      expect(["iptal", "telafi_bekliyor"]).toContain(durum);
      expect(durum === "iptal").toBe(ip.statusCode === 200);

      // plan itirazı <-> yönetim ders iptali (yeni ders, iki öğrenci)
      const h = await hazirla();
      const o = await ders(h, { baslangicAt: sonra(100) });
      const ogs = [await ogrenci(), await ogrenci()];
      const rs = [await randevu(o.id, ogs[0]!), await randevu(o.id, ogs[1]!)];
      await istek("PUT", `/ders-oturumlari/${o.id}`, r.planlama!, { surum: await surum(o.id), baslangicAt: sonra(110) });
      const [pi, di] = await Promise.all([itiraz(ogs[0]!.kid, rs[0]!.id), istek("POST", `/ders-oturumlari/${o.id}/iptal`, r.planlama!, { gerekce: GEREKCE })]);
      expect(pi.statusCode, pi.body).toBeLessThan(500);
      expect(di.statusCode, di.body).toBe(200);
      const t = await telafiSayilari(o.id);
      expect(t).toEqual({ paket: 2, defter: 2, olay: 2 }); // iki randevu, her biri tam bir telafi
      expect((await oturumSatiri(o.id)).durum).toBe("iptal");
    }, 90_000);
  });
});
