import { randomInt, randomUUID } from "node:crypto";
import { resolve } from "node:path";
import type { FastifyInstance } from "fastify";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { iadeHesapla, type HakSatiri } from "@akademi/shared";
import { havuzOlustur, type Sql } from "../src/cekirdek/db";
import type { YetkiKimligi } from "../src/cekirdek/yetki";
import { buildApp } from "../src/app";
import { type Depolar, pgDepolari } from "../src/depolar";
import type { KodGonderici } from "../src/moduller/kimlik/kod-gonderici";
import type { OturumAyarlari } from "../src/moduller/kimlik/oturum-servis";
import { parolaOzetle } from "../src/moduller/kimlik/parola";

// Faz 2 dilim 4 kabul ölçütü: ekip/faz2/03_iade_duzeltme.md; kapı P3, P7-P11, P15, Y16, Y17. Gerçek PostgreSQL (uygulama rolü; sahip bağlantısı yalnız fikstür ve sınama).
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
if (!SAHIP_URL) console.warn("[iade-pg.test] DATABASE_TEST_URL/DATABASE_MIGRATE_URL yok: gerçek PostgreSQL testleri ATLANDI.");

const COK = { limit: 1_000_000, pencereSn: 900 };
const AYAR: Partial<OturumAyarlari> = {
  sinirlar: { giris_hesap: COK, giris_hesap_ip: COK, giris_ip: COK, kod_ip: COK, yeniden_hesap: COK, davet_ip: COK, kod_telefon: COK, parola_ip: COK, parola_hesap: COK },
};
const yeniTelefon = () => `+905${String(randomInt(1e9)).padStart(9, "0")}`;
const yeniEposta = () => `i.${randomUUID().slice(0, 12)}@ornek.test`;
const benzersiz = (on: string) => `${on} ${randomUUID().slice(0, 8)}`;
const GEREKCE = "Test gerekçesi";
const ZOOM = "https://zoom.us/j/1234567890";
const SAAT = 3_600_000;
const sonra = (saat: number) => new Date(Date.now() + saat * SAAT).toISOString();

class Gonderici implements KodGonderici {
  readonly yalnizGelistirme = false;
  async gonder() { /* kod kullanılmıyor */ }
}

interface Paket { ogrenci: { id: string; kid: string }; paketId: string; odemeId: string; satisId: string; brans: string }

