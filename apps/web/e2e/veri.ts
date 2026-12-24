import { randomInt, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { KOK, testVeritabaniAdresi } from "./ortam";

/**
 * Gerçek API senaryoları için akademi_test'e tohum (ders, hak, öğrenci). Yalnız `*_test` veritabanı (ortam.ts denetler).
 * Hak açılışı ve bazı fikstürler uygulama rolüyle yazılamaz (0015); bu yüzden tablo sahibi rolle bağlanılır. Parola ve adres çıktıya yazılmaz.
 * Her çağrı kendine ait benzersiz ad ve saatlerle çalışır: tekrar koşum ve paylaşılan veritabanı çakışmaz.
 */
const gereksinim = createRequire(join(KOK, "apps", "api", "package.json"));
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- yalnız e2e tohumu; postgres tipi apps/api'de.
const postgres = (gereksinim("postgres").default ?? gereksinim("postgres")) as (u: string, o?: object) => any;

function sahipAdresi(): string {
  const { ad } = testVeritabaniAdresi();
  const ham = process.env.DATABASE_MIGRATE_URL ?? /^DATABASE_MIGRATE_URL=(.+)$/m.exec(readFileSync(join(KOK, ".env.local"), "utf8"))?.[1]?.trim();
  if (!ham) throw new Error("DATABASE_MIGRATE_URL yok: e2e tohumu yazılamadı.");
  const u = new URL(ham);
  u.pathname = `/${ad}`;
  return u.toString();
}

const DAKIKA = 60_000;
const SAAT = 3_600_000;
const isoDk = (t: number) => new Date(Math.ceil(t / DAKIKA) * DAKIKA).toISOString();
const ek = () => randomBytes(3).toString("hex");

export interface DikeyTohum {
  ek: string;
  kursA: string;
  kursB: string;
  kursY: string;
  /** Yoklama senaryosundaki öğrencilerin görünen adları. */
  yoklamaOgrencileri: string[];
  /** Bu çalıştırmaya özel öğretmen hesabı (dersler çakışmasın; şifre geliştirme kullanıcılarıyla aynı). */
  ogretmen: string;
}

/**
 * - Öğrenci (ogrenci@gelistirme.test): profil + 10 haklık grup paketi.
 * - A: ~8 saat sonra yayında (Ders Bul ilk 200 satırda görünsün; iptal süresi 6 saat) grup dersi (randevu + süre içi iptal), B: ~10 saat (ders iptali dalı).
 * - Y: şu an süren ders (ogretmen@gelistirme.test), iki öğrenci randevulu, yoklama bekliyor.
 */
export async function dikeyTohum(): Promise<DikeyTohum> {
  const sql = postgres(sahipAdresi(), { max: 1, onnotice: () => {} });
  try {
    const x = ek();
    const [ogrKullanici] = await sql`SELECT id FROM kimlik.kullanici WHERE eposta = 'ogrenci@gelistirme.test'`;
    const [ornek] = await sql`SELECT parola_hash FROM kimlik.kullanici WHERE eposta = 'ogretmen@gelistirme.test'`;
    if (!ogrKullanici || !ornek) throw new Error("Gelistirme kullanicilari yok (kurulum calismadi).");

    let [profil] = await sql`SELECT id FROM kisi.ogrenci_profili WHERE kullanici_id = ${ogrKullanici.id}`;
    if (!profil) [profil] = await sql`INSERT INTO kisi.ogrenci_profili (kullanici_id, ad, soyad, dogum_tarihi) VALUES (${ogrKullanici.id}, 'Öğrenci', 'Geliştirme', DATE '2011-05-01') RETURNING id`;
    // Her çalıştırmanın kendi öğretmeni var: paylaşılan veritabanında önceki koşumların dersleriyle öğretmen çakışması olmaz.
    const ogretmen = `e2e-ogretmen-${x}@e2e.test`;
    const [ogrtK] = await sql`INSERT INTO kimlik.kullanici (eposta, telefon, parola_hash, ad, soyad, durum) VALUES (${ogretmen}, ${`+905${String(randomInt(0, 1_000_000_000)).padStart(9, "0")}`}, ${ornek.parola_hash}, 'E2E', ${`Öğretmen${x}`}, 'aktif') RETURNING id`;
    await sql`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES (${ogrtK.id}, 'ogretmen')`;
    const [ogrt] = await sql`INSERT INTO kisi.ogretmen_profili (kullanici_id) VALUES (${ogrtK.id}) RETURNING id`;

    // Önceki (yarım kalmış) koşumların gelecekteki randevuları yeni derslerle saat çakışması üretmesin.
    await sql`UPDATE ders.randevu SET durum = 'iptal', iptal_at = now() WHERE ogrenci_id = ${profil.id} AND durum IN ('onay_bekliyor', 'onaylandi') AND lower(zaman_araligi) > now()`;

    const [tanim] = await sql`INSERT INTO paket.paket_tanimi (kod, ad, tur, ders_sayisi, gecerlilik_gun, fiyat_kurus) VALUES (${`E2E-${x}`}, ${`E2E paketi ${x}`}, 'grup', 10, 90, 100000) RETURNING id`;
    const [paket] = await sql`INSERT INTO paket.ogrenci_paketi (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, net_tutar_kurus, baslangic_at, bitis_at, ders_turu)
      VALUES (${profil.id}, ${tanim.id}, 10, 100000, now(), now() + interval '60 days', 'grup') RETURNING id`;
    await sql`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, neden) VALUES (${paket.id}, 'acilis', 10, 'e2e acilis')`;

    const [brans] = await sql`INSERT INTO ders.brans (ad) VALUES (${`E2E Branş ${x}`}) RETURNING id`;
    await sql`INSERT INTO ders.ogretmen_brans (ogretmen_id, brans_id) VALUES (${ogrt.id}, ${brans.id})`;
    const kurs = async (ad: string) => (await sql`INSERT INTO ders.kurs (brans_id, ad, varsayilan_tur, varsayilan_sure_dk, varsayilan_min, varsayilan_max) VALUES (${brans.id}, ${ad}, 'grup', 60, 1, 5) RETURNING id`)[0]!.id as string;
    const adlar = { a: `Dikey ${x} A`, b: `Dikey ${x} B`, y: `Dikey ${x} Y` };
    const kA = await kurs(adlar.a);
    const kB = await kurs(adlar.b);
    const kY = await kurs(adlar.y);

    // Saatler yakın tutulur (paylaşılan veritabanında Ders Bul 200 satır sınırı), küçük rastgele kayma.
    const kayma = randomInt(0, 30) * DAKIKA;
    const oturum = async (kursId: string, baslangic: number, sureDk = 60) => {
      const bit = baslangic + sureDk * DAKIKA;
      return (await sql`INSERT INTO ders.ders_oturumu (kurs_id, ogretmen_id, baslangic_at, sure_dk, bitis_at, tur, min_kontenjan, max_kontenjan, rezervasyon_kapanis_at, durum, yayinlanma_at)
        VALUES (${kursId}, ${ogrt.id}, ${isoDk(baslangic)}, ${sureDk}, ${isoDk(bit)}, 'grup', 1, 5, ${isoDk(baslangic - SAAT)}, 'yayinda', now()) RETURNING id`)[0]!.id as string;
    };
    await oturum(kA, Date.now() + 8 * SAAT + kayma);
    await oturum(kB, Date.now() + 10 * SAAT + kayma);

    // Süren ders: randevular gelecekte açılır, sonra zaman geri alınır (rezervasyon kapanışı kuralı yeni randevuyu geçmişe izin vermez).
    const y = await oturum(kY, Date.now() + 90 * DAKIKA);
    const yoklamaOgrencileri: string[] = [];
    for (const ad of ["Ayşe", "Berk"]) {
      const soyad = `E2E${x}`;
      const [p] = await sql`INSERT INTO kisi.ogrenci_profili (ad, soyad, dogum_tarihi) VALUES (${ad}, ${soyad}, DATE '2011-03-04') RETURNING id`;
      await sql`INSERT INTO ders.randevu (oturum_id, ogrenci_id, durum, iptal_sonu_at) VALUES (${y}, ${p.id}, 'onaylandi', now() - interval '1 hour')`;
      yoklamaOgrencileri.push(`${ad} ${soyad}`);
    }
    await sql`UPDATE ders.ders_oturumu SET baslangic_at = now() - interval '20 minutes', bitis_at = now() + interval '40 minutes', rezervasyon_kapanis_at = now() - interval '25 minutes' WHERE id = ${y}`;

    // Branş listesi (Öğretmen ekle formu) paylaşılan veritabanında şişmesin: tohum branşı dersler kurulduktan sonra pasifleşir.
    await sql`UPDATE ders.brans SET aktif = false WHERE id = ${brans.id}`;

    return { ek: x, kursA: adlar.a, kursB: adlar.b, kursY: adlar.y, yoklamaOgrencileri, ogretmen };
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/** Giriş hız sınırı sayaçları önceki koşumlardan kalmasın (akademi_test; her çalıştırma kendi IP'sini kullanır ama sayaç tablosu paylaşımlı). */
export async function sayaclariSifirla(): Promise<void> {
  const sql = postgres(sahipAdresi(), { max: 1, onnotice: () => {} });
  try {
    await sql`TRUNCATE kimlik.giris_siniri`;
    await sql`UPDATE ders.brans SET aktif = false WHERE (ad LIKE 'E2E Branş %' OR ad LIKE 'Branş %') AND aktif`;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/**
 * Yalnız giriş hız sınırı sayaçları (hafif). Tam koşumda aynı hesap + IP 15 dakikada 10 girişi aşar (giris_hesap_ip); girişin kendisi bu testlerin konusu değildir
 * (sınır davranışı tests/guvenlik/03_sinirlar'da sınanır), bu yüzden her e2e girişinden önce sayaç sıfırlanır.
 */
export async function girisSayaclariniSifirla(): Promise<void> {
  const sql = postgres(sahipAdresi(), { max: 1, onnotice: () => {} });
  try {
    await sql`TRUNCATE kimlik.giris_siniri`;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

export interface PlanTohumu {
  ek: string;
  brans: string;
  kurs: string;
  ogretmenA: string;
  ogretmenB: string;
}

/**
 * Ders sihirbazı ve düzenleme senaryosu: aktif branş + kurs + iki yetkin öğretmen (sabit odalı, yayın için bağlantı çözülür). Ders yok:
 * dersleri senaryo arayüzden planlar. Bitince `planTohumunuKapat` branşı pasifleştirir (listeler paylaşılan veritabanında şişmesin).
 */
export async function planTohumu(): Promise<PlanTohumu> {
  const sql = postgres(sahipAdresi(), { max: 1, onnotice: () => {} });
  try {
    const x = ek();
    const [ornek] = await sql`SELECT parola_hash FROM kimlik.kullanici WHERE eposta = 'ogretmen@gelistirme.test'`;
    if (!ornek) throw new Error("Gelistirme kullanicilari yok (kurulum calismadi).");
    // Test veritabanında önceki koşumların (e2e ve API testleri) gelecekteki randevusuz dersleri listeyi şişirip yeni dersi 1000 satır sınırının dışına itmesin.
    await sql`UPDATE ders.ders_oturumu o SET durum = 'iptal', iptal_kaynak = 'yonetim', iptal_gerekce = 'e2e temizlik'
      WHERE o.durum IN ('yayinda', 'taslak') AND o.baslangic_at > now()
        AND NOT EXISTS (SELECT 1 FROM ders.randevu r WHERE r.oturum_id = o.id AND r.durum IN ('onay_bekliyor', 'onaylandi'))`;
    const [brans] = await sql`INSERT INTO ders.brans (ad) VALUES (${`Plan Branş ${x}`}) RETURNING id`;
    await sql`INSERT INTO ders.kurs (brans_id, ad, varsayilan_tur, varsayilan_sure_dk, varsayilan_min, varsayilan_max) VALUES (${brans.id}, ${`Plan Kurs ${x}`}, 'grup', 60, 1, 5)`;
    const ogretmen = async (soyad: string) => {
      const ad = `Plan ${soyad} ${x}`;
      const [k] = await sql`INSERT INTO kimlik.kullanici (eposta, telefon, parola_hash, ad, soyad, durum) VALUES (${`plan-${soyad.toLowerCase()}-${x}@e2e.test`}, ${`+905${String(randomInt(0, 1_000_000_000)).padStart(9, "0")}`}, ${ornek.parola_hash}, 'Plan', ${`${soyad} ${x}`}, 'aktif') RETURNING id`;
      await sql`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES (${k.id}, 'ogretmen')`;
      const [p] = await sql`INSERT INTO kisi.ogretmen_profili (kullanici_id) VALUES (${k.id}) RETURNING id`;
      await sql`UPDATE kisi.ogretmen_profili SET sabit_link = 'https://zoom.us/j/1234567890' WHERE id = ${p.id}`;
      await sql`INSERT INTO ders.ogretmen_brans (ogretmen_id, brans_id) VALUES (${p.id}, ${brans.id})`;
      return ad;
    };
    return { ek: x, brans: `Plan Branş ${x}`, kurs: `Plan Kurs ${x}`, ogretmenA: await ogretmen("Ayşe"), ogretmenB: await ogretmen("Berk") };
  } finally {
    await sql.end({ timeout: 5 });
  }
}

export async function planTohumunuKapat(t: PlanTohumu): Promise<void> {
  const sql = postgres(sahipAdresi(), { max: 1, onnotice: () => {} });
  try {
    await sql`UPDATE ders.brans SET aktif = false WHERE ad = ${t.brans}`;
  } finally {
    await sql.end({ timeout: 5 });
  }
}

export interface IstisnaTohumu { kurs: string; randevuId: string; ogrenciAd: string }

/**
 * Randevu istisnası: gelistirme öğrencisinin süresi geçmiş (iptal sonu geçmiş) onaylı randevusu, hak harcaması ve açılış bakiyesiyle.
 * Ders ~3 saat sonra yayında; bu çalıştırmaya özel öğretmen ve kurs (çakışma olmaz).
 */
export async function istisnaTohumu(): Promise<IstisnaTohumu> {
  const sql = postgres(sahipAdresi(), { max: 1, onnotice: () => {} });
  try {
    const x = ek();
    const [ogrKullanici] = await sql`SELECT id FROM kimlik.kullanici WHERE eposta = 'ogrenci@gelistirme.test'`;
    const [ornek] = await sql`SELECT parola_hash FROM kimlik.kullanici WHERE eposta = 'ogretmen@gelistirme.test'`;
    if (!ogrKullanici || !ornek) throw new Error("Gelistirme kullanicilari yok (kurulum calismadi).");
    let [profil] = await sql`SELECT id, ad, soyad FROM kisi.ogrenci_profili WHERE kullanici_id = ${ogrKullanici.id}`;
    if (!profil) [profil] = await sql`INSERT INTO kisi.ogrenci_profili (kullanici_id, ad, soyad, dogum_tarihi) VALUES (${ogrKullanici.id}, 'Öğrenci', 'Geliştirme', DATE '2011-05-01') RETURNING id, ad, soyad`;
    await sql`UPDATE ders.randevu SET durum = 'iptal', iptal_at = now() WHERE ogrenci_id = ${profil.id} AND durum IN ('onay_bekliyor', 'onaylandi') AND lower(zaman_araligi) > now()`;

    const [k] = await sql`INSERT INTO kimlik.kullanici (eposta, telefon, parola_hash, ad, soyad, durum) VALUES (${`e2e-istisna-${x}@e2e.test`}, ${`+905${String(randomInt(0, 1_000_000_000)).padStart(9, "0")}`}, ${ornek.parola_hash}, 'Istisna', ${`Hoca ${x}`}, 'aktif') RETURNING id`;
    await sql`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES (${k.id}, 'ogretmen')`;
    const [ogrt] = await sql`INSERT INTO kisi.ogretmen_profili (kullanici_id) VALUES (${k.id}) RETURNING id`;
    const [brans] = await sql`INSERT INTO ders.brans (ad) VALUES (${`İstisna Branş ${x}`}) RETURNING id`;
    await sql`INSERT INTO ders.ogretmen_brans (ogretmen_id, brans_id) VALUES (${ogrt.id}, ${brans.id})`;
    const kursAd = `İstisna Kurs ${x}`;
    const [kurs] = await sql`INSERT INTO ders.kurs (brans_id, ad, varsayilan_tur, varsayilan_sure_dk, varsayilan_min, varsayilan_max) VALUES (${brans.id}, ${kursAd}, 'grup', 60, 1, 5) RETURNING id`;
    const bas = Math.ceil((Date.now() + 3 * SAAT + randomInt(0, 30) * DAKIKA) / DAKIKA) * DAKIKA;
    const [oturum] = await sql`INSERT INTO ders.ders_oturumu (kurs_id, ogretmen_id, baslangic_at, sure_dk, bitis_at, tur, min_kontenjan, max_kontenjan, rezervasyon_kapanis_at, durum, yayinlanma_at)
      VALUES (${kurs.id}, ${ogrt.id}, ${new Date(bas).toISOString()}, 60, ${new Date(bas + 60 * DAKIKA).toISOString()}, 'grup', 1, 5, ${new Date(bas - SAAT).toISOString()}, 'yayinda', now()) RETURNING id`;
    const [tanim] = await sql`INSERT INTO paket.paket_tanimi (kod, ad, tur, ders_sayisi, gecerlilik_gun, fiyat_kurus) VALUES (${`E2E-I-${x}`}, ${`İstisna paketi ${x}`}, 'grup', 10, 90, 100000) RETURNING id`;
    const [paket] = await sql`INSERT INTO paket.ogrenci_paketi (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, net_tutar_kurus, baslangic_at, bitis_at, ders_turu)
      VALUES (${profil.id}, ${tanim.id}, 10, 100000, now(), now() + interval '60 days', 'grup') RETURNING id`;
    await sql`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, neden) VALUES (${paket.id}, 'acilis', 10, 'e2e acilis')`;
    const [r] = await sql`INSERT INTO ders.randevu (oturum_id, ogrenci_id, durum, iptal_sonu_at) VALUES (${oturum.id}, ${profil.id}, 'onaylandi', now() - interval '1 hour') RETURNING id`;
    await sql`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, randevu_id) VALUES (${paket.id}, 'kullanildi', -1, ${r.id})`;
    return { kurs: kursAd, randevuId: r.id, ogrenciAd: `${profil.ad} ${profil.soyad}` };
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/** Senaryo sonrası kayıt durumu ve hak hareketi (istisna yazıldı mı). */
export async function istisnaSonucu(randevuId: string): Promise<{ durum: string; kaynak: string | null; iade: number }> {
  const sql = postgres(sahipAdresi(), { max: 1, onnotice: () => {} });
  try {
    const [r] = await sql`SELECT durum FROM ders.randevu WHERE id = ${randevuId}`;
    const [i] = await sql`SELECT kaynak FROM ders.iptal_olayi WHERE randevu_id = ${randevuId} ORDER BY id DESC LIMIT 1`;
    const [h] = await sql`SELECT count(*)::int AS n FROM paket.hak_defteri WHERE randevu_id = ${randevuId} AND tur = 'iade'`;
    return { durum: r.durum, kaynak: i?.kaynak ?? null, iade: h.n };
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/**
 * Kurslar sayfası tüm branşları çizer; paylaşılan akademi_test'te diğer paketlerin biriktirdiği binlerce branş sayfayı e2e süresini aşacak kadar yavaşlatır
 * (21 Kas 2026: 4577 branş, `ders-gercek` dalgalı düştü). Eşik aşılırsa dalgalı hata yerine açık yönergeyle dur.
 */
export const BRANS_BIRIKIM_ESIGI = 1500;
export async function birikimiDenetle(): Promise<void> {
  const sql = postgres(sahipAdresi(), { max: 1, onnotice: () => {} });
  try {
    const [r] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM ders.brans`;
    if (r!.n > BRANS_BIRIKIM_ESIGI) {
      throw new Error(`akademi_test'te ${r!.n} branş birikmiş (eşik ${BRANS_BIRIKIM_ESIGI}); Kurslar ekranı yavaşlar ve e2e dalgalanır. Önce: node scripts/test-db-sifirla.mjs akademi_test`);
    }
  } finally {
    await sql.end({ timeout: 5 });
  }
}

export interface HakTohumu { ogrenciId: string; ogrenciAd: string; oturumId: string; baslangic: number }

/**
 * Hak eşitliği senaryosu: bu çalıştırmaya özel girişsiz öğrenci (5 haklık grup paketi, açılış), bu çalıştırmaya özel öğretmen/kurs ve ~30 saat sonra yayında grup dersi.
 * Randevu ve iptal gerçek API üzerinden yapılır (spec); burada yalnız fikstür.
 */
export async function hakTohumu(): Promise<HakTohumu> {
  const sql = postgres(sahipAdresi(), { max: 1, onnotice: () => {} });
  try {
    const x = ek();
    const [ornek] = await sql`SELECT parola_hash FROM kimlik.kullanici WHERE eposta = 'ogretmen@gelistirme.test'`;
    if (!ornek) throw new Error("Gelistirme kullanicilari yok (kurulum calismadi).");
    const [profil] = await sql`INSERT INTO kisi.ogrenci_profili (ad, soyad, dogum_tarihi) VALUES ('Hak', ${`Eşitlik ${x}`}, DATE '2010-05-01') RETURNING id`;
    const [k] = await sql`INSERT INTO kimlik.kullanici (eposta, telefon, parola_hash, ad, soyad, durum) VALUES (${`e2e-hak-${x}@e2e.test`}, ${`+905${String(randomInt(0, 1_000_000_000)).padStart(9, "0")}`}, ${ornek.parola_hash}, 'Hak', ${`Hoca ${x}`}, 'aktif') RETURNING id`;
    await sql`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES (${k.id}, 'ogretmen')`;
    const [ogrt] = await sql`INSERT INTO kisi.ogretmen_profili (kullanici_id) VALUES (${k.id}) RETURNING id`;
    const [brans] = await sql`INSERT INTO ders.brans (ad) VALUES (${`Hak Branş ${x}`}) RETURNING id`;
    await sql`INSERT INTO ders.ogretmen_brans (ogretmen_id, brans_id) VALUES (${ogrt.id}, ${brans.id})`;
    const [kurs] = await sql`INSERT INTO ders.kurs (brans_id, ad, varsayilan_tur, varsayilan_sure_dk, varsayilan_min, varsayilan_max) VALUES (${brans.id}, ${`Hak Kurs ${x}`}, 'grup', 60, 1, 5) RETURNING id`;
    const bas = Math.ceil((Date.now() + 30 * SAAT) / DAKIKA) * DAKIKA;
    const [oturum] = await sql`INSERT INTO ders.ders_oturumu (kurs_id, ogretmen_id, baslangic_at, sure_dk, bitis_at, tur, min_kontenjan, max_kontenjan, rezervasyon_kapanis_at, durum, yayinlanma_at)
      VALUES (${kurs.id}, ${ogrt.id}, ${new Date(bas).toISOString()}, 60, ${new Date(bas + 60 * DAKIKA).toISOString()}, 'grup', 1, 5, ${new Date(bas - SAAT).toISOString()}, 'yayinda', now()) RETURNING id`;
    const [tanim] = await sql`INSERT INTO paket.paket_tanimi (kod, ad, tur, ders_sayisi, gecerlilik_gun, fiyat_kurus) VALUES (${`E2E-H-${x}`}, ${`Hak paketi ${x}`}, 'grup', 5, 90, 50000) RETURNING id`;
    const [paket] = await sql`INSERT INTO paket.ogrenci_paketi (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, net_tutar_kurus, baslangic_at, bitis_at, ders_turu)
      VALUES (${profil.id}, ${tanim.id}, 5, 50000, now(), now() + interval '60 days', 'grup') RETURNING id`;
    await sql`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, neden) VALUES (${paket.id}, 'acilis', 5, 'e2e acilis')`;
    return { ogrenciId: profil.id, ogrenciAd: `Hak Eşitlik ${x}`, oturumId: oturum.id, baslangic: bas };
  } finally {
    await sql.end({ timeout: 5 });
  }
}

/** Veritabanı gerçeği: kullanılabilir hak (görünüm) ve randevu başına net hak (defter değişmezi: yalnız -1 ya da 0). */
export async function hakDurumu(ogrenciId: string): Promise<{ kullanilabilir: number; netler: number[] }> {
  const sql = postgres(sahipAdresi(), { max: 1, onnotice: () => {} });
  try {
    const [k] = await sql`SELECT COALESCE(sum(bakiye), 0)::int AS n FROM paket.kullanilabilir_hak WHERE ogrenci_id = ${ogrenciId}`;
    const netler = await sql`SELECT COALESCE(sum(h.adet), 0)::int AS net FROM ders.randevu r JOIN paket.hak_defteri h ON h.randevu_id = r.id WHERE r.ogrenci_id = ${ogrenciId} GROUP BY r.id`;
    return { kullanilabilir: k.n as number, netler: netler.map((r: { net: number }) => r.net) };
  } finally {
    await sql.end({ timeout: 5 });
  }
}

export interface GenelTohumu { kurs: string; ogretmenAd: string; baslangic: number; saatBaslangicTR: number }

/**
 * Takvim ve Genel Bakış: bu çalıştırmaya özel öğretmen/kurs; 150 dk önce başlayıp 90 dk önce biten, yoklaması girilmemiş yayında ders (iki öğrenci randevulu)
 * = Genel Bakış "Yoklaması eksik" kalemi ve bugünün Takvim bloğu. Saatler önce gelecekte eklenir, sonra geçmişe çekilir (tetikleyiciler geçmiş eklemeyi istemez).
 */
export async function genelTohumu(): Promise<GenelTohumu> {
  const sql = postgres(sahipAdresi(), { max: 1, onnotice: () => {} });
  try {
    const x = ek();
    const [ornek] = await sql`SELECT parola_hash FROM kimlik.kullanici WHERE eposta = 'ogretmen@gelistirme.test'`;
    if (!ornek) throw new Error("Gelistirme kullanicilari yok (kurulum calismadi).");
    const [k] = await sql`INSERT INTO kimlik.kullanici (eposta, telefon, parola_hash, ad, soyad, durum) VALUES (${`e2e-genel-${x}@e2e.test`}, ${`+905${String(randomInt(0, 1_000_000_000)).padStart(9, "0")}`}, ${ornek.parola_hash}, 'Genel', ${`Hoca ${x}`}, 'aktif') RETURNING id`;
    await sql`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES (${k.id}, 'ogretmen')`;
    const [ogrt] = await sql`INSERT INTO kisi.ogretmen_profili (kullanici_id) VALUES (${k.id}) RETURNING id`;
    const [brans] = await sql`INSERT INTO ders.brans (ad) VALUES (${`Genel Branş ${x}`}) RETURNING id`;
    await sql`INSERT INTO ders.ogretmen_brans (ogretmen_id, brans_id) VALUES (${ogrt.id}, ${brans.id})`;
    const kursAd = `Genel Kurs ${x}`;
    const [kurs] = await sql`INSERT INTO ders.kurs (brans_id, ad, varsayilan_tur, varsayilan_sure_dk, varsayilan_min, varsayilan_max) VALUES (${brans.id}, ${kursAd}, 'grup', 60, 1, 5) RETURNING id`;
    const bas = Math.ceil((Date.now() + 6 * SAAT) / DAKIKA) * DAKIKA;
    const [o] = await sql`INSERT INTO ders.ders_oturumu (kurs_id, ogretmen_id, baslangic_at, sure_dk, bitis_at, tur, min_kontenjan, max_kontenjan, rezervasyon_kapanis_at, durum, yayinlanma_at)
      VALUES (${kurs.id}, ${ogrt.id}, ${new Date(bas).toISOString()}, 60, ${new Date(bas + 60 * DAKIKA).toISOString()}, 'grup', 1, 5, ${new Date(bas - SAAT).toISOString()}, 'yayinda', now()) RETURNING id`;
    for (let i = 0; i < 2; i++) {
      const [p] = await sql`INSERT INTO kisi.ogrenci_profili (ad, soyad, dogum_tarihi) VALUES ('Genel', ${`Öğrenci ${x} ${i}`}, DATE '2010-05-01') RETURNING id`;
      await sql`INSERT INTO ders.randevu (oturum_id, ogrenci_id, durum, iptal_sonu_at) VALUES (${o.id}, ${p.id}, 'onaylandi', now() + interval '1 hour')`;
    }
    const gecmis = Date.now() - 150 * DAKIKA;
    await sql`UPDATE ders.ders_oturumu SET baslangic_at = ${new Date(gecmis).toISOString()}, bitis_at = ${new Date(gecmis + 60 * DAKIKA).toISOString()}, rezervasyon_kapanis_at = ${new Date(gecmis - 60 * DAKIKA).toISOString()} WHERE id = ${o.id}`;
    const saatTR = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Istanbul", hour: "2-digit", hour12: false }).format(new Date(gecmis)));
    return { kurs: kursAd, ogretmenAd: `Genel Hoca ${x}`, baslangic: gecmis, saatBaslangicTR: saatTR };
  } finally {
    await sql.end({ timeout: 5 });
  }
}

export interface AcilisTohumu { ek: string; kurs: string; ogrenci: string; ogrenciId: string; veli: string; ogretmen: string; cocukAd: string }

/** Açılış eksikleri (kararlar/16): bu çalıştırmaya özel 18+ öğrenci, 13 yaş altı çocuğu olan veli ve öğretmen; 20 dakika sonra başlayan, bağlantısı olan ders. */
export async function acilisTohumu(): Promise<AcilisTohumu> {
  const sql = postgres(sahipAdresi(), { max: 1, onnotice: () => {} });
  try {
    const x = ek();
    const [ornek] = await sql`SELECT parola_hash FROM kimlik.kullanici WHERE eposta = 'ogretmen@gelistirme.test'`;
    if (!ornek) throw new Error("Gelistirme kullanicilari yok (kurulum calismadi).");
    const hesap = async (rol: string) => {
      const eposta = `e2e-acilis-${rol}-${x}@e2e.test`;
      const [k] = await sql`INSERT INTO kimlik.kullanici (eposta, telefon, parola_hash, ad, soyad, durum) VALUES (${eposta}, ${`+905${String(randomInt(0, 1_000_000_000)).padStart(9, "0")}`}, ${ornek.parola_hash}, 'Açılış', ${`${rol} ${x}`}, 'aktif') RETURNING id`;
      await sql`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES (${k.id}, ${rol})`;
      return { id: k.id as string, eposta };
    };
    const ogrt = await hesap("ogretmen");
    const ogr = await hesap("ogrenci");
    const veli = await hesap("veli");
    const [profilO] = await sql`INSERT INTO kisi.ogretmen_profili (kullanici_id, sabit_link) VALUES (${ogrt.id}, 'https://zoom.us/j/1234567890') RETURNING id`;
    const [yetiskin] = await sql`INSERT INTO kisi.ogrenci_profili (kullanici_id, ad, soyad, dogum_tarihi) VALUES (${ogr.id}, 'Açılış', ${`Öğrenci ${x}`}, DATE '2000-05-01') RETURNING id`;
    const [cocuk] = await sql`INSERT INTO kisi.ogrenci_profili (ad, soyad, dogum_tarihi) VALUES ('Ada', ${`Çocuk ${x}`}, DATE '2016-05-01') RETURNING id`;
    const [v] = await sql`INSERT INTO kisi.veli (kullanici_id) VALUES (${veli.id}) RETURNING id`;
    await sql`INSERT INTO kisi.veli_ogrenci (veli_id, ogrenci_id) VALUES (${v.id}, ${cocuk.id})`;
    const [brans] = await sql`INSERT INTO ders.brans (ad) VALUES (${`Açılış Branş ${x}`}) RETURNING id`;
    await sql`INSERT INTO ders.ogretmen_brans (ogretmen_id, brans_id) VALUES (${profilO.id}, ${brans.id})`;
    const kurs = `Açılış Kurs ${x}`;
    const [k] = await sql`INSERT INTO ders.kurs (brans_id, ad, varsayilan_tur, varsayilan_sure_dk, varsayilan_min, varsayilan_max) VALUES (${brans.id}, ${kurs}, 'grup', 60, 1, 5) RETURNING id`;
    const bas = Math.ceil((Date.now() + 20 * DAKIKA) / DAKIKA) * DAKIKA;
    const [o] = await sql`INSERT INTO ders.ders_oturumu (kurs_id, ogretmen_id, baslangic_at, sure_dk, bitis_at, tur, min_kontenjan, max_kontenjan, rezervasyon_kapanis_at, durum, yayinlanma_at)
      VALUES (${k.id}, ${profilO.id}, ${new Date(bas).toISOString()}, 60, ${new Date(bas + 60 * DAKIKA).toISOString()}, 'grup', 1, 5, ${new Date(bas - DAKIKA).toISOString()}, 'yayinda', now()) RETURNING id`;
    for (const p of [yetiskin.id, cocuk.id]) await sql`INSERT INTO ders.randevu (oturum_id, ogrenci_id, durum, iptal_sonu_at) VALUES (${o.id}, ${p}, 'onaylandi', now() - interval '1 hour')`;
    await sql`UPDATE ders.brans SET aktif = false WHERE id = ${brans.id}`;
    return { ek: x, kurs, ogrenci: ogr.eposta, ogrenciId: yetiskin.id, veli: veli.eposta, ogretmen: ogrt.eposta, cocukAd: "Ada" };
  } finally {
    await sql.end({ timeout: 5 });
  }
}

export interface VeliTohumu { veli: string; ogretmen: string; bulKurs: string; kayitKurs: string; kayitDersId: string; kod: string }

/**
 * Kararlar/17 senaryosu: 13 yaş altı "Ada" (veli bağlı, 5 haklı grup paketi), ~8 saat sonra alınabilir bir ders, az önce biten ve Ada'nın katıldığı bir ders, ödeme bekleyen havale satışı.
 */
export async function veliTohumu(): Promise<VeliTohumu> {
  const sql = postgres(sahipAdresi(), { max: 1, onnotice: () => {} });
  try {
    const t = await acilisTohumu();
    const x = t.ek;
    const [c] = await sql`SELECT vo.ogrenci_id AS id FROM kisi.veli_ogrenci vo JOIN kisi.veli v ON v.id = vo.veli_id JOIN kimlik.kullanici k ON k.id = v.kullanici_id WHERE k.eposta = ${t.veli}`;
    const [og] = await sql`SELECT p.id, p.kullanici_id FROM kisi.ogretmen_profili p JOIN kimlik.kullanici k ON k.id = p.kullanici_id WHERE k.eposta = ${t.ogretmen}`;
    // Açılış tohumundaki yaklaşan dersten yalnız bu senaryo için çıkılır: ekranda tek ders kalsın.
    await sql`UPDATE ders.randevu SET durum = 'iptal', iptal_at = now() WHERE ogrenci_id = ${c.id}`;
    const [brans] = await sql`INSERT INTO ders.brans (ad) VALUES (${`Veli Branş ${x}`}) RETURNING id`;
    await sql`INSERT INTO ders.ogretmen_brans (ogretmen_id, brans_id) VALUES (${og.id}, ${brans.id})`;
    const [tanim] = await sql`INSERT INTO paket.paket_tanimi (kod, ad, tur, ders_sayisi, gecerlilik_gun, fiyat_kurus) VALUES (${`E2E-V-${x}`}, ${`Veli paketi ${x}`}, 'grup', 5, 90, 400000) RETURNING id`;
    const [paket] = await sql`INSERT INTO paket.ogrenci_paketi (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, net_tutar_kurus, baslangic_at, bitis_at, ders_turu)
      VALUES (${c.id}, ${tanim.id}, 5, 400000, now(), now() + interval '60 days', 'grup') RETURNING id`;
    await sql`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, neden) VALUES (${paket.id}, 'acilis', 5, 'e2e acilis')`;
    const ders = async (ad: string, bas: number) => {
      const [k] = await sql`INSERT INTO ders.kurs (brans_id, ad, varsayilan_tur, varsayilan_sure_dk, varsayilan_min, varsayilan_max) VALUES (${brans.id}, ${ad}, 'grup', 60, 1, 5) RETURNING id`;
      const [o] = await sql`INSERT INTO ders.ders_oturumu (kurs_id, ogretmen_id, baslangic_at, sure_dk, bitis_at, tur, min_kontenjan, max_kontenjan, rezervasyon_kapanis_at, durum, yayinlanma_at)
        VALUES (${k.id}, ${og.id}, ${isoDk(bas)}, 60, ${isoDk(bas + SAAT)}, 'grup', 1, 5, ${isoDk(bas - DAKIKA)}, 'yayinda', now()) RETURNING id`;
      return o.id as string;
    };
    const bulKurs = `Veli Bul ${x}`;
    const kayitKurs = `Veli Kayıt ${x}`;
    await ders(bulKurs, Date.now() + 8 * SAAT + randomInt(0, 30) * DAKIKA);
    const kayitDersId = await ders(kayitKurs, Date.now() + 3 * SAAT);
    await sql`INSERT INTO ders.randevu (oturum_id, ogrenci_id, durum, iptal_sonu_at) VALUES (${kayitDersId}, ${c.id}, 'onaylandi', now() - interval '1 hour')`;
    await sql`UPDATE ders.ders_oturumu SET baslangic_at = now() - interval '70 minutes', bitis_at = now() - interval '10 minutes', rezervasyon_kapanis_at = now() - interval '75 minutes' WHERE id = ${kayitDersId}`;
    const kod = `AKD-${randomBytes(8).toString("hex").toUpperCase().replace(/[01]/g, "2").slice(0, 8)}`;
    const [s] = await sql`INSERT INTO paket.satis (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, gecerlilik_gun_anlik, ders_turu, brans_id, liste_kurus, olusturan_id)
      VALUES (${c.id}, ${tanim.id}, 5, 90, 'grup', ${brans.id}, 400000, ${og.kullanici_id}) RETURNING id`;
    await sql`INSERT INTO paket.odeme (satis_id, ogrenci_id, yontem, tutar_kurus, eslestirme_kodu, olusturan_id) VALUES (${s.id}, ${c.id}, 'havale', 400000, ${kod}, ${og.kullanici_id})`;
    await sql`UPDATE ders.brans SET aktif = false WHERE id = ${brans.id}`;
    return { veli: t.veli, ogretmen: t.ogretmen, bulKurs, kayitKurs, kayitDersId, kod };
  } finally {
    await sql.end({ timeout: 5 });
  }
}

export interface SatisTohumu { ek: string; brans: string; ogrenci: string; veliEposta: string }

/** Satış ve veli daveti senaryosu: etkin branş ve velisi hiç davet edilmemiş 13 yaş altı öğrenci. Paket, satış ve davet ekrandan yapılır. */
export async function satisTohumu(): Promise<SatisTohumu> {
  const sql = postgres(sahipAdresi(), { max: 1, onnotice: () => {} });
  try {
    const x = ek();
    const brans = `E2E Branş ${x}`;
    const veliEposta = `e2e-davetli-${x}@e2e.test`;
    await sql`INSERT INTO ders.brans (ad) VALUES (${brans})`;
    const [k] = await sql`INSERT INTO kimlik.kullanici (eposta, telefon, ad, soyad, durum) VALUES (${veliEposta}, ${`+905${String(randomInt(0, 1_000_000_000)).padStart(9, "0")}`}, 'Davetli', ${`Veli${x}`}, 'davet_bekliyor') RETURNING id`;
    await sql`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES (${k.id}, 'veli')`;
    const [v] = await sql`INSERT INTO kisi.veli (kullanici_id) VALUES (${k.id}) RETURNING id`;
    const [o] = await sql`INSERT INTO kisi.ogrenci_profili (ad, soyad, dogum_tarihi, hesap_durumu) VALUES ('Deren', ${`Satış${x}`}, DATE '2017-05-01', 'girissiz') RETURNING id`;
    await sql`INSERT INTO kisi.veli_ogrenci (veli_id, ogrenci_id, birincil) VALUES (${v.id}, ${o.id}, true)`;
    return { ek: x, brans, ogrenci: `Deren Satış${x}`, veliEposta };
  } finally {
    await sql.end({ timeout: 5 });
  }
}

export interface AranacakTohumu { ogrenci: string; veliEposta: string; telefon: string }

/** Kararlar/20 senaryosu: giriş yapabilen veli ve paketi yarın biten (2 hak) çocuğu. Aramayı ve paket isteğini ekran yapar. */
export async function aranacakTohumu(): Promise<AranacakTohumu> {
  const sql = postgres(sahipAdresi(), { max: 1, onnotice: () => {} });
  try {
    const x = ek();
    const [ornek] = await sql`SELECT parola_hash FROM kimlik.kullanici WHERE eposta = 'ogretmen@gelistirme.test'`;
    if (!ornek) throw new Error("Gelistirme kullanicilari yok (kurulum calismadi).");
    const veliEposta = `e2e-aranacak-${x}@e2e.test`;
    const telefon = `+905${String(randomInt(0, 1_000_000_000)).padStart(9, "0")}`;
    const [k] = await sql`INSERT INTO kimlik.kullanici (eposta, telefon, parola_hash, ad, soyad, durum) VALUES (${veliEposta}, ${telefon}, ${ornek.parola_hash}, 'Nil', ${`Veli${x}`}, 'aktif') RETURNING id`;
    await sql`INSERT INTO kimlik.kullanici_rol (kullanici_id, rol_kod) VALUES (${k.id}, 'veli')`;
    const [v] = await sql`INSERT INTO kisi.veli (kullanici_id) VALUES (${k.id}) RETURNING id`;
    const [o] = await sql`INSERT INTO kisi.ogrenci_profili (ad, soyad, dogum_tarihi, hesap_durumu) VALUES ('Arda', ${`Aranan${x}`}, DATE '2017-05-01', 'girissiz') RETURNING id`;
    await sql`INSERT INTO kisi.veli_ogrenci (veli_id, ogrenci_id, birincil) VALUES (${v.id}, ${o.id}, true)`;
    const [tanim] = await sql`INSERT INTO paket.paket_tanimi (kod, ad, tur, ders_sayisi, gecerlilik_gun, fiyat_kurus) VALUES (${`E2E-A-${x}`}, ${`Aranan paketi ${x}`}, 'grup', 2, 30, 100000) RETURNING id`;
    const [paket] = await sql`INSERT INTO paket.ogrenci_paketi (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, net_tutar_kurus, baslangic_at, bitis_at, ders_turu)
      VALUES (${o.id}, ${tanim.id}, 2, 100000, now() - interval '29 days', now() + interval '1 day', 'grup') RETURNING id`;
    await sql`INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, neden) VALUES (${paket.id}, 'acilis', 2, 'e2e acilis')`;
    return { ogrenci: `Arda Aranan${x}`, veliEposta, telefon };
  } finally {
    await sql.end({ timeout: 5 });
  }
}
