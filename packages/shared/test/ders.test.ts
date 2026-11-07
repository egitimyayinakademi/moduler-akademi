import { describe, expect, it } from "vitest";
import {
  bransEkleIstegiSemasi, bransGuncelleIstegiSemasi, dersBaglantisiSemasi, EK_IZIN_ROLLERI, HATA_KODLARI, hataGovdesiSemasi, HATA_PARAMETRE_SEMALARI, HTTP_DURUMU, kursEkleIstegiSemasi,
  kursGuncelleIstegiSemasi, ogretmenBranslarIstegiSemasi, ogretmenEkleIstegiCoz, ogretmenGuncelleIstegiSemasi, personelRolIzinleri, PERSONEL_ROLLERI, turIzinleri,
  UygulamaHatasi, yasSinifi,
} from "../src";

const UUID = "11111111-1111-4111-8111-111111111111";
const UUID2 = "22222222-2222-4222-8222-222222222222";

describe("hata kataloğu L-22", () => {
  it.each([
    ["IPTAL_SURESI_GECTI", 409], ["HAK_YOK", 409], ["KONTENJAN_DOLU", 409], ["OGRENCI_CAKISMA", 409], ["OGRETMEN_CAKISMA", 409],
    ["KATILIM_EKSIK", 409], ["PLAN_ONIZLEME_ESKI", 409], ["SUNUCU_MESGUL", 503],
  ] as const)("%s -> %i", (kod, durum) => {
    expect(HATA_KODLARI).toContain(kod);
    expect(HTTP_DURUMU[kod]).toBe(durum);
    expect(new UygulamaHatasi(kod).httpDurumu).toBe(durum);
  });
  it("aynı işe ikinci ad kalmaz (Ç10): SURE_DISI_IPTAL ve BAKIYE_YETERSIZ katalogda yok", () => {
    expect(HATA_KODLARI).not.toContain("SURE_DISI_IPTAL");
    expect(HATA_KODLARI).not.toContain("BAKIYE_YETERSIZ");
  });
  it("parametre sözleşmesi: IPTAL_SURESI_GECTI {saat} ister; çakışma başkasının kimliğini taşımaz", () => {
    expect(HATA_PARAMETRE_SEMALARI.IPTAL_SURESI_GECTI.safeParse({ saat: 6 }).success).toBe(true);
    expect(HATA_PARAMETRE_SEMALARI.IPTAL_SURESI_GECTI.safeParse({}).success).toBe(false);
    expect(HATA_PARAMETRE_SEMALARI.OGRENCI_CAKISMA.safeParse({ dersAd: "Fizik", baslangicAt: "2026-11-07T10:00:00.000Z", bitisAt: "2026-11-07T11:00:00.000Z" }).success).toBe(true);
    expect(HATA_PARAMETRE_SEMALARI.OGRENCI_CAKISMA.safeParse({ ogrenciId: UUID }).success).toBe(false);
    expect(HATA_PARAMETRE_SEMALARI.SUNUCU_MESGUL.safeParse({ retryAfter: 1 }).success).toBe(true);
  });
  it("gövde şeması yeni kodları kabul eder", () => {
    expect(hataGovdesiSemasi.safeParse({ kod: "SUNUCU_MESGUL", parametreler: { retryAfter: 1 } }).success).toBe(true);
  });
});

describe("yaş sınıfı adları kisi.yas_sinifi() ile aynı", () => {
  it.each([
    ["2013-06-15", "2026-06-14", "yas_13_alti"],
    ["2013-06-15", "2026-06-15", "yas_13_17"],
    ["2008-06-15", "2026-06-14", "yas_13_17"],
    ["2008-06-15", "2026-06-15", "yas_18_ustu"],
  ])("%s, %s -> %s", (d, r, s) => expect(yasSinifi(d, r)).toBe(s));
});

