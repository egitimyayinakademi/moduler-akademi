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

// Faz 2 dilim 6 kabul ölçütü: ekip/faz2/04_ice_aktarim.md. Gerçek PostgreSQL (uygulama rolü; sahip bağlantısı yalnız fikstür ve sınama).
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
if (!SAHIP_URL) console.warn("[ice-aktarim-pg.test] DATABASE_TEST_URL/DATABASE_MIGRATE_URL yok: gerçek PostgreSQL testleri ATLANDI.");

const COK = { limit: 1_000_000, pencereSn: 900 };
const AYAR: Partial<OturumAyarlari> = {
  sinirlar: { giris_hesap: COK, giris_hesap_ip: COK, giris_ip: COK, kod_ip: COK, yeniden_hesap: COK, davet_ip: COK, kod_telefon: COK, parola_ip: COK, parola_hesap: COK },
};
const yeniTelefon = () => `+905${String(randomInt(1e9)).padStart(9, "0")}`;
const yeniEposta = () => `a.${randomUUID().slice(0, 12)}@ornek.test`;
const benzersiz = (on: string) => `${on} ${randomUUID().slice(0, 8)}`;

class Gonderici implements KodGonderici {
  readonly yalnizGelistirme = false;
  async gonder() { /* kod kullanılmıyor */ }
}