describe.skipIf(!SAHIP_URL)("para iadesi ve hak düzeltme: iki kişi onayı (gerçek PostgreSQL, uygulama rolü)", () => {
  let sql: Sql;
  let sahip: postgres.Sql;
  let d: Depolar;
  let app: FastifyInstance;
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
  const istek = (yontem: "GET" | "POST" | "PUT", url: string, aktor: string | null | undefined, govde?: unknown, ek: { reauth?: boolean } = {}) =>
    app.inject({
      method: yontem, url,
      headers: {
        ...(aktor ? { "x-test-kullanici": aktor, "x-test-reauth": ek.reauth === false ? "0" : "1" } : {}),
        ...(yontem === "POST" ? { "idempotency-key": randomUUID() } : {}),
      },
      ...(govde === undefined ? {} : { payload: govde as never }),
    });

  async function ogrenci() {
    const kid = await kullanici("ogrenci");
    const [p] = await sahip<{ id: string }[]>`
      INSERT INTO kisi.ogrenci_profili (kullanici_id, ad, soyad, dogum_tarihi, hesap_durumu) VALUES (${kid}, ${"Öğr" + randomUUID().slice(0, 6)}, 'Deneme', DATE '2005-01-01', 'aktif') RETURNING id`;
    return { kid, id: p!.id };
  }
  const bransEkle = async () => (await istek("POST", "/branslar", r.planlama!, { ad: benzersiz("Branş") })).json().brans as { id: string };
  /** Satış + onay (yönetici satar, Finans onaylar) -> öğrenci paketi. `indirim` kuruş (indirimli satışta net = liste - indirim). */
  async function paketHazir(ek: { dersSayisi?: number; fiyatKurus?: number; indirimKurus?: number; ogr?: { id: string; kid: string }; brans?: string; gecerlilikGun?: number } = {}): Promise<Paket> {
    const brans = ek.brans ?? (await bransEkle()).id;
    const p = await istek("POST", "/paketler", r.yonetici!, {
      ad: benzersiz("Paket"), tur: "grup", bransId: brans, dersSayisi: ek.dersSayisi ?? 8, gecerlilikGun: ek.gecerlilikGun ?? 90, fiyatKurus: ek.fiyatKurus ?? 800_000,
    });
    expect(p.statusCode, p.body).toBe(201);
    const og = ek.ogr ?? await ogrenci();
    const s = await istek("POST", "/satislar", r.yonetici!, {
      ogrenciId: og.id, paketTanimiId: p.json().paket.id, yontem: "havale", ...(ek.indirimKurus ? { indirimKurus: ek.indirimKurus, indirimGerekce: GEREKCE } : {}),
    });
    expect(s.statusCode, s.body).toBe(201);
    const satis = s.json().satis as { id: string; odeme: { id: string } };
    const o = await istek("POST", `/odemeler/${satis.odeme.id}/onayla`, r.finans!, {});
    expect(o.statusCode, o.body).toBe(200);
    return { ogrenci: og, paketId: o.json().satis.odeme.ogrenciPaketiId as string, odemeId: satis.odeme.id, satisId: satis.id, brans };
  }
  const talepAc = (paketId: string, istenen?: number, aktor = r.finans!) =>
    istek("POST", "/iadeler", aktor, { ogrenciPaketiId: paketId, gerekce: GEREKCE, ...(istenen === undefined ? {} : { istenenDers: istenen }) });
  type Talep = { id: string; durum: string; istenenDers: number; hesapKurus: number };
  const acik = async (paketId: string, istenen?: number): Promise<Talep> => {
    const c = await talepAc(paketId, istenen);
    expect(c.statusCode, c.body).toBe(201);
    return c.json().iade as Talep;
  };
  const onayla = (id: string, aktor = r.yonetici!) => istek("POST", `/iadeler/${id}/onayla`, aktor, {});
  const tamamla = (id: string, aktor = r.finans!, ref = "BNK-REF-1") => istek("POST", `/iadeler/${id}/tamamla`, aktor, { bankaReferansi: ref });
  /** Tam akış: talep (Finans) -> onay (Yönetici) -> tamamla (Finans). */
  const tamIade = async (paketId: string, istenen?: number) => {
    const t = await acik(paketId, istenen);
    expect((await onayla(t.id)).statusCode).toBe(200);
    const c = await tamamla(t.id);
    expect(c.statusCode, c.body).toBe(200);
    return t;
  };
  const defter = (paketId: string) => sahip<{ tur: string; adet: number; tutar_kurus: string | null }[]>`
    SELECT tur, adet, tutar_kurus::text FROM paket.hak_defteri WHERE ogrenci_paketi_id = ${paketId} ORDER BY olusma_at, id`;
  const bakiye = async (paketId: string) => (await sahip<{ b: number }[]>`SELECT bakiye::int AS b FROM paket.hak_bakiye WHERE ogrenci_paketi_id = ${paketId}`)[0]!.b;
  const odemeDurum = async (id: string) => (await sahip<{ durum: string }[]>`SELECT durum FROM paket.odeme WHERE id = ${id}`)[0]!.durum;
  const aktorlu = <T>(aktor: string | null, fn: (tx: postgres.TransactionSql) => Promise<T>) =>
    sql.begin(async (tx) => {
      if (aktor) await tx`SELECT set_config('app.aktor_id', ${aktor}, true)`;
      return fn(tx);
    }) as Promise<T>;
  const kod = async (fn: () => Promise<unknown>): Promise<string> => {
    try { await fn(); return "YOK"; } catch (e) { return (e as { constraint_name?: string }).constraint_name ?? (e as { code?: string }).code ?? "?"; }
  };

  beforeAll(async () => {
    sql = havuzOlustur({ url: URL_!, enFazla: 25 });
    sahip = postgres(SAHIP_URL!, { max: 4, onnotice: () => {} });
    d = pgDepolari(sql);
    ozet = await parolaOzetle("Test-parola-1", { N: 2 ** 10, r: 8, p: 1 });
    app = await buildApp({
      sql, depolar: d, oturum: { gonderici: new Gonderici(), sql, ayarlar: AYAR },
      kimlikCozucu: (i) => { const id = i.headers["x-test-kullanici"]; return typeof id === "string" ? cozucu(id, i.headers["x-test-reauth"] !== "0") : null; },
    });
    for (const rol of ["super_yonetici", "yonetici", "planlama", "destek", "finans", "ogretmen"]) r[rol] = await kullanici(rol);
    r.super = r.super_yonetici!;
  }, 60_000);
  afterAll(async () => {
    await app?.close();
    await sql?.end({ timeout: 5 });
    await sahip?.end({ timeout: 5 });
  });

  describe("önizleme ve formül (P7, P11)", () => {
    it("önizleme: ödenen NET tutar esas (liste değil), kısmi iade, yuvarlama; istenen ders aşımı 400 IADE_DERS_ASIMI", async () => {
      const p = await paketHazir({ indirimKurus: 160_000 }); // liste 800.000, net 640.000
      const o = (await istek("GET", `/iadeler/onizleme?ogrenciPaketiId=${p.paketId}`, r.finans!)).json().onizleme;
      expect(o).toMatchObject({ odenenNetKurus: 640_000, paketDersSayisi: 8, kullanilmayanDers: 8, iadeDers: 8, iadeKurus: 640_000, kalanIadeDers: 0, formulSurumu: 1 });
      const k = (await istek("GET", `/iadeler/onizleme?ogrenciPaketiId=${p.paketId}&istenenDers=3`, r.finans!)).json().onizleme;
      expect([k.iadeDers, k.iadeKurus, k.kalanIadeDers, k.kalanIadeKurus]).toEqual([3, 240_000, 5, 400_000]);
      const fazla = await istek("GET", `/iadeler/onizleme?ogrenciPaketiId=${p.paketId}&istenenDers=9`, r.finans!);
      expect(fazla.statusCode).toBe(400);
      expect(fazla.json().parametreler.kural).toBe("IADE_DERS_ASIMI");
      expect((await istek("GET", `/iadeler/onizleme?ogrenciPaketiId=${p.paketId}&istenenDers=0`, r.finans!)).statusCode).toBe(400);
      expect((await istek("GET", `/iadeler/onizleme?ogrenciPaketiId=${randomUUID()}`, r.finans!)).statusCode).toBe(404);
      for (const rol of ["planlama", "destek", "ogretmen"]) expect((await istek("GET", `/iadeler/onizleme?ogrenciPaketiId=${p.paketId}`, r[rol]!)).statusCode, rol).toBe(403);
    });

    it("P11: açılış ve telafi hakları tabana GİRMEZ (bakiye 11 ama iade yalnız 8 ders); kullanılan ders düşer", async () => {
      const p = await paketHazir();
      await sahip`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, neden) VALUES (${p.paketId}, 'acilis', 3, 'devir')`;
      expect(await bakiye(p.paketId)).toBe(11);
      expect((await istek("GET", `/iadeler/onizleme?ogrenciPaketiId=${p.paketId}`, r.finans!)).json().onizleme).toMatchObject({ iadeDers: 8, iadeKurus: 800_000, kullanilmayanDers: 8 });
      await sahip`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, neden) VALUES (${p.paketId}, 'duzeltme', -5, 'kullanilmis say')`;
      expect((await istek("GET", `/iadeler/onizleme?ogrenciPaketiId=${p.paketId}`, r.finans!)).json().onizleme).toMatchObject({ kullanilmayanDers: 3, iadeDers: 3, iadeKurus: 300_000 });
    });

    it("P7 özellik tabanlı: SQL `paket.iade_hesapla` ile shared `iadeHesapla` birebir aynı (200 rastgele paket, rastgele kullanım, açılış ve ardışık kısmi iadeler); tam iade toplamı = ödenen net", async () => {
      for (let n = 0; n < 200; n += 1) {
        const dersSayisi = randomInt(1, 31);
        const net = BigInt(randomInt(1, 100_000_000));
        const [og] = await sahip<{ id: string }[]>`INSERT INTO kisi.ogrenci_profili (ad, soyad, dogum_tarihi) VALUES ('P7', 'Test', DATE '2000-01-01') RETURNING id`;
        const [tn] = await sahip<{ id: string }[]>`INSERT INTO paket.paket_tanimi (kod, ad, tur, ders_sayisi, gecerlilik_gun, fiyat_kurus) VALUES (${"P7-" + randomUUID().slice(0, 10)}, 'P7', 'grup', ${dersSayisi}, 90, ${net.toString()}) RETURNING id`;
        const [pk] = await sahip<{ id: string }[]>`
          INSERT INTO paket.ogrenci_paketi (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, net_tutar_kurus, baslangic_at, bitis_at) VALUES (${og!.id}, ${tn!.id}, ${dersSayisi}, ${net.toString()}, now() - interval '1 day', now() + interval '30 days') RETURNING id`;
        await sahip`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, odeme_id) VALUES (${pk!.id}, 'verildi', ${dersSayisi}, ${randomUUID()})`;
        const acilis = randomInt(0, 4);
        if (acilis > 0) await sahip`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, neden) VALUES (${pk!.id}, 'acilis', ${acilis}, 'devir')`;
        const kullanilan = randomInt(0, dersSayisi + 1);
        if (kullanilan > 0) await sahip`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, neden) VALUES (${pk!.id}, 'duzeltme', ${-kullanilan}, 'kullanim')`;
        for (let adim = 0; adim < 4; adim += 1) {
          const satirlar = (await sahip<{ tur: HakSatiri["tur"]; adet: number }[]>`SELECT tur, adet FROM paket.hak_defteri WHERE ogrenci_paketi_id = ${pk!.id}`) as HakSatiri[];
          const oncekiDers = satirlar.filter((s) => s.tur === "para_iade").reduce((t, s) => t - s.adet, 0);
          const [ok] = await sahip<{ k: string }[]>`SELECT COALESCE(sum(tutar_kurus), 0)::text AS k FROM paket.hak_defteri WHERE ogrenci_paketi_id = ${pk!.id} AND tur = 'para_iade'`;
          const tam = iadeHesapla({ odenenNetKurus: net, paketDersSayisi: dersSayisi, satirlar, oncekiIadeDers: oncekiDers, oncekiIadeKurus: BigInt(ok!.k) });
          const [h] = await sahip<{ iade_ders: number; iade_kurus: string; kalan_iade_ders: number; kalan_kurus: string }[]>`SELECT iade_ders, iade_kurus::text, kalan_iade_ders, kalan_kurus::text FROM paket.iade_hesapla(${pk!.id}, NULL)`;
          expect([h!.iade_ders, h!.iade_kurus, h!.kalan_kurus], `n=${n} adim=${adim}`).toEqual([tam.iadeDers, tam.iadeKurus.toString(), tam.kalanIadeEdilebilirKurus.toString()]);
          if (tam.iadeDers === 0) break;
          const ist = randomInt(1, tam.iadeDers + 1);
          const kismi = iadeHesapla({ odenenNetKurus: net, paketDersSayisi: dersSayisi, satirlar, oncekiIadeDers: oncekiDers, oncekiIadeKurus: BigInt(ok!.k), istenenDers: ist });
          const [hk] = await sahip<{ iade_ders: number; iade_kurus: string }[]>`SELECT iade_ders, iade_kurus::text FROM paket.iade_hesapla(${pk!.id}, ${ist})`;
          expect([hk!.iade_ders, hk!.iade_kurus]).toEqual([kismi.iadeDers, kismi.iadeKurus.toString()]);
          if (kismi.iadeKurus > 0n) await sahip`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, tutar_kurus, odeme_id, neden) VALUES (${pk!.id}, 'para_iade', ${-ist}, ${kismi.iadeKurus.toString()}, ${randomUUID()}, 'p7')`;
          else await sahip`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, neden) VALUES (${pk!.id}, 'duzeltme', ${-ist}, 'sifir tutarli parca')`;
        }
        const [toplam] = await sahip<{ t: string }[]>`SELECT COALESCE(sum(tutar_kurus), 0)::text AS t FROM paket.hak_defteri WHERE ogrenci_paketi_id = ${pk!.id} AND tur = 'para_iade'`;
        expect(BigInt(toplam!.t) <= net).toBe(true);
      }
    });

    it("P7 yuvarlama: 100.001 kuruş / 3 ders, ders ders iade -> 33.333 + 33.334 + 33.334 = ödenen net (fark SON iadeye)", async () => {
      const p = await paketHazir({ dersSayisi: 3, fiyatKurus: 100_001 });
      const tutarlar: string[] = [];
      for (let i = 0; i < 3; i += 1) {
        await tamIade(p.paketId, 1);
        tutarlar.push((await defter(p.paketId)).filter((x) => x.tur === "para_iade").at(-1)!.tutar_kurus!);
      }
      expect(tutarlar).toEqual(["33333", "33334", "33334"]);
      expect(await odemeDurum(p.odemeId)).toBe("tam_iade");
      expect(await bakiye(p.paketId)).toBe(0);
    });
  });

  describe("iade akışı (P3, P8, P10)", () => {
    it("tam akış: talep (Finans) -> onay (Yönetici) -> tamamla (Finans): para_iade -8 / 800.000, ödeme tam_iade, bakiye 0; ikinci tamamla 400", async () => {
      const p = await paketHazir();
      const t = await acik(p.paketId);
      expect(t).toMatchObject({ durum: "bekliyor", istenenDers: 8, hesapKurus: 800_000 });
      const o = await onayla(t.id);
      expect(o.statusCode, o.body).toBe(200);
      expect(o.json().iade.durum).toBe("onaylandi");
      expect(o.json().iade.onaylayanId).toBe(r.yonetici);
      expect(await defter(p.paketId)).toHaveLength(1); // onay defter yazmaz
      const c = await tamamla(t.id);
      expect(c.statusCode, c.body).toBe(200);
      expect(c.json().iade).toMatchObject({ durum: "tamamlandi", tamamlayanId: r.finans, bankaReferansi: "BNK-REF-1" });
      expect((await defter(p.paketId)).at(-1)).toEqual({ tur: "para_iade", adet: -8, tutar_kurus: "800000" });
      expect(await odemeDurum(p.odemeId)).toBe("tam_iade");
      expect(await bakiye(p.paketId)).toBe(0);
      const tekrar = await tamamla(t.id);
      expect(tekrar.statusCode).toBe(400);
      expect(tekrar.json().parametreler.kural).toBe("IADE_DURUMU_UYGUN_DEGIL");
      expect((await defter(p.paketId)).filter((x) => x.tur === "para_iade")).toHaveLength(1);
    });

    it("kısmi iade: 3 ders -> ödeme kismi_iade; kalan 5 ders ikinci talep -> tam_iade; toplam = ödenen", async () => {
      const p = await paketHazir();
      await tamIade(p.paketId, 3);
      expect(await odemeDurum(p.odemeId)).toBe("kismi_iade");
      expect(await bakiye(p.paketId)).toBe(5);
      const k = (await istek("GET", `/iadeler/onizleme?ogrenciPaketiId=${p.paketId}`, r.finans!)).json().onizleme;
      expect([k.iadeDers, k.iadeKurus]).toEqual([5, 500_000]);
      await tamIade(p.paketId);
      expect(await odemeDurum(p.odemeId)).toBe("tam_iade");
      const top = (await defter(p.paketId)).filter((x) => x.tur === "para_iade").reduce((t, x) => t + BigInt(x.tutar_kurus!), 0n);
      expect(top).toBe(800_000n);
    });

    it("P8 iki kişi: talep eden kendi talebini ONAYLAYAMAZ ve REDDEDEMEZ (403 IKINCI_ONAY_GEREKLI); başka kişi onaylar", async () => {
      const p = await paketHazir();
      const t = await acik(p.paketId);
      for (const yol of ["onayla", "reddet"]) {
        const c = await istek("POST", `/iadeler/${t.id}/${yol}`, r.finans!, yol === "reddet" ? { gerekce: GEREKCE } : {});
        expect(c.statusCode, yol).toBe(403);
        expect(c.json()).toEqual({ kod: "IKINCI_ONAY_GEREKLI", parametreler: {} });
      }
      expect((await onayla(t.id, r.super!)).statusCode).toBe(200);
    });

    it("P8 DB düzeyi: işlevi talep eden çağırsa da reddeder (iade_ikinci_onay); CHECK onaylayan = talep eden satırını yazdırmaz; Finans da iade.onayla ile ikinci kişi olabilir", async () => {
      const p = await paketHazir();
      const t = await acik(p.paketId);
      expect(await kod(() => aktorlu(r.finans!, (tx) => tx`SELECT paket.iade_karar_ver(${t.id}::uuid, 'onayla', NULL)`))).toBe("iade_ikinci_onay");
      expect(await kod(() => aktorlu(r.finans!, (tx) => tx`SELECT paket.iade_karar_ver(${t.id}::uuid, 'reddet', 'neden yeter')`))).toBe("iade_ikinci_onay");
      expect(await kod(() => sahip`UPDATE paket.iade_talebi SET durum = 'onaylandi', onaylayan_id = talep_eden_id, onay_at = now() WHERE id = ${t.id}`)).toBe("iade_talebi_ikinci_kisi");
      expect((await onayla(t.id, r.finans!)).statusCode).toBe(403); // aynı kişi
      const talepYonetici = await istek("POST", "/iadeler", r.yonetici!, { ogrenciPaketiId: (await paketHazir()).paketId, gerekce: GEREKCE });
      expect(talepYonetici.statusCode).toBe(201);
      expect((await onayla(talepYonetici.json().iade.id, r.finans!)).statusCode).toBe(200); // Finans da onaylayabilir (PLAN 3: iade düzenle)
    });

    it("yetki: iade talebi Süper, Yönetici, Finans; Planlama, Destek, öğretmen 403; onay/ret aynı roller; tamamla finans.duzenle; yeniden doğrulama ister", async () => {
      const p = await paketHazir();
      for (const rol of ["planlama", "destek", "ogretmen"]) expect((await talepAc(p.paketId, undefined, r[rol]!)).statusCode, rol).toBe(403);
      expect((await istek("POST", "/iadeler", r.finans!, { ogrenciPaketiId: p.paketId, gerekce: GEREKCE }, { reauth: false })).json().kod).toBe("YENIDEN_DOGRULAMA_GEREKLI");
      const t = await acik(p.paketId);
      for (const rol of ["planlama", "destek", "ogretmen"]) {
        expect((await onayla(t.id, r[rol]!)).statusCode, rol).toBe(403);
        expect((await istek("POST", `/iadeler/${t.id}/reddet`, r[rol]!, { gerekce: GEREKCE })).statusCode, rol).toBe(403);
      }
      expect((await istek("POST", `/iadeler/${t.id}/onayla`, r.yonetici!, {}, { reauth: false })).json().kod).toBe("YENIDEN_DOGRULAMA_GEREKLI");
      await onayla(t.id);
      expect((await istek("POST", `/iadeler/${t.id}/tamamla`, r.finans!, { bankaReferansi: "REF-1" }, { reauth: false })).json().kod).toBe("YENIDEN_DOGRULAMA_GEREKLI");
      for (const rol of ["planlama", "destek", "ogretmen"]) expect((await tamamla(t.id, r[rol]!)).statusCode, rol).toBe(403);
      expect((await istek("POST", `/iadeler/${t.id}/tamamla`, r.finans!, { bankaReferansi: "x" })).statusCode).toBe(400); // kısa referans
    });

    it("ret: gerekçe zorunlu; reddedilen talep tamamlanamaz, defter değişmez; ardından yeniden talep açılabilir", async () => {
      const p = await paketHazir();
      const t = await acik(p.paketId);
      expect((await istek("POST", `/iadeler/${t.id}/reddet`, r.yonetici!, {})).statusCode).toBe(400);
      const c = await istek("POST", `/iadeler/${t.id}/reddet`, r.yonetici!, { gerekce: "Süre geçmiş" });
      expect(c.statusCode, c.body).toBe(200);
      expect(c.json().iade).toMatchObject({ durum: "reddedildi", karar: { veren: r.yonetici, neden: "Süre geçmiş" } });
      expect((await tamamla(t.id)).json().parametreler.kural).toBe("IADE_DURUMU_UYGUN_DEGIL");
      expect(await defter(p.paketId)).toHaveLength(1);
      expect((await talepAc(p.paketId)).statusCode).toBe(201);
    });

    it("iptal: talep eden ya da iade.onayla sahibi iptal eder; onaylanmış (tamamlanmamış) talep de iptal edilir; tamamlanmış edilemez", async () => {
      const p = await paketHazir();
      const t = await acik(p.paketId);
      const i = await istek("POST", `/iadeler/${t.id}/iptal`, r.finans!, {});
      expect(i.statusCode, i.body).toBe(200);
      expect(i.json().iade.durum).toBe("iptal");
      const t2 = await acik(p.paketId);
      await onayla(t2.id);
      expect((await istek("POST", `/iadeler/${t2.id}/iptal`, r.super!, {})).json().iade.durum).toBe("iptal");
      const t3 = await acik(p.paketId);
      await onayla(t3.id);
      await tamamla(t3.id);
      expect((await istek("POST", `/iadeler/${t3.id}/iptal`, r.finans!, {})).statusCode).toBe(400);
    });

    it("uygunluk: ödemesiz paket, süresi geçmiş paket, hak kalmamış paket ve telafi paketi için talep açılmaz (IADE_UYGUN_DEGIL)", async () => {
      const og = await ogrenci();
      const [tn] = await sahip<{ id: string }[]>`INSERT INTO paket.paket_tanimi (kod, ad, tur, ders_sayisi, gecerlilik_gun, fiyat_kurus) VALUES (${"U-" + randomUUID().slice(0, 10)}, 'U', 'grup', 5, 90, 50000) RETURNING id`;
      const [odemesiz] = await sahip<{ id: string }[]>`
        INSERT INTO paket.ogrenci_paketi (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, net_tutar_kurus, baslangic_at, bitis_at) VALUES (${og.id}, ${tn!.id}, 5, 50000, now() - interval '1 day', now() + interval '30 days') RETURNING id`;
      await sahip`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, odeme_id) VALUES (${odemesiz!.id}, 'verildi', 5, ${randomUUID()})`;
      expect((await talepAc(odemesiz!.id)).json().parametreler.kural).toBe("IADE_UYGUN_DEGIL");
      const gecmis = await paketHazir();
      await sahip`UPDATE paket.ogrenci_paketi SET baslangic_at = now() - interval '10 days', bitis_at = now() - interval '1 hour' WHERE id = ${gecmis.paketId}`;
      expect((await talepAc(gecmis.paketId)).json().parametreler.kural).toBe("IADE_UYGUN_DEGIL");
      const bos = await paketHazir({ dersSayisi: 2 });
      await sahip`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, neden) VALUES (${bos.paketId}, 'duzeltme', -2, 'tum dersler kullanildi')`;
      expect((await talepAc(bos.paketId)).json().parametreler.kural).toBe("IADE_UYGUN_DEGIL");
      expect((await talepAc(randomUUID())).statusCode).toBe(404);
    });

    it("dondurulmuş önizleme: talepten sonra kullanım değişirse ONAY reddedilir (409 IADE_HESABI_DEGISTI); onaydan sonra değişirse TAMAMLA reddedilir; defter değişmez", async () => {
      const p = await paketHazir();
      const t = await acik(p.paketId);
      await sahip`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, neden) VALUES (${p.paketId}, 'duzeltme', -2, 'arada kullanildi')`;
      const c = await onayla(t.id);
      expect(c.statusCode).toBe(409);
      expect(c.json()).toEqual({ kod: "CAKISMA", parametreler: { kural: "IADE_HESABI_DEGISTI" } });
      await istek("POST", `/iadeler/${t.id}/iptal`, r.finans!, {});
      const p2 = await paketHazir();
      const t2 = await acik(p2.paketId);
      await onayla(t2.id);
      await sahip`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, neden) VALUES (${p2.paketId}, 'duzeltme', -1, 'onaydan sonra kullanildi')`;
      expect((await tamamla(t2.id)).json().parametreler.kural).toBe("IADE_HESABI_DEGISTI");
      expect((await defter(p2.paketId)).filter((x) => x.tur === "para_iade")).toEqual([]);
    });

    it("Y16: aynı pakette 10 paralel talep -> 1 başarı, 9 CAKISMA (IADE_ACIK_TALEP); paralel 10 tamamla -> tek para_iade satırı, toplam ≤ ödenen, 40P01 sızmaz", async () => {
      const p = await paketHazir();
      const talepler = await Promise.all(Array.from({ length: 10 }, () => talepAc(p.paketId)));
      const kodlar = talepler.map((x) => x.statusCode);
      expect(kodlar.filter((k) => k === 201), kodlar.join()).toHaveLength(1);
      expect(kodlar.filter((k) => k === 409)).toHaveLength(9);
      for (const x of talepler) expect(x.body).not.toMatch(/40P01|deadlock|iade_talebi_acik_uq/i);
      const t = talepler.find((x) => x.statusCode === 201)!.json().iade as Talep;
      await onayla(t.id);
      const tam = await Promise.all(Array.from({ length: 10 }, () => tamamla(t.id)));
      expect(tam.filter((x) => x.statusCode === 200)).toHaveLength(1);
      for (const x of tam) { expect(x.statusCode).toBeLessThan(500); expect(x.body).not.toMatch(/40P01|deadlock/i); }
      expect((await defter(p.paketId)).filter((x) => x.tur === "para_iade")).toHaveLength(1);
    });

    it("Y16b: iki farklı talep (3 + 5 ders) paralel onay/tamamla: toplam iade ödenen net tutarı ASLA aşmaz", async () => {
      const p = await paketHazir();
      const a = await acik(p.paketId, 3);
      await onayla(a.id);
      await tamamla(a.id);
      const b = await acik(p.paketId, 5);
      await onayla(b.id);
      const sonuc = await Promise.all([tamamla(b.id), tamamla(b.id), tamamla(a.id)]);
      for (const x of sonuc) expect(x.statusCode).toBeLessThan(500);
      const top = (await defter(p.paketId)).filter((x) => x.tur === "para_iade").reduce((t, x) => t + BigInt(x.tutar_kurus!), 0n);
      expect(top).toBe(800_000n);
      expect(await bakiye(p.paketId)).toBe(0);
    });

    it("Y17: iade tamamlama ile eşzamanlı randevu: ya randevu (iade HESAP DEĞİŞTİ) ya iade (randevu HAK_YOK); ikisi birden olmaz, bakiye negatif olmaz", async () => {
      for (let i = 0; i < 3; i += 1) {
        const brans = (await bransEkle()).id;
        const og = await ogrenci();
        const p = await paketHazir({ dersSayisi: 1, brans, ogr: og });
        const ogr = await istek("POST", "/ogretmenler", r.planlama!, { adSoyad: "Fatma Nur Demir", eposta: yeniEposta(), telefon: yeniTelefon(), branslar: [brans], sabitLink: ZOOM, gerekce: GEREKCE });
        const kurs = (await istek("POST", "/kurslar", r.planlama!, { bransId: brans, ad: benzersiz("Kurs"), varsayilanTur: "grup", varsayilanSureDk: 60, varsayilanMin: 1, varsayilanMax: 8 })).json().kurs as { id: string };
        const o = (await istek("POST", "/ders-oturumlari", r.planlama!, { kursId: kurs.id, ogretmenId: ogr.json().ogretmen.id, baslangicAt: sonra(100), durum: "yayinda" })).json().oturum as { id: string };
        const t = await acik(p.paketId);
        await onayla(t.id);
        const [rv, tm] = await Promise.all([istek("POST", "/randevularim", og.kid, { oturumId: o.id }), tamamla(t.id)]);
        expect(rv.statusCode, rv.body).toBeLessThan(500);
        expect(tm.statusCode, tm.body).toBeLessThan(500);
        const satirlar = await defter(p.paketId);
        const iadeVar = satirlar.some((x) => x.tur === "para_iade");
        const randevuVar = rv.statusCode === 201;
        expect(iadeVar && randevuVar, `iade ve randevu birlikte i=${i}`).toBe(false);
        expect(iadeVar || randevuVar).toBe(true);
        expect(await bakiye(p.paketId)).toBeGreaterThanOrEqual(0);
        if (!randevuVar) expect(rv.json().kod).toBe("HAK_YOK");
        if (!iadeVar) expect(tm.json().parametreler.kural).toBe("IADE_HESABI_DEGISTI");
      }
    });

    it("P9: önizleme istisna nedeniyle verilmiş hak iadesini ve vereni gösterir (karar 21); öğrenci görünümünde verenler yok", async () => {
      const brans = (await bransEkle()).id;
      const og = await ogrenci();
      const p = await paketHazir({ brans, ogr: og, dersSayisi: 4 });
      const ogrt = await istek("POST", "/ogretmenler", r.planlama!, { adSoyad: "Fatma Nur Demir", eposta: yeniEposta(), telefon: yeniTelefon(), branslar: [brans], sabitLink: ZOOM, gerekce: GEREKCE });
      const kurs = (await istek("POST", "/kurslar", r.planlama!, { bransId: brans, ad: benzersiz("Kurs"), varsayilanTur: "grup", varsayilanSureDk: 60, varsayilanMin: 1, varsayilanMax: 8 })).json().kurs as { id: string };
      const o = (await istek("POST", "/ders-oturumlari", r.planlama!, { kursId: kurs.id, ogretmenId: ogrt.json().ogretmen.id, baslangicAt: sonra(100), durum: "yayinda" })).json().oturum as { id: string };
      const rv = (await istek("POST", "/randevularim", og.kid, { oturumId: o.id })).json().randevu as { id: string };
      expect((await istek("POST", `/randevular/${rv.id}/istisna`, r.yonetici!, { gerekce: GEREKCE })).statusCode).toBe(200);
      const per = (await istek("GET", `/iadeler/onizleme?ogrenciPaketiId=${p.paketId}`, r.finans!)).json().onizleme;
      expect(per).toMatchObject({ istisnaHakSayisi: 1, iadeDers: 4 });
      expect(per.istisnaVerenler).toEqual(["Ayşe Test"]);
      const ogrenciGorunum = (await istek("GET", `/paketlerim/${p.paketId}/iade-onizleme`, og.kid)).json().onizleme;
      expect(ogrenciGorunum.istisnaHakSayisi).toBe(1);
      expect(ogrenciGorunum).not.toHaveProperty("istisnaVerenler");
    });
  });

  describe("öğrenci (karar 15): Paketlerim ve kendi iade talebi", () => {
    it("Paketlerim kendi paketini gösterir (bakiye, iadeEdilebilir); başkasının yok; öğretmen/personel 403", async () => {
      const p = await paketHazir();
      const baska = await paketHazir();
      const l = (await istek("GET", "/paketlerim", p.ogrenci.kid)).json().paketler as { id: string; bakiye: number; dersSayisi: number; iadeEdilebilir: boolean; telafi: boolean }[];
      expect(l.map((x) => x.id)).toEqual([p.paketId]);
      expect(l[0]).toMatchObject({ bakiye: 8, dersSayisi: 8, iadeEdilebilir: true, telafi: false });
      expect(l.map((x) => x.id)).not.toContain(baska.paketId);
      for (const rol of ["finans", "ogretmen", "planlama"]) expect((await istek("GET", "/paketlerim", r[rol]!)).statusCode, rol).toBe(403);
    });

    it("öğrenci kendi paketinden talep açar (personel kimlikleri yok); başkasının paketi 404; onaylayamaz; Finans onaylayıp tamamlar", async () => {
      const p = await paketHazir();
      const baska = await paketHazir();
      const o = (await istek("GET", `/paketlerim/${p.paketId}/iade-onizleme?istenenDers=2`, p.ogrenci.kid)).json().onizleme;
      expect([o.iadeDers, o.iadeKurus]).toEqual([2, 200_000]);
      expect((await istek("GET", `/paketlerim/${baska.paketId}/iade-onizleme`, p.ogrenci.kid)).statusCode).toBe(404);
      expect((await istek("POST", `/paketlerim/${baska.paketId}/iade-talebi`, p.ogrenci.kid, {})).statusCode).toBe(404);
      const c = await istek("POST", `/paketlerim/${p.paketId}/iade-talebi`, p.ogrenci.kid, { istenenDers: 2, gerekce: "Vazgectim" });
      expect(c.statusCode, c.body).toBe(201);
      const t = c.json().iade as Record<string, unknown> & { id: string };
      for (const yasak of ["talepEdenId", "onaylayanId", "karar", "bankaReferansi", "tamamlayanId", "ogrenciId"]) expect(Object.keys(t), yasak).not.toContain(yasak);
      expect(t).toMatchObject({ durum: "bekliyor", istenenDers: 2, hesapKurus: 200_000 });
      expect((await istek("POST", `/paketlerim/${p.paketId}/iade-talebi`, p.ogrenci.kid, {})).statusCode).toBe(409); // açık talep var
      expect((await onayla(t.id, p.ogrenci.kid)).statusCode).toBe(403);
      expect((await istek("POST", `/iadeler/${t.id}/tamamla`, p.ogrenci.kid, { bankaReferansi: "REF-X" })).statusCode).toBe(403);
      expect((await istek("GET", "/iadeler", p.ogrenci.kid)).statusCode).toBe(403);
      expect((await onayla(t.id, r.finans!)).statusCode).toBe(200); // talep eden öğrenci ≠ Finans
      expect((await tamamla(t.id)).statusCode).toBe(200);
      expect((await defter(p.paketId)).at(-1)).toEqual({ tur: "para_iade", adet: -2, tutar_kurus: "200000" });
      const l = (await istek("GET", "/iade-taleplerim", p.ogrenci.kid)).json().iadeler as { id: string; durum: string }[];
      expect(l.map((x) => [x.id, x.durum])).toEqual([[t.id, "tamamlandi"]]);
      expect((await istek("GET", "/iade-taleplerim", baska.ogrenci.kid)).json().iadeler).toEqual([]);
    });

    it("öğrenci kendi bekleyen talebini iptal eder; başkasının talebini göremez/iptal edemez (404)", async () => {
      const p = await paketHazir();
      const baska = await paketHazir();
      const t = (await istek("POST", `/paketlerim/${p.paketId}/iade-talebi`, p.ogrenci.kid, {})).json().iade as { id: string };
      expect((await istek("POST", `/iade-taleplerim/${t.id}/iptal`, baska.ogrenci.kid, {})).statusCode).toBe(404);
      const c = await istek("POST", `/iade-taleplerim/${t.id}/iptal`, p.ogrenci.kid, {});
      expect(c.statusCode, c.body).toBe(200);
      expect(c.json().iade.durum).toBe("iptal");
    });
  });

  describe("hak düzeltme (P15): yalnız adet, iki kişi", () => {
    const duzeltmeAc = (paketId: string, adet: number, aktor = r.yonetici!) => istek("POST", "/hak-duzeltmeleri", aktor, { ogrenciPaketiId: paketId, adet, gerekce: GEREKCE });

    it("talep (Yönetici) -> onay (Süper): duzeltme -2 satırı, neden gerekçe, bakiye 6; defter satırı değişmez/silinmez", async () => {
      const p = await paketHazir();
      const c = await duzeltmeAc(p.paketId, -2);
      expect(c.statusCode, c.body).toBe(201);
      const t = c.json().duzeltme as { id: string; durum: string };
      expect(t.durum).toBe("bekliyor");
      expect(await defter(p.paketId)).toHaveLength(1);
      const o = await istek("POST", `/hak-duzeltmeleri/${t.id}/onayla`, r.super!, {});
      expect(o.statusCode, o.body).toBe(200);
      expect(o.json().duzeltme).toMatchObject({ durum: "onaylandi", onaylayanId: r.super });
      expect((await defter(p.paketId)).at(-1)).toEqual({ tur: "duzeltme", adet: -2, tutar_kurus: null });
      expect(await bakiye(p.paketId)).toBe(6);
      const [n] = await sahip<{ neden: string }[]>`SELECT neden FROM paket.hak_defteri WHERE ogrenci_paketi_id = ${p.paketId} AND tur = 'duzeltme'`;
      expect(n!.neden).toBe(GEREKCE);
      expect(await kod(() => sql`UPDATE paket.hak_defteri SET adet = 1 WHERE ogrenci_paketi_id = ${p.paketId}`)).toBe("42501");
      expect((await istek("POST", `/hak-duzeltmeleri/${t.id}/onayla`, r.super!, {})).json().parametreler.kural).toBe("IADE_DURUMU_UYGUN_DEGIL");
      expect(await bakiye(p.paketId)).toBe(6);
    });

    it("yetki: talep Süper/Yönetici; Finans, Planlama, Destek, öğretmen 403; kendi talebini onaylayamaz/reddedemez (IKINCI_ONAY_GEREKLI); yeniden doğrulama ister", async () => {
      const p = await paketHazir();
      for (const rol of ["finans", "planlama", "destek", "ogretmen"]) expect((await duzeltmeAc(p.paketId, 1, r[rol]!)).statusCode, rol).toBe(403);
      expect((await istek("POST", "/hak-duzeltmeleri", r.yonetici!, { ogrenciPaketiId: p.paketId, adet: 1, gerekce: GEREKCE }, { reauth: false })).json().kod).toBe("YENIDEN_DOGRULAMA_GEREKLI");
      const t = (await duzeltmeAc(p.paketId, 1)).json().duzeltme as { id: string };
      for (const yol of ["onayla", "reddet"]) {
        const c = await istek("POST", `/hak-duzeltmeleri/${t.id}/${yol}`, r.yonetici!, yol === "reddet" ? { gerekce: GEREKCE } : {});
        expect(c.statusCode, yol).toBe(403);
        expect(c.json().kod).toBe("IKINCI_ONAY_GEREKLI");
      }
      for (const rol of ["finans", "planlama", "destek"]) expect((await istek("POST", `/hak-duzeltmeleri/${t.id}/onayla`, r[rol]!, {})).statusCode, rol).toBe(403);
      expect(await kod(() => aktorlu(r.yonetici!, (tx) => tx`SELECT paket.hak_duzeltme_karar_ver(${t.id}::uuid, 'onayla', NULL)`))).toBe("iade_ikinci_onay");
      expect(await kod(() => sahip`UPDATE paket.hak_duzeltme_talebi SET durum = 'onaylandi', onaylayan_id = talep_eden_id, onay_at = now() WHERE id = ${t.id}`)).toBe("hak_duzeltme_ikinci_kisi");
      expect((await defter(p.paketId)).some((x) => x.tur === "duzeltme")).toBe(false);
    });

    it("bakiyeyi negatife düşürecek düzeltme onayda HAK_YOK (409), talep bekliyor kalır; adet 0 ve sınır dışı 400; gerekçe zorunlu; reddet ve iptal", async () => {
      const p = await paketHazir();
      const t = (await duzeltmeAc(p.paketId, -20)).json().duzeltme as { id: string };
      const c = await istek("POST", `/hak-duzeltmeleri/${t.id}/onayla`, r.super!, {});
      expect(c.statusCode).toBe(409);
      expect(c.json().kod).toBe("HAK_YOK");
      expect((await istek("GET", "/hak-duzeltmeleri?durum=bekliyor", r.super!)).json().duzeltmeler.some((x: { id: string }) => x.id === t.id)).toBe(true);
      expect(await bakiye(p.paketId)).toBe(8);
      expect((await duzeltmeAc(p.paketId, 0)).statusCode).toBe(400);
      expect((await duzeltmeAc(p.paketId, 201)).statusCode).toBe(400);
      expect((await istek("POST", "/hak-duzeltmeleri", r.yonetici!, { ogrenciPaketiId: p.paketId, adet: 1 })).statusCode).toBe(400);
      expect((await istek("POST", `/hak-duzeltmeleri/${t.id}/reddet`, r.super!, {})).statusCode).toBe(400);
      const red = await istek("POST", `/hak-duzeltmeleri/${t.id}/reddet`, r.super!, { gerekce: "Sayim dogru" });
      expect(red.json().duzeltme).toMatchObject({ durum: "reddedildi", karar: { veren: r.super, neden: "Sayim dogru" } });
      const t2 = (await duzeltmeAc(p.paketId, 3)).json().duzeltme as { id: string };
      expect((await istek("POST", `/hak-duzeltmeleri/${t2.id}/iptal`, r.yonetici!, {})).json().duzeltme.durum).toBe("iptal");
      expect((await duzeltmeAc(randomUUID(), 1)).statusCode).toBe(404);
      expect((await istek("POST", `/hak-duzeltmeleri/${t2.id}/onayla`, r.super!, {})).json().parametreler.kural).toBe("IADE_DURUMU_UYGUN_DEGIL");
      expect(await bakiye(p.paketId)).toBe(8);
    });
  });

  describe("veritabanı kilitleri, RLS ve gizlilik", () => {
    it("uygulama rolü para_iade ve duzeltme satırı yazamaz (tur kilidi); talep tablolarına yazamaz; yalnız okur", async () => {
      const p = await paketHazir();
      for (const [tur, adet] of [["para_iade", -1], ["duzeltme", -1]] as const) {
        expect(await kod(() => sql`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, tutar_kurus, odeme_id, neden) VALUES (${p.paketId}, ${tur}, ${adet}, 100, ${p.odemeId}, 'x')`), tur).toBe("hak_defteri_tur_kilitli");
      }
      expect(await kod(() => sql`INSERT INTO paket.iade_talebi (ogrenci_paketi_id, odeme_id, ogrenci_id, talep_eden_id, kaynak, istenen_ders, hesap_kurus, formul_surumu) VALUES (${p.paketId}, ${p.odemeId}, ${p.ogrenci.id}, ${r.finans!}, 'personel', 1, 1, 1)`)).toBe("42501");
      expect(await kod(() => sql`INSERT INTO paket.hak_duzeltme_talebi (ogrenci_paketi_id, ogrenci_id, talep_eden_id, adet, gerekce) VALUES (${p.paketId}, ${p.ogrenci.id}, ${r.finans!}, 1, 'abc')`)).toBe("42501");
      const t = await acik(p.paketId);
      expect(await kod(() => sql`UPDATE paket.iade_talebi SET durum = 'tamamlandi' WHERE id = ${t.id}`)).toBe("42501");
      expect(await kod(() => sql`DELETE FROM paket.iade_talebi WHERE id = ${t.id}`)).toBe("42501");
    });

    it("toplam para iadesi ödenen tutarı aşamaz (para_iade_toplam, sahip rolle bile); tutarsız satır CHECK ile reddedilir", async () => {
      const p = await paketHazir();
      const yaz = (adet: number, tutar: number | null, odeme: string | null = p.odemeId) => sahip`
        INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, tutar_kurus, odeme_id, neden) VALUES (${p.paketId}, 'para_iade', ${adet}, ${tutar}, ${odeme}, 'x')`;
      expect(await kod(() => yaz(-1, 800_001))).toBe("para_iade_toplam");
      expect(await kod(() => yaz(-1, null))).toBe("hak_defteri_para_iade_tutar");
      expect(await kod(() => yaz(-1, 0))).toBe("hak_defteri_para_iade_tutar");
      expect(await kod(() => yaz(-1, 100, null))).toBe("hak_defteri_para_iade_tutar");
      expect(await kod(() => yaz(1, 100))).toBe("hak_defteri_yon");
      expect(await kod(() => yaz(-1, 800_000))).toBe("YOK");
      expect(await kod(() => yaz(-1, 1))).toBe("para_iade_toplam");
    });

    it("DEFINER özellikleri: 5 yeni işlev sabit search_path, PUBLIC'e kapalı, app çalıştırır, sahip superuser/BYPASSRLS değil; iade_hesapla INVOKER", async () => {
      const f = await sahip<{ proname: string; secdef: boolean; proconfig: string[] | null; acik: boolean; app: boolean; rolsuper: boolean; rolbypassrls: boolean }[]>`
        SELECT p.proname, p.prosecdef AS secdef, p.proconfig, has_function_privilege('public', p.oid, 'EXECUTE') AS acik, has_function_privilege('akademi_app', p.oid, 'EXECUTE') AS app, r.rolsuper, r.rolbypassrls
        FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace JOIN pg_roles r ON r.oid = p.proowner
        WHERE n.nspname = 'paket' AND p.proname IN ('iade_talep_et', 'iade_karar_ver', 'iade_tamamla', 'hak_duzeltme_talep_et', 'hak_duzeltme_karar_ver', 'iade_hesapla') ORDER BY 1`;
      expect(f.map((x) => x.proname)).toEqual(["hak_duzeltme_karar_ver", "hak_duzeltme_talep_et", "iade_hesapla", "iade_karar_ver", "iade_talep_et", "iade_tamamla"]);
      for (const x of f) {
        expect((x.proconfig ?? []).find((c) => c.startsWith("search_path=")), x.proname).toBe("search_path=pg_catalog, pg_temp");
        expect([x.secdef, x.acik, x.app, x.rolsuper, x.rolbypassrls], x.proname).toEqual([x.proname !== "iade_hesapla", false, true, false, false]);
      }
    });

    it("DEFINER işlevler aktörsüz/yetkisiz çağrıda reddeder (iade_yetki); hiçbir defter satırı yazılmaz", async () => {
      const p = await paketHazir();
      expect(await kod(() => aktorlu(null, (tx) => tx`SELECT paket.iade_talep_et(${p.paketId}::uuid, NULL, 'gerekce')`))).toBe("iade_yetki");
      for (const rol of ["planlama", "destek", "ogretmen"]) {
        expect(await kod(() => aktorlu(r[rol]!, (tx) => tx`SELECT paket.iade_talep_et(${p.paketId}::uuid, NULL, 'gerekce')`)), rol).toBe("iade_yetki");
        expect(await kod(() => aktorlu(r[rol]!, (tx) => tx`SELECT paket.hak_duzeltme_talep_et(${p.paketId}::uuid, 1, 'gerekce')`)), rol).toBe("iade_yetki");
      }
      expect(await kod(() => aktorlu(r.finans!, (tx) => tx`SELECT paket.hak_duzeltme_talep_et(${p.paketId}::uuid, 1, 'gerekce')`))).toBe("iade_yetki");
      const t = await acik(p.paketId);
      await onayla(t.id);
      for (const rol of ["planlama", "destek", "ogretmen"]) expect(await kod(() => aktorlu(r[rol]!, (tx) => tx`SELECT paket.iade_tamamla(${t.id}::uuid, 'REF-1')`)), rol).toBe("iade_yetki");
      expect((await defter(p.paketId)).filter((x) => x.tur !== "verildi")).toEqual([]);
    });

    it("RLS: öğrenci yalnız kendi talebini görür; başka öğrenci, öğretmen, Planlama 0 satır; Finans/Süper görür; hak düzeltme talepleri yalnız hak.duzelt rollerine", async () => {
      const p = await paketHazir();
      const baska = await paketHazir();
      const t = await acik(p.paketId);
      const dz = (await istek("POST", "/hak-duzeltmeleri", r.yonetici!, { ogrenciPaketiId: p.paketId, adet: 1, gerekce: GEREKCE })).json().duzeltme as { id: string };
      const say = (aktor: string, tablo: string, id: string) => aktorlu(aktor, async (tx) => (await tx.unsafe(`SELECT count(*)::int AS n FROM paket.${tablo} WHERE id = '${id}'`))[0]!.n as number);
      expect(await say(p.ogrenci.kid, "iade_talebi", t.id)).toBe(1);
      for (const k of [baska.ogrenci.kid, r.ogretmen!, r.planlama!]) expect(await say(k, "iade_talebi", t.id)).toBe(0);
      for (const k of [r.finans!, r.super!, r.destek!]) expect(await say(k, "iade_talebi", t.id), k).toBe(1);
      expect(await say(r.yonetici!, "hak_duzeltme_talebi", dz.id)).toBe(1);
      for (const k of [p.ogrenci.kid, r.finans!, r.planlama!, r.destek!, r.ogretmen!]) expect(await say(k, "hak_duzeltme_talebi", dz.id), k).toBe(0);
    });

    it("denetim: talep, onay, tamamla, düzeltme kayıtları var; tutar, banka referansı, kişi adı yok", async () => {
      const p = await paketHazir();
      const t = await acik(p.paketId, 2);
      await onayla(t.id);
      await istek("POST", `/iadeler/${t.id}/tamamla`, r.finans!, { bankaReferansi: "GIZLI-REF-777" });
      const k = await sahip<{ eylem: string }[]>`SELECT eylem FROM sistem.denetim_kaydi WHERE nesne_id = ${t.id} ORDER BY id`;
      expect(k.map((x) => x.eylem)).toEqual(["iade.talep_edildi", "iade.onaylandi", "iade.tamamlandi"]);
      const ham = JSON.stringify(await sahip`SELECT eylem, once, sonra, gerekce FROM sistem.denetim_kaydi WHERE nesne_id = ${t.id}`);
      for (const yasak of ["GIZLI-REF-777", "200000", "800000", "Ayşe"]) expect(ham, yasak).not.toContain(yasak);
    });

    it("girdi kaçakları: bilinmeyen alan, float, negatif, çok büyük ders, kontrol karakteri 400; 500 yok", async () => {
      const p = await paketHazir();
      const kotu: Record<string, unknown>[] = [
        { ogrenciPaketiId: p.paketId, gerekce: GEREKCE, ekAlan: 1 }, { ogrenciPaketiId: p.paketId, gerekce: GEREKCE, istenenDers: 1.5 }, { ogrenciPaketiId: p.paketId, gerekce: GEREKCE, istenenDers: -1 },
        { ogrenciPaketiId: p.paketId, gerekce: GEREKCE, istenenDers: 10_000 }, { ogrenciPaketiId: p.paketId, gerekce: "x\u0000yz" }, { ogrenciPaketiId: "abc", gerekce: GEREKCE }, { gerekce: GEREKCE },
      ];
      for (const g of kotu) {
        const c = await istek("POST", "/iadeler", r.finans!, g);
        expect(c.statusCode, JSON.stringify(g)).toBe(400);
      }
    });
  });
});
