import { execFileSync } from "node:child_process";
import { randomInt, randomUUID } from "node:crypto";
import { resolve } from "node:path";
import type { FastifyInstance } from "fastify";
import { PgBoss } from "pg-boss";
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
import { ISLER, isleriKur } from "../src/moduller/zamanli/isler";
import { OtomatikIsServisi } from "../src/moduller/zamanli/otomatik-is-servis";
import { TEST_AKTOR_AYARI, testAktoruHazirla } from "./test-aktor";

// Faz 3 dilim 2 kabul ölçütü: ekip/faz3/02_zamanli_isler.md. Gerçek PostgreSQL (uygulama rolü) + gerçek pg-boss.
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
if (!SAHIP_URL) console.warn("[otomatik-is-pg.test] DATABASE_TEST_URL/DATABASE_MIGRATE_URL yok: gerçek PostgreSQL testleri ATLANDI.");

const COK = { limit: 1_000_000, pencereSn: 900 };
const AYAR: Partial<OturumAyarlari> = {
  sinirlar: { giris_hesap: COK, giris_hesap_ip: COK, giris_ip: COK, kod_ip: COK, yeniden_hesap: COK, davet_ip: COK, kod_telefon: COK, parola_ip: COK, parola_hesap: COK },
};
const yeniTelefon = () => `+905${String(randomInt(1e9)).padStart(9, "0")}`;
const yeniEposta = () => `o.${randomUUID().slice(0, 12)}@ornek.test`;
const benzersiz = (on: string) => `${on} ${randomUUID().slice(0, 8)}`;
const ZOOM = "https://zoom.us/j/1234567890";
const SAAT = 3_600_000;
const sonra = (saat: number) => new Date(Date.now() + saat * SAAT).toISOString();
const bekle = (ms: number) => new Promise((c) => setTimeout(c, ms));

class Gonderici implements KodGonderici {
  readonly yalnizGelistirme = false;
  async gonder() { /* kod kullanılmıyor */ }
}