describe.skipIf(!SAHIP_URL)("içe aktarım: öğrenci + paket + kalan hak (gerçek PostgreSQL, uygulama rolü)", () => {
  let sql: Sql;
  let sahip: postgres.Sql;
  let d: Depolar;
  let app: FastifyInstance;
  let ozet = "";
  let paketKod = "";
  const r: Record<string, string> = {};
  const ad = () => `Aktar${randomUUID().replace(/-/g, "").slice(0, 8)}`;
  const CSV_BASLIK = "ad,soyad,dogum_tarihi,veli_telefon,veli_ad_soyad,paket_kodu,kalan_hak,bitis_tarihi";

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
  const json = (yontem: "GET" | "POST", url: string, aktor: string, govde?: unknown) =>
    app.inject({
      method: yontem, url,
      headers: { "x-test-kullanici": aktor, "x-test-reauth": "1", ...(yontem === "POST" ? { "idempotency-key": randomUUID() } : {}) },
      ...(govde === undefined ? {} : { payload: govde as never }),
    });
  const csvGonder = (url: string, aktor: string, metin: string, reauth = true) =>
    app.inject({ method: "POST", url, headers: { "x-test-kullanici": aktor, "x-test-reauth": reauth ? "1" : "0", "content-type": "text/csv" }, payload: metin });
  const uygula = (aktor: string, metin: string, reauth = true) => csvGonder("/ice-aktarim/ogrenci/uygula", aktor, metin, reauth);
  const ogrenciler = (soyad: string) => sahip<{ id: string; hesap_durumu: string; kvkk_onay_at: string | null; kullanici_id: string | null; silindi_at: Date | null }[]>`
    SELECT id, hesap_durumu, kvkk_onay_at::text, kullanici_id, silindi_at FROM kisi.ogrenci_profili WHERE soyad = ${soyad}`;
  const defter = (ogrenciId: string) => sahip<{ tur: string; adet: number; tutar_kurus: string | null }[]>`
    SELECT h.tur, h.adet, h.tutar_kurus::text FROM paket.hak_defteri h JOIN paket.ogrenci_paketi p ON p.id = h.ogrenci_paketi_id WHERE p.ogrenci_id = ${ogrenciId} ORDER BY h.olusma_at, h.id`;

  beforeAll(async () => {
    sql = havuzOlustur({ url: URL_!, enFazla: 15 });
    sahip = postgres(SAHIP_URL!, { max: 4, onnotice: () => {} });
    d = pgDepolari(sql);
    ozet = await parolaOzetle("Test-parola-1", { N: 2 ** 10, r: 8, p: 1 });
    app = await buildApp({
      sql, depolar: d, oturum: { gonderici: new Gonderici(), sql, ayarlar: AYAR },
      kimlikCozucu: (i) => { const id = i.headers["x-test-kullanici"]; return typeof id === "string" ? cozucu(id, i.headers["x-test-reauth"] !== "0") : null; },
    });
    for (const rol of ["super_yonetici", "yonetici", "planlama", "destek", "finans"]) r[rol] = await kullanici(rol);
    const brans = (await json("POST", "/branslar", r.planlama!, { ad: benzersiz("Branş") })).json().brans as { id: string };
    const p = await json("POST", "/paketler", r.yonetici!, { ad: benzersiz("Aktarım paketi"), tur: "grup", bransId: brans.id, dersSayisi: 10, gecerlilikGun: 90, fiyatKurus: 500_000 });
    expect(p.statusCode, p.body).toBe(201);
    paketKod = (await sahip<{ kod: string }[]>`SELECT kod FROM paket.paket_tanimi WHERE id = ${p.json().paket.id}`)[0]!.kod;
  }, 60_000);
  afterAll(async () => {
    await app?.close();
    await sql?.end({ timeout: 5 });
    await sahip?.end({ timeout: 5 });
  });

  it("uygula: girişsiz öğrenci (KVKK boş), veli, paket (net 0) + tek 'acilis' satırı; iade tabanına girmez; denetimde kişi verisi yok", async () => {
    const soyad = ad();
    const yetiskin = ad();
    const kucuk = ad();
    const sade = ad();
    const csv = [CSV_BASLIK,
      `${yetiskin},${soyad},2000-05-05,,,${paketKod},4,2099-01-31`,
      `${kucuk},${soyad},2012-03-03,${yeniTelefon()},Veli Kişi,${paketKod},10,2099-01-31`,
      `${sade},${soyad},1999-01-01,,,,,`,
    ].join("\n");
    const c = await uygula(r.super_yonetici!, csv);
    expect(c.statusCode, c.body).toBe(201);
    expect(c.json()).toMatchObject({ olusturulan: 3, mevcutAtlanan: 0, paketAcilan: 2, hakToplam: 14 });
    const og = await ogrenciler(soyad);
    expect(og).toHaveLength(3);
    for (const o of og) expect(o).toMatchObject({ hesap_durumu: "girissiz", kvkk_onay_at: null, kullanici_id: null });
    const [y] = await sahip<{ id: string }[]>`SELECT id FROM kisi.ogrenci_profili WHERE soyad = ${soyad} AND ad = ${yetiskin}`;
    const [k] = await sahip<{ id: string }[]>`SELECT id FROM kisi.ogrenci_profili WHERE soyad = ${soyad} AND ad = ${kucuk}`;
    const [s] = await sahip<{ id: string }[]>`SELECT id FROM kisi.ogrenci_profili WHERE soyad = ${soyad} AND ad = ${sade}`;
    expect(await defter(y!.id)).toEqual([{ tur: "acilis", adet: 4, tutar_kurus: null }]);
    expect(await defter(k!.id)).toEqual([{ tur: "acilis", adet: 10, tutar_kurus: null }]);
    expect(await defter(s!.id)).toEqual([]);
    const [p] = await sahip<{ id: string; net: string; durum: string; b: number }[]>`
      SELECT p.id, p.net_tutar_kurus::text AS net, p.durum, bk.bakiye::int AS b FROM paket.ogrenci_paketi p JOIN paket.hak_bakiye bk ON bk.ogrenci_paketi_id = p.id WHERE p.ogrenci_id = ${y!.id}`;
    expect(p).toMatchObject({ net: "0", durum: "aktif", b: 4 });
    const [iade] = await sahip<{ iade_ders: number; iade_kurus: string }[]>`SELECT iade_ders, iade_kurus::text FROM paket.iade_hesapla(${p!.id})`;
    expect(iade).toMatchObject({ iade_ders: 0, iade_kurus: "0" });
    // 18 yaş altı: veli bağlandı; yetişkine veli yok.
    expect((await sahip`SELECT 1 FROM kisi.veli_ogrenci WHERE ogrenci_id = ${k!.id} AND bitis_at IS NULL`).length).toBe(1);
    expect((await sahip`SELECT 1 FROM kisi.veli_ogrenci WHERE ogrenci_id = ${y!.id}`).length).toBe(0);
    // Denetim: sayılar var, ad/soyad/telefon yok.
    const [den] = await sahip<{ sonra: unknown }[]>`SELECT sonra FROM sistem.denetim_kaydi WHERE eylem = 'ice_aktarim.uygulandi' AND nesne_id = ${c.json().kayitId}`;
    expect(JSON.stringify(den!.sonra)).not.toMatch(new RegExp(`${soyad}|${yetiskin}|\\+90`));
    expect(den!.sonra).toMatchObject({ toplam: 3, olusturulan: 3, paketAcilan: 2, hakToplam: 14 });
    // Aynı dosya ikinci kez: 409, yeni kayıt yok.
    const tekrar = await uygula(r.super_yonetici!, csv);
    expect(tekrar.statusCode).toBe(409);
    expect(tekrar.json().parametreler.kural).toBe("DOSYA_ZATEN_AKTARILDI");
    expect(await ogrenciler(soyad)).toHaveLength(3);
  });

  it("tek hatalı satır varsa HİÇBİR ŞEY yazılmaz (bilinmeyen paket kodu, yarım paket alanı, fazla hak)", async () => {
    const soyad = ad();
    for (const kotu of [`${ad()},${soyad},2000-01-01,,,YOK-KOD,2,2099-01-31`, `${ad()},${soyad},2000-01-01,,,${paketKod},2,`, `${ad()},${soyad},2000-01-01,,,${paketKod},11,2099-01-31`, `${ad()},${soyad},2000-01-01,,,${paketKod},2,2000-01-31`]) {
      const csv = [CSV_BASLIK, `${ad()},${soyad},1990-01-01,,,${paketKod},2,2099-01-31`, kotu].join("\n");
      const c = await uygula(r.super_yonetici!, csv);
      expect(c.statusCode, kotu).toBe(400);
      expect(c.json().parametreler.kural).toBe("AKTARIM_HATALI_SATIR");
    }
    expect(await ogrenciler(soyad)).toHaveLength(0);
    // 18 yaş altında veli telefonu şart (yalnız e-posta yetmez).
    const k = await uygula(r.super_yonetici!, `ad,soyad,dogum_tarihi,veli_eposta\n${ad()},${soyad},2012-01-01,veli@ornek.test`);
    expect(k.statusCode).toBe(400);
    expect(await ogrenciler(soyad)).toHaveLength(0);
  });

  it("yetki: yeniden doğrulama yok 403; planlama 403; destek (finans.duzenle yok) paketli aktarımda DB'de reddedilir ve geri alınır", async () => {
    const soyad = ad();
    const csv = [CSV_BASLIK, `${ad()},${soyad},1990-01-01,,,${paketKod},2,2099-01-31`].join("\n");
    expect((await uygula(r.super_yonetici!, csv, false)).statusCode).toBe(403);
    expect((await uygula(r.planlama!, csv)).statusCode).toBe(403);
    const d1 = await uygula(r.destek!, csv);
    expect(d1.statusCode, d1.body).toBe(403);
    expect(await ogrenciler(soyad)).toHaveLength(0);
    const kayit = await sahip`SELECT 1 FROM sistem.ice_aktarim_kaydi WHERE asama = 'uygulandi' AND olusturan_id = ${r.destek!}`;
    expect(kayit).toHaveLength(0);
    // Uygulama rolü 'acilis' satırını doğrudan yazamaz (tur kilidi AYNEN).
    const [og] = await sahip<{ id: string }[]>`INSERT INTO kisi.ogrenci_profili (ad, soyad, dogum_tarihi) VALUES ('Doğ', ${soyad}, DATE '1990-01-01') RETURNING id`;
    const [tn] = await sahip<{ id: string }[]>`SELECT id FROM paket.paket_tanimi WHERE kod = ${paketKod}`;
    const [pk] = await sahip<{ id: string }[]>`INSERT INTO paket.ogrenci_paketi (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, net_tutar_kurus, baslangic_at, bitis_at) VALUES (${og!.id}, ${tn!.id}, 5, 0, now(), now() + interval '1 day') RETURNING id`;
    await expect(sql`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, neden) VALUES (${pk!.id}, 'acilis', 1, 'x')`).rejects.toMatchObject({ constraint_name: "hak_defteri_tur_kilitli" });
  });

  it("sistemde olan öğrenci atlanır (paketi açılmaz); yeni olan oluşur", async () => {
    const soyad = ad();
    const var_ = ad();
    await sahip`INSERT INTO kisi.ogrenci_profili (ad, soyad, dogum_tarihi) VALUES (${var_}, ${soyad}, DATE '1995-02-02')`;
    const csv = [CSV_BASLIK, `${var_},${soyad},1995-02-02,,,${paketKod},3,2099-01-31`, `${ad()},${soyad},1996-02-02,,,${paketKod},3,2099-01-31`].join("\n");
    const c = await uygula(r.super_yonetici!, csv);
    expect(c.statusCode, c.body).toBe(201);
    expect(c.json()).toMatchObject({ olusturulan: 1, mevcutAtlanan: 1, paketAcilan: 1, hakToplam: 3 });
  });

  it("toplu iptal: harcanmamış paket ters 'duzeltme' satırıyla kapanır, öğrenci arşive gider; ikinci iptal 409; geçmişte görünür", async () => {
    const soyad = ad();
    const c = await uygula(r.super_yonetici!, [CSV_BASLIK, `${ad()},${soyad},1990-01-01,,,${paketKod},5,2099-01-31`, `${ad()},${soyad},1991-01-01,,,,,`].join("\n"));
    expect(c.statusCode, c.body).toBe(201);
    const id = c.json().kayitId as string;
    expect((await csvGonder(`/ice-aktarim/${id}/iptal`, r.planlama!, "")).statusCode).toBe(403);
    expect((await csvGonder(`/ice-aktarim/${id}/iptal`, r.super_yonetici!, "", false)).statusCode).toBe(403);
    const i = await csvGonder(`/ice-aktarim/${id}/iptal`, r.super_yonetici!, "");
    expect(i.statusCode, i.body).toBe(200);
    expect(i.json()).toMatchObject({ kayitId: id, iptalEdilen: 2 });
    for (const o of await ogrenciler(soyad)) {
      expect(o.hesap_durumu).toBe("arsiv");
      expect(o.silindi_at).not.toBeNull();
    }
    const [paketli] = await sahip<{ id: string }[]>`SELECT o.id FROM kisi.ogrenci_profili o JOIN paket.ogrenci_paketi p ON p.ogrenci_id = o.id WHERE o.soyad = ${soyad}`;
    expect(await defter(paketli!.id)).toEqual([{ tur: "acilis", adet: 5, tutar_kurus: null }, { tur: "duzeltme", adet: -5, tutar_kurus: null }]);
    expect((await sahip<{ durum: string; b: number }[]>`SELECT p.durum, bk.bakiye::int AS b FROM paket.ogrenci_paketi p JOIN paket.hak_bakiye bk ON bk.ogrenci_paketi_id = p.id WHERE p.ogrenci_id = ${paketli!.id}`)[0]).toEqual({ durum: "iptal", b: 0 });
    const ikinci = await csvGonder(`/ice-aktarim/${id}/iptal`, r.super_yonetici!, "");
    expect(ikinci.statusCode).toBe(409);
    expect(ikinci.json().parametreler.kural).toBe("AKTARIM_ZATEN_IPTAL");
    const g = (await json("GET", "/ice-aktarim/gecmis", r.super_yonetici!)).json().aktarimlar as Array<{ id: string; asama: string; iptalEdildi: boolean }>;
    expect(g.find((x) => x.id === id)).toMatchObject({ asama: "uygulandi", iptalEdildi: true });
  });

  it("toplu iptal, aktarımdan sonra hak kullanılmışsa REDDEDİLİR ve hiçbir şey değişmez (tek işlem)", async () => {
    const soyad = ad();
    const c = await uygula(r.super_yonetici!, [CSV_BASLIK, `${ad()},${soyad},1990-01-01,,,${paketKod},5,2099-01-31`, `${ad()},${soyad},1991-01-01,,,${paketKod},5,2099-01-31`].join("\n"));
    expect(c.statusCode, c.body).toBe(201);
    const [son] = await sahip<{ id: string; paket: string }[]>`SELECT o.id, p.id AS paket FROM kisi.ogrenci_profili o JOIN paket.ogrenci_paketi p ON p.ogrenci_id = o.id WHERE o.soyad = ${soyad} ORDER BY o.id DESC LIMIT 1`;
    await sahip`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, neden) VALUES (${son!.paket}, 'duzeltme', -1, 'kullanim')`;
    const i = await csvGonder(`/ice-aktarim/${c.json().kayitId}/iptal`, r.super_yonetici!, "");
    expect(i.statusCode, i.body).toBe(409);
    expect(i.json().parametreler.kural).toBe("AKTARIM_KULLANILMIS");
    for (const o of await ogrenciler(soyad)) expect(o.hesap_durumu).toBe("girissiz");
    expect((await sahip`SELECT 1 FROM paket.ogrenci_paketi WHERE ogrenci_id IN (SELECT id FROM kisi.ogrenci_profili WHERE soyad = ${soyad}) AND durum = 'iptal'`).length).toBe(0);
  });

  it("ön izleme paket kodunu doğrular (bilinmeyen kod satırı hatalı)", async () => {
    const c = await csvGonder("/ice-aktarim/ogrenci/on-izleme", r.super_yonetici!, [CSV_BASLIK, `${ad()},Test,2000-01-01,,,YOK-KOD,2,2099-01-31`].join("\n"));
    expect(c.statusCode, c.body).toBe(200);
    expect(c.json().satirlar[0]).toMatchObject({ durum: "hatali", hatalar: ["PAKET_KODU_BILINMIYOR"] });
  });
});
