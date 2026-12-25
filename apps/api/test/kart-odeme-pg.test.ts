import { randomInt, randomUUID } from "node:crypto";
import { resolve } from "node:path";
import type { FastifyInstance } from "fastify";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SISTEM_AKTOR_ID } from "@akademi/shared";
import { havuzOlustur, type Sql } from "../src/cekirdek/db";
import type { YetkiKimligi } from "../src/cekirdek/yetki";
import { buildApp } from "../src/app";
import { type Depolar, pgDepolari } from "../src/depolar";
import type { KodGonderici } from "../src/moduller/kimlik/kod-gonderici";
import type { OturumAyarlari } from "../src/moduller/kimlik/oturum-servis";
import { parolaOzetle } from "../src/moduller/kimlik/parola";
import type { KartFormuIstegi, KartOdemeSaglayici, KartSonucuHam } from "../src/moduller/paket/iyzico";
import { KartOdemeServisi } from "../src/moduller/paket/kart-odeme-servis";

// Kartla ödeme (0030) kabul ölçütü: ekip/faz3/06_kart_odeme.md. Gerçek PostgreSQL (uygulama rolü); iyzico sahte sağlayıcıyla (ağ yok).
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
const COK = { limit: 1_000_000, pencereSn: 900 };
const AYAR: Partial<OturumAyarlari> = {
  sinirlar: { giris_hesap: COK, giris_hesap_ip: COK, giris_ip: COK, kod_ip: COK, yeniden_hesap: COK, davet_ip: COK, kod_telefon: COK, parola_ip: COK, parola_hesap: COK },
};
const yeniTelefon = () => `+905${String(randomInt(1e9)).padStart(9, "0")}`;
const yeniEposta = () => `k.${randomUUID().slice(0, 12)}@ornek.test`;
const benzersiz = (on: string) => `${on} ${randomUUID().slice(0, 8)}`;

class Gonderici implements KodGonderici {
  readonly yalnizGelistirme = false;
  async gonder() { /* kullanılmıyor */ }
}

/** Sahte iyzico: token -> sonuç. `sonuc` verilmeyen token için ödeme tutarı kadar başarılı döner. */
class SahteIyzico implements KartOdemeSaglayici {
  formlar: KartFormuIstegi[] = [];
  sonuclar = new Map<string, Partial<KartSonucuHam> | "ag_hatasi">();
  async formBaslat(i: KartFormuIstegi) {
    this.formlar.push(i);
    const token = `tok${randomUUID().replace(/-/g, "")}`;
    return { token, odemeSayfasiUrl: `https://sandbox-cpp.iyzipay.com/?token=${token}` };
  }
  async sonucGetir(token: string, denemeId: string): Promise<KartSonucuHam> {
    const s = this.sonuclar.get(token);
    if (s === "ag_hatasi") throw new Error("ag");
    const form = this.formlar.find((f) => f.denemeId === denemeId)!;
    return { basarili: true, odenenKurus: form.tutarKurus, odemeNo: String(randomInt(1e9)), hata: null, ...s };
  }
}

