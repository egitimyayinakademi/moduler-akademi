import { randomInt, randomUUID } from "node:crypto";
import { resolve } from "node:path";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { havuzOlustur, type Sql } from "../src/cekirdek/db";
import { buildApp } from "../src/app";
import { pgDepolari } from "../src/depolar";
import { type IlkYoneticiGirdisi, IlkYoneticiHatasi, ilkYoneticiOlustur } from "../src/moduller/kimlik/ilk-yonetici";
import type { KodGonderici, KodGonderimi } from "../src/moduller/kimlik/kod-gonderici";
import { type OturumAyarlari, VARSAYILAN_OTURUM_AYARLARI } from "../src/moduller/kimlik/oturum-servis";
import { parolaOzetle } from "../src/moduller/kimlik/parola";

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
if (!SAHIP_URL) console.warn("[ilk-yonetici-pg.test] DATABASE_TEST_URL/DATABASE_MIGRATE_URL yok: gerçek PostgreSQL testleri ATLANDI.");

const UCUZ = { N: 2 ** 10, r: 8, p: 1 };
const ucuzOzet = (p: string) => parolaOzetle(p, UCUZ);
const COK = { limit: 1_000_000, pencereSn: 900 };
const TEST_AYARI: Partial<OturumAyarlari> = {
  sinirlar: { ...VARSAYILAN_OTURUM_AYARLARI.sinirlar, giris_hesap: COK, giris_hesap_ip: COK, giris_ip: COK, kod_ip: COK },
};
const PAROLA = "Uzun-parola-12345";
const benzersiz = () => {
  const s = randomUUID().slice(0, 10);
  return { eposta: `ilk.${s}@ornek.test`, telefon: `0555${String(randomInt(1e7)).padStart(7, "0")}`.replace(/^0555(\d{3})(\d{4})$/, "0555 $1 $2") };
};

class EpostaYakalayan implements KodGonderici {
  readonly yalnizGelistirme = false;
  readonly hedefYokNedeni = "eposta_yok";
  gonderilenler: KodGonderimi[] = [];
  hedefVar(h: { telefon: string | null; eposta: string | null }) { return !!h.eposta; }
  async gonder(g: KodGonderimi) { this.gonderilenler.push(g); }
}

async function hata(p: Promise<unknown>): Promise<IlkYoneticiHatasi> {
  const e = await p.then(() => null, (x: unknown) => x);
  expect(e).toBeInstanceOf(IlkYoneticiHatasi);
  return e as IlkYoneticiHatasi;
}

