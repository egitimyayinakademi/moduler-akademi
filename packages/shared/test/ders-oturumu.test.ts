import { describe, expect, it } from "vitest";
import {
  gunEkle, haftaBasi, HATA_KODLARI, HATA_PARAMETRE_SEMALARI, HTTP_DURUMU, oturumGuncelleIstegiSemasi, oturumOlusturIstegiSemasi, oturumSuzgecSemasi,
  seriOlusturIstegiSemasi, seriOnizlemeIstegiSemasi,
} from "../src";

const UUID = "11111111-1111-4111-8111-111111111111";
const UUID2 = "22222222-2222-4222-8222-222222222222";
const temel = { kursId: UUID, ogretmenId: UUID2, baslangicAt: "2030-05-06T10:00:00+03:00" };

describe("OGRETMEN_YETKIN_DEGIL (0013 oturum_yetkinlik)", () => {
  it("katalogda, 409, parametresiz", () => {
    expect(HATA_KODLARI).toContain("OGRETMEN_YETKIN_DEGIL");
    expect(HTTP_DURUMU.OGRETMEN_YETKIN_DEGIL).toBe(409);
    expect(HATA_PARAMETRE_SEMALARI.OGRETMEN_YETKIN_DEGIL.safeParse({}).success).toBe(true);
    expect(HATA_PARAMETRE_SEMALARI.OGRETMEN_YETKIN_DEGIL.safeParse({ ogretmenId: UUID }).success).toBe(false);
  });
});

describe("oturum oluşturma şeması", () => {
  it("anı UTC'ye indirir; varsayılanlar: taslak, sabit oda", () => {
    const g = oturumOlusturIstegiSemasi.parse(temel);
    expect(g).toMatchObject({ baslangicAt: "2030-05-06T07:00:00.000Z", durum: "taslak", linkModu: "ogretmen_sabit" });
  });
  it("ofsetsiz an, bilinmeyen alan, kötü kimlik, 50 dakika, kontenjan 0 reddedilir", () => {
    for (const ek of [{ baslangicAt: "2030-05-06T10:00:00" }, { baslangicAt: "2030-05-06" }, { x: 1 }, { kursId: "abc" }, { sureDk: 50 }, { min: 0 }, { max: 201 }, { durum: "iptal" }]) {
      expect(oturumOlusturIstegiSemasi.safeParse({ ...temel, ...ek }).success, JSON.stringify(ek)).toBe(false);
    }
  });
  it("özel bağlantı: yalnız derse_ozel ile ve Zoom/Meet https", () => {
    const ok = { ...temel, linkModu: "derse_ozel", ozelLink: "https://meet.google.com/abc-defg-hij" };
    expect(oturumOlusturIstegiSemasi.safeParse(ok).success).toBe(true);
    expect(oturumOlusturIstegiSemasi.safeParse({ ...ok, ozelLink: "https://evil.example/a" }).success).toBe(false);
    expect(oturumOlusturIstegiSemasi.safeParse({ ...ok, ozelLink: "http://zoom.us/j/1" }).success).toBe(false);
    expect(oturumOlusturIstegiSemasi.safeParse({ ...temel, linkModu: "derse_ozel" }).success).toBe(false);
    expect(oturumOlusturIstegiSemasi.safeParse({ ...temel, ozelLink: ok.ozelLink }).success).toBe(false);
  });
});

describe("oturum güncelleme şeması", () => {
  it("sürüm zorunlu; en az bir alan; mod olmadan değer yok", () => {
    expect(oturumGuncelleIstegiSemasi.safeParse({ surum: 1 }).success).toBe(false);
    expect(oturumGuncelleIstegiSemasi.safeParse({ surum: 1, gerekce: "Sebep var" }).success).toBe(false);
    expect(oturumGuncelleIstegiSemasi.safeParse({ surum: 1, max: 5 }).success).toBe(true);
    expect(oturumGuncelleIstegiSemasi.safeParse({ max: 5 }).success).toBe(false);
    expect(oturumGuncelleIstegiSemasi.safeParse({ surum: 1, ozelLink: "https://zoom.us/j/1" }).success).toBe(false);
    expect(oturumGuncelleIstegiSemasi.safeParse({ surum: 1, linkModu: "derse_ozel" }).success).toBe(false);
    expect(oturumGuncelleIstegiSemasi.safeParse({ surum: 1, linkModu: "ogretmen_sabit", ozelLink: "https://zoom.us/j/1" }).success).toBe(false);
    expect(oturumGuncelleIstegiSemasi.safeParse({ surum: 1, linkModu: "ogretmen_sabit" }).success).toBe(true);
  });
});

describe("seri şeması", () => {
  const seri = { kursId: UUID, ogretmenId: UUID2, ilkGun: "2030-05-06", yerelSaat: "10:00", haftaSayisi: 4 };
  it("2-16 hafta; yerel saat HH:MM; yerel gün ISO", () => {
    expect(seriOnizlemeIstegiSemasi.safeParse(seri).success).toBe(true);
    for (const ek of [{ haftaSayisi: 1 }, { haftaSayisi: 17 }, { haftaSayisi: 2.5 }, { yerelSaat: "24:00" }, { yerelSaat: "9:00" }, { ilkGun: "2030-02-30" }, { ilkGun: "06.05.2030" }]) {
      expect(seriOnizlemeIstegiSemasi.safeParse({ ...seri, ...ek }).success, JSON.stringify(ek)).toBe(false);
    }
    expect(seriOlusturIstegiSemasi.parse(seri)).toMatchObject({ kapanisOnceDk: 0, durum: "taslak" });
    expect(seriOlusturIstegiSemasi.safeParse({ ...seri, siralar: [1, 3] }).success).toBe(true);
    expect(seriOlusturIstegiSemasi.safeParse({ ...seri, siralar: [0] }).success).toBe(false);
  });
});

describe("takvim sorgusu ve yerel gün aritmetiği", () => {
  it("süzgeç bilinmeyen parametreyi, kötü durumu reddeder; boş değer yok sayılır", () => {
    expect(oturumSuzgecSemasi.safeParse({ gun: "2030-05-06", durum: "yayinda" }).success).toBe(true);
    expect(oturumSuzgecSemasi.safeParse({ gun: "" }).success).toBe(true);
    expect(oturumSuzgecSemasi.safeParse({ gun: "2030-05-06", x: "1" }).success).toBe(false);
    expect(oturumSuzgecSemasi.safeParse({ durum: "silindi" }).success).toBe(false);
    expect(oturumSuzgecSemasi.parse({ baslangic: "2030-05-06T00:00:00+03:00" }).baslangic).toBe("2030-05-05T21:00:00.000Z");
  });
  it("haftaBasi pazartesi verir; yıl ve ay sınırı", () => {
    expect(haftaBasi("2030-05-06")).toBe("2030-05-06"); // pazartesi
    expect(haftaBasi("2030-05-12")).toBe("2030-05-06"); // pazar
    expect(haftaBasi("2030-05-08")).toBe("2030-05-06");
    expect(haftaBasi("2027-01-01")).toBe("2026-12-28");
    expect(haftaBasi("2028-03-01")).toBe("2028-02-28");
  });
  it("gunEkle ay ve artık yıl sınırında", () => {
    expect(gunEkle("2028-02-28", 1)).toBe("2028-02-29");
    expect(gunEkle("2027-12-31", 1)).toBe("2028-01-01");
    expect(gunEkle("2030-03-01", -1)).toBe("2030-02-28");
  });
});