describe("izinler, karar 04/26 ve 01/6", () => {
  const BEKLENEN: Record<string, string[]> = {
    "kurs.duzenle": ["super_yonetici", "yonetici", "planlama"],
    "ogretmen.duzenle": ["super_yonetici", "yonetici", "planlama"],
    "yoklama.duzenle": ["super_yonetici", "yonetici", "planlama"],
    "randevu.istisna": ["super_yonetici", "yonetici"],
  };
  for (const [izin, roller] of Object.entries(BEKLENEN)) {
    it(izin, () => {
      expect(PERSONEL_ROLLERI.filter((r) => personelRolIzinleri(r).includes(izin)).sort()).toEqual([...roller].sort());
      expect(EK_IZIN_ROLLERI[izin]).toBeDefined();
    });
  }
  it("öğretmen kendi izinleri; öğrenci almaz", () => {
    expect(turIzinleri("ogretmen")).toEqual(expect.arrayContaining(["oturum.kendi.yapamadi", "ogretmen.kendi.baglanti"]));
    expect(turIzinleri("ogrenci")).not.toContain("oturum.kendi.yapamadi");
  });
});

describe("branş ve kurs sözleşmesi", () => {
  const kurs = { bransId: UUID, ad: "Üslü Sayılar", varsayilanTur: "grup", varsayilanSureDk: 60, varsayilanMin: 2, varsayilanMax: 8 };
  it("branş adı kırpılır, bilinmeyen alan 400, kontrol karakteri reddedilir", () => {
    expect(bransEkleIstegiSemasi.parse({ ad: "  Matematik " }).ad).toBe("Matematik");
    expect(bransEkleIstegiSemasi.safeParse({ ad: "Matematik", aktif: false }).success).toBe(false);
    expect(bransEkleIstegiSemasi.safeParse({ ad: "x\u0000y" }).success).toBe(false);
    expect(bransEkleIstegiSemasi.safeParse({ ad: " " }).success).toBe(false);
    expect(bransGuncelleIstegiSemasi.safeParse({ ad: "Fizik" }).success).toBe(false);
  });
  it("kurs: geçerli grup ve bireysel", () => {
    expect(kursEkleIstegiSemasi.safeParse(kurs).success).toBe(true);
    expect(kursEkleIstegiSemasi.safeParse({ ...kurs, varsayilanTur: "bireysel", varsayilanMin: 1, varsayilanMax: 1 }).success).toBe(true);
  });
  it.each([
    [{ varsayilanMin: 9 }, "min>max"], [{ varsayilanSureDk: 44 }, "44 dk"], [{ varsayilanMin: 0 }, "min 0"], [{ varsayilanTur: "x" }, "tür"],
    [{ varsayilanTur: "bireysel" }, "bireysel 2-8"], [{ bransId: "bir-sey" }, "kimlik"], [{ varsayilanMax: 40000 }, "smallint aşımı"], [{ fazla: 1 }, "bilinmeyen"],
  ])("kurs reddedilir %j (%s)", (ek: Record<string, unknown>, _neden: string) => expect(kursEkleIstegiSemasi.safeParse({ ...kurs, ...ek }).success).toBe(false));
  it("kurs güncelleme branş taşımaz, sürüm ister", () => {
    const { bransId: _b, ...g } = kurs;
    expect(kursGuncelleIstegiSemasi.safeParse({ ...g, surum: 1 }).success).toBe(true);
    expect(kursGuncelleIstegiSemasi.safeParse(g).success).toBe(false);
    expect(kursGuncelleIstegiSemasi.safeParse({ ...kurs, surum: 1 }).success).toBe(false);
  });
});

