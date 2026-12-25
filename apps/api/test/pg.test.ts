import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { bakiyeHesapla, HAK_SATIR_TURLERI, iadeHesapla, satirGecerliMi, UygulamaHatasi } from "@akademi/shared";
import { havuzOlustur, type Sql, withTransaction } from "../src/cekirdek/db";
import { buildApp } from "../src/app";
import { type Depolar, pgDepolari } from "../src/depolar";
import { epostaNormalizeEt } from "../src/moduller/kimlik/kullanici-depo";
import postgres from "postgres";
import { TEST_AKTOR_AYARI, testAktoruHazirla } from "./test-aktor";

// DATABASE_TEST_URL yoksa kök .env.local'den okunur (dosya git'e girmez); hâlâ yoksa testler ATLANIR.
if (!process.env.DATABASE_TEST_URL) {
  try { process.loadEnvFile(resolve(import.meta.dirname, "../../../.env.local")); } catch { /* dosya yok */ }
}
if (!process.env.DATABASE_MIGRATE_URL) {
  try { process.loadEnvFile(resolve(import.meta.dirname, "../../../.env.local")); } catch { /* dosya yok */ }
}
const URL_ = process.env.DATABASE_TEST_URL;
// 0015/0021: verildi, acilis, duzeltme, fark, aktarim_giris yalniz sahip rolle (ya da DEFINER islevle) yazilir; fikstur sahip baglantisini kullanir (uygulama rolu yazamaz, ayri test).
const SAHIP_URL = (() => {
  if (!URL_ || !process.env.DATABASE_MIGRATE_URL) return undefined;
  const u = new URL(process.env.DATABASE_MIGRATE_URL);
  u.pathname = new URL(URL_).pathname;
  return u.toString();
})();
if (!URL_ || !SAHIP_URL) {
  console.warn("[pg.test] DATABASE_TEST_URL/DATABASE_MIGRATE_URL tanımlı değil: gerçek PostgreSQL testleri ATLANDI.");
}

async function hatayiYakala(p: Promise<unknown>): Promise<UygulamaHatasi> {
  try { await p; } catch (e) { if (e instanceof UygulamaHatasi) return e; throw e; }
  throw new Error("Hata bekleniyordu, fırlatılmadı");
}