describe.skipIf(!SAHIP_URL)("zamanlanmış işler: min katılımcı iptali, hatırlatma, worker (gerçek PostgreSQL)", () => {
  let sql: Sql;
  let sahip: postgres.Sql;
  let d: Depolar;
  let app: FastifyInstance;
  let servis: OtomatikIsServisi;
  let ozet = "";
  let planlama = "";

  async function cozucu(id: string): Promise<YetkiKimligi | null> {
    const [y] = await sql<{ turler: string[]; personel_roller: string[]; izinler: string[] }[]>`
      SELECT turler, personel_roller, izinler FROM kimlik.kullanici_yetki WHERE kullanici_id = ${id}`;
    return y ? {
      kullaniciId: id, turler: y.turler as YetkiKimligi["turler"], personelRolleri: y.personel_roller as YetkiKimligi["personelRolleri"],
      izinler: y.izinler, yenidenDogrulamaGecerli: true,
    } : null;
  }
  async function kullanici(rol: string): Promise<string> {
    const [k] = await sql<{ id: string }[]>`
      INSERT INTO kimlik.kullanici (eposta, telefon, parola_hash, ad, soyad, durum) VALUES (${yeniEposta()}, ${yeniTelefon()}, ${ozet}, 'Ayşe', 'Test', 'aktif') RETURNING id`;
    await sql`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES (${k!.id}, ${rol})`;
    return k!.id;
  }
  const istek = (yontem: "GET" | "POST" | "PUT", url: string, aktor: string, govde?: unknown) =>
    app.inject({
      method: yontem, url,
      headers: { "x-test-kullanici": aktor, ...(yontem !== "GET" ? { "idempotency-key": randomUUID() } : {}) },
      ...(govde === undefined ? {} : { payload: govde as never }),
    });

  /** Branş + öğretmen + kurs (grup min/max). */
  async function hazirla(min: number, tur: "grup" | "bireysel" = "grup") {
    const brans = (await istek("POST", "/branslar", planlama, { ad: benzersiz("Branş") })).json().brans as { id: string };
    const og = await istek("POST", "/ogretmenler", planlama, { adSoyad: "Fatma Nur Demir", eposta: yeniEposta(), telefon: yeniTelefon(), branslar: [brans.id], sabitLink: ZOOM, gerekce: "Test gerekçesi" });
    expect(og.statusCode, og.body).toBe(201);
    const k = await istek("POST", "/kurslar", planlama, { bransId: brans.id, ad: benzersiz("Kurs"), varsayilanTur: tur, varsayilanSureDk: 60, varsayilanMin: min, varsayilanMax: tur === "grup" ? 8 : 1 });
    expect(k.statusCode, k.body).toBe(201);
    return { brans, ogretmenId: og.json().ogretmen.id as string, kurs: k.json().kurs as { id: string } };
  }
  type H = Awaited<ReturnType<typeof hazirla>>;
  /** Yayında ders; `yayinGunOnce` yayınlanma zamanını geriye çeker (yayın penceresi kuralı için). */
  async function ders(h: H, saat: number, yayinGunOnce = 5) {
    const c = await istek("POST", "/ders-oturumlari", planlama, { kursId: h.kurs.id, ogretmenId: h.ogretmenId, baslangicAt: sonra(saat), durum: "yayinda" });
    expect(c.statusCode, c.body).toBe(201);
    const o = c.json().oturum as { id: string };
    await sahip`UPDATE ders.ders_oturumu SET yayinlanma_at = now() - make_interval(days => ${yayinGunOnce}) WHERE id = ${o.id}`;
    return o;
  }
  async function ogrenci() {
    const kid = await kullanici("ogrenci");
    const [p] = await sahip<{ id: string }[]>`
      INSERT INTO kisi.ogrenci_profili (kullanici_id, ad, soyad, dogum_tarihi, hesap_durumu) VALUES (${kid}, ${"Öğr" + randomUUID().slice(0, 6)}, 'Deneme', DATE '2005-01-01', 'aktif') RETURNING id`;
    return { kid, id: p!.id };
  }
  /** Ödenmiş (hak harcanmış) randevu: paket + `verildi` + `kullanildi` (telafi dönüş satırı ancak önceki harcamaya bağlanır). */
  const randevu = async (oturumId: string, ogrenciId: string) => {
    const [t] = await sahip<{ id: string }[]>`INSERT INTO paket.paket_tanimi (kod, ad, tur, ders_sayisi, gecerlilik_gun, fiyat_kurus) VALUES (${"T" + randomUUID().slice(0, 10)}, 'Test', 'grup', 5, 90, 1000) RETURNING id`;
    const [p] = await sahip<{ id: string }[]>`INSERT INTO paket.ogrenci_paketi (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, net_tutar_kurus, baslangic_at, bitis_at) VALUES (${ogrenciId}, ${t!.id}, 5, 1000, now() - interval '1 day', now() + interval '60 days') RETURNING id`;
    await sahip`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, idem_anahtari) VALUES (${p!.id}, 'verildi', 5, ${"v:" + randomUUID()})`;
    const [r] = await sahip<{ id: string }[]>`INSERT INTO ders.randevu (oturum_id, ogrenci_id, durum, iptal_sonu_at) VALUES (${oturumId}, ${ogrenciId}, 'onaylandi', now() + interval '1 hour') RETURNING id`;
    await sahip`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, randevu_id) VALUES (${p!.id}, 'kullanildi', -1, ${r!.id})`;
    return r!.id;
  };
  const oturumDurumu = async (id: string) => (await sahip<{ durum: string; iptal_kaynak: string | null }[]>`SELECT durum, iptal_kaynak FROM ders.ders_oturumu WHERE id = ${id}`)[0]!;
  const bildirimSayisi = async (alici: string, olay: string) => Number((await sahip<{ n: string }[]>`SELECT count(*) AS n FROM bildirim.bildirim WHERE alici_id = ${alici} AND olay = ${olay}`)[0]!.n);

  beforeAll(async () => {
    sql = havuzOlustur({ url: URL_!, enFazla: 15, baglantiAyarlari: TEST_AKTOR_AYARI });
    sahip = postgres(SAHIP_URL!, { max: 4, onnotice: () => {} });
    await testAktoruHazirla(sahip as unknown as import("postgres").Sql);
    // Kuyruk şeması: gerçek kurulum betiği (migrasyon rolü) + uygulama rolüne yetki.
    execFileSync(process.execPath, [resolve(KOK, "scripts/kuyruk-kur.mjs")], { env: { ...process.env, DATABASE_URL: SAHIP_URL! }, stdio: "pipe" });
    d = pgDepolari(sql);
    servis = new OtomatikIsServisi(sql, d, { error: (o, m) => console.error(m, o), info: () => {} });
    ozet = await parolaOzetle("Test-parola-1", { N: 2 ** 10, r: 8, p: 1 });
    app = await buildApp({
      sql, depolar: d, oturum: { gonderici: new Gonderici(), sql, ayarlar: AYAR },
      kimlikCozucu: (i) => { const id = i.headers["x-test-kullanici"]; return typeof id === "string" ? cozucu(id) : null; },
    });
    planlama = await kullanici("planlama");
    // Önceki koşulardan kalan adayları sıfırla: bu testin dersleri dışındaki yayındaki grup dersleri iptal adayı olmasın.
    await sahip`UPDATE ders.ders_oturumu SET yayinlanma_at = now() WHERE durum = 'yayinda' AND tur = 'grup' AND baslangic_at > now()`;
  }, 90_000);
  afterAll(async () => {
    await app?.close();
    await sql?.end({ timeout: 5 });
    await sahip?.end({ timeout: 5 });
  });

  it("min altı grup dersi iptal edilir: iptal olayı, telafi hakkı, denetim (Sistem), bildirimler; ikinci tur ve eşzamanlı tur çift iş yapmaz", async () => {
    const h = await hazirla(3);
    const o = await ders(h, 20);                                   // 24 sa penceresinde, 5 gündür yayında, min 3
    const a = await ogrenci(); const b = await ogrenci();
    const ra = await randevu(o.id, a.id); const rb = await randevu(o.id, b.id);   // 2 < 3
    const staff = await kullanici("planlama");
    const ogretmenKid = (await sahip<{ kullanici_id: string }[]>`SELECT kullanici_id FROM kisi.ogretmen_profili WHERE id = ${h.ogretmenId}`)[0]!.kullanici_id;

    const [s1, s2] = await Promise.all([servis.minKatilimciKontrol(), servis.minKatilimciKontrol()]);   // eşzamanlı iki worker
    expect(s1.iptal + s2.iptal).toBe(1);
    expect(await oturumDurumu(o.id)).toEqual({ durum: "iptal", iptal_kaynak: "min_katilimci" });
    const rv = await sahip<{ id: string; durum: string }[]>`SELECT id, durum FROM ders.randevu WHERE oturum_id = ${o.id} ORDER BY id`;
    expect(rv.map((x) => x.durum)).toEqual(["telafi_bekliyor", "telafi_bekliyor"]);
    // her randevu için TEK iptal olayı ve TEK telafi hakkı (+1)
    for (const r of [ra, rb]) {
      expect(Number((await sahip<{ n: string }[]>`SELECT count(*) AS n FROM ders.iptal_olayi WHERE randevu_id = ${r} AND kaynak = 'min_katilimci'`)[0]!.n)).toBe(1);
      expect(Number((await sahip<{ n: string }[]>`SELECT count(*) AS n FROM paket.hak_defteri WHERE randevu_id = ${r} AND tur = 'telafi' AND adet = 1`)[0]!.n)).toBe(1);
    }
    const [den] = await sahip<{ aktor_id: string; eylem: string }[]>`SELECT aktor_id, eylem FROM sistem.denetim_kaydi WHERE nesne_id = ${o.id} AND eylem = 'ders_oturumu.otomatik_iptal'`;
    expect(den).toMatchObject({ aktor_id: SISTEM_AKTOR_ID });
    // bildirimler: öğrenciler, öğretmen, personel; sistem aktörüne yok
    expect(await bildirimSayisi(a.kid, "ders.iptal")).toBe(1);
    expect(await bildirimSayisi(b.kid, "ders.iptal")).toBe(1);
    expect(await bildirimSayisi(ogretmenKid, "ders.iptal")).toBe(1);
    expect(await bildirimSayisi(staff, "ders.otomatik_iptal")).toBe(1);
    expect(await bildirimSayisi(SISTEM_AKTOR_ID, "ders.otomatik_iptal")).toBe(0);
    // tekrar çalışma: yeni iptal, telafi ya da bildirim yok
    expect(await servis.minKatilimciKontrol()).toMatchObject({ iptal: 0 });
    expect(await bildirimSayisi(a.kid, "ders.iptal")).toBe(1);
  });

  it("iptal EDİLMEYENLER: asgariye ulaşan, geç yayınlanan, bireysel, pencere dışı, taslak ve başlamış ders", async () => {
    const hG = await hazirla(2);
    const yeterli = await ders(hG, 20); const x = await ogrenci(); const y = await ogrenci();
    await randevu(yeterli.id, x.id); await randevu(yeterli.id, y.id);                 // 2 >= 2
    const gec = await ders(hG, 21, 0);                                                // yayınlanma 24 sa eşiğinden SONRA (şimdi)
    const uzak = await ders(hG, 30);                                                  // pencere dışı
    const hB = await hazirla(1, "bireysel");
    const bireysel = await ders(hB, 20);
    const taslakAday = await ders(hG, 22);
    await sahip`UPDATE ders.ders_oturumu SET durum = 'taslak', yayinlanma_at = NULL WHERE id = ${taslakAday.id}`;
    const s = await servis.minKatilimciKontrol();
    expect(s.iptal).toBe(0);
    for (const o of [yeterli, gec, uzak, bireysel]) expect((await oturumDurumu(o.id)).durum).toBe("yayinda");
    expect((await oturumDurumu(taslakAday.id)).durum).toBe("taslak");
  });

  it("asgariye ulaşan ders aday olmaz; ikinci randevu gelince önceki aday da iptal edilmez", async () => {
    const h = await hazirla(2);
    const o = await ders(h, 20);
    const a = await ogrenci();
    await randevu(o.id, a.id);                                    // 1 < 2: aday
    // aday listesi alındıktan SONRA ikinci randevu gelirse: kontrol turunda aday olmaz; doğrudan koşulu burada sınarız
    const b = await ogrenci();
    await randevu(o.id, b.id);                                    // 2 >= 2
    expect((await servis.minKatilimciKontrol()).iptal).toBe(0);
    expect((await oturumDurumu(o.id)).durum).toBe("yayinda");
  });

  it("yer tutan (ödenmemiş) randevu: hak/telafi DOĞMAZ, yer tutma kapanır, randevu iptal olur; ödenmiş randevuya telafi yazılır", async () => {
    const h = await hazirla(3);
    const o = await ders(h, 20);
    const odenmis = await ogrenci(); const bekleyen = await ogrenci();
    const rOdenmis = await randevu(o.id, odenmis.id);
    const rBekleyen = (await sahip<{ id: string }[]>`INSERT INTO ders.randevu (oturum_id, ogrenci_id, durum, iptal_sonu_at) VALUES (${o.id}, ${bekleyen.id}, 'onay_bekliyor', now() + interval '1 hour') RETURNING id`)[0]!.id;
    const [t] = await sahip<{ id: string }[]>`INSERT INTO paket.paket_tanimi (kod, ad, tur, ders_sayisi, gecerlilik_gun, fiyat_kurus) VALUES (${"Y" + randomUUID().slice(0, 10)}, 'YT', 'grup', 5, 90, 1000) RETURNING id`;
    const [sat] = await sahip<{ id: string }[]>`INSERT INTO paket.satis (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, gecerlilik_gun_anlik, ders_turu, brans_id, liste_kurus, olusturan_id) VALUES (${bekleyen.id}, ${t!.id}, 5, 90, 'grup', ${h.brans.id}, 1000, ${planlama}) RETURNING id`;
    const kod = "AKD-" + Array.from({ length: 8 }, () => "ABCDEFGHJKMNPQRSTUVWXYZ23456789"[randomInt(31)]).join("");
    const [od] = await sahip<{ id: string }[]>`INSERT INTO paket.odeme (satis_id, ogrenci_id, yontem, tutar_kurus, eslestirme_kodu, olusturan_id) VALUES (${sat!.id}, ${bekleyen.id}, 'havale', 1000, ${kod}, ${planlama}) RETURNING id`;
    await sahip`INSERT INTO ders.yer_tutma (randevu_id, odeme_id, ogrenci_id) VALUES (${rBekleyen}, ${od!.id}, ${bekleyen.id})`;
    const s = await servis.minKatilimciKontrol();
    expect(s.iptal).toBe(1);
    expect((await sahip<{ durum: string }[]>`SELECT durum FROM ders.randevu WHERE id = ${rBekleyen}`)[0]!.durum).toBe("iptal");
    expect((await sahip<{ durum: string }[]>`SELECT durum FROM ders.yer_tutma WHERE randevu_id = ${rBekleyen}`)[0]!.durum).toBe("iptal");
    expect(Number((await sahip<{ n: string }[]>`SELECT count(*) AS n FROM paket.hak_defteri WHERE randevu_id = ${rBekleyen}`)[0]!.n)).toBe(0);
    expect((await sahip<{ durum: string }[]>`SELECT durum FROM ders.randevu WHERE id = ${rOdenmis}`)[0]!.durum).toBe("telafi_bekliyor");
    expect(Number((await sahip<{ n: string }[]>`SELECT count(*) AS n FROM paket.hak_defteri WHERE randevu_id = ${rOdenmis} AND tur = 'telafi'`)[0]!.n)).toBe(1);
    // ödeme kaydına dokunulmadı (para akışı otomatik işte değişmez)
    expect((await sahip<{ durum: string }[]>`SELECT durum FROM paket.odeme WHERE id = ${od!.id}`)[0]!.durum).toBe("bekleniyor");
  });

  it("zamanlayıcı işlevleri uygulama rolüyle çağrılır; başka DEFINER işlevler ve bildirim.gonder çağrılamaz", async () => {
    await expect(servis.hatirlatmalariUret()).resolves.toBeGreaterThanOrEqual(0);
    await expect(servis.hakBitisUyarilariniUret()).resolves.toBeGreaterThanOrEqual(0);
    await expect(sql`SELECT bildirim.gonder(${SISTEM_AKTOR_ID}::uuid, 'x.y', 'B', 'M', NULL, 'k')`).rejects.toThrow(/permission denied/);
  });

  it("süre sonu (karar 40): uygulama rolüyle çağrılır, eşzamanlı iki tur paket başına tek satır yazar; 'sure_sonu' doğrudan yazılamaz", async () => {
    const a = await ogrenci();
    const [t] = await sahip<{ id: string }[]>`INSERT INTO paket.paket_tanimi (kod, ad, tur, ders_sayisi, gecerlilik_gun, fiyat_kurus) VALUES (${"S" + randomUUID().slice(0, 10)}, 'Test', 'grup', 5, 30, 1000) RETURNING id`;
    const paket = async () => {
      const [p] = await sahip<{ id: string }[]>`INSERT INTO paket.ogrenci_paketi (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, net_tutar_kurus, baslangic_at, bitis_at) VALUES (${a.id}, ${t!.id}, 5, 1000, now() - interval '40 days', now() - interval '1 hour') RETURNING id`;
      await sahip`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, idem_anahtari) VALUES (${p!.id}, 'verildi', 4, ${"v:" + randomUUID()})`;
      return p!.id;
    };
    const p1 = await paket();
    const p2 = await paket();
    const [s1, s2] = await Promise.all([servis.sureSonuIsle(), servis.sureSonuIsle()]);
    expect(s1 + s2).toBeGreaterThanOrEqual(2);   // başka testlerin süresi geçmiş paketleri de sayılabilir
    for (const p of [p1, p2]) {
      const satir = await sahip<{ adet: number }[]>`SELECT adet FROM paket.hak_defteri WHERE ogrenci_paketi_id = ${p} AND tur = 'sure_sonu'`;
      expect(satir.map((x) => x.adet)).toEqual([-4]);
      expect((await sahip<{ durum: string }[]>`SELECT durum FROM paket.ogrenci_paketi WHERE id = ${p}`)[0]!.durum).toBe("suresi_doldu");
    }
    expect(await servis.sureSonuIsle()).toBe(0);
    expect(await bildirimSayisi(a.kid, "hak.suresi_doldu")).toBe(2);
    await expect(sql`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, idem_anahtari) VALUES (${p1}, 'sure_sonu', -1, ${"x:" + randomUUID()})`).rejects.toThrow(/uygulama rolunden yazilamaz \(tur=sure_sonu\)/);
  });

  it("worker: pg-boss uygulama rolüyle (DDL yok) çizelgeyi yazar, işi çalıştırır; kapalı özellik zamanlanmaz", async () => {
    const boss = new PgBoss({ connectionString: URL_!, schema: "pgboss", migrate: false, createSchema: false, max: 3 });
    boss.on("error", () => { /* test sonunda kapanış gürültüsü */ });
    const cagri = { hatirlatma: 0, hak: 0, min: 0, sure: 0 };
    const sahte = {
      hatirlatmalariUret: async () => { cagri.hatirlatma += 1; return 0; },
      hakBitisUyarilariniUret: async () => { cagri.hak += 1; return 0; },
      minKatilimciKontrol: async () => { cagri.min += 1; return { aday: 0, iptal: 0, atlanan: 0 }; },
      sureSonuIsle: async () => { cagri.sure += 1; return 0; },
      dersKayitlariniTemizle: async () => 0,
    } as unknown as OtomatikIsServisi;
    await boss.start();
    try {
      const gunluk = { error: () => {}, info: () => {} };
      expect(await isleriKur(boss, sahte, gunluk, { otomatikMinIptal: false })).toEqual([ISLER.hatirlatma.kuyruk, ISLER.hakBitis.kuyruk, ISLER.sureSonu.kuyruk]);
      await boss.send(ISLER.hatirlatma.kuyruk, {});
      await boss.send(ISLER.hakBitis.kuyruk, {});
      await boss.send(ISLER.sureSonu.kuyruk, {});
      for (let i = 0; i < 40 && (cagri.hatirlatma === 0 || cagri.hak === 0 || cagri.sure === 0); i += 1) await bekle(250);
      expect(cagri.sure).toBeGreaterThanOrEqual(1);
      expect(cagri.hatirlatma).toBeGreaterThanOrEqual(1);
      expect(cagri.hak).toBeGreaterThanOrEqual(1);
      expect(cagri.min).toBe(0);
      const zamanlar = (await sahip<{ name: string }[]>`SELECT name FROM pgboss.schedule ORDER BY name`).map((r) => r.name);
      expect(zamanlar).toContain(ISLER.hatirlatma.kuyruk);
      expect(zamanlar).toContain(ISLER.sureSonu.kuyruk);
      expect(zamanlar).not.toContain(ISLER.minKatilimci.kuyruk);
    } finally {
      await boss.stop({ graceful: false, timeout: 3000 });
    }
  }, 30_000);
});