describe("ders bağlantısı: karar 04/24", () => {
  it.each(["https://zoom.us/j/123", "https://us02web.zoom.us/j/123?pwd=abc", "https://meet.google.com/abc-defg-hij"])("kabul: %s", (u) => {
    expect(dersBaglantisiSemasi.safeParse(u).success).toBe(true);
  });
  it.each([
    "http://zoom.us/j/1", "javascript:alert(1)", "https://zoom.us.kotu.example/j/1", "https://kotuzoom.us/j/1", "https://kullanici:parola@zoom.us/j/1",
    "https://zoom.us@kotu.example/j/1", "https://kotu.example\\@zoom.us/", "https://meet.google.com.kotu.example/x", "https://zoom.us:8443/j/1", "ftp://zoom.us",
    `https://zoom.us/${"a".repeat(500)}`, "", "https://zoom.us/j/1\nx",
  ])("red: %j", (u) => expect(dersBaglantisiSemasi.safeParse(u).success).toBe(false));
});

describe("öğretmen sözleşmesi", () => {
  const yeni = { adSoyad: "Ayşe Nur Kaya", eposta: "ayse@ornek.test", telefon: "0555 123 45 67", branslar: [UUID, UUID, UUID2], gerekce: "Yeni öğretmen" };
  it("yeni: telefon E.164, branşlar tekilleşir", () => {
    const g = ogretmenEkleIstegiCoz(yeni);
    expect(g.tur).toBe("yeni");
    if (g.tur !== "yeni") throw new Error("tur");
    expect(g.telefon).toBe("+905551234567");
    expect(g.branslar).toEqual([UUID, UUID2]);
    expect(g.sabitLink).toBeNull();
  });
  it("mevcut: yalnız kimlik, branş, oda, gerekçe", () => {
    const g = ogretmenEkleIstegiCoz({ kullaniciId: UUID.toUpperCase(), branslar: [UUID2], sabitLink: "https://zoom.us/j/1", gerekce: "Rol ekleme" });
    expect(g).toMatchObject({ tur: "mevcut", kullaniciId: UUID, sabitLink: "https://zoom.us/j/1" });
    expect(() => ogretmenEkleIstegiCoz({ kullaniciId: UUID, eposta: "a@b.test", branslar: [UUID2], gerekce: "Rol ekleme" })).toThrow();
  });
  it.each([
    [{ branslar: [] }, "branş zorunlu"], [{ telefon: "02125551234" }, "sabit hat"], [{ telefon: undefined }, "telefon zorunlu"], [{ eposta: "x" }, "e-posta"],
    [{ gerekce: undefined }, "gerekçe"], [{ adSoyad: "Tek" }, "ad"], [{ sabitLink: "http://zoom.us/j/1" }, "http"], [{ roller: ["yonetici"] }, "rol kaçağı"], [{ durum: "aktif" }, "durum kaçağı"],
  ])("yeni reddedilir %j (%s)", (ek: Record<string, unknown>, _neden: string) => expect(() => ogretmenEkleIstegiCoz({ ...yeni, ...ek })).toThrow());
  it("güncelleme: en az bir alan; bağlantı null ile silinir", () => {
    expect(ogretmenGuncelleIstegiSemasi.safeParse({ surum: 1, gerekce: "Düzeltme", sabitLink: null }).success).toBe(true);
    expect(ogretmenGuncelleIstegiSemasi.safeParse({ surum: 1, gerekce: "Düzeltme" }).success).toBe(false);
    expect(ogretmenGuncelleIstegiSemasi.safeParse({ surum: 1, gerekce: "Düzeltme", telefon: null }).success).toBe(false);
    expect(ogretmenGuncelleIstegiSemasi.safeParse({ surum: 1, gerekce: "Düzeltme", durum: "aktif" }).success).toBe(false);
  });
  it("branş listesi boş olamaz, sürüm ister", () => {
    expect(ogretmenBranslarIstegiSemasi.safeParse({ branslar: [UUID], surum: 3 }).success).toBe(true);
    expect(ogretmenBranslarIstegiSemasi.safeParse({ branslar: [], surum: 3 }).success).toBe(false);
    expect(ogretmenBranslarIstegiSemasi.safeParse({ branslar: [UUID] }).success).toBe(false);
  });
});