describe.skipIf(!SAHIP_URL)("ilkYoneticiOlustur (gerçek PostgreSQL, uygulama rolü; QA B-53)", () => {
  let sql: Sql;
  let sahip: postgres.Sql;
  // Test veritabanında aktif Süper olmamalı: kural "hiç aktif Süper yokken" olduğu için mevcut Süper rolleri sonlandırılır
  // (personel-pg.test ile aynı yöntem; yalnız test veritabanı, sahip rolüyle).
  const superleriSifirla = () => sahip`UPDATE kimlik.kullanici_rol SET bitis_at = now() WHERE rol_kod = 'super_yonetici' AND (bitis_at IS NULL OR bitis_at > now())`;
  const satirSayisi = async (eposta: string) => (await sahip<{ n: number }[]>`SELECT count(*)::int AS n FROM kimlik.kullanici WHERE eposta = ${eposta}`)[0]!.n;

  beforeAll(async () => {
    sql = havuzOlustur({ url: URL_!, enFazla: 6 });
    sahip = postgres(SAHIP_URL!, { max: 2, onnotice: () => {} });
  });
  afterAll(async () => {
    await superleriSifirla(); // başka test dosyaları aktif Süper görmesin
    await sql?.end({ timeout: 5 });
    await sahip?.end({ timeout: 5 });
  });

  it("hesabı, rolü ve denetim kaydını yazar; parola özet olarak saklanır; denetimde kişisel veri yok", async () => {
    await superleriSifirla();
    const { eposta, telefon } = benzersiz();
    const { id } = await ilkYoneticiOlustur(sql, { eposta: eposta.toUpperCase(), adSoyad: "Ayşe  Yılmaz", telefon, parola: PAROLA }, ucuzOzet);

    const [k] = await sahip<{ eposta: string; ad: string; soyad: string; durum: string; parola_hash: string; telefon: string }[]>`
      SELECT eposta, ad, soyad, durum, parola_hash, telefon FROM kimlik.kullanici WHERE id = ${id}`;
    expect(k).toMatchObject({ eposta, ad: "Ayşe", soyad: "Yılmaz", durum: "aktif" });
    expect(k!.telefon).toMatch(/^\+905\d{9}$/);
    expect(k!.parola_hash.startsWith("scrypt$")).toBe(true);
    expect(k!.parola_hash).not.toContain(PAROLA);

    const roller = await sahip<{ rol_kod: string }[]>`SELECT rol_kod FROM kimlik.kullanici_rol WHERE kullanici_id = ${id} AND bitis_at IS NULL`;
    expect(roller.map((r) => r.rol_kod)).toEqual(["super_yonetici"]);

    const [d] = await sahip<{ aktor_id: string | null; eylem: string; sonra: unknown; gerekce: string }[]>`
      SELECT aktor_id, eylem, sonra, gerekce FROM sistem.denetim_kaydi WHERE nesne_tur = 'kullanici' AND nesne_id = ${id} AND eylem = 'sistem.ilk_super_olusturuldu'`;
    expect(d).toBeDefined();
    expect(d!.aktor_id).toBeNull();
    const metin = JSON.stringify(d);
    for (const gizli of [eposta, telefon, PAROLA, "Ayşe"]) expect(metin).not.toContain(gizli);
  });

  it("açılan hesap e-posta kanalıyla giriş yapabilir: parola → kod e-postaya → oturum", async () => {
    await superleriSifirla();
    const { eposta, telefon } = benzersiz();
    const { id } = await ilkYoneticiOlustur(sql, { eposta, adSoyad: "Ali Veli", telefon, parola: PAROLA }, ucuzOzet);
    const g = new EpostaYakalayan();
    const app = await buildApp({ depolar: pgDepolari(sql), oturum: { gonderici: g, sql, ayarlar: TEST_AYARI }, uretim: false });
    const giris = await app.inject({ method: "POST", url: "/oturum/giris", payload: { eposta, parola: PAROLA } });
    expect(giris.statusCode).toBe(200);
    expect(g.gonderilenler.at(-1)).toMatchObject({ kullaniciId: id, eposta, amac: "giris" });
    const kod = await app.inject({ method: "POST", url: "/oturum/kod", payload: { girisBileti: giris.json().girisBileti, kod: g.gonderilenler.at(-1)!.kod } });
    expect(kod.statusCode).toBe(200);
    await app.close();
  });

  it("aktif Süper varken ikinci çalıştırma reddedilir ve hiçbir şey yazılmaz", async () => {
    await superleriSifirla();
    const a = benzersiz();
    await ilkYoneticiOlustur(sql, { eposta: a.eposta, adSoyad: "Ayşe Yılmaz", telefon: a.telefon, parola: PAROLA }, ucuzOzet);
    const b = benzersiz();
    const e = await hata(ilkYoneticiOlustur(sql, { eposta: b.eposta, adSoyad: "Mehmet Kaya", telefon: b.telefon, parola: PAROLA }, ucuzOzet));
    expect(e.kod).toBe("ZATEN_VAR");
    expect(await satirSayisi(b.eposta)).toBe(0);
  });

  it("eşzamanlı iki açılış: tam biri başarılı, diğeri ZATEN_VAR (tek hesap açılır)", async () => {
    await superleriSifirla();
    const a = benzersiz();
    const b = benzersiz();
    const sonuclar = await Promise.allSettled([
      ilkYoneticiOlustur(sql, { eposta: a.eposta, adSoyad: "Ayşe Yılmaz", telefon: a.telefon, parola: PAROLA }, ucuzOzet),
      ilkYoneticiOlustur(sql, { eposta: b.eposta, adSoyad: "Mehmet Kaya", telefon: b.telefon, parola: PAROLA }, ucuzOzet),
    ]);
    expect(sonuclar.filter((s) => s.status === "fulfilled")).toHaveLength(1);
    const red = sonuclar.find((s) => s.status === "rejected") as PromiseRejectedResult;
    expect((red.reason as IlkYoneticiHatasi).kod).toBe("ZATEN_VAR");
    expect((await satirSayisi(a.eposta)) + (await satirSayisi(b.eposta))).toBe(1);
  });

  describe("geçersiz girdi: ayrıntısız hata, hiçbir satır yazılmaz", () => {
    it.each([
      ["geçersiz e-posta", { eposta: "yok", adSoyad: "Ayşe Yılmaz", parola: PAROLA }, "EPOSTA_GECERSIZ"],
      ["başlık enjeksiyonu", { eposta: "a@b.co\r\nBcc: x@y.z", adSoyad: "Ayşe Yılmaz", parola: PAROLA }, "EPOSTA_GECERSIZ"],
      ["tek sözcüklü ad", { adSoyad: "Ayşe", parola: PAROLA }, "AD_GECERSIZ"],
      ["görünmez karakterli ad", { adSoyad: "Ayşe​Yılmaz Kaya", parola: PAROLA }, "AD_GECERSIZ"],
      ["kısa parola", { adSoyad: "Ayşe Yılmaz", parola: "kisa" }, "PAROLA_KURALI"],
    ] as const)("%s", async (_ad, ek, kod) => {
      await superleriSifirla();
      const { eposta, telefon } = benzersiz();
      const girdi: IlkYoneticiGirdisi = Object.assign({ eposta, telefon, adSoyad: "Ayşe Yılmaz", parola: PAROLA }, ek);
      const e = await hata(ilkYoneticiOlustur(sql, girdi, ucuzOzet));
      expect(e.kod).toBe(kod);
      expect(e.message).not.toContain(PAROLA);
      expect(await satirSayisi(eposta)).toBe(0);
    });

    it("geçersiz telefon ve e-postayı içeren parola", async () => {
      await superleriSifirla();
      const { eposta } = benzersiz();
      expect((await hata(ilkYoneticiOlustur(sql, { eposta, adSoyad: "Ayşe Yılmaz", telefon: "abc", parola: PAROLA }, ucuzOzet))).kod).toBe("TELEFON_GECERSIZ");
      expect((await hata(ilkYoneticiOlustur(sql, { eposta, adSoyad: "Ayşe Yılmaz", telefon: "02125551234", parola: PAROLA }, ucuzOzet))).kod).toBe("TELEFON_GECERSIZ");
      const parolaEposta = `${eposta}-uzun`;
      expect((await hata(ilkYoneticiOlustur(sql, { eposta, adSoyad: "Ayşe Yılmaz", telefon: "0555 123 45 67", parola: parolaEposta }, ucuzOzet))).kod).toBe("PAROLA_KURALI");
      expect(await satirSayisi(eposta)).toBe(0);
    });
  });

  it("kullanımdaki e-posta ve telefon: tekillik ihlali ayrıntısız hataya döner, kişisel değer taşınmaz", async () => {
    await superleriSifirla();
    const a = benzersiz();
    // Önce aynı bilgilerle pasif bir kullanıcı: Süper sayılmaz, ama e-posta ve telefon tekildir.
    const sahipTelefon = `+905${String(randomInt(1e9)).padStart(9, "0")}`;
    await sahip`INSERT INTO kimlik.kullanici (eposta, telefon, ad, soyad, durum) VALUES (${a.eposta}, ${sahipTelefon}, 'Var', 'Olan', 'pasif')`;
    const e1 = await hata(ilkYoneticiOlustur(sql, { eposta: a.eposta, adSoyad: "Ayşe Yılmaz", telefon: "0555 123 45 67", parola: PAROLA }, ucuzOzet));
    expect(e1.kod).toBe("EPOSTA_KULLANIMDA");
    expect(e1.message).not.toContain(a.eposta);
    const b = benzersiz();
    const e2 = await hata(ilkYoneticiOlustur(sql, { eposta: b.eposta, adSoyad: "Ayşe Yılmaz", telefon: sahipTelefon, parola: PAROLA }, ucuzOzet));
    expect(e2.kod).toBe("TELEFON_KULLANIMDA");
    expect(e2.message).not.toContain(sahipTelefon);
    expect(await satirSayisi(b.eposta)).toBe(0);
  });
});