describe.skipIf(!SAHIP_URL)("kartla ödeme (iyzico, 0030; gerçek PostgreSQL)", () => {
  let sql: Sql;
  let sahip: postgres.Sql;
  let d: Depolar;
  let app: FastifyInstance;
  const iyz = new SahteIyzico();
  const r: Record<string, string> = {};

  async function cozucu(id: string): Promise<YetkiKimligi | null> {
    const [y] = await sql<{ turler: string[]; personel_roller: string[]; izinler: string[] }[]>`
      SELECT turler, personel_roller, izinler FROM kimlik.kullanici_yetki WHERE kullanici_id = ${id}`;
    return y ? { kullaniciId: id, turler: y.turler as YetkiKimligi["turler"], personelRolleri: y.personel_roller as YetkiKimligi["personelRolleri"], izinler: y.izinler, yenidenDogrulamaGecerli: true } : null;
  }
  async function kullanici(rol: string, eposta: string | null = yeniEposta()) {
    const ozet = await parolaOzetle("Test-parola-1", { N: 2 ** 10, r: 8, p: 1 });
    const [k] = await sql<{ id: string }[]>`
      INSERT INTO kimlik.kullanici (eposta, telefon, parola_hash, ad, soyad, durum) VALUES (${eposta}, ${yeniTelefon()}, ${ozet}, 'Ayşe', 'Test', 'aktif') RETURNING id`;
    await sql`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES (${k!.id}, ${rol})`;
    return k!.id;
  }
  async function ogrenci() {
    const kid = await kullanici("ogrenci");
    const [o] = await sql<{ id: string }[]>`
      INSERT INTO kisi.ogrenci_profili (kullanici_id, ad, soyad, dogum_tarihi, hesap_durumu) VALUES (${kid}, 'Ali', 'Öğrenci', DATE '2005-03-04', 'aktif') RETURNING id`;
    return { id: o!.id, kid };
  }
  const cagir = (yontem: "GET" | "POST", url: string, aktor: string | null, govde?: unknown, idem = false) =>
    app.inject({
      method: yontem, url,
      headers: { ...(aktor ? { "x-test-kullanici": aktor } : {}), ...(idem ? { "idempotency-key": randomUUID() } : {}) },
      ...(govde === undefined ? {} : { payload: govde as object }),
    });
  const donus = (token: string) => app.inject({
    method: "POST", url: "/odemelerim/kart/donus", headers: { "content-type": "application/x-www-form-urlencoded", origin: "https://sandbox-cpp.iyzipay.com" },
    payload: `token=${encodeURIComponent(token)}`,
  });

  /** Havale satışı + ödeme (bekleniyor). */
  async function satis(yontem: "havale" | "elden" = "havale") {
    const b = await cagir("POST", "/branslar", r.planlama!, { ad: benzersiz("Branş") });
    const p = await cagir("POST", "/paketler", r.yonetici!, { ad: benzersiz("Paket"), tur: "bireysel", bransId: b.json().brans.id, dersSayisi: 8, gecerlilikGun: 90, fiyatKurus: 800_000 });
    expect(p.statusCode, p.body).toBe(201);
    const o = await ogrenci();
    const s = await cagir("POST", "/satislar", r.yonetici!, { ogrenciId: o.id, paketTanimiId: p.json().paket.id, yontem, ...(yontem === "elden" ? { referans: "Makbuz 1" } : {}) }, true);
    expect(s.statusCode, s.body).toBe(201);
    return { o, odemeId: s.json().satis.odeme.id as string };
  }
  const odeme = async (id: string) => (await sahip<{ durum: string; yontem: string; referans: string | null; karar_veren_id: string | null }[]>`SELECT durum, yontem, referans, karar_veren_id FROM paket.odeme WHERE id = ${id}`)[0]!;
  const sonToken = () => iyz.formlar.at(-1) && sahip<{ token: string }[]>`SELECT token FROM paket.kart_odeme_denemesi WHERE id = ${iyz.formlar.at(-1)!.denemeId}`.then((x) => x[0]!.token);

  beforeAll(async () => {
    sql = havuzOlustur({ url: URL_!, enFazla: 10 });
    sahip = postgres(SAHIP_URL!, { max: 2, onnotice: () => {} });
    d = pgDepolari(sql);
    app = await buildApp({
      sql, depolar: d, oturum: { gonderici: new Gonderici(), sql, ayarlar: AYAR },
      kimlikCozucu: (i) => { const id = i.headers["x-test-kullanici"]; return typeof id === "string" ? cozucu(id) : null; },
      kartOdeme: { saglayici: iyz, genelAdres: "https://online.ornek.test" },
      webKokenleri: ["https://online.ornek.test"],
    });
    for (const rol of ["yonetici", "planlama", "finans"]) r[rol] = await kullanici(rol);
  });
  afterAll(async () => {
    await app?.close();
    await sql?.end({ timeout: 5 });
    await sahip?.end({ timeout: 5 });
  });

  it("öğrenci başlatır -> iyzico formu -> geri dönüş: ödeme kart ile onaylanır, hak yazılır, öğrenciye bildirim; tekrar dönüş çift iş yapmaz", async () => {
    const { o, odemeId } = await satis();
    const liste = await cagir("GET", "/odemelerim", o.kid);
    expect(liste.json().odemeler[0].kartlaOdenebilir).toBe(true);
    const b = await cagir("POST", `/odemelerim/${odemeId}/kart`, o.kid, {});
    expect(b.statusCode, b.body).toBe(200);
    expect(b.json().odemeSayfasiUrl).toMatch(/^https:\/\/sandbox-cpp\.iyzipay\.com\//);
    const f = iyz.formlar.at(-1)!;
    expect(f).toMatchObject({ tutarKurus: 800_000, donusAdresi: "https://online.ornek.test/odemelerim/kart/donus" });
    expect(f.alici.eposta).toMatch(/@ornek\.test$/);
    // kart sürerken elle onay ve ret kapalı
    const onay = await cagir("POST", `/odemeler/${odemeId}/onayla`, r.finans!, {}, true);
    expect(onay.statusCode).toBe(400);
    expect(onay.json().parametreler.kural).toBe("KART_ODEME_SURUYOR");

    const token = (await sonToken())!;
    const c = await donus(token);
    expect(c.statusCode).toBe(303);
    expect(c.headers.location).toBe("/odemelerim?kart=basarili");
    const od = await odeme(odemeId);
    expect(od).toMatchObject({ durum: "basarili", yontem: "kart", karar_veren_id: SISTEM_AKTOR_ID });
    expect(od.referans).toMatch(/^iyzico:\d+$/);
    const hak = await sahip<{ tur: string; adet: number }[]>`SELECT tur, adet FROM paket.hak_defteri WHERE odeme_id = ${odemeId}`;
    expect(hak).toEqual([{ tur: "verildi", adet: 8 }]);
    const bil = await sahip<{ metin: string; hedef_yol: string }[]>`SELECT metin, hedef_yol FROM bildirim.bildirim WHERE alici_id = ${o.kid} AND olay = 'odeme.durum'`;
    expect(bil).toHaveLength(1);
    expect(bil[0]!.hedef_yol).toBe("/odemelerim");
    const den = await sahip`SELECT 1 FROM sistem.denetim_kaydi WHERE nesne_id = ${odemeId} AND eylem = 'odeme.kart_onaylandi'`;
    expect(den).toHaveLength(1);

    const tekrar = await donus(token);
    expect(tekrar.headers.location).toBe("/odemelerim?kart=basarili");
    expect(await sahip`SELECT 1 FROM paket.hak_defteri WHERE odeme_id = ${odemeId}`).toHaveLength(1);
    // kart ödemesi artık başlatılamaz
    expect((await cagir("POST", `/odemelerim/${odemeId}/kart`, o.kid, {})).statusCode).toBe(400);
  });

  it("tutar farkı: ödeme onaylanmaz, deneme tutar_uyusmazligi, finansa bildirim; dönüş 'inceleniyor'", async () => {
    const { o, odemeId } = await satis();
    await cagir("POST", `/odemelerim/${odemeId}/kart`, o.kid, {});
    const token = (await sonToken())!;
    iyz.sonuclar.set(token, { odenenKurus: 1 });
    const c = await donus(token);
    expect(c.headers.location).toBe("/odemelerim?kart=inceleniyor");
    expect((await odeme(odemeId)).durum).toBe("bekleniyor");
    expect(await sahip`SELECT 1 FROM bildirim.bildirim WHERE alici_id = ${r.finans!} AND olay = 'odeme.kart_sorun'`).not.toHaveLength(0);
  });

  it("başarısız sonuç: ödeme açık kalır, sonra yeni denemeyle ödenebilir; ağ hatasında deneme açık kalır ('inceleniyor')", async () => {
    const { o, odemeId } = await satis();
    await cagir("POST", `/odemelerim/${odemeId}/kart`, o.kid, {});
    const t1 = (await sonToken())!;
    iyz.sonuclar.set(t1, { basarili: false, odenenKurus: null, odemeNo: null, hata: "kart reddedildi" });
    expect((await donus(t1)).headers.location).toBe("/odemelerim?kart=basarisiz");
    expect((await odeme(odemeId)).durum).toBe("bekleniyor");
    // başarısız denemeden sonra elle onay engeli kalkar (token'lı ama sonuçlanmış)
    await cagir("POST", `/odemelerim/${odemeId}/kart`, o.kid, {});
    const t2 = (await sonToken())!;
    iyz.sonuclar.set(t2, "ag_hatasi");
    expect((await donus(t2)).headers.location).toBe("/odemelerim?kart=inceleniyor");
    expect((await sahip<{ durum: string }[]>`SELECT durum FROM paket.kart_odeme_denemesi WHERE token = ${t2}`)[0]!.durum).toBe("basladi");
    iyz.sonuclar.delete(t2);
    expect((await donus(t2)).headers.location).toBe("/odemelerim?kart=basarili");
  });

  it("çakışma: ödeme kart sonucu gelmeden kapandıysa hak YAZILMAZ, deneme 'cakisma', finansa bildirim", async () => {
    const { o, odemeId } = await satis();
    await cagir("POST", `/odemelerim/${odemeId}/kart`, o.kid, {});
    const token = (await sonToken())!;
    // ödeme başka yoldan kapanmış (örn. eski deneme penceresi sonrası elle ret): sahip rolüyle doğrudan
    await sahip`UPDATE paket.odeme SET durum = 'reddedildi', ret_nedeni = 'test ret', karar_veren_id = ${r.finans!}, karar_at = now() WHERE id = ${odemeId}`;
    expect((await donus(token)).headers.location).toBe("/odemelerim?kart=inceleniyor");
    expect((await sahip<{ durum: string }[]>`SELECT durum FROM paket.kart_odeme_denemesi WHERE token = ${token}`)[0]!.durum).toBe("cakisma");
    expect(await sahip`SELECT 1 FROM paket.hak_defteri WHERE odeme_id = ${odemeId}`).toHaveLength(0);
  });

  it("yetki: başkasının ödemesi 404; elden ödeme kartla ödenemez; personel başlatamaz; bilinmeyen/biçimsiz token 'basarisiz'", async () => {
    const { odemeId } = await satis();
    const baska = await ogrenci();
    expect((await cagir("POST", `/odemelerim/${odemeId}/kart`, baska.kid, {})).statusCode).toBe(404);
    expect((await cagir("POST", `/odemelerim/${odemeId}/kart`, r.finans!, {})).statusCode).toBe(403);
    const e = await satis("elden");
    const c = await cagir("POST", `/odemelerim/${e.odemeId}/kart`, e.o.kid, {});
    expect(c.statusCode).toBe(400);
    expect(c.json().parametreler.kural).toBe("KART_ODEME_UYGUN_DEGIL");
    expect((await donus("yokboylebirtoken123")).headers.location).toBe("/odemelerim?kart=basarisiz");
    expect((await donus("<script>")).headers.location).toBe("/odemelerim?kart=basarisiz");
  });

  it("veritabanı kilitleri: uygulama rolü deneme yazamaz; sonuçlandırma ve aday listesi yalnız sistem aktörüyle; onay gövdesi çağrılamaz", async () => {
    const { o, odemeId } = await satis();
    await expect(sql`INSERT INTO paket.kart_odeme_denemesi (odeme_id, ogrenci_id, baslatan_id, tutar_kurus) VALUES (${odemeId}, ${o.id}, ${o.kid}, 1)`).rejects.toThrow(/permission denied/);
    await expect(sql.begin(async (tx) => {
      await tx`SELECT set_config('app.aktor_id', ${r.finans!}, true)`;
      await tx`SELECT paket.kart_odeme_sonuclandir('tokentoken', true, 1, '1', NULL)`;
    })).rejects.toThrow(/yalniz sistem/);
    await expect(sql`SELECT paket.odeme_onay_uygula(${odemeId}::uuid, ${r.finans!}::uuid)`).rejects.toThrow(/permission denied/);
    await expect(sql`SELECT * FROM paket.kart_mutabakat_adaylari()`).rejects.toThrow(/yalniz sistem/);
  });

  it("mutabakat: geri dönüşü gelmemiş, formu süresi geçmiş deneme iyzico'ya sorulup sonuçlandırılır", async () => {
    const { o, odemeId } = await satis();
    await cagir("POST", `/odemelerim/${odemeId}/kart`, o.kid, {});
    const token = (await sonToken())!;
    await sahip`ALTER TABLE paket.kart_odeme_denemesi DISABLE TRIGGER kart_deneme_degistirilemez`;
    try { await sahip`UPDATE paket.kart_odeme_denemesi SET olusma_at = now() - interval '40 minutes' WHERE token = ${token}`; }
    finally { await sahip`ALTER TABLE paket.kart_odeme_denemesi ENABLE TRIGGER kart_deneme_degistirilemez`; }
    const servis = new KartOdemeServisi(sql, d, iyz);
    expect(await servis.mutabakat()).toBeGreaterThanOrEqual(1);
    expect((await odeme(odemeId)).durum).toBe("basarili");
  });
  it("belirsiz: iyzico 24 saat yanıt veremezse deneme açık kalır, finansa BİR KEZ bildirilir", async () => {
    const { o, odemeId } = await satis();
    await cagir("POST", `/odemelerim/${odemeId}/kart`, o.kid, {});
    const token = (await sonToken())!;
    iyz.sonuclar.set(token, "ag_hatasi");
    await sahip`ALTER TABLE paket.kart_odeme_denemesi DISABLE TRIGGER kart_deneme_degistirilemez`;
    try { await sahip`UPDATE paket.kart_odeme_denemesi SET olusma_at = now() - interval '25 hours' WHERE token = ${token}`; }
    finally { await sahip`ALTER TABLE paket.kart_odeme_denemesi ENABLE TRIGGER kart_deneme_degistirilemez`; }
    const servis = new KartOdemeServisi(sql, d, iyz);
    const bildirimSay = async () => (await sahip<{ n: number }[]>`SELECT count(*)::int AS n FROM bildirim.bildirim WHERE alici_id = ${r.finans!} AND olay = 'odeme.kart_sorun'`)[0]!.n;
    const once = await bildirimSay();
    await servis.mutabakat();
    const [k] = await sahip<{ durum: string; hata: string | null }[]>`SELECT durum, hata FROM paket.kart_odeme_denemesi WHERE token = ${token}`;
    expect(k).toMatchObject({ durum: "basladi" });
    expect(k!.hata).toMatch(/24 saat/);
    expect(await bildirimSay()).toBe(once + 1);
    await servis.mutabakat();
    expect(await bildirimSay()).toBe(once + 1);
    await expect(sql`SELECT paket.kart_belirsizleri_bildir()`).rejects.toThrow(/yalniz sistem/);
    // sonuç sonradan gelirse yine onaylanır
    iyz.sonuclar.delete(token);
    expect((await donus(token)).headers.location).toBe("/odemelerim?kart=basarili");
  });

  it("form gövdesi yalnız geri dönüş ucunda kabul edilir (giriş CSRF'i yok): /oturum/kod form isteği reddedilir", async () => {
    const c = await app.inject({ method: "POST", url: "/oturum/kod", headers: { "content-type": "application/x-www-form-urlencoded" }, payload: "girisBileti=x&kod=123456" });
    // Fastify 415 (desteklenmeyen içerik türü) hata işleyicide alan listesiz DOGRULAMA_HATASI olur; gövde ayrıştırılsaydı şema hatası alanları taşırdı.
    expect(c.statusCode, c.body).toBe(400);
    expect(c.json()).toEqual({ kod: "DOGRULAMA_HATASI", parametreler: {} });
    const j = await app.inject({ method: "POST", url: "/oturum/kod", headers: { "content-type": "application/json" }, payload: "{}" });
    expect(j.json().parametreler.alanlar, j.body).toBeDefined();
  });
});
