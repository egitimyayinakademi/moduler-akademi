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

// Faz 2 dilim 1 kabul ölçütü: ekip/tartisma/faz2_qa-kapi-taslagi.md P1-P6 (+ P2/P3 DB düzeyi, RLS, gizlilik). Kod öncesi yazılan senaryolar.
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
if (!SAHIP_URL) console.warn("[paket-pg.test] DATABASE_TEST_URL/DATABASE_MIGRATE_URL yok: gerçek PostgreSQL testleri ATLANDI.");

const PAROLA = "Test-parola-1";
const COK = { limit: 1_000_000, pencereSn: 900 };
const AYAR: Partial<OturumAyarlari> = {
  sinirlar: { giris_hesap: COK, giris_hesap_ip: COK, giris_ip: COK, kod_ip: COK, yeniden_hesap: COK, davet_ip: COK, kod_telefon: COK, parola_ip: COK, parola_hesap: COK },
};
const yeniTelefon = () => `+905${String(randomInt(1e9)).padStart(9, "0")}`;
const yeniEposta = () => `p.${randomUUID().slice(0, 12)}@ornek.test`;
const benzersiz = (on: string) => `${on} ${randomUUID().slice(0, 8)}`;
const GEREKCE = "Test gerekçesi";
const GUN_MS = 24 * 3600 * 1000;

class Gonderici implements KodGonderici {
  readonly yalnizGelistirme = false;
  async gonder() { /* kod kullanılmıyor */ }
}

