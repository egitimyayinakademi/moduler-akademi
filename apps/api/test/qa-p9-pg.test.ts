import { randomInt, randomUUID } from "node:crypto";
import { appendFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { personelRolIzinleri, turIzinleri } from "@akademi/shared";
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

// QA kapısı P9a + P9b (rapor 14): bağımsız doğrulama. Gerçek PostgreSQL, uygulama rolü. Her test kendi verisini kurar.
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
if (!SAHIP_URL) console.warn("[qa-p9-pg.test] DATABASE_TEST_URL/DATABASE_MIGRATE_URL yok: gerçek PostgreSQL testleri ATLANDI.");

const COK = { limit: 1_000_000, pencereSn: 900 };
const AYAR: Partial<OturumAyarlari> = { sinirlar: { giris_hesap: COK, giris_hesap_ip: COK, giris_ip: COK, kod_ip: COK, yeniden_hesap: COK, davet_ip: COK, kod_telefon: COK, parola_ip: COK, parola_hesap: COK } };
const YOK = "00000000-0000-4000-8000-000000000000";
const yeniTelefon = () => `+905${String(randomInt(1e9)).padStart(9, "0")}`;
const yeniEposta = () => `q.${randomUUID().slice(0, 12)}@ornek.test`;
const benzersiz = (on: string) => `${on} ${randomUUID().slice(0, 8)}`;
const GEREKCE = "QA test gerekçesi";
const ZOOM = "https://zoom.us/j/1234567890";
const SAAT = 3_600_000;
const sonra = (saat: number) => new Date(Date.now() + saat * SAAT).toISOString();
const ekle = (m: string) => appendFileSync(process.env.QA_CIKTI ?? resolve(tmpdir(), "qa9-cikti.txt"), `${m}\n`);
class Gonderici implements KodGonderici { readonly yalnizGelistirme = false; async gonder() { /* yok */ } }
type Ogr = { kid: string | null; id: string; ad: string; tel: string | null };
type Rv = { id: string; paket: string; og: Ogr };

describe.skipIf(!SAHIP_URL)("QA P9: finans, yetki, sızıntı, eşzamanlılık, iş kuralları (gerçek PostgreSQL)", () => {
  let sql: Sql;
  let sahip: postgres.Sql;
  let d: Depolar;
  let app: FastifyInstance;
  let ozet = "";
  let tanimG = "";
  const r: Record<string, string> = {};
  const gecici = { rol: "", kid: "" };

  async function cozucu(id: string): Promise<YetkiKimligi | null> {
    const [y] = await sql<{ turler: string[]; personel_roller: string[]; izinler: string[] }[]>`
      SELECT turler, personel_roller, izinler FROM kimlik.kullanici_yetki WHERE kullanici_id = ${id}`;
    return y ? { kullaniciId: id, turler: y.turler as YetkiKimligi["turler"], personelRolleri: y.personel_roller as YetkiKimligi["personelRolleri"], izinler: y.izinler, yenidenDogrulamaGecerli: true } : null;
  }
  async function kullanici(rol: string): Promise<{ id: string; tel: string }> {
    const tel = yeniTelefon();
    const [k] = await sql<{ id: string }[]>`
      INSERT INTO kimlik.kullanici (eposta, telefon, parola_hash, ad, soyad, durum) VALUES (${yeniEposta()}, ${tel}, ${ozet}, 'Ayşe', 'Test', 'aktif') RETURNING id`;
    await sql`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES (${k!.id}, ${rol})`;
    return { id: k!.id, tel };
  }
  const istek = (yontem: "GET" | "POST" | "PUT", url: string, aktor: string | null | undefined, govde?: unknown, anahtar?: string | null) =>
    app.inject({
      method: yontem, url,
      headers: { ...(aktor ? { "x-test-kullanici": aktor } : {}), ...(yontem !== "GET" && anahtar !== null ? { "idempotency-key": anahtar ?? randomUUID() } : {}) },
      ...(govde === undefined ? {} : { payload: govde as object }),
    });

  async function hazirla() {
    const brans = (await istek("POST", "/branslar", r.planlama!, { ad: benzersiz("Branş") })).json().brans as { id: string };
    const og = await istek("POST", "/ogretmenler", r.planlama!, { adSoyad: "Fatma Nur Demir", eposta: yeniEposta(), telefon: yeniTelefon(), branslar: [brans.id], sabitLink: ZOOM, gerekce: GEREKCE });
    expect(og.statusCode, og.body).toBe(201);
    const ogretmen = og.json().ogretmen as { id: string };
    const [k] = await sahip<{ kullanici_id: string }[]>`SELECT kullanici_id FROM kisi.ogretmen_profili WHERE id = ${ogretmen.id}`;
    await sahip`UPDATE kimlik.kullanici SET durum = 'aktif' WHERE id = ${k!.kullanici_id}`;
    const kurs = (await istek("POST", "/kurslar", r.planlama!, { bransId: brans.id, ad: benzersiz("Kurs"), varsayilanTur: "grup", varsayilanSureDk: 60, varsayilanMin: 1, varsayilanMax: 8 })).json().kurs as { id: string };
    return { brans, ogretmen: { id: ogretmen.id, kid: k!.kullanici_id }, kurs };
  }
  type H = Awaited<ReturnType<typeof hazirla>>;
  const ders = async (h: H, ek: Record<string, unknown> = {}) => {
    const c = await istek("POST", "/ders-oturumlari", r.planlama!, { kursId: h.kurs.id, ogretmenId: h.ogretmen.id, baslangicAt: sonra(100), durum: "yayinda", ...ek });
    expect(c.statusCode, c.body).toBe(201);
    return c.json().oturum as { id: string; baslangicAt: string; bitisAt: string };
  };
  const surum = async (id: string) => ((await istek("GET", `/ders-oturumlari/${id}`, r.planlama)).json().oturum as { surum: number }).surum;
  const zamanla = (oturumId: string, dkOnce: number) => sahip`
    UPDATE ders.ders_oturumu SET baslangic_at = now() - make_interval(mins => ${dkOnce}), bitis_at = now() - make_interval(mins => ${dkOnce}) + make_interval(mins => sure_dk),
      rezervasyon_kapanis_at = now() - make_interval(mins => ${dkOnce}) WHERE id = ${oturumId}`;
  async function ogrenci(ek: { dogum?: string; hesap?: boolean; kid?: string } = {}): Promise<Ogr> {
    const k = ek.kid ? { id: ek.kid, tel: null } : ek.hesap === false ? null : await kullanici("ogrenci");
    const ad = "Öğr" + randomUUID().slice(0, 6);
    const [p] = await sahip<{ id: string }[]>`
      INSERT INTO kisi.ogrenci_profili (kullanici_id, ad, soyad, dogum_tarihi, hesap_durumu) VALUES (${k?.id ?? null}, ${ad}, 'Deneme', ${ek.dogum ?? "2005-01-01"}::date, ${k ? "aktif" : "girissiz"}) RETURNING id`;
    return { kid: k?.id ?? null, id: p!.id, ad, tel: k?.tel ?? null };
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
    const c = og.kid ? await istek("POST", "/randevularim", og.kid, { oturumId }) : await istek("POST", "/randevular", r.planlama!, { oturumId, ogrenciId: og.id });
    expect(c.statusCode, c.body).toBe(201);
    return { id: c.json().randevu.id as string, paket: p, og };
  }
  async function kurulu(n: number, saatSonra = 100) {
    const h = await hazirla();
    const o = await ders(h, { baslangicAt: sonra(saatSonra) });
    const rv: Rv[] = [];
    for (let i = 0; i < n; i++) rv.push(await randevu(o.id, await ogrenci()));
    return { h, o, rv };
  }
  const hepsi = (rv: { id: string }[], durum = "katildi") => rv.map((x) => ({ randevuId: x.id, durum }));
  /** Öğrencilerin tüm hak defteri: tür bazında satır sayısı ve toplam (paketler arası). */
  const hesap = async (ogrenciIdler: string[]) => {
    const rows = await sahip<{ tur: string; n: number; t: number }[]>`
      SELECT h.tur, count(*)::int AS n, COALESCE(sum(h.adet),0)::int AS t FROM paket.hak_defteri h JOIN paket.ogrenci_paketi p ON p.id = h.ogrenci_paketi_id
      WHERE p.ogrenci_id = ANY(${ogrenciIdler}::uuid[]) GROUP BY h.tur`;
    const m: Record<string, { n: number; t: number }> = {};
    for (const x of rows) m[x.tur] = { n: x.n, t: x.t };
    const toplam = rows.reduce((a, x) => a + x.t, 0);
    return { m, toplam };
  };
  const telafiPaketleri = (ogrenciIdler: string[]) => sahip<{ net: number; ders: number; kaynak: string | null; bitis: Date; baslangic: Date }[]>`
    SELECT net_tutar_kurus::int AS net, ders_sayisi_anlik::int AS ders, kaynak_randevu_id AS kaynak, bitis_at AS bitis, baslangic_at AS baslangic
    FROM paket.ogrenci_paketi WHERE ogrenci_id = ANY(${ogrenciIdler}::uuid[]) AND kaynak_randevu_id IS NOT NULL`;
  const randevuDurum = async (id: string) => (await sahip<{ durum: string }[]>`SELECT durum FROM ders.randevu WHERE id = ${id}`)[0]!.durum;

  beforeAll(async () => {
    sql = havuzOlustur({ url: URL_!, enFazla: 25, baglantiAyarlari: TEST_AKTOR_AYARI });
    sahip = postgres(SAHIP_URL!, { max: 4, onnotice: () => {} });
    await testAktoruHazirla(sahip as unknown as import("postgres").Sql);
    d = pgDepolari(sql);
    ozet = await parolaOzetle("Test-parola-1", { N: 2 ** 10, r: 8, p: 1 });
    const [t] = await sahip<{ id: string }[]>`
      INSERT INTO paket.paket_tanimi (kod, ad, tur, ders_sayisi, gecerlilik_gun, fiyat_kurus) VALUES (${`QA9-${randomUUID().slice(0, 8)}`}, 'QA P9 grup', 'grup', 10, 90, 100000) RETURNING id`;
    tanimG = t!.id;
    app = await buildApp({ sql, depolar: d, oturum: { gonderici: new Gonderici(), sql, ayarlar: AYAR }, kimlikCozucu: (i) => { const id = i.headers["x-test-kullanici"]; return typeof id === "string" ? cozucu(id) : null; } });
    for (const rol of ["super_yonetici", "yonetici", "planlama", "destek", "finans", "ogretmen", "veli"]) r[rol] = (await kullanici(rol)).id;
    gecici.rol = `qa9_takvim_${randomUUID().slice(0, 8)}`;
    await sahip`INSERT INTO kimlik.rol (kod, ad, hesap_turu, personel) VALUES (${gecici.rol}, 'QA takvim+randevu okuyucu', 'yonetici', true)`;
    await sahip`INSERT INTO kimlik.rol_izin (rol_kod, izin_kod) VALUES (${gecici.rol}, 'takvim.goruntule'), (${gecici.rol}, 'randevu.goruntule')`;
    gecici.kid = (await kullanici(gecici.rol)).id;
  }, 60_000);
  afterAll(async () => {
    if (gecici.rol) {
      await sahip`DELETE FROM kimlik.kullanici_rol WHERE rol_kod = ${gecici.rol}`.catch(() => undefined);
      await sahip`DELETE FROM kimlik.rol_izin WHERE rol_kod = ${gecici.rol}`.catch(() => undefined);
      await sahip`DELETE FROM kimlik.rol WHERE kod = ${gecici.rol}`.catch(() => undefined);
    }
    await app?.close(); await sql?.end({ timeout: 5 }); await sahip?.end({ timeout: 5 });
  });

  // ---------------------------------------------------------------- A. Finans / hak
  describe("A. finans ve hak", () => {
    it("A1 yönetim ders iptali (refactor sonrası): her öğrenciye TAM bir telafi, iade yok, 0 TL paket, toplam hak korunur; çift ve paralel çağrı ikinci telafi yazmaz", async () => {
      const { o, rv } = await kurulu(3);
      const ids = rv.map((x) => x.og.id);
      const once = await hesap(ids);
      expect(once.m.kullanildi).toEqual({ n: 3, t: -3 });
      const yarislar = await Promise.all(Array.from({ length: 4 }, () => istek("POST", `/ders-oturumlari/${o.id}/iptal`, r.planlama!, { gerekce: GEREKCE })));
      for (const x of yarislar) expect(x.statusCode, x.body).toBeLessThan(500);
      expect(yarislar.filter((x) => x.statusCode === 200).length).toBe(4);
      expect(yarislar.map((x) => x.json().telafiSayisi as number).sort()).toEqual([0, 0, 0, 3]);
      const sonra1 = await hesap(ids);
      expect(sonra1.m.telafi).toEqual({ n: 3, t: 3 });
      expect(sonra1.m.iade).toBeUndefined();
      expect(sonra1.toplam).toBe(once.toplam + 3); // hak üç kez geri geldi (telafi), para iadesi yok
      const tp = await telafiPaketleri(ids);
      expect(tp).toHaveLength(3);
      for (const p of tp) { expect(p.net).toBe(0); expect(p.ders).toBe(1); expect(p.kaynak).not.toBeNull(); }
      const [ayar] = await sahip<{ deger: unknown }[]>`SELECT deger FROM sistem.ayar WHERE anahtar = 'telafi.gecerlilik_gun'`;
      const gun = typeof ayar?.deger === "number" ? ayar.deger : 30;
      for (const p of tp) expect(Math.abs((p.bitis.getTime() - Date.now()) / 86_400_000 - gun)).toBeLessThan(0.1);
      // Sonradan tekrar çağrı: yine değişmez
      const t = await istek("POST", `/ders-oturumlari/${o.id}/iptal`, r.planlama!, { gerekce: GEREKCE });
      expect(t.json().telafiSayisi).toBe(0);
      expect(await hesap(ids)).toEqual(sonra1);
    }, 90_000);

    it("A2 yapamadım ve plan itirazı: telafi +1, iade yok, hak toplamı korunur; yoklama düzeltme + tamamlama hiçbir defter satırı yazmaz (öğrenci bazında toplam)", async () => {
      // yapamadım
      const y = await kurulu(2);
      const yid = y.rv.map((x) => x.og.id);
      const yOnce = await hesap(yid);
      const ym = await istek("POST", `/ogretmen/dersler/${y.o.id}/yapamadim`, y.h.ogretmen.kid, { gerekce: "Hastayım" });
      expect(ym.statusCode, ym.body).toBe(200);
      const yS = await hesap(yid);
      expect(yS.m.telafi).toEqual({ n: 2, t: 2 }); expect(yS.m.iade).toBeUndefined(); expect(yS.toplam).toBe(yOnce.toplam + 2);
      // plan itirazı
      const p = await kurulu(2);
      const pid = p.rv.map((x) => x.og.id);
      expect((await istek("PUT", `/ders-oturumlari/${p.o.id}`, r.planlama!, { surum: await surum(p.o.id), baslangicAt: sonra(110) })).statusCode).toBe(200);
      const pOnce = await hesap(pid);
      const it = await istek("POST", `/randevularim/${p.rv[0]!.id}/plan-itirazi`, p.rv[0]!.og.kid, {});
      expect(it.statusCode, it.body).toBe(200);
      const pS = await hesap(pid);
      expect(pS.m.telafi).toEqual({ n: 1, t: 1 }); expect(pS.m.iade).toBeUndefined(); expect(pS.toplam).toBe(pOnce.toplam + 1);
      const tp = await telafiPaketleri([p.rv[0]!.og.id]);
      expect(tp).toHaveLength(1); expect(tp[0]!.net).toBe(0);
      // yoklama + düzeltme: sıfır satır
      const t = await kurulu(2);
      const tid = t.rv.map((x) => x.og.id);
      const tOnce = await hesap(tid);
      await zamanla(t.o.id, 30);
      expect((await istek("POST", `/ogretmen/dersler/${t.o.id}/tamamla`, t.h.ogretmen.kid, { yoklama: hepsi(t.rv) })).statusCode).toBe(200);
      expect(await hesap(tid)).toEqual(tOnce);
      for (const durum of ["katilmadi", "gec_katildi", "katildi", "katilmadi"]) {
        const dz = await istek("POST", `/ders-oturumlari/${t.o.id}/yoklama-duzelt`, r.planlama!, { gerekce: GEREKCE, yoklama: hepsi(t.rv, durum) });
        expect(dz.statusCode, dz.body).toBe(200);
      }
      expect(await hesap(tid)).toEqual(tOnce);
    }, 120_000);

    it("A3 akademi_app kilitleri (0015): duzeltme/fark/acilis/aktarim_giris, randevusuz telafi ve UPDATE/DELETE hak_defteri reddedilir; ders.yoklama UPDATE/DELETE reddedilir", async () => {
      const { rv } = await kurulu(1);
      const p = rv[0]!.paket;
      const dene = async (f: () => Promise<unknown>) => { try { await f(); return "KABUL"; } catch (e) { return (e as { code?: string }).code ?? "HATA"; } };
      for (const tur of ["duzeltme", "fark", "acilis", "aktarim_giris"]) {
        expect(await dene(() => sql`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, neden) VALUES (${p}, ${tur}, 5, 'qa')`), tur).not.toBe("KABUL");
      }
      expect(await dene(() => sql`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, neden) VALUES (${p}, 'telafi', 1, 'qa')`), "randevusuz telafi").not.toBe("KABUL");
      expect(await dene(() => sql`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, neden) VALUES (${p}, 'verildi', 50, 'qa')`), "verildi").not.toBe("KABUL");
      expect(await dene(() => sql`UPDATE paket.hak_defteri SET adet = 99 WHERE ogrenci_paketi_id = ${p}`)).toBe("42501");
      expect(await dene(() => sql`DELETE FROM paket.hak_defteri WHERE ogrenci_paketi_id = ${p}`)).toBe("42501");
      expect(await dene(() => sql`UPDATE ders.yoklama SET durum = 'katildi' WHERE randevu_id = ${rv[0]!.id}`)).not.toBe("KABUL");
      expect(await dene(() => sql`DELETE FROM ders.yoklama WHERE randevu_id = ${rv[0]!.id}`)).not.toBe("KABUL");
      expect((await hesap([rv[0]!.og.id])).toplam).toBe(3);
    }, 60_000);
  });

  // ---------------------------------------------------------------- B. Yetki / sızıntı
  describe("B. yetki ve sızıntı", () => {
    const KOK_KAYNAK = { ogrenci: ["randevu.kendi.goruntule", "randevu.kendi.olustur", "randevu.kendi.iptal"] };
    void KOK_KAYNAK;
    const izinKumesi = (rol: string): Set<string> => {
      if (rol === "ogretmen") return new Set(turIzinleri("ogretmen"));
      if (rol === "veli") return new Set(turIzinleri("veli"));
      if (rol === "ogrenci") return new Set(turIzinleri("ogrenci"));
      return new Set(personelRolIzinleri(rol as never));
    };
    it("B1 rol matrisi: 12 yeni uç x 8 rol; izni olmayan her zaman 403, izni olan hiçbir zaman 403/5xx (gerçek durum DB izinleri ile aynı sonucu verir)", async () => {
      const k = await kurulu(1);
      const OGR = k.rv[0]!.og;
      const U = (s: string) => s.replace("{id}", k.o.id);
      const uclar: { ad: string; y: "GET" | "POST" | "PUT"; url: string; govde?: unknown; izin: string[] }[] = [
        { ad: "ogretmen program", y: "GET", url: "/ogretmen/dersler", izin: ["oturum.kendi.goruntule"] },
        { ad: "ogretmen ayrinti", y: "GET", url: U("/ogretmen/dersler/{id}"), izin: ["oturum.kendi.goruntule"] },
        { ad: "ogretmen tamamla", y: "POST", url: U("/ogretmen/dersler/{id}/tamamla"), govde: { yoklama: [] }, izin: ["yoklama.kendi.gir"] },
        { ad: "yapamadim onizleme", y: "GET", url: U("/ogretmen/dersler/{id}/yapamadim-onizleme"), izin: ["oturum.kendi.yapamadi"] },
        { ad: "yapamadim", y: "POST", url: `/ogretmen/dersler/${YOK}/yapamadim`, govde: { gerekce: "x yok" }, izin: ["oturum.kendi.yapamadi"] },
        { ad: "personel tamamla", y: "POST", url: `/ders-oturumlari/${YOK}/tamamla`, govde: { yoklama: [] }, izin: ["yoklama.duzenle"] },
        { ad: "yoklama-duzelt", y: "POST", url: `/ders-oturumlari/${YOK}/yoklama-duzelt`, govde: { gerekce: GEREKCE, yoklama: [] }, izin: ["yoklama.duzenle"] },
        { ad: "is-listesi", y: "GET", url: "/is-listesi", izin: ["takvim.goruntule"] },
        { ad: "iptal-onizleme", y: "GET", url: U("/ders-oturumlari/{id}/iptal-onizleme"), izin: ["takvim.duzenle"] },
        { ad: "etkilenenler", y: "GET", url: U("/ders-oturumlari/{id}/etkilenenler"), izin: ["takvim.goruntule", "randevu.goruntule"] },
        { ad: "degisiklik-onizleme", y: "POST", url: U("/ders-oturumlari/{id}/degisiklik-onizleme"), govde: {}, izin: ["takvim.duzenle", "randevu.goruntule"] },
        { ad: "plan-itirazi", y: "POST", url: `/randevularim/${YOK}/plan-itirazi`, govde: {}, izin: ["randevu.kendi.iptal"] },
      ];
      const roller: [string, string][] = [
        ["super_yonetici", r.super_yonetici!], ["yonetici", r.yonetici!], ["planlama", r.planlama!], ["destek", r.destek!], ["finans", r.finans!],
        ["ogretmen", r.ogretmen!], ["veli", r.veli!], ["ogrenci", OGR.kid!],
      ];
      const ihlal: string[] = [];
      for (const u of uclar) {
        for (const [rol, id] of roller) {
          const ks = izinKumesi(rol);
          const izinli = u.izin.every((i) => ks.has(i));
          const x = await istek(u.y, u.url, id, u.govde);
          if (x.statusCode >= 500) ihlal.push(`${u.ad}/${rol}: 5xx`);
          if (!izinli && x.statusCode !== 403) ihlal.push(`${u.ad}/${rol}: izin yok ama ${x.statusCode}`);
          if (izinli && x.statusCode === 403) ihlal.push(`${u.ad}/${rol}: izin var ama 403`);
        }
        const anon = await istek(u.y, u.url, null, u.govde);
        if (anon.statusCode !== 401) ihlal.push(`${u.ad}/anonim: ${anon.statusCode}`);
      }
      expect(ihlal).toEqual([]);
    }, 120_000);

    const TEHLIKELI = /link|zoom|telefon|eposta|e-posta|dogum|veli\b|paket|odeme|kullaniciId|ogrenciId|constraint|detail|schema|table|stack/i;
    function tara(v: unknown, yol = "$", bul: string[] = []): string[] {
      if (Array.isArray(v)) v.forEach((x, i) => tara(x, `${yol}[${i}]`, bul));
      else if (v && typeof v === "object") for (const [a, b] of Object.entries(v)) { if (TEHLIKELI.test(a)) bul.push(`${yol}.${a}`); tara(b, `${yol}.${a}`, bul); }
      else if (typeof v === "string" && (/zoom\.us|@ornek\.test|\+905\d{9}|violates|constraint|DETAIL/i.test(v))) bul.push(`${yol}=${v.slice(0, 40)}`);
      return bul;
    }
    it("B2 öğretmen yanıtları (başarı ve hata gövdeleri): bağlantı, telefon, e-posta, doğum, veli, paket, ödeme, öğrenci/kullanıcı kimliği, kısıt/DETAIL yok; yabancı ders 404 baytları olmayan dersle aynı", async () => {
      const { h, o, rv } = await kurulu(2);
      const yabanci = await kurulu(1);
      const og = h.ogretmen.kid;
      const yanitlar = [
        await istek("GET", "/ogretmen/dersler?hafta=" + new Date(Date.now() + 100 * SAAT).toISOString().slice(0, 10), og),
        await istek("GET", `/ogretmen/dersler/${o.id}`, og),
        await istek("GET", `/ogretmen/dersler/${o.id}/yapamadim-onizleme`, og),
        await istek("POST", `/ogretmen/dersler/${o.id}/tamamla`, og, { yoklama: hepsi(rv) }), // DERS_BASLAMADI
        await istek("POST", `/ogretmen/dersler/${o.id}/tamamla`, og, { yoklama: [] }),
        await istek("POST", `/ogretmen/dersler/${o.id}/tamamla`, og, { yoklama: [{ randevuId: YOK, durum: "katildi" }] }),
      ];
      await zamanla(o.id, 30);
      yanitlar.push(await istek("POST", `/ogretmen/dersler/${o.id}/tamamla`, og, { yoklama: [hepsi(rv)[0]!] })); // KATILIM_EKSIK
      yanitlar.push(await istek("POST", `/ogretmen/dersler/${o.id}/tamamla`, og, { yoklama: hepsi(rv) }));
      yanitlar.push(await istek("POST", `/ogretmen/dersler/${o.id}/yapamadim`, og, { gerekce: "tamamlandı sonrası" }));
      for (const y of yanitlar) {
        expect(y.statusCode, y.body).toBeLessThan(500);
        expect(tara(y.json()), y.body).toEqual([]);
      }
      const a = await istek("GET", `/ogretmen/dersler/${yabanci.o.id}`, og);
      const b = await istek("GET", `/ogretmen/dersler/${YOK}`, og);
      expect(a.statusCode).toBe(404); expect(a.body).toBe(b.body);
      for (const [y, u, g] of [["POST", "tamamla", { yoklama: [] }], ["POST", "yapamadim", { gerekce: "xx yy" }], ["GET", "yapamadim-onizleme", undefined]] as const) {
        const a2 = await istek(y, `/ogretmen/dersler/${yabanci.o.id}/${u}`, og, g);
        const b2 = await istek(y, `/ogretmen/dersler/${YOK}/${u}`, og, g);
        expect(a2.statusCode, u).toBe(404); expect(a2.body, u).toBe(b2.body);
      }
      expect((await istek("GET", `/ders-oturumlari/${yabanci.o.id}`, yabanci.h.ogretmen.kid)).statusCode).toBeGreaterThanOrEqual(400); // öğretmen yönetim ucuna giremez
    }, 90_000);

    it("B3 iş listesi: yetkisiz kalem görünmez (yalnız takvim -> yapamadı/planı değişti türü yok); kalemlerde öğrenci verisi yok; etkilenenler telefon kapısı + denetimde değer yok", async () => {
      const k = await kurulu(2);
      await istek("POST", `/ders-oturumlari/${k.o.id}/iptal`, r.planlama!, { gerekce: GEREKCE });
      const dar = await istek("GET", "/is-listesi", gecici.kid); // takvim+randevu (telefonsuz)
      expect(dar.statusCode).toBe(200);
      expect(tara(dar.json())).toEqual([]);
      const tum = await istek("GET", "/is-listesi", r.planlama!);
      expect(tum.statusCode).toBe(200);
      expect(tara(tum.json())).toEqual([]);
      // telefon kapısı
      const dt = await istek("GET", `/ders-oturumlari/${k.o.id}/etkilenenler`, gecici.kid);
      expect(dt.statusCode, dt.body).toBe(200);
      for (const o of dt.json().ogrenciler as Record<string, unknown>[]) { expect("telefon" in o).toBe(false); expect("telefonKaynagi" in o).toBe(false); }
      for (const rol of ["ogretmen", "veli"]) expect((await istek("GET", `/ders-oturumlari/${k.o.id}/etkilenenler`, r[rol])).statusCode).toBe(403);
      const fin = await istek("GET", `/ders-oturumlari/${k.o.id}/etkilenenler`, r.finans!); // randevu.goruntule var, ogretmen.goruntule yok: telefonsuz
      if (fin.statusCode === 200) for (const o of fin.json().ogrenciler as Record<string, unknown>[]) expect("telefon" in o).toBe(false);
      expect((await istek("GET", `/ders-oturumlari/${k.o.id}/etkilenenler`, k.rv[0]!.og.kid)).statusCode).toBe(403);
      const tk = await istek("GET", `/ders-oturumlari/${k.o.id}/etkilenenler`, r.destek!);
      expect(tk.statusCode, tk.body).toBe(200);
      const telefonlar = (tk.json().ogrenciler as { telefon: string }[]).map((x) => x.telefon);
      expect(telefonlar.every((t) => /^\+90/.test(t))).toBe(true);
      const dn = await sahip<{ s: string }[]>`SELECT row_to_json(d)::text AS s FROM sistem.denetim_kaydi d WHERE nesne_id = ${k.o.id}`;
      expect(dn.length).toBeGreaterThan(0);
      for (const x of dn) for (const t of telefonlar) expect(x.s.includes(t)).toBe(false);
      expect(dn.some((x) => x.s.includes("etkilenenler_goruntulendi"))).toBe(true);
    }, 90_000);

    it("B4 Idempotency-Key: yeni uçlarda zorunlu; başka aktörün anahtarı onun yanıtını SIZDIRMAZ (kendi sonucunu alır)", async () => {
      const a = await kurulu(1);
      const b = await kurulu(1);
      for (const [url, aktor, g] of [
        [`/ogretmen/dersler/${a.o.id}/yapamadim`, a.h.ogretmen.kid, { gerekce: "xx yy" }],
        [`/ogretmen/dersler/${a.o.id}/tamamla`, a.h.ogretmen.kid, { yoklama: [] }],
        [`/ders-oturumlari/${a.o.id}/yoklama-duzelt`, r.planlama!, { gerekce: GEREKCE, yoklama: [] }],
        [`/ders-oturumlari/${a.o.id}/tamamla`, r.planlama!, { yoklama: [] }],
        [`/randevularim/${a.rv[0]!.id}/plan-itirazi`, a.rv[0]!.og.kid, {}],
      ] as const) expect((await istek("POST", url, aktor, g, null)).statusCode, url).toBe(400);
      const K = randomUUID();
      const ya = await istek("POST", `/ogretmen/dersler/${a.o.id}/yapamadim`, a.h.ogretmen.kid, { gerekce: "A öğretmeninin gerekçesi" }, K);
      expect(ya.statusCode, ya.body).toBe(200);
      const yb = await istek("POST", `/ogretmen/dersler/${b.o.id}/yapamadim`, b.h.ogretmen.kid, { gerekce: "B öğretmeninin gerekçesi" }, K);
      expect(yb.statusCode, yb.body).toBe(200);
      expect(yb.json().ders.id).toBe(b.o.id);
      expect(yb.body.includes(a.o.id)).toBe(false);
      expect(await randevuDurum(b.rv[0]!.id)).toBe("telafi_bekliyor");
      // B'nin anahtarı A'nın dersine karşı (öğretmen B yabancı ders): 404, A'nın yanıtı dönmez
      const x = await istek("POST", `/ogretmen/dersler/${a.o.id}/yapamadim`, b.h.ogretmen.kid, { gerekce: "çalıntı anahtar" }, K);
      expect(x.body.includes(a.o.id)).toBe(false);
      expect(x.statusCode).not.toBe(200);
    }, 90_000);

    it("B5 yönetim yoklaması 'kendi kaydı' kontrolü: yoklama-duzelt ve tamamla personelin kendi öğrenci kaydına izin veriyor mu (risk kanıtı)", async () => {
      const kendi = await kullanici("planlama");
      const h = await hazirla();
      const o = await ders(h, { baslangicAt: sonra(100) });
      const ben = await ogrenci({ kid: kendi.id });
      const diger = await ogrenci();
      const pb = await paket(ben.id);
      const cb = await istek("POST", "/randevular", r.planlama!, { oturumId: o.id, ogrenciId: ben.id });
      expect(cb.statusCode, cb.body).toBe(201);
      const rb: Rv = { id: cb.json().randevu.id, paket: pb, og: ben };
      const rd = await randevu(o.id, diger);
      await zamanla(o.id, 30);
      const x = await istek("POST", `/ders-oturumlari/${o.id}/tamamla`, kendi.id, { yoklama: hepsi([rb, rd]) });
      // N2: kendi kaydı olan derste yönetim yoklaması 403 (KENDI_KAYDI); yoklama-duzelt de aynı.
      ekle(`[QA B5] personel kendi öğrenci kaydını içeren dersi tamamladı: HTTP ${x.statusCode}`);
      expect(x.statusCode, x.body).toBe(403); expect(x.json().parametreler).toMatchObject({ kural: "KENDI_KAYDI" });
      const x2 = await istek("POST", `/ders-oturumlari/${o.id}/yoklama-duzelt`, kendi.id, { gerekce: GEREKCE, yoklama: hepsi([rb, rd]) });
      expect(x2.statusCode, x2.body).toBe(403);
      expect((await randevuDurum(rb.id)), "yazı olmamalı").toBe("onaylandi");
      const defter = await hesap([ben.id]);
      expect(defter.m.telafi).toBeUndefined(); // her durumda finans etkisi yok
      expect(defter.toplam).toBe(3);
    }, 60_000);

    it("B6 girdi bozma: program sorgusu, kimlik ve gövde fuzz'ı 5xx vermez (yeni uçlar)", async () => {
      const k = await kurulu(1);
      const og = k.h.ogretmen.kid;
      const kotu = ["gun=2026-02-30", "gun=abc", "hafta=zzz", "gun=2026-05-01&hafta=2026-05-04", "gun[]=1", "gun=" + "9".repeat(5000), "gun=0000-00-00", "hafta=2026-W99"];
      for (const q of kotu) { const x = await istek("GET", `/ogretmen/dersler?${q}`, og); expect(x.statusCode, q).toBeLessThan(500); }
      const idler = ["abc", "1", "../etc", "%00", "00000000-0000-0000-0000-000000000000", "g".repeat(300)];
      for (const id of idler) {
        for (const [y, u, g, a] of [
          ["GET", `/ogretmen/dersler/${id}`, undefined, og], ["POST", `/ogretmen/dersler/${id}/tamamla`, { yoklama: [] }, og], ["POST", `/ogretmen/dersler/${id}/yapamadim`, { gerekce: "xx yy" }, og],
          ["POST", `/ders-oturumlari/${id}/yoklama-duzelt`, { gerekce: GEREKCE, yoklama: [] }, r.planlama!], ["GET", `/ders-oturumlari/${id}/etkilenenler`, undefined, r.planlama!],
          ["GET", `/ders-oturumlari/${id}/iptal-onizleme`, undefined, r.planlama!], ["POST", `/ders-oturumlari/${id}/degisiklik-onizleme`, {}, r.planlama!],
          ["POST", `/randevularim/${id}/plan-itirazi`, {}, k.rv[0]!.og.kid],
        ] as const) { const x = await istek(y, u, a, g); expect(x.statusCode, `${y} ${u}`).toBeLessThan(500); expect(x.body, u).not.toMatch(/violates|syntax|invalid input|DETAIL/i); }
      }
      const govdeler: unknown[] = [
        null, [], "x", { yoklama: "x" }, { yoklama: [{ randevuId: k.rv[0]!.id, durum: "iptal" }] }, { yoklama: [{ randevuId: "abc", durum: "katildi" }] },
        { yoklama: Array.from({ length: 5000 }, () => ({ randevuId: YOK, durum: "katildi" })) }, JSON.parse('{"__proto__":{"x":1},"yoklama":[]}'), { yoklama: [], ek: 1 },
        { yoklama: [{ randevuId: k.rv[0]!.id, durum: "katildi", ek: 1 }] },
      ];
      for (const g of govdeler) for (const u of [`/ogretmen/dersler/${k.o.id}/tamamla`, `/ders-oturumlari/${k.o.id}/tamamla`]) {
        const x = await istek("POST", u, u.startsWith("/ogretmen") ? og : r.planlama!, g);
        expect(x.statusCode, u + JSON.stringify(g).slice(0, 40)).toBeLessThan(500);
      }
      for (const g of [{}, { gerekce: "" }, { gerekce: "x".repeat(5000) }, { gerekce: "ok ok", ek: 1 }, null, { gerekce: ["a"] }]) {
        const x = await istek("POST", `/ogretmen/dersler/${k.o.id}/yapamadim`, og, g);
        expect(x.statusCode, JSON.stringify(g)?.slice(0, 30)).toBeLessThan(500);
        expect(x.statusCode).not.toBe(200);
      }
      expect(await randevuDurum(k.rv[0]!.id)).toBe("onaylandi");
    }, 120_000);
  });

  // ---------------------------------------------------------------- C. Eşzamanlılık
  describe("C. eşzamanlılık", () => {
    /** Ders aralığı ile her yer tutan randevunun zaman_araligi aynı olmalı. */
    const aralikSapmasi = async (oturumId: string) => (await sahip<{ n: number }[]>`
      SELECT count(*)::int AS n FROM ders.randevu r JOIN ders.ders_oturumu o ON o.id = r.oturum_id
      WHERE r.oturum_id = ${oturumId} AND r.durum IN ('onay_bekliyor','onaylandi') AND r.zaman_araligi <> tstzrange(o.baslangic_at, o.bitis_at, '[)')`)[0]!.n;
    const hataKodlari = (yanitlar: { statusCode: number; body: string }[]) => yanitlar.map((x) => x.statusCode);

    it("C1 saat değişimi x yeni randevular x öğrenci iptali: 5xx/40P01 yok, randevu zaman aralığı ders ile tutarlı, çift hak yok (3 tur)", async () => {
      for (let tur = 0; tur < 3; tur++) {
        const k = await kurulu(2, 100);
        const adaylar = await Promise.all([0, 1, 2, 3].map(async () => { const og = await ogrenci(); await paket(og.id); return og; }));
        const sv = await surum(k.o.id);
        const yeni = sonra(110 + tur);
        const islemler = [
          istek("PUT", `/ders-oturumlari/${k.o.id}`, r.planlama!, { surum: sv, baslangicAt: yeni, telafiyeAlinacak: [] }),
          ...adaylar.map((og) => istek("POST", "/randevularim", og.kid, { oturumId: k.o.id })),
          istek("POST", `/randevularim/${k.rv[0]!.id}/iptal`, k.rv[0]!.og.kid, {}),
        ];
        const sonuc = await Promise.all(islemler);
        expect(Math.max(...hataKodlari(sonuc)), sonuc.map((x) => x.body).join("|")).toBeLessThan(500);
        expect(await aralikSapmasi(k.o.id), "randevu zaman_araligi ders ile tutarsız").toBe(0);
        const tum = await hesap([...k.rv.map((x) => x.og.id), ...adaylar.map((x) => x.id)]);
        const net = tum.m;
        // her randevu başına en çok bir pozitif (iade veya telafi) satır
        const [c] = await sahip<{ n: number }[]>`
          SELECT count(*)::int AS n FROM (SELECT randevu_id FROM paket.hak_defteri h JOIN ders.randevu r ON r.id = h.randevu_id WHERE r.oturum_id = ${k.o.id} AND h.adet > 0 GROUP BY randevu_id HAVING count(*) > 1) q`;
        expect(c!.n).toBe(0);
        void net;
      }
    }, 180_000);

    it("C2 öğretmen yapamadım x öğrenci kendi iptali x yönetim iptali: her randevu için TAM bir sonuç (iade XOR telafi), 5xx yok (4 tur)", async () => {
      for (let tur = 0; tur < 4; tur++) {
        const k = await kurulu(4, 100);
        const ids = k.rv.map((x) => x.og.id);
        const once = await hesap(ids);
        const sonuc = await Promise.all([
          istek("POST", `/ogretmen/dersler/${k.o.id}/yapamadim`, k.h.ogretmen.kid, { gerekce: "Acil durum" }),
          istek("POST", `/ders-oturumlari/${k.o.id}/iptal`, r.planlama!, { gerekce: GEREKCE }),
          ...k.rv.map((x) => istek("POST", `/randevularim/${x.id}/iptal`, x.og.kid, {})),
        ]);
        expect(Math.max(...hataKodlari(sonuc)), sonuc.map((x) => x.body).join("|")).toBeLessThan(500);
        const s = await hesap(ids);
        const iade = s.m.iade?.n ?? 0; const telafi = s.m.telafi?.n ?? 0;
        expect(iade + telafi, `iade ${iade} telafi ${telafi}`).toBe(4);
        expect(s.toplam).toBe(once.toplam + 4);
        for (const x of k.rv) { const [n] = await sahip<{ n: number }[]>`SELECT count(*)::int AS n FROM paket.hak_defteri WHERE randevu_id = ${x.id} AND adet > 0`; expect(n!.n).toBe(1); }
      }
    }, 180_000);

    it("C3 yapamadım x saat değişimi (PUT): kilit çevrimi/40P01 yok, 5xx yok, her randevu için en çok bir telafi (6 tur)", async () => {
      for (let tur = 0; tur < 6; tur++) {
        const k = await kurulu(3, 100);
        const ids = k.rv.map((x) => x.og.id);
        const sv = await surum(k.o.id);
        const sonuc = await Promise.all([
          istek("POST", `/ogretmen/dersler/${k.o.id}/yapamadim`, k.h.ogretmen.kid, { gerekce: "Acil durum" }),
          istek("PUT", `/ders-oturumlari/${k.o.id}`, r.planlama!, { surum: sv, baslangicAt: sonra(120 + tur), telafiyeAlinacak: [] }),
          istek("POST", `/ders-oturumlari/${k.o.id}/degisiklik-onizleme`, r.planlama!, { baslangicAt: sonra(130 + tur) }),
        ]);
        expect(Math.max(...hataKodlari(sonuc)), sonuc.map((x) => x.body).join("|")).toBeLessThan(500);
        const s = await hesap(ids);
        expect(s.m.telafi?.n ?? 0).toBeLessThanOrEqual(3);
        for (const x of k.rv) { const [n] = await sahip<{ n: number }[]>`SELECT count(*)::int AS n FROM paket.hak_defteri WHERE randevu_id = ${x.id} AND adet > 0`; expect(n!.n).toBeLessThanOrEqual(1); }
      }
    }, 180_000);

    it("C4 plan itirazı x yapamadım x öğrenci iptali (aynı randevu): tek sonuç, 5xx yok, çift hak yok", async () => {
      for (let tur = 0; tur < 3; tur++) {
        const k = await kurulu(2, 100);
        expect((await istek("PUT", `/ders-oturumlari/${k.o.id}`, r.planlama!, { surum: await surum(k.o.id), baslangicAt: sonra(110 + tur) })).statusCode).toBe(200);
        const ids = k.rv.map((x) => x.og.id);
        const once = await hesap(ids);
        const sonuc = await Promise.all([
          ...k.rv.flatMap((x) => [istek("POST", `/randevularim/${x.id}/plan-itirazi`, x.og.kid, {}), istek("POST", `/randevularim/${x.id}/iptal`, x.og.kid, {})]),
          istek("POST", `/ogretmen/dersler/${k.o.id}/yapamadim`, k.h.ogretmen.kid, { gerekce: "Acil durum" }),
        ]);
        expect(Math.max(...hataKodlari(sonuc)), sonuc.map((x) => x.body).join("|")).toBeLessThan(500);
        const s = await hesap(ids);
        expect((s.m.iade?.n ?? 0) + (s.m.telafi?.n ?? 0)).toBe(2);
        expect(s.toplam).toBe(once.toplam + 2);
      }
    }, 180_000);

    it("C5 paralel tamamla (öğretmen) x yönetim yoklama-duzelt x yönetim tamamla: tek yoklama sürüm kümesi, 5xx yok, defter satırı yok", async () => {
      const k = await kurulu(3);
      const ids = k.rv.map((x) => x.og.id);
      const once = await hesap(ids);
      await zamanla(k.o.id, 30);
      const sonuc = await Promise.all([
        istek("POST", `/ogretmen/dersler/${k.o.id}/tamamla`, k.h.ogretmen.kid, { yoklama: hepsi(k.rv) }),
        istek("POST", `/ders-oturumlari/${k.o.id}/yoklama-duzelt`, r.planlama!, { gerekce: GEREKCE, yoklama: hepsi(k.rv, "katilmadi") }),
        istek("POST", `/ders-oturumlari/${k.o.id}/tamamla`, r.planlama!, { yoklama: hepsi(k.rv, "gec_katildi") }),
        istek("POST", `/ogretmen/dersler/${k.o.id}/tamamla`, k.h.ogretmen.kid, { yoklama: hepsi(k.rv) }),
      ]);
      expect(Math.max(...hataKodlari(sonuc)), sonuc.map((x) => x.body).join("|")).toBeLessThan(500);
      expect(await hesap(ids)).toEqual(once);
      for (const x of k.rv) {
        const y = await sahip<{ surum: number }[]>`SELECT surum FROM ders.yoklama WHERE randevu_id = ${x.id} ORDER BY surum`;
        expect(y.map((z) => z.surum)).toEqual(y.map((_, i) => i + 1));
        const [son] = await sahip<{ durum: string }[]>`SELECT durum FROM ders.yoklama WHERE randevu_id = ${x.id} ORDER BY surum DESC LIMIT 1`;
        expect(await randevuDurum(x.id)).toBe(son!.durum === "katilmadi" ? "katilmadi" : "tamamlandi");
      }
    }, 90_000);
  });

  describe("E. kanıt yoklamaları (bulgu belgeleri)", () => {
    it("E1 PASİF öğretmen profili: program, yoklama ve 'yapamadım' hâlâ çalışıyor mu (kanıt; sonuç rapora)", async () => {
      const k = await kurulu(2);
      await sahip`UPDATE kisi.ogretmen_profili SET durum = 'pasif' WHERE id = ${k.h.ogretmen.id}`;
      const oku = await istek("GET", `/ogretmen/dersler/${k.o.id}`, k.h.ogretmen.kid);
      const y = await istek("POST", `/ogretmen/dersler/${k.o.id}/yapamadim`, k.h.ogretmen.kid, { gerekce: "pasif öğretmen denemesi" });
      ekle(`[QA E1] pasif öğretmen profili: ayrıntı HTTP ${oku.statusCode}, yapamadım HTTP ${y.statusCode}, randevu durumu ${await randevuDurum(k.rv[0]!.id)}`);
      expect(oku.statusCode).toBe(200); // okuma davranışı değişmedi
      expect(y.statusCode).toBe(404);
      expect(await randevuDurum(k.rv[0]!.id)).toBe("onaylandi");
      await zamanla(k.o.id, 30);
      const t = await istek("POST", `/ogretmen/dersler/${k.o.id}/tamamla`, k.h.ogretmen.kid, { yoklama: hepsi(k.rv) });
      expect(t.statusCode).toBe(404);
      const on = await istek("GET", `/ogretmen/dersler/${k.o.id}/yapamadim-onizleme`, k.h.ogretmen.kid);
      expect(on.statusCode).toBe(404);
    }, 60_000);

    it("E2 öğretmen ders başladıktan/bittikten SONRA (pencere içinde, yoklama girmeden) 'yapamadım' ile tüm katılımcılara telafi üretebiliyor mu (finans kanıtı)", async () => {
      const k = await kurulu(3);
      await zamanla(k.o.id, 60 + 120); // 3 saat önce başladı, 2 saat önce bitti
      const ids = k.rv.map((x) => x.og.id);
      const once = await hesap(ids);
      const y = await istek("POST", `/ogretmen/dersler/${k.o.id}/yapamadim`, k.h.ogretmen.kid, { gerekce: "ders yapıldı ama yapamadım diyorum" });
      const s = await hesap(ids);
      ekle(`[QA E2] bitmiş dersten sonra yapamadım: HTTP ${y.statusCode}, hak toplamı ${once.toplam} -> ${s.toplam}`);
      expect(y.statusCode, y.body).toBe(400);
      expect(y.json().parametreler).toMatchObject({ kural: "DERS_BASLADI_YONETIM_GEREKLI" });
      expect(s.toplam).toBe(once.toplam);
      expect((await istek("GET", `/ogretmen/dersler/${k.o.id}/yapamadim-onizleme`, k.h.ogretmen.kid)).statusCode).toBe(400);
      // yönetim yolu başlamış derste de çalışır
      const yi = await istek("POST", `/ders-oturumlari/${k.o.id}/iptal`, r.planlama!, { gerekce: GEREKCE });
      expect(yi.statusCode, yi.body).toBe(200); expect(yi.json().telafiSayisi).toBe(3);
      expect((await hesap(ids)).toplam).toBe(once.toplam + 3);
    }, 60_000);

    it("Y1 başlamadan önce öğretmen 'yapamadım' diyebilir; neden alanı kaynağı taşır (N3) ve yapamadım/plan itirazı etkilenenler listesinde görünür (N4)", async () => {
      const k = await kurulu(2, 100);
      const y = await istek("POST", `/ogretmen/dersler/${k.o.id}/yapamadim`, k.h.ogretmen.kid, { gerekce: "Hastayım" });
      expect(y.statusCode, y.body).toBe(200); expect(y.json().telafiSayisi).toBe(2);
      const nedenler = await sahip<{ neden: string }[]>`SELECT h.neden FROM paket.hak_defteri h JOIN ders.randevu r ON r.id = h.randevu_id WHERE r.oturum_id = ${k.o.id} AND h.tur = 'telafi'`;
      expect(nedenler.map((x) => x.neden)).toEqual(["ogretmen_yapamadi", "ogretmen_yapamadi"]);
      const p = await kurulu(2, 100);
      expect((await istek("PUT", `/ders-oturumlari/${p.o.id}`, r.planlama!, { surum: await surum(p.o.id), baslangicAt: sonra(110) })).statusCode).toBe(200);
      const it = await istek("POST", `/randevularim/${p.rv[0]!.id}/plan-itirazi`, p.rv[0]!.og.kid, {});
      expect(it.statusCode, it.body).toBe(200);
      const [nd] = await sahip<{ neden: string }[]>`SELECT neden FROM paket.hak_defteri WHERE randevu_id = ${p.rv[0]!.id} AND tur = 'telafi'`;
      expect(nd!.neden).toBe("plan_itirazi");
      const et = await istek("GET", `/ders-oturumlari/${p.o.id}/etkilenenler`, r.planlama!);
      expect(et.statusCode, et.body).toBe(200);
      const l = et.json().ogrenciler ?? et.json().etkilenenler ?? et.json();
      expect(JSON.stringify(l)).toContain("plan_itirazi");
    }, 90_000);
  });

  // ---------------------------------------------------------------- D. İş kuralları
  describe("D. iş kuralları", () => {
    const kalemler = (turler: ("yoklama_eksik" | "min_alti" | "yapamadi" | "plan_degisti")[]) =>
      aktorIslemiKur(sql)({ aktorId: r.planlama! }, (tx) => d.isListesi.kalemler({ turler, girmeSaat: 24, minKontrolSaat: 24, geriGun: 14, yoklamaGeriGun: 30, limit: 1_000_000 }, tx));

    it("D1 iş listesi eşikleri: min altı 23 saat içeride var / 25 saatte yok; boş geçmiş ders 'yoklama eksik' sayi=0 kalemi olarak kalıyor (gürültü kanıtı)", async () => {
      const h = await hazirla();
      const yakin = await ders(h, { baslangicAt: sonra(23), min: 3, max: 6 });
      const uzak = await ders(h, { baslangicAt: sonra(25), min: 3, max: 6 });
      const bos = await ders(h, { baslangicAt: sonra(100) });
      await zamanla(bos.id, 60 * 24 * 40); // 40 gün önce, hiç randevu yok
      const ml = (await kalemler(["min_alti"])).map((x) => x.oturumId);
      expect(ml).toContain(yakin.id); expect(ml).not.toContain(uzak.id);
      const ye = (await kalemler(["yoklama_eksik"])).find((x) => x.oturumId === bos.id);
      ekle(`[QA D1] 40 gün önceki, randevusuz yayında ders iş listesinde: ${ye ? `VAR (sayi=${ye.sayi}, sureGecti=${ye.sureGecti})` : "yok"}`);
      expect(ye).toBeUndefined(); // N1: öğrencisiz ders kalem üretmez
      const h2 = await hazirla(); const eski = await ders(h2, { baslangicAt: sonra(110) }); await randevu(eski.id, await ogrenci());
      await zamanla(eski.id, 60 * 24 * 40); // 40 gün önce, öğrencili ama 30 günden eski
      expect((await kalemler(["yoklama_eksik"])).some((x) => x.oturumId === eski.id)).toBe(false);
      // sınır: bitiş şimdi-24h-1dk => sureGecti, şimdi-23h => değil
      const a = await ders(h, { baslangicAt: sonra(120) }); const b = await ders(h, { baslangicAt: sonra(130) });
      await randevu(a.id, await ogrenci()); await randevu(b.id, await ogrenci());
      await zamanla(a.id, 60 + 24 * 60 + 1); await zamanla(b.id, 60 + 23 * 60);
      const li = await kalemler(["yoklama_eksik"]);
      expect(li.find((x) => x.oturumId === a.id)).toMatchObject({ sayi: 1, sureGecti: true });
      expect(li.find((x) => x.oturumId === b.id)).toMatchObject({ sayi: 1, sureGecti: false });
    }, 90_000);

    it("D2 süresi geçen ders öğretmen için yazılamaz ve 'Tamamlandı' sayılmaz (durum yayinda kalır); yönetim girişi dersi tamamlar; iş listesinden düşer", async () => {
      const k = await kurulu(2);
      await zamanla(k.o.id, 60 + 24 * 60 + 5);
      const og = k.h.ogretmen.kid;
      const t = await istek("POST", `/ogretmen/dersler/${k.o.id}/tamamla`, og, { yoklama: hepsi(k.rv) });
      expect(t.statusCode).toBe(400); expect(t.json().parametreler).toMatchObject({ kural: "YOKLAMA_SURESI_GECTI" });
      const y = await istek("POST", `/ogretmen/dersler/${k.o.id}/yapamadim`, og, { gerekce: "geç kaldım" });
      expect(y.statusCode).toBe(400);
      const g = (await istek("GET", `/ogretmen/dersler/${k.o.id}`, og)).json();
      expect(g.ders.durum).toBe("yayinda"); expect(g.ders.eylemler).toEqual({ yoklamaGirilebilir: false, yapamadim: false, derseGir: false });
      expect((await kalemler(["yoklama_eksik"])).some((x) => x.oturumId === k.o.id)).toBe(true);
      const dz = await istek("POST", `/ders-oturumlari/${k.o.id}/yoklama-duzelt`, r.planlama!, { gerekce: GEREKCE, yoklama: hepsi(k.rv) });
      expect(dz.statusCode, dz.body).toBe(200); expect(dz.json().ders.durum).toBe("tamamlandi");
      expect((await kalemler(["yoklama_eksik"])).some((x) => x.oturumId === k.o.id)).toBe(false);
    }, 60_000);

    it("D3 iş listesi 100 sınırı: eski boş dersler yeni eylem gerektiren kalemleri 'kesildi' ile gizliyor mu (sıralama kanıtı)", async () => {
      const [n] = await sahip<{ n: number }[]>`SELECT count(*)::int AS n FROM ders.ders_oturumu WHERE durum = 'yayinda' AND bitis_at <= clock_timestamp()`;
      const liste = await istek("GET", "/is-listesi", r.planlama!);
      const ye = (liste.json().kalemler as { tur: string; sayi: number }[]).filter((x) => x.tur === "yoklama_eksik");
      ekle(`[QA D3] yayında+geçmiş ders: ${n!.n}; iş listesi yoklama_eksik: ${ye.length} (sayi=0 olan: ${ye.filter((x) => x.sayi === 0).length}); kesildi=${liste.json().kesildi}`);
      expect(liste.statusCode).toBe(200);
      expect(ye.filter((x) => x.sayi === 0)).toEqual([]);
    }, 60_000);

    it("D4 plan itirazı: 24 saat içi saat değişimi gerekçesiz reddedilir; itiraz ders başladıktan sonra OTURUM_BASLAMIS; sınır (başlangıç = şimdi)", async () => {
      const k = await kurulu(1, 10);
      const g = await istek("PUT", `/ders-oturumlari/${k.o.id}`, r.planlama!, { surum: await surum(k.o.id), baslangicAt: sonra(12) });
      expect(g.statusCode).toBe(400);
      const g2 = await istek("PUT", `/ders-oturumlari/${k.o.id}`, r.planlama!, { surum: await surum(k.o.id), baslangicAt: sonra(12), gerekce: GEREKCE });
      expect(g2.statusCode, g2.body).toBe(200);
      await zamanla(k.o.id, 1);
      const it = await istek("POST", `/randevularim/${k.rv[0]!.id}/plan-itirazi`, k.rv[0]!.og.kid, {});
      expect(it.statusCode).toBe(400); expect(it.json().parametreler).toMatchObject({ kural: "OTURUM_BASLAMIS" });
      expect(await randevuDurum(k.rv[0]!.id)).toBe("onaylandi");
    }, 60_000);
  });
});