describe.skipIf(!URL_ || !SAHIP_URL)("PostgreSQL depoları (gerçek veritabanı: DATABASE_TEST_URL)", () => {
  let sql: Sql;
  let sahip: Sql;
  let d: Depolar;
  let dSahip: Depolar; // sahip rol: 0015 ile kilitli turleri (duzeltme/fark/acilis) yalniz bu yazar
  const ek = randomUUID().slice(0, 8); // her çalıştırma benzersiz (tablolar yalnız-ekleme, silme yok)
  let tanimId: string;

  async function ogrenciVePaket(hak: number, bitisGun = 30): Promise<{ ogrenciId: string; paketId: string }> {
    const [o] = await sql<{ id: string }[]>`
      INSERT INTO kisi.ogrenci_profili (ad, soyad, dogum_tarihi, hesap_durumu)
      VALUES (${"T" + ek}, 'Deneme', DATE '2012-05-01', 'girissiz') RETURNING id`;
    const [p] = await sql<{ id: string }[]>`
      INSERT INTO paket.ogrenci_paketi (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, net_tutar_kurus, baslangic_at, bitis_at)
      VALUES (${o!.id}, ${tanimId}, ${hak}, ${hak * 10000}, now() - interval '1 day', now() + make_interval(days => ${bitisGun}))
      RETURNING id`;
    if (hak > 0) {
      await dSahip.hakDefteri.satirEkle({ ogrenciPaketiId: p!.id, tur: "verildi", adet: hak, odemeId: randomUUID() });
    }
    return { ogrenciId: o!.id, paketId: p!.id };
  }

  // 0014: hak defteri artik GERCEK randevu ister (FK + paket/randevu ayni ogrenci + tur uyumu). Surec basina bir kurs/ogretmen, her randevu yeni saat dilimi.
  let rvKurs: { kursId: string; ogretmenId: string } | null = null;
  let rvSira = 0;
  async function randevu(ogrenciId: string): Promise<string> {
    if (!rvKurs) {
      const [b] = await sql<{ id: string }[]>`INSERT INTO ders.brans (ad) VALUES (${"PG Brans " + ek}) RETURNING id`;
      const [k] = await sql<{ id: string }[]>`INSERT INTO ders.kurs (brans_id, ad, varsayilan_tur, varsayilan_sure_dk, varsayilan_min, varsayilan_max)
        VALUES (${b!.id}, ${"PG Kurs " + ek}, 'bireysel', 60, 1, 1) RETURNING id`;
      const [u] = await sql<{ id: string }[]>`INSERT INTO kimlik.kullanici (telefon, ad, soyad) VALUES ('+90' || (5000000000 + floor(random()*4e9))::bigint, 'PG', 'Ogretmen') RETURNING id`;
      const [p] = await sql<{ id: string }[]>`INSERT INTO kisi.ogretmen_profili (kullanici_id) VALUES (${u!.id}) RETURNING id`;
      await sql`INSERT INTO ders.ogretmen_brans (ogretmen_id, brans_id) VALUES (${p!.id}, ${b!.id})`;
      rvKurs = { kursId: k!.id, ogretmenId: p!.id };
    }
    const bas = new Date(Math.ceil((Date.now() + 2 * 864e5) / 6e4) * 6e4 + rvSira++ * 90 * 6e4);
    const [o] = await sql<{ id: string }[]>`INSERT INTO ders.ders_oturumu (kurs_id, ogretmen_id, baslangic_at, sure_dk, bitis_at, tur, min_kontenjan, max_kontenjan, rezervasyon_kapanis_at, durum, yayinlanma_at)
      VALUES (${rvKurs.kursId}, ${rvKurs.ogretmenId}, ${bas}, 60, ${new Date(bas.getTime() + 36e5)}, 'bireysel', 1, 1, ${new Date(bas.getTime() - 36e5)}, 'yayinda', now()) RETURNING id`;
    const [r] = await sql<{ id: string }[]>`INSERT INTO ders.randevu (oturum_id, ogrenci_id, durum, iptal_sonu_at)
      VALUES (${o!.id}, ${ogrenciId}, 'onaylandi', ${new Date(bas.getTime() - 864e5)}) RETURNING id`;
    return r!.id;
  }

  // 0015: iade/telafi iptal olayi ister (olay randevuya bagli). Olay yalniz-ekleme tablosuna sahip rolle yazilir.
  async function iptalOlayi(randevuId: string): Promise<string> {
    const [r] = await sahip<{ oturum_id: string }[]>`SELECT oturum_id FROM ders.randevu WHERE id = ${randevuId}`;
    const [o] = await sahip<{ id: string }[]>`INSERT INTO ders.iptal_olayi (randevu_id, oturum_id, kaynak, gerekce)
      VALUES (${randevuId}, ${r!.oturum_id}, 'akademi', 'test') RETURNING id`;
    return o!.id;
  }

  beforeAll(async () => {
    sql = havuzOlustur({ url: URL_!, enFazla: 25, baglantiAyarlari: TEST_AKTOR_AYARI });
    d = pgDepolari(sql);
    sahip = postgres(SAHIP_URL!, { max: 3, onnotice: () => {} }) as unknown as Sql;
    await testAktoruHazirla(sahip as unknown as import("postgres").Sql);
    dSahip = pgDepolari(sahip);
    const [t] = await sql<{ id: string }[]>`
      INSERT INTO paket.paket_tanimi (kod, ad, tur, ders_sayisi, gecerlilik_gun, fiyat_kurus)
      VALUES (${"test-" + ek}, 'Test paketi', 'bireysel', 10, 60, 100000) RETURNING id`;
    tanimId = t!.id;
  });
  afterAll(async () => { await sql?.end({ timeout: 5 }); await sahip?.end({ timeout: 5 }); });

  it("hak harcama başarılı: bakiye satırlardan düşer", async () => {
    const { paketId, ogrenciId } = await ogrenciVePaket(3);
    expect(await d.hakDefteri.bakiye(paketId)).toBe(3);
    const s = await d.hakDefteri.hakHarca({ ogrenciPaketiId: paketId, randevuId: await randevu(ogrenciId) });
    expect(s.kalanBakiye).toBe(2);
    expect(await d.hakDefteri.bakiye(paketId)).toBe(2);
    const satirlar = await d.hakDefteri.satirlar(paketId);
    expect(satirlar.map((x) => [x.tur, x.adet])).toEqual([["verildi", 3], ["kullanildi", -1]]);
  });

  it("sözleşme: gerçek defter satırlarıyla bakiyeHesapla/iadeHesapla çalışır, DB bakiyesiyle aynı", async () => {
    const { paketId, ogrenciId } = await ogrenciVePaket(10);
    const rv1 = await randevu(ogrenciId);
    await d.hakDefteri.hakHarca({ ogrenciPaketiId: paketId, randevuId: rv1 });
    await d.hakDefteri.hakHarca({ ogrenciPaketiId: paketId, randevuId: await randevu(ogrenciId) });
    // duzeltme/fark: yalniz sahip rol (0015); telafi: tek adet, iptal olayli (rv1 harcamasina donus)
    await dSahip.hakDefteri.satirEkle({ ogrenciPaketiId: paketId, tur: "duzeltme", adet: -2, neden: "sayim hatasi" });
    await dSahip.hakDefteri.satirEkle({ ogrenciPaketiId: paketId, tur: "fark", adet: -1, neden: "fark geçişi" });
    await d.hakDefteri.satirEkle({ ogrenciPaketiId: paketId, tur: "telafi", adet: 1, neden: "ders iptali", randevuId: rv1, iptalId: await iptalOlayi(rv1) });
    await d.hakDefteri.satirEkle({ ogrenciPaketiId: paketId, tur: "aktarim_cikis", adet: -1 });
    // sure_sonu: 0029'dan beri yalnız sahip rol / günlük iş yazar
    await dSahip.hakDefteri.satirEkle({ ogrenciPaketiId: paketId, tur: "sure_sonu", adet: -1 });
    const satirlar = await d.hakDefteri.satirlar(paketId);
    expect(satirlar.map((s) => s.adet).filter((a) => a < 0).length).toBeGreaterThanOrEqual(6); // işaretli adetler DB'den geldiği gibi
    expect(bakiyeHesapla(satirlar)).toBe(await d.hakDefteri.bakiye(paketId));
    expect(bakiyeHesapla(satirlar)).toBe(10 - 2 - 2 - 1 + 1 - 1 - 1);
    // iade: bakiye 4, telafi 1 tabana girmez -> 3 ücretli kullanılmayan ders
    const r = iadeHesapla({ odenenNetKurus: 100000n, paketDersSayisi: 10, satirlar });
    expect(r.iadeDers).toBe(3);
    expect(r.iadeKurus).toBe(30000n);
  });

  it("sözleşme: tür x işaret için veritabanı ile satirGecerliMi birebir aynı sonucu verir", async () => {
    const { paketId, ogrenciId } = await ogrenciVePaket(50);
    for (const tur of HAK_SATIR_TURLERI) {
      for (const adet of [1, -1]) {
        let kabul = true;
        // randevu yalniz 'kullanildi' icin gerekir (CHECK); 0014 sonrasi randevulu satir gercek randevu ister
        // iade/telafi: DB iptal olayi + randevu + harcama ister (0015); satirGecerliMi de ayni girdiyi alir
        const donus = tur === "iade" || tur === "telafi";
        const rv = tur === "kullanildi" || donus ? await randevu(ogrenciId) : null;
        if (donus) await d.hakDefteri.hakHarca({ ogrenciPaketiId: paketId, randevuId: rv! });
        const iptalId = donus ? await iptalOlayi(rv!) : null;
        try {
          // sahip rol: acilis/duzeltme/fark/aktarim_giris uygulama rolunden kilitli (0015); burada yalniz sema CHECK sozlesmesi olculur
          await sahip`
            INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, neden, randevu_id, iptal_id, odeme_id, tutar_kurus)
            VALUES (${paketId}, ${tur}, ${adet}, 'sozlesme testi', ${rv}, ${iptalId}, ${tur === "verildi" || tur === "para_iade" ? randomUUID() : null}, ${tur === "para_iade" ? 1 : null})`; // para_iade (0024): tutar ve odeme zorunlu
        } catch (e) {
          if ((e as { code?: string }).code !== "23514") throw e;
          kabul = false;
        }
        expect(satirGecerliMi({ tur, adet, randevuId: rv, iptalId }), `${tur} ${adet}`).toBe(kabul);
        // iptal olayi olmadan iade/telafi hicbir rolde gecerli degil (shared ve DB ayni)
        if (donus) expect(satirGecerliMi({ tur, adet }), `${tur} ${adet} iptalsiz`).toBe(false);
      }
    }
  });

  it("0015: uygulama rolü acilis/duzeltme/fark/aktarim_giris yazamaz; randevusuz telafi hiçbir rolde yazılamaz", async () => {
    const { paketId } = await ogrenciVePaket(3);
    for (const tur of ["acilis", "duzeltme", "fark", "aktarim_giris"] as const) {
      await expect(
        sql`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, neden) VALUES (${paketId}, ${tur}, 1, 'kilit testi')`,
      ).rejects.toMatchObject({ code: "23514", constraint_name: "hak_defteri_tur_kilitli" });
    }
    for (const c of [sql, sahip]) {
      await expect(
        c`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, neden) VALUES (${paketId}, 'telafi', 1, 'randevusuz')`,
      ).rejects.toMatchObject({ code: "23514", constraint_name: "hak_defteri_donus_iptal" });
    }
    // depo yolu da reddeder; sahip rol (kontrollu yol) yazabilir
    await expect(d.hakDefteri.satirEkle({ ogrenciPaketiId: paketId, tur: "duzeltme", adet: -1, neden: "x" })).rejects.toBeTruthy();
    await dSahip.hakDefteri.satirEkle({ ogrenciPaketiId: paketId, tur: "duzeltme", adet: -1, neden: "sahip yolu" });
    expect(await d.hakDefteri.bakiye(paketId)).toBe(2);
  });

  it("kaynaksız 'verildi' reddedilir, aynı ödemeye ikinci 'verildi' çakışır (B-1)", async () => {
    const { paketId } = await ogrenciVePaket(1);
    await expect(dSahip.hakDefteri.satirEkle({ ogrenciPaketiId: paketId, tur: "verildi", adet: 1 })).rejects.toMatchObject({
      kod: "DOGRULAMA_HATASI",
    });
    const odemeId = randomUUID();
    await dSahip.hakDefteri.satirEkle({ ogrenciPaketiId: paketId, tur: "verildi", adet: 1, odemeId });
    await expect(dSahip.hakDefteri.satirEkle({ ogrenciPaketiId: paketId, tur: "verildi", adet: 1, odemeId })).rejects.toMatchObject({
      kod: "CAKISMA",
    });
    expect(await d.hakDefteri.bakiye(paketId)).toBe(2);
  });

  it("yetersiz bakiye: HAK_YOK (409), satır eklenmez", async () => {
    const { paketId, ogrenciId } = await ogrenciVePaket(1);
    await d.hakDefteri.hakHarca({ ogrenciPaketiId: paketId, randevuId: await randevu(ogrenciId) });
    const h = await hatayiYakala(d.hakDefteri.hakHarca({ ogrenciPaketiId: paketId, randevuId: await randevu(ogrenciId) }));
    expect(h.kod).toBe("HAK_YOK");
    expect(h.httpDurumu).toBe(409);
    expect(await d.hakDefteri.bakiye(paketId)).toBe(0);
    expect(await d.hakDefteri.satirlar(paketId)).toHaveLength(2);
  });

  it("aynı randevuda ikinci kullanım: CAKISMA, tek hak düşer", async () => {
    const { paketId, ogrenciId } = await ogrenciVePaket(5);
    const randevuId = await randevu(ogrenciId);
    await d.hakDefteri.hakHarca({ ogrenciPaketiId: paketId, randevuId });
    const h = await hatayiYakala(d.hakDefteri.hakHarca({ ogrenciPaketiId: paketId, randevuId }));
    expect(h.kod).toBe("CAKISMA");
    expect(await d.hakDefteri.bakiye(paketId)).toBe(4);
  });

  it("aynı randevu iki farklı pakette de ikinci kez harcanamaz (veritabanı kısıtı)", async () => {
    const a = await ogrenciVePaket(2);
    const [pb] = await sql<{ id: string }[]>`
      INSERT INTO paket.ogrenci_paketi (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, net_tutar_kurus, baslangic_at, bitis_at)
      VALUES (${a.ogrenciId}, ${tanimId}, 2, 20000, now() - interval '1 day', now() + interval '30 days') RETURNING id`;
    await dSahip.hakDefteri.satirEkle({ ogrenciPaketiId: pb!.id, tur: "verildi", adet: 2, odemeId: randomUUID() });
    const b = { paketId: pb!.id };
    const randevuId = await randevu(a.ogrenciId);
    await d.hakDefteri.hakHarca({ ogrenciPaketiId: a.paketId, randevuId });
    const h = await hatayiYakala(d.hakDefteri.hakHarca({ ogrenciPaketiId: b.paketId, randevuId }));
    expect(h.kod).toBe("CAKISMA");
    expect(await d.hakDefteri.bakiye(b.paketId)).toBe(2);
  });

  it("20 paralel harcama, 5 hak: tam 5 başarılı, 15 HAK_YOK, bakiye 0 (negatif yok)", async () => {
    const { paketId, ogrenciId } = await ogrenciVePaket(5);
    const rvler: string[] = [];
    for (let i = 0; i < 20; i++) rvler.push(await randevu(ogrenciId));
    const sonuc = await Promise.allSettled(
      rvler.map((randevuId) => d.hakDefteri.hakHarca({ ogrenciPaketiId: paketId, randevuId })),
    );
    const basarili = sonuc.filter((r) => r.status === "fulfilled").length;
    const reddedilen = sonuc.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    expect(basarili).toBe(5);
    expect(reddedilen).toHaveLength(15);
    for (const r of reddedilen) {
      expect(r.reason).toBeInstanceOf(UygulamaHatasi);
      expect((r.reason as UygulamaHatasi).kod).toBe("HAK_YOK");
    }
    expect(await d.hakDefteri.bakiye(paketId)).toBe(0);
    const [satirSayisi] = await sql<{ n: number }[]>`
      SELECT count(*)::int AS n FROM paket.hak_defteri WHERE ogrenci_paketi_id = ${paketId} AND tur = 'kullanildi'`;
    expect(satirSayisi!.n).toBe(5);
  });

  it("negatif bakiye ham satır eklemede de reddedilir (veritabanı tetikleyicisi)", async () => {
    const { paketId } = await ogrenciVePaket(1);
    const h = await hatayiYakala(
      dSahip.hakDefteri.satirEkle({ ogrenciPaketiId: paketId, tur: "duzeltme", adet: -2, neden: "test" }),
    );
    expect(h.kod).toBe("HAK_YOK");
    expect(await d.hakDefteri.bakiye(paketId)).toBe(1);
  });

  it("öğrenci için harcama: bitişi en yakın paketten düşer, o bitince diğerine geçer", async () => {
    const yakin = await ogrenciVePaket(1, 5);
    // aynı öğrenciye ikinci (uzun ömürlü) paket
    const [p2] = await sql<{ id: string }[]>`
      INSERT INTO paket.ogrenci_paketi (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, net_tutar_kurus, baslangic_at, bitis_at)
      VALUES (${yakin.ogrenciId}, ${tanimId}, 2, 20000, now() - interval '1 day', now() + interval '90 days') RETURNING id`;
    await dSahip.hakDefteri.satirEkle({ ogrenciPaketiId: p2!.id, tur: "verildi", adet: 2, odemeId: randomUUID() });
    const s1 = await d.hakDefteri.ogrenciIcinHakHarca({ ogrenciId: yakin.ogrenciId, randevuId: await randevu(yakin.ogrenciId) });
    expect(s1.ogrenciPaketiId).toBe(yakin.paketId);
    const s2 = await d.hakDefteri.ogrenciIcinHakHarca({ ogrenciId: yakin.ogrenciId, randevuId: await randevu(yakin.ogrenciId) });
    expect(s2.ogrenciPaketiId).toBe(p2!.id);
    expect(s2.kalanBakiye).toBe(1);
  });

  it("transaction geri alma: withTransaction hata fırlatınca satır kalmaz", async () => {
    const { paketId, ogrenciId } = await ogrenciVePaket(2);
    const rvId = await randevu(ogrenciId);
    await expect(
      withTransaction(sql, async (tx) => {
        await d.hakDefteri.hakHarca({ ogrenciPaketiId: paketId, randevuId: rvId }, tx);
        throw new Error("iptal");
      }),
    ).rejects.toThrow("iptal");
    expect(await d.hakDefteri.bakiye(paketId)).toBe(2);
  });

  it("denetim kaydı yazılır ve okunur; UPDATE/DELETE yasak", async () => {
    const nesneId = randomUUID();
    const { id } = await d.denetim.ekle({
      aktorId: randomUUID(), aktorRol: "finans", eylem: "hak.duzeltme", nesneTur: "paket", nesneId,
      once: { bakiye: 3 }, sonra: { bakiye: 2 }, gerekce: "test gerekçesi", istekId: "istek-" + ek,
    });
    const liste = await d.denetim.nesneyeGore("paket", nesneId);
    expect(liste).toHaveLength(1);
    expect(liste[0]).toMatchObject({ id, eylem: "hak.duzeltme", gerekce: "test gerekçesi" });
    await expect(sql`UPDATE sistem.denetim_kaydi SET eylem = 'x' WHERE id = ${id}`).rejects.toThrow();
    await expect(sql`DELETE FROM sistem.denetim_kaydi WHERE id = ${id}`).rejects.toThrow();
    expect(await d.denetim.nesneyeGore("paket", nesneId)).toHaveLength(1);
  });

  it("hak defteri satırı UPDATE/DELETE ile değiştirilemez", async () => {
    const { paketId } = await ogrenciVePaket(1);
    const [s] = await d.hakDefteri.satirlar(paketId);
    await expect(sql`UPDATE paket.hak_defteri SET adet = 99 WHERE id = ${s!.id}`).rejects.toThrow();
    await expect(sql`DELETE FROM paket.hak_defteri WHERE id = ${s!.id}`).rejects.toThrow();
  });

  it("kullanıcı arama: e-posta büyük/küçük harf ve boşluktan bağımsız bulunur", async () => {
    const eposta = `Deneme.${ek}@Örnek.test`;
    const [k] = await sql<{ id: string }[]>`
      INSERT INTO kimlik.kullanici (telefon, eposta, ad, soyad) VALUES ('+90' || (5000000000 + floor(random()*4e9))::bigint, ${epostaNormalizeEt(eposta)}, 'Ayşe', 'Test') RETURNING id`;
    await sql`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES (${k!.id}, 'finans')`;
    const bulunan = await d.kullanici.epostaIleBul(`  ${eposta.toUpperCase()} `);
    expect(bulunan?.id).toBe(k!.id);
    expect(bulunan?.roller).toEqual(["finans"]);
    expect(await d.kullanici.epostaIleBul(`yok.${ek}@ornek.test`)).toBeNull();
  });

  it("buildApp depoları enjeksiyonla alır", async () => {
    const app = await buildApp({ depolar: d });
    expect(app.depolar).toBe(d);
    expect((await buildApp()).depolar).toBeUndefined();
  });
});