describe.skipIf(!SAHIP_URL)("paket tanımı, satış, ödeme onayı (gerçek PostgreSQL, uygulama rolü)", () => {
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

  const uygulama = () => buildApp({
    sql, depolar: d,
    oturum: { gonderici: new Gonderici(), sql, ayarlar: AYAR },
    kimlikCozucu: (i) => {
      const id = i.headers["x-test-kullanici"];
      return typeof id === "string" ? cozucu(id, i.headers["x-test-reauth"] !== "0") : null;
    },
  });

  async function kullanici(roller: string | string[]) {
    const ozet = await parolaOzetle(PAROLA, { N: 2 ** 10, r: 8, p: 1 });
    const [k] = await sql<{ id: string }[]>`
      INSERT INTO kimlik.kullanici (eposta, telefon, parola_hash, ad, soyad, durum)
      VALUES (${yeniEposta()}, ${yeniTelefon()}, ${ozet}, 'Ayşe', 'Test', 'aktif') RETURNING id`;
    for (const rol of [roller].flat()) await sql`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES (${k!.id}, ${rol})`;
    return k!.id;
  }

  /** Girişli öğrenci profili (RLS "kendisi" sınaması için kullanıcıya bağlı). */
  async function ogrenci(hesap = "aktif"): Promise<{ id: string; kullaniciId: string }> {
    const kullaniciId = await kullanici("ogrenci");
    const [o] = await sql<{ id: string }[]>`
      INSERT INTO kisi.ogrenci_profili (kullanici_id, ad, soyad, dogum_tarihi, hesap_durumu) VALUES (${kullaniciId}, 'Ali', 'Öğrenci', DATE '2005-03-04', ${hesap}) RETURNING id`;
    return { id: o!.id, kullaniciId };
  }

  const cagir = (yontem: "GET" | "POST" | "PUT", url: string, aktor: string | null, govde?: unknown, ek: { reauth?: boolean; anahtar?: string | null } = {}) =>
    app.inject({
      method: yontem, url,
      headers: {
        ...(aktor ? { "x-test-kullanici": aktor, "x-test-reauth": ek.reauth === false ? "0" : "1" } : {}),
        ...(yontem === "POST" && ek.anahtar !== null ? { "idempotency-key": ek.anahtar ?? randomUUID() } : {}),
      },
      ...(govde === undefined ? {} : { payload: govde as object }),
    });

  const bransEkle = async () => {
    const c = await cagir("POST", "/branslar", r.planlama!, { ad: benzersiz("Branş") });
    expect(c.statusCode, c.body).toBe(201);
    return c.json().brans as { id: string };
  };
  const paketGovde = (bransId: string, ek: Record<string, unknown> = {}) => ({
    ad: benzersiz("Paket"), tur: "bireysel", bransId, dersSayisi: 8, gecerlilikGun: 90, fiyatKurus: 800_000, ...ek,
  });
  const paketEkle = async (ek: Record<string, unknown> = {}, bransId?: string) => {
    const b = bransId ?? (await bransEkle()).id;
    const c = await cagir("POST", "/paketler", r.yonetici!, paketGovde(b, ek));
    expect(c.statusCode, c.body).toBe(201);
    return c.json().paket as { id: string; bransId: string; fiyatKurus: number; dersSayisi: number; gecerlilikGun: number; surum: number; ad: string };
  };
  const satisGovde = (ogrenciId: string, paketTanimiId: string, ek: Record<string, unknown> = {}) => ({ ogrenciId, paketTanimiId, yontem: "havale", ...ek });
  const satisAc = async (ek: Record<string, unknown> = {}, aktor = r.yonetici!) => {
    const p = await paketEkle();
    const o = await ogrenci();
    const c = await cagir("POST", "/satislar", aktor, satisGovde(o.id, p.id, ek));
    expect(c.statusCode, c.body).toBe(201);
    return { paket: p, ogrenci: o, satis: c.json().satis as { id: string; netKurus: number; durum: string; odeme: { id: string; durum: string; tutarKurus: number; eslestirmeKodu: string } } };
  };
  const hakSatirlari = (odemeId: string) => sahip<{ tur: string; adet: number; ogrenci_paketi_id: string; idem_anahtari: string | null }[]>`
    SELECT tur, adet, ogrenci_paketi_id, idem_anahtari FROM paket.hak_defteri WHERE odeme_id = ${odemeId}`;
  const ayarYaz = async (deger: number) => {
    const g = await cagir("GET", "/finans-ayarlari", r.super!);
    const a = (g.json().ayarlar as { anahtar: string; surum: number; deger: number }[]).find((x) => x.anahtar === "odeme.dort_goz")!;
    if (a.deger === deger) return;
    const c = await cagir("PUT", "/finans-ayarlari/odeme.dort_goz", r.super!, { deger, surum: a.surum, gerekce: GEREKCE });
    expect(c.statusCode, c.body).toBe(200);
  };

  beforeAll(async () => {
    sql = havuzOlustur({ url: URL_!, enFazla: 25 });
    sahip = postgres(SAHIP_URL!, { max: 2, onnotice: () => {} });
    d = pgDepolari(sql);
    app = await uygulama();
    for (const rol of ["super_yonetici", "yonetici", "planlama", "destek", "finans", "ogretmen", "veli"]) r[rol] = await kullanici(rol);
    r.super = r.super_yonetici!;
    await ayarYaz(1);
  });
  afterAll(async () => {
    await ayarYaz(1).catch(() => {});
    await app?.close();
    await sql?.end({ timeout: 5 });
    await sahip?.end({ timeout: 5 });
  });

  describe("izin matrisi (PLAN 3)", () => {
    it("paket tanımı yazma: Süper ve Yönetici 201; Planlama, Finans, Destek, öğretmen, veli 403; anonim 401; gövde izin adı taşımaz", async () => {
      const b = await bransEkle();
      for (const rol of ["super", "yonetici"]) expect((await cagir("POST", "/paketler", r[rol]!, paketGovde(b.id))).statusCode, rol).toBe(201);
      for (const rol of ["planlama", "finans", "destek", "ogretmen", "veli"]) {
        const c = await cagir("POST", "/paketler", r[rol]!, paketGovde(b.id));
        expect(c.statusCode, rol).toBe(403);
        expect(c.json()).toEqual({ kod: "YETKISIZ", parametreler: {} });
      }
      expect((await cagir("POST", "/paketler", null, paketGovde(b.id))).statusCode).toBe(401);
    });

    it("paket okuma: beş personel 200; öğretmen ve veli 403", async () => {
      for (const rol of ["super", "yonetici", "planlama", "destek", "finans"]) expect((await cagir("GET", "/paketler", r[rol]!)).statusCode, rol).toBe(200);
      for (const rol of ["ogretmen", "veli"]) expect((await cagir("GET", "/paketler", r[rol]!)).statusCode, rol).toBe(403);
    });

    it("satış açma yalnız Süper ve Yönetici; finans listesi Süper, Yönetici, Finans (Planlama ve Destek yok)", async () => {
      const p = await paketEkle();
      const o = await ogrenci();
      for (const rol of ["planlama", "finans", "destek", "ogretmen", "veli"]) {
        expect((await cagir("POST", "/satislar", r[rol]!, satisGovde(o.id, p.id))).statusCode, rol).toBe(403);
      }
      expect((await cagir("POST", "/satislar", r.yonetici!, satisGovde(o.id, p.id))).statusCode).toBe(201);
      for (const rol of ["super", "yonetici", "finans"]) expect((await cagir("GET", "/satislar", r[rol]!)).statusCode, rol).toBe(200);
      for (const rol of ["planlama", "ogretmen", "veli"]) expect((await cagir("GET", "/satislar", r[rol]!)).statusCode, rol).toBe(403);
    });

    it("ödeme onayı ve reddi: Süper, Yönetici, Finans; Planlama, Destek 403", async () => {
      const { satis } = await satisAc();
      for (const rol of ["planlama", "destek", "ogretmen", "veli"]) {
        expect((await cagir("POST", `/odemeler/${satis.odeme.id}/onayla`, r[rol]!, {})).statusCode, rol).toBe(403);
        expect((await cagir("POST", `/odemeler/${satis.odeme.id}/reddet`, r[rol]!, { gerekce: GEREKCE })).statusCode, rol).toBe(403);
      }
    });
  });

  describe("paket tanımı (G1)", () => {
    it("girdi kaçakları 400, 500 yok: negatif, ondalık, 2^63, sıfır ders, bilinmeyen alan, çok büyük fiyat, kontrol karakteri", async () => {
      const b = await bransEkle();
      const kotu: Record<string, unknown>[] = [
        { fiyatKurus: -1 }, { fiyatKurus: 10.5 }, { fiyatKurus: 2 ** 63 }, { fiyatKurus: 100_000_001 }, { fiyatKurus: 0 }, { dersSayisi: 0 }, { dersSayisi: 201 },
        { gecerlilikGun: 0 }, { ad: "ab" }, { ad: "x\u0000yz paket" }, { tur: "karma" }, { ekAlan: 1 },
      ];
      for (const ek of kotu) {
        const c = await cagir("POST", "/paketler", r.yonetici!, paketGovde(b.id, ek));
        expect(c.statusCode, JSON.stringify(ek)).toBe(400);
      }
    });

    it("aynı ad (büyük harf duyarsız) 409 {alan: ad}; kısıt adı sızmaz", async () => {
      const p = await paketEkle();
      const c = await cagir("POST", "/paketler", r.yonetici!, paketGovde(p.bransId, { ad: p.ad.toUpperCase() }));
      expect(c.statusCode).toBe(409);
      expect(c.json()).toEqual({ kod: "CAKISMA", parametreler: { alan: "ad" } });
      expect(c.body).not.toContain("paket_tanimi_ad_uq");
    });

    it("pasif branşa paket açılmaz; olmayan branş 404", async () => {
      const b = await bransEkle();
      expect((await cagir("POST", `/branslar/${b.id}/pasiflestir`, r.planlama!, { gerekce: GEREKCE })).statusCode).toBe(200);
      const c = await cagir("POST", "/paketler", r.yonetici!, paketGovde(b.id));
      expect(c.statusCode).toBe(400);
      expect(c.json().parametreler.kural).toBe("BRANS_PASIF");
      expect((await cagir("POST", "/paketler", r.yonetici!, paketGovde(randomUUID()))).statusCode).toBe(404);
    });

    it("güncelleme: sürüm çakışması 409; değişmeyen istek sürüm artırmaz; pasif paket güncellenmez; pasifleştirme gerekçe ister", async () => {
      const p = await paketEkle();
      const gv = { ad: p.ad, dersSayisi: p.dersSayisi, gecerlilikGun: p.gecerlilikGun, fiyatKurus: p.fiyatKurus, surum: p.surum };
      const ayni = await cagir("PUT", `/paketler/${p.id}`, r.yonetici!, gv);
      expect(ayni.json().paket.surum).toBe(p.surum);
      const y = await cagir("PUT", `/paketler/${p.id}`, r.yonetici!, { ...gv, fiyatKurus: 900_000 });
      expect(y.statusCode, y.body).toBe(200);
      expect(y.json().paket.surum).toBe(p.surum + 1);
      expect((await cagir("PUT", `/paketler/${p.id}`, r.yonetici!, { ...gv, fiyatKurus: 950_000 })).json()).toEqual({ kod: "CAKISMA", parametreler: { guncelSurum: p.surum + 1 } });
      expect((await cagir("POST", `/paketler/${p.id}/pasiflestir`, r.yonetici!, {})).statusCode).toBe(400);
      expect((await cagir("POST", `/paketler/${p.id}/pasiflestir`, r.yonetici!, { gerekce: GEREKCE })).statusCode).toBe(200);
      const pasif = await cagir("PUT", `/paketler/${p.id}`, r.yonetici!, { ...gv, surum: p.surum + 2, fiyatKurus: 1_000_000 });
      expect(pasif.statusCode).toBe(400);
      expect(pasif.json().parametreler.kural).toBe("PAKET_PASIF");
    });
  });

  describe("satış (G2, P5)", () => {
    it("satış tanımdan KOPYALAR: sonraki fiyat değişimi geçmiş satışı etkilemez; ödeme tutarı = net", async () => {
      const { paket, satis } = await satisAc();
      expect(satis.netKurus).toBe(800_000);
      expect(satis.odeme.tutarKurus).toBe(800_000);
      expect(satis.odeme.durum).toBe("bekleniyor");
      expect(satis.odeme.eslestirmeKodu).toMatch(/^AKD-[A-Z2-9]{8}$/);
      await cagir("PUT", `/paketler/${paket.id}`, r.yonetici!, { ad: paket.ad, dersSayisi: 12, gecerlilikGun: 30, fiyatKurus: 1_500_000, surum: paket.surum });
      const l = await cagir("GET", "/satislar", r.finans!);
      const s = (l.json().satislar as { id: string; listeKurus: number; dersSayisi: number; gecerlilikGun: number }[]).find((x) => x.id === satis.id)!;
      expect([s.listeKurus, s.dersSayisi, s.gecerlilikGun]).toEqual([800_000, 8, 90]);
    });

    it("P5 indirim: yeniden doğrulama ister, gerekçe ister, tavan %20 (sınırda geçer, +1 kuruş reddedilir), Finans veremez", async () => {
      const p = await paketEkle();
      const o = await ogrenci();
      const g = (ek: Record<string, unknown>) => satisGovde(o.id, p.id, ek);
      expect((await cagir("POST", "/satislar", r.yonetici!, g({ indirimKurus: 1000, indirimGerekce: GEREKCE }), { reauth: false })).json().kod).toBe("YENIDEN_DOGRULAMA_GEREKLI");
      expect((await cagir("POST", "/satislar", r.yonetici!, g({ indirimKurus: 1000 }))).statusCode).toBe(400);
      const asim = await cagir("POST", "/satislar", r.yonetici!, g({ indirimKurus: 160_001, indirimGerekce: GEREKCE }));
      expect(asim.statusCode).toBe(400);
      expect(asim.json().parametreler.kural).toBe("INDIRIM_TAVANI_ASILDI");
      const sinir = await cagir("POST", "/satislar", r.yonetici!, g({ indirimKurus: 160_000, indirimGerekce: GEREKCE }));
      expect(sinir.statusCode, sinir.body).toBe(201);
      expect(sinir.json().satis.netKurus).toBe(640_000);
      expect((await cagir("POST", "/satislar", r.finans!, g({ indirimKurus: 1000, indirimGerekce: GEREKCE }))).statusCode).toBe(403);
    });

    it("elden ödemede makbuz notu zorunlu; havalede istenmez", async () => {
      const p = await paketEkle();
      const o = await ogrenci();
      expect((await cagir("POST", "/satislar", r.yonetici!, satisGovde(o.id, p.id, { yontem: "elden" }))).statusCode).toBe(400);
      expect((await cagir("POST", "/satislar", r.yonetici!, satisGovde(o.id, p.id, { yontem: "elden", referans: "Makbuz 123" }))).statusCode).toBe(201);
    });

    it("pasif paket, olmayan öğrenci, pasif hesaplı öğrenci için satış açılmaz", async () => {
      const p = await paketEkle();
      const o = await ogrenci();
      const pasifOgrenci = await ogrenci("pasif");
      expect((await cagir("POST", "/satislar", r.yonetici!, satisGovde(pasifOgrenci.id, p.id))).json().parametreler.kural).toBe("OGRENCI_UYGUN_DEGIL");
      expect((await cagir("POST", "/satislar", r.yonetici!, satisGovde(randomUUID(), p.id))).statusCode).toBe(400);
      expect((await cagir("POST", "/satislar", r.yonetici!, satisGovde(o.id, randomUUID()))).statusCode).toBe(404);
      await cagir("POST", `/paketler/${p.id}/pasiflestir`, r.yonetici!, { gerekce: GEREKCE });
      expect((await cagir("POST", "/satislar", r.yonetici!, satisGovde(o.id, p.id))).json().parametreler.kural).toBe("PAKET_PASIF");
    });

    it("aynı Idempotency-Key ile tekrar: aynı satış, tek kayıt", async () => {
      const p = await paketEkle();
      const o = await ogrenci();
      const anahtar = randomUUID();
      const a = await cagir("POST", "/satislar", r.yonetici!, satisGovde(o.id, p.id), { anahtar });
      const b = await cagir("POST", "/satislar", r.yonetici!, satisGovde(o.id, p.id), { anahtar });
      expect(a.statusCode).toBe(201);
      expect(b.json().satis.id).toBe(a.json().satis.id);
      const [n] = await sahip<{ n: number }[]>`SELECT count(*)::int AS n FROM paket.satis WHERE ogrenci_id = ${o.id}`;
      expect(n!.n).toBe(1);
    });

    it("anahtarsız satış 400 IDEMPOTENCY_ANAHTARI_GEREKLI", async () => {
      const p = await paketEkle();
      const o = await ogrenci();
      const c = await cagir("POST", "/satislar", r.yonetici!, satisGovde(o.id, p.id), { anahtar: null });
      expect(c.json().kod).toBe("IDEMPOTENCY_ANAHTARI_GEREKLI");
    });
  });

  describe("ödeme onayı ve hak (G5, P1, P4, P6)", () => {
    it("onay: ödeme Başarılı, paket aktif, tek 'verildi' satırı (ders sayısı), bakiye, başlangıç = onay anı, bitiş = + geçerlilik günü", async () => {
      const { satis, ogrenci: o } = await satisAc();
      const once = Date.now();
      const c = await cagir("POST", `/odemeler/${satis.odeme.id}/onayla`, r.finans!, {});
      expect(c.statusCode, c.body).toBe(200);
      expect(c.json().satis.durum).toBe("odendi");
      expect(c.json().satis.odeme.durum).toBe("basarili");
      expect(c.json().satis.odeme.kararVerenId).toBe(r.finans);
      const satirlar = await hakSatirlari(satis.odeme.id);
      expect(satirlar).toHaveLength(1);
      expect(satirlar[0]).toMatchObject({ tur: "verildi", adet: 8, idem_anahtari: `odeme:${satis.odeme.id}` });
      const [p] = await sahip<{ ogrenci_id: string; baslangic_at: Date; bitis_at: Date; durum: string; net_tutar_kurus: string; ders_turu: string; bakiye: string }[]>`
        SELECT p.ogrenci_id, p.baslangic_at, p.bitis_at, p.durum, p.net_tutar_kurus::text, p.ders_turu, b.bakiye::text
        FROM paket.ogrenci_paketi p JOIN paket.hak_bakiye b ON b.ogrenci_paketi_id = p.id WHERE p.id = ${satirlar[0]!.ogrenci_paketi_id}`;
      expect(p!.ogrenci_id).toBe(o.id);
      expect([p!.durum, p!.net_tutar_kurus, p!.ders_turu, p!.bakiye]).toEqual(["aktif", "800000", "bireysel", "8"]);
      expect(Math.abs(p!.baslangic_at.getTime() - once)).toBeLessThan(10_000);
      expect(p!.bitis_at.getTime() - p!.baslangic_at.getTime()).toBe(90 * GUN_MS);
    });

    it("P1: ikinci onay tanımlı hata, hak tek; farklı Idempotency-Key ile de", async () => {
      const { satis } = await satisAc();
      expect((await cagir("POST", `/odemeler/${satis.odeme.id}/onayla`, r.finans!, {})).statusCode).toBe(200);
      const ikinci = await cagir("POST", `/odemeler/${satis.odeme.id}/onayla`, r.finans!, {});
      expect(ikinci.statusCode).toBe(400);
      expect(ikinci.json()).toEqual({ kod: "DOGRULAMA_HATASI", parametreler: { kural: "ODEME_DURUMU_UYGUN_DEGIL" } });
      expect(await hakSatirlari(satis.odeme.id)).toHaveLength(1);
    });

    it("P1 yarış: 12 paralel onay (farklı anahtar) -> 1 başarı, 11 tanımlı ret, 500 ve 40P01 yok, tek hak satırı", async () => {
      const { satis } = await satisAc();
      const sonuc = await Promise.all(Array.from({ length: 12 }, () => cagir("POST", `/odemeler/${satis.odeme.id}/onayla`, r.finans!, {})));
      const kodlar = sonuc.map((x) => x.statusCode);
      expect(kodlar.filter((k) => k === 200), kodlar.join()).toHaveLength(1);
      expect(kodlar.filter((k) => k === 400)).toHaveLength(11);
      for (const x of sonuc) expect(x.body).not.toMatch(/40P01|deadlock|odeme_durum_gecis/i);
      expect(await hakSatirlari(satis.odeme.id)).toHaveLength(1);
    });

    it("P4 dört göz: satışı kaydeden onaylayamaz (403 IKINCI_ONAY_GEREKLI), hak yok; ayar kapatılınca onaylar; kapatma denetimde", async () => {
      const { satis } = await satisAc({}, r.super!);
      const red = await cagir("POST", `/odemeler/${satis.odeme.id}/onayla`, r.super!, {});
      expect(red.statusCode).toBe(403);
      expect(red.json()).toEqual({ kod: "IKINCI_ONAY_GEREKLI", parametreler: {} });
      expect(await hakSatirlari(satis.odeme.id)).toHaveLength(0);
      try {
        await ayarYaz(0);
        const [den] = await sahip<{ once: { deger: number }; sonra: { deger: number }; gerekce: string; aktor_id: string }[]>`
          SELECT once, sonra, gerekce, aktor_id FROM sistem.denetim_kaydi WHERE nesne_tur = 'finans_ayar' AND nesne_id = 'odeme.dort_goz' ORDER BY id DESC LIMIT 1`;
        expect([den!.once.deger, den!.sonra.deger, den!.gerekce, den!.aktor_id]).toEqual([1, 0, GEREKCE, r.super]);
        const ok = await cagir("POST", `/odemeler/${satis.odeme.id}/onayla`, r.super!, {});
        expect(ok.statusCode, ok.body).toBe(200);
      } finally {
        await ayarYaz(1);
      }
    });

    it("dört göz ayarı: yeniden doğrulama ister; yalnız Süper (Yönetici ayar.duzenle ile yazar ama finans değeri 0/1 aralığında); aralık dışı 400; sürüm çakışması 409", async () => {
      const g = await cagir("GET", "/finans-ayarlari", r.finans!);
      expect(g.statusCode).toBe(200);
      const a = (g.json().ayarlar as { anahtar: string; surum: number }[]).find((x) => x.anahtar === "odeme.dort_goz")!;
      expect((await cagir("PUT", "/finans-ayarlari/odeme.dort_goz", r.super!, { deger: 0, surum: a.surum, gerekce: GEREKCE }, { reauth: false })).json().kod).toBe("YENIDEN_DOGRULAMA_GEREKLI");
      expect((await cagir("PUT", "/finans-ayarlari/odeme.dort_goz", r.finans!, { deger: 0, surum: a.surum, gerekce: GEREKCE })).statusCode).toBe(403);
      expect((await cagir("PUT", "/finans-ayarlari/odeme.dort_goz", r.super!, { deger: 2, surum: a.surum, gerekce: GEREKCE })).statusCode).toBe(400);
      expect((await cagir("PUT", "/finans-ayarlari/odeme.dort_goz", r.super!, { deger: 0, surum: a.surum + 5, gerekce: GEREKCE })).statusCode).toBe(409);
      expect((await cagir("PUT", "/finans-ayarlari/bilinmeyen", r.super!, { deger: 0, surum: 1, gerekce: GEREKCE })).statusCode).toBe(404);
    });

    it("ret: yeniden doğrulama + gerekçe ister; hak YAZILMAZ; satış iptal; ikinci ret/onay tanımlı hata", async () => {
      const { satis } = await satisAc();
      const url = `/odemeler/${satis.odeme.id}/reddet`;
      expect((await cagir("POST", url, r.finans!, { gerekce: GEREKCE }, { reauth: false })).json().kod).toBe("YENIDEN_DOGRULAMA_GEREKLI");
      expect((await cagir("POST", url, r.finans!, {})).statusCode).toBe(400);
      const c = await cagir("POST", url, r.finans!, { gerekce: GEREKCE });
      expect(c.statusCode, c.body).toBe(200);
      expect([c.json().satis.durum, c.json().satis.odeme.durum, c.json().satis.odeme.retNedeni]).toEqual(["iptal", "reddedildi", GEREKCE]);
      expect(await hakSatirlari(satis.odeme.id)).toHaveLength(0);
      expect((await cagir("POST", url, r.finans!, { gerekce: GEREKCE })).json().parametreler.kural).toBe("ODEME_DURUMU_UYGUN_DEGIL");
      expect((await cagir("POST", `/odemeler/${satis.odeme.id}/onayla`, r.yonetici!, {})).json().parametreler.kural).toBe("ODEME_DURUMU_UYGUN_DEGIL");
    });

    it("olmayan ödeme 404; geçersiz kimlik 404", async () => {
      expect((await cagir("POST", `/odemeler/${randomUUID()}/onayla`, r.finans!, {})).statusCode).toBe(404);
      expect((await cagir("POST", "/odemeler/abc/onayla", r.finans!, {})).statusCode).toBe(404);
    });

    it("denetim: satış, onay, ret kayıtları var; tutar, IBAN, eşleştirme kodu, referans, not YAZILMAZ (kapı 9)", async () => {
      const { satis } = await satisAc({ notMetni: "Veli Ayşe ödedi", yontem: "elden", referans: "Makbuz 77" });
      await cagir("POST", `/odemeler/${satis.odeme.id}/onayla`, r.finans!, {});
      const kayitlar = await sahip<{ eylem: string; once: unknown; sonra: unknown; gerekce: string | null; aktor_id: string }[]>`
        SELECT eylem, once, sonra, gerekce, aktor_id FROM sistem.denetim_kaydi WHERE nesne_id IN (${satis.id}, ${satis.odeme.id}) ORDER BY id`;
      expect(kayitlar.map((k) => k.eylem)).toEqual(["satis.olusturuldu", "odeme.onaylandi"]);
      const ham = JSON.stringify(kayitlar);
      for (const yasak of [satis.odeme.eslestirmeKodu, "Makbuz 77", "Veli Ayşe", "800000", "AKD-"]) expect(ham, yasak).not.toContain(yasak);
    });
  });

  describe("veritabanı kilitleri (P2, P3) ve RLS", () => {
    /** Uygulama rolüyle, aktör verilmiş işlem (aktorIslemi'nin yaptığı gibi). */
    const aktorlu = <T>(aktor: string | null, fn: (tx: postgres.TransactionSql) => Promise<T>) =>
      sql.begin(async (tx) => {
        if (aktor) await tx`SELECT set_config('app.aktor_id', ${aktor}, true)`;
        return fn(tx);
      }) as Promise<T>;
    const kod = async (fn: () => Promise<unknown>): Promise<string> => {
      try { await fn(); return "YOK"; } catch (e) { return (e as { code?: string; constraint_name?: string }).constraint_name ?? (e as { code?: string }).code ?? "?"; }
    };

    it("P2: uygulama rolü 'verildi' ve diğer hak türlerini doğrudan yazamaz (hak_defteri_tur_kilitli); defter yine yalnız ekleme", async () => {
      const { satis, ogrenci: o } = await satisAc();
      await cagir("POST", `/odemeler/${satis.odeme.id}/onayla`, r.finans!, {});
      const [p] = await sahip<{ id: string }[]>`SELECT id FROM paket.ogrenci_paketi WHERE ogrenci_id = ${o.id}`;
      for (const tur of ["verildi", "acilis", "duzeltme", "fark", "aktarim_giris"]) {
        expect(await kod(() => sql`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, odeme_id, idem_anahtari, neden) VALUES (${p!.id}, ${tur}, 3, ${randomUUID()}, ${randomUUID()}, 'qa')`), tur).toBe("hak_defteri_tur_kilitli");
      }
      expect(await kod(() => sql`UPDATE paket.hak_defteri SET adet = 99 WHERE odeme_id = ${satis.odeme.id}`)).toBe("42501");
    });

    it("P2: uygulama rolü ödeme/satış durumunu doğrudan değiştiremez, silemez; finans ayarını yalnız deger kolonlarıyla günceller", async () => {
      const { satis } = await satisAc();
      // 0022: odeme UPDATE yalniz durum/ara_not/guncelleme_at kolonlarinda ve yalniz acik durumlar arasinda (tetikleyici); diger kolon 42501.
      expect(await kod(() => aktorlu(r.finans!, (tx) => tx`UPDATE paket.odeme SET durum = 'basarili' WHERE id = ${satis.odeme.id}`))).toBe("odeme_app_durum");
      expect(await kod(() => aktorlu(r.finans!, (tx) => tx`UPDATE paket.odeme SET tutar_kurus = 1 WHERE id = ${satis.odeme.id}`))).toBe("42501");
      expect(await kod(() => sql`UPDATE paket.satis SET durum = 'odendi' WHERE id = ${satis.id}`)).toBe("42501");
      expect(await kod(() => sql`DELETE FROM paket.odeme WHERE id = ${satis.odeme.id}`)).toBe("42501");
      expect(await kod(() => sql`DELETE FROM paket.satis WHERE id = ${satis.id}`)).toBe("42501");
      expect(await kod(() => sql`INSERT INTO paket.finans_ayar (anahtar, deger) VALUES ('odeme.dort_goz', 0)`)).toBe("42501");
      expect(await kod(() => sql`UPDATE paket.paket_tanimi SET kod = 'X' WHERE false`)).toBe("42501");
      expect(await kod(() => sql`DELETE FROM paket.paket_tanimi WHERE false`)).toBe("42501");
    });

    it("P3: DEFINER işlev aktörsüz veya yetkisiz aktörle çağrılırsa reddeder (odeme_yetki); hak yazılmaz", async () => {
      const { satis } = await satisAc();
      expect(await kod(() => aktorlu(null, (tx) => tx`SELECT paket.odeme_onayla(${satis.odeme.id}::uuid)`))).toBe("odeme_yetki");
      for (const rol of ["planlama", "destek", "ogretmen", "veli"]) {
        expect(await kod(() => aktorlu(r[rol]!, (tx) => tx`SELECT paket.odeme_onayla(${satis.odeme.id}::uuid)`)), rol).toBe("odeme_yetki");
        expect(await kod(() => aktorlu(r[rol]!, (tx) => tx`SELECT paket.odeme_reddet(${satis.odeme.id}::uuid, 'neden yeter')`)), rol).toBe("odeme_yetki");
      }
      expect(await hakSatirlari(satis.odeme.id)).toHaveLength(0);
    });

    it("P3: aktör kimliği parametre değil işlem ayarıdır; DEFINER onayda satışı kaydeden kendi satışını DB'de de onaylayamaz", async () => {
      const { satis } = await satisAc({}, r.super!);
      expect(await kod(() => aktorlu(r.super!, (tx) => tx`SELECT paket.odeme_onayla(${satis.odeme.id}::uuid)`))).toBe("odeme_dort_goz");
      expect(await hakSatirlari(satis.odeme.id)).toHaveLength(0);
    });

    it("P3: DEFINER işlev özellikleri: sabit search_path, PUBLIC'e kapalı, sahip superuser/BYPASSRLS değil", async () => {
      const f = await sahip<{ proname: string; proconfig: string[] | null; rolsuper: boolean; rolbypassrls: boolean; acik: boolean }[]>`
        SELECT p.proname, p.proconfig, r.rolsuper, r.rolbypassrls, has_function_privilege('public', p.oid, 'EXECUTE') AS acik
        FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace JOIN pg_roles r ON r.oid = p.proowner
        WHERE n.nspname = 'paket' AND p.prosecdef ORDER BY 1`;
      // Dilim 4 (0024) bes iade/duzeltme, dilim 6 (0025) iki ice aktarim DEFINER islevi ekledi: kume tests/pg/01_yetki allowlist'inde; burada hepsinin ozellikleri sinanir.
      // Sıra veritabanı harmanına (collation) bağlı olduğundan küme sıralanarak karşılaştırılır.
      expect(f.map((x) => x.proname).sort()).toEqual(["hak_duzeltme_karar_ver", "hak_duzeltme_talep_et", "ice_aktar_paket", "ice_aktarim_iptal", "iade_karar_ver", "iade_talep_et", "iade_tamamla", "odeme_onayla", "odeme_reddet",
        // 0029 süre sonu, 0030 kart ödeme
        "sure_sonu_isle", "kart_finansa_bildir", "kart_belirsizleri_bildir", "kart_mutabakat_adaylari", "kart_odeme_baslat", "kart_odeme_bul", "kart_odeme_sonuclandir", "kart_odeme_token_yaz", "odeme_onay_uygula",
        // 0039 paket isteği
        "istek_acik", "istek_gonder", "istek_kapat", "istekler"].sort());
      for (const x of f) {
        expect((x.proconfig ?? []).find((c) => c.startsWith("search_path=")), x.proname).toBe("search_path=pg_catalog, pg_temp");
        expect([x.rolsuper, x.rolbypassrls, x.acik], x.proname).toEqual([false, false, false]);
      }
    });

    it("RLS: öğrenci yalnız kendi satış ve ödemesini görür; başkası, aktörsüz ve başka rol (öğretmen) 0 satır", async () => {
      const a = await satisAc();
      const b = await satisAc();
      const say = (aktor: string | null, tablo: "satis" | "odeme") =>
        aktorlu(aktor, async (tx) => (await tx.unsafe(`SELECT count(*)::int AS n FROM paket.${tablo}`))[0]!.n as number);
      const [aOgr] = await sahip<{ kullanici_id: string }[]>`SELECT kullanici_id FROM kisi.ogrenci_profili WHERE id = ${a.ogrenci.id}`;
      for (const tablo of ["satis", "odeme"] as const) {
        expect(await say(aOgr!.kullanici_id, tablo), tablo).toBe(1);
        expect(await say(null, tablo), tablo).toBe(0);
        expect(await say(r.ogretmen!, tablo), tablo).toBe(0);
        expect(await say(r.finans!, tablo), tablo).toBeGreaterThanOrEqual(2);
      }
      expect(await aktorlu(aOgr!.kullanici_id, async (tx) => (await tx`SELECT id FROM paket.satis WHERE id = ${b.satis.id}`).length)).toBe(0);
    });

    it("RLS: öğrenci satış/ödeme ekleyemez (yazma politikası paket.duzenle)", async () => {
      const p = await paketEkle();
      const o = await ogrenci();
      expect(await kod(() => aktorlu(o.kullaniciId, (tx) => tx`
        INSERT INTO paket.satis (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, gecerlilik_gun_anlik, ders_turu, brans_id, liste_kurus, olusturan_id)
        VALUES (${o.id}, ${p.id}, 8, 90, 'bireysel', ${p.bransId}, 800000, ${o.kullaniciId})`))).toBe("42501");
    });

    it("bütünlük: ödeme tutarı satış net tutarından farklı yazılamaz; bir satışa ikinci (reddedilmemiş) ödeme yazılamaz", async () => {
      const { satis, ogrenci: o } = await satisAc();
      const yaz = (tutar: number, kodu: string) => sahip`
        INSERT INTO paket.odeme (satis_id, ogrenci_id, yontem, tutar_kurus, eslestirme_kodu, olusturan_id) VALUES (${satis.id}, ${o.id}, 'havale', ${tutar}, ${kodu}, ${r.yonetici!})`;
      expect(await kod(() => yaz(800_000, "AKD-ABCDEFGH"))).toBe("odeme_satis_uq");
      expect(await kod(() => yaz(800_000, "kod-gecersiz"))).not.toBe("YOK");
      // Tekillik açık ödemeye bağlı: ret sonrası yeni ödeme satırı yazılabilir, ama tutar yine net tutarla eşleşmek zorunda.
      await cagir("POST", `/odemeler/${satis.odeme.id}/reddet`, r.finans!, { gerekce: GEREKCE });
      expect(await kod(() => yaz(1, "AKD-ABCDEFGH"))).toBe("odeme_satis_tutar_fk");
      expect(await kod(() => sahip`
        INSERT INTO paket.odeme (satis_id, ogrenci_id, yontem, tutar_kurus, eslestirme_kodu, olusturan_id) VALUES (${satis.id}, ${randomUUID()}, 'havale', 800000, 'AKD-ZZZZZZZZ', ${r.yonetici!})`)).toBe("odeme_satis_ogrenci_fk");
    });

    it("bütünlük: satış durumu son durumdur (odendi -> odeme_bekliyor yapılamaz); ödeme reddedildi -> basarili yapılamaz", async () => {
      const { satis } = await satisAc();
      await cagir("POST", `/odemeler/${satis.odeme.id}/onayla`, r.finans!, {});
      expect(await kod(() => sahip`UPDATE paket.satis SET durum = 'odeme_bekliyor' WHERE id = ${satis.id}`)).toBe("satis_durum_gecis");
      expect(await kod(() => sahip`UPDATE paket.odeme SET durum = 'bekleniyor' WHERE id = ${satis.odeme.id}`)).toBe("odeme_durum_gecis");
    });
  });
});
