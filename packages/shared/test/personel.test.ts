import { describe, expect, it } from "vitest";
import {
  adSoyadAyir, davetKabulIstegiSemasi, EK_IZIN_ROLLERI, epostaMaskele, HTTP_DURUMU, izinVarMi, PAROLA_KURALLARI, parolaPolitikaIhlali,
  PERSONEL_ROLLERI, personelEkleIstegiSemasi, personelRolIzinleri, personelRolleriIstegiKontrol, personelRollerIstegiSemasi,
  telefonMaskele, telefonNormalize, UygulamaHatasi, veliKaydiniFiltrele, type Kimlik, type PersonelRolu, type VeliKaydi,
} from "../src";

describe("izin tablosu: kullanıcı kararları 04/10, 04/11, 04/16", () => {
  const BEKLENEN: Record<string, PersonelRolu[]> = {
    "denetim.oku": ["super_yonetici", "yonetici"],
    "veli.baglanti": ["super_yonetici", "yonetici", "destek"],
    "ogretmen.goruntule": ["super_yonetici", "yonetici", "planlama", "destek"],
    "veli.goruntule": ["super_yonetici", "yonetici", "destek", "finans"],
    "rapor.ders.goruntule": ["super_yonetici", "yonetici", "planlama"],
    "rapor.finans.goruntule": ["super_yonetici", "yonetici", "finans"],
    // Karar 04/21, 04/26, 01/6.
    "kurs.duzenle": ["super_yonetici", "yonetici", "planlama"],
    "ogretmen.duzenle": ["super_yonetici", "yonetici", "planlama"],
    "yoklama.duzenle": ["super_yonetici", "yonetici", "planlama"],
    "randevu.istisna": ["super_yonetici", "yonetici"],
    "odeme.dekont.yukle": ["super_yonetici", "yonetici", "finans"],
    "hesap.parola_baglantisi": ["super_yonetici", "yonetici"],
    // Karar 04/12, PLAN 3: yalnız Süper yönetici.
    "personel.goruntule": ["super_yonetici"],
    "personel.duzenle": ["super_yonetici"],
  };
  for (const [izin, roller] of Object.entries(BEKLENEN)) {
    it(izin, () => {
      const veren = PERSONEL_ROLLERI.filter((r) => personelRolIzinleri(r).includes(izin));
      expect([...veren].sort()).toEqual([...roller].sort());
    });
  }
  it("ek izin listesi ile tablo aynı anahtarlar", () => {
    expect(Object.keys(EK_IZIN_ROLLERI).sort()).toEqual(Object.keys(BEKLENEN).filter((k) => !k.startsWith("personel.")).sort());
  });
  it("DAVET_GECERSIZ 401", () => expect(HTTP_DURUMU.DAVET_GECERSIZ).toBe(401));
});

describe("telefonNormalize", () => {
  it.each([
    ["05551234567", "+905551234567"],
    ["0555 123 45 67", "+905551234567"],
    ["(0555) 123-45-67", "+905551234567"],
    ["5551234567", "+905551234567"],
    ["905551234567", "+905551234567"],
    ["+90 555 123 45 67", "+905551234567"],
    ["00905551234567", "+905551234567"],
    ["  +905551234567 ", "+905551234567"],
    ["+4915112345678", "+4915112345678"],
    ["004915112345678", "+4915112345678"],
  ])("%s -> %s", (ham, e164) => expect(telefonNormalize(ham)).toBe(e164));

  it.each([
    [null], [undefined], [""], ["   "], ["abc"], ["0555123456a"], ["+90555123456"], ["+9055512345678"],
    ["02125551234"], ["+902125551234"], ["2125551234"], ["12345"], ["4915112345678"], ["+0123456789"], ["+1234567890123456"],
    ["٠٥٥٥١٢٣٤٥٦٧"], ["05551234567\n"+"x"], ["=05551234567"],
  ])("reddedilir: %j", (ham) => expect(telefonNormalize(ham)).toBeNull());
});

describe("parola politikası", () => {
  const E = "ayse.yilmaz@ornek.test";
  it("en az 10 karakter; karakter sayılır, bayt değil", () => {
    expect(parolaPolitikaIhlali("123456789", E)).toBe(PAROLA_KURALLARI.kisa);
    expect(parolaPolitikaIhlali("4829103756", E)).toBeNull();
    expect(parolaPolitikaIhlali("😀😀😀😀😀", E)).toBe(PAROLA_KURALLARI.kisa);
  });
  it("e-postayı ve yerel bölümü içeremez; büyük harf ve Türkçe I/İ atlatamaz", () => {
    expect(parolaPolitikaIhlali(`x${E}y`, E)).toBe(PAROLA_KURALLARI.eposta);
    expect(parolaPolitikaIhlali("AYSE.YILMAZ@ORNEK.TEST!", E)).toBe(PAROLA_KURALLARI.eposta);
    expect(parolaPolitikaIhlali("ayse.yilmaz2026", E)).toBe(PAROLA_KURALLARI.eposta);
    expect(parolaPolitikaIhlali("AYSE.YİLMAZ2026", E)).toBe(PAROLA_KURALLARI.eposta);
    expect(parolaPolitikaIhlali("AYSE.YILMAZ2026", E)).toBe(PAROLA_KURALLARI.eposta);
  });
  it("zayıf parola (B-48): tek karakter, az çeşit, yaygın liste ve sondaki rakam/simgeyle genişletilmiş yaygın sözcük", () => {
    for (const p of ["1234567890", "aaaaaaaaaa", "qwertyuiop", "          ", "abababababab", "Password123!", "Fenerbahce1907", "GALATASARAY2026", "ŞİFREM1234"]) {
      expect(parolaPolitikaIhlali(p, null), p).toBe(PAROLA_KURALLARI.zayif);
    }
    for (const p of ["Test-parola-1", " aB3$xY9! ", "mavi-kedi-seker-bulut", "4829103756"]) expect(parolaPolitikaIhlali(p, null), p).toBeNull();
    // e-posta kuralı zayıflıktan önce gelir
    expect(parolaPolitikaIhlali("ayse.yilmaz@ornek.test", "ayse.yilmaz@ornek.test")).toBe(PAROLA_KURALLARI.eposta);
  });
  it("kısa yerel bölüm olağan parolayı reddetmez; e-posta yoksa yalnız uzunluk", () => {
    expect(parolaPolitikaIhlali("abcdeabcdeab", "ab@ornek.test")).toBeNull();
    expect(parolaPolitikaIhlali("abcdeabcdeab", null)).toBeNull();
  });
});

describe("istek şemaları", () => {
  const gecerli = { adSoyad: " Ayşe  Nur Yılmaz ", eposta: "a@ornek.test", telefon: "0555 123 45 67", roller: ["destek", "destek"], gerekce: "Yeni personel" };
  it("kırpar, telefonu E.164 yapar, rolleri tekilleştirir", () => {
    const s = personelEkleIstegiSemasi.parse(gecerli);
    expect(s.adSoyad).toBe("Ayşe Nur Yılmaz");
    expect(adSoyadAyir(s.adSoyad)).toEqual({ ad: "Ayşe Nur", soyad: "Yılmaz" });
    expect(s.telefon).toBe("+905551234567");
    expect(s.roller).toEqual(["destek"]);
  });
  it.each([
    ["telefon yok", { telefon: undefined }], ["telefon sabit hat", { telefon: "02125551234" }], ["tek sözcük ad", { adSoyad: "Ayşe" }],
    ["görünmez karakter", { adSoyad: "Ayşe​ Yılmaz" }], ["boş rol", { roller: [] }], ["gerekçe yok", { gerekce: undefined }],
    ["kısa gerekçe", { gerekce: "  a " }], ["biçimsiz e-posta", { eposta: "a@b" }], ["fazla alan", { durum: "aktif" }],
  ])("%s reddedilir", (_ad, degisen) => {
    expect(personelEkleIstegiSemasi.safeParse({ ...gecerli, ...degisen }).success).toBe(false);
  });
  it("sürüm tam sayı; fazla alan yok", () => {
    expect(personelRollerIstegiSemasi.safeParse({ roller: ["destek"], surum: 1, gerekce: "abc" }).success).toBe(true);
    expect(personelRollerIstegiSemasi.safeParse({ roller: ["destek"], surum: "1", gerekce: "abc" }).success).toBe(false);
    expect(davetKabulIstegiSemasi.safeParse({ belirtec: "x".repeat(129), parola: "y" }).success).toBe(false);
  });
  it.each([["ogretmen"], ["ogrenci"], ["veli"], ["test_rol"], ["SUPER_YONETICI"]])("%s personel rolü değil", (rol) => {
    let hata: unknown;
    try { personelRolleriIstegiKontrol(["destek", rol]); } catch (e) { hata = e; }
    expect(hata).toBeInstanceOf(UygulamaHatasi);
    expect((hata as UygulamaHatasi).govde()).toEqual({ kod: "DOGRULAMA_HATASI", parametreler: { alanlar: ["roller"], kural: "PERSONEL_ROLU_DEGIL" } });
  });
});

describe("veli kaydı alan filtresi", () => {
  const kayit = {
    id: "v1", adSoyad: "Veli Kişi", telefon: "+905551234567", eposta: "veli@kurum.test", notMetni: "gizli not",
    cocuklar: [{ id: "c1", adSoyad: "Çocuk Kişi", yasSinifi: "yas_13_17", dogumTarihi: "2012-06-15", adres: "gizli adres" }],
  } as unknown as VeliKaydi;
  const rol = (r: PersonelRolu): Kimlik => ({ kullaniciId: "k", turler: ["yonetici"], personelRolleri: [r] });

  it.each([["super_yonetici", true], ["yonetici", true], ["destek", true], ["finans", false]] as const)("%s: listede iletişim maskeli, doğum tarihi yok; numara açma=%s", (r, acilir) => {
    const g = veliKaydiniFiltrele(rol(r), kayit)!;
    expect(g.telefon).toBe("+90********67");
    expect(g.eposta).toBe("v***@***");
    expect(g.numaraAcilabilir).toBe(acilir);
    expect(g.cocuklar[0]).toEqual({ id: "c1", adSoyad: "Çocuk Kişi", yasSinifi: "yas_13_17" });
    const metin = JSON.stringify(g);
    for (const sizinti of ["5551234567", "kurum.test", "2012-06-15", "dogumTarihi"]) expect(metin).not.toContain(sizinti);
  });
  it("numaraAcilabilir: etkin bağlı 18 yaş altı çocuk yoksa (çocuksuz ya da hepsi 18 ve üstü) yetkili rolde bile false", () => {
    const yetkili = rol("destek");
    const cocuk = (yasSinifi: string) => ({ id: "c", adSoyad: "C", yasSinifi }) as VeliKaydi["cocuklar"][number];
    expect(veliKaydiniFiltrele(yetkili, { ...kayit, cocuklar: [cocuk("yas_18_ustu")] })!.numaraAcilabilir).toBe(false);
    expect(veliKaydiniFiltrele(yetkili, { ...kayit, cocuklar: [] })!.numaraAcilabilir).toBe(false);
    expect(veliKaydiniFiltrele(yetkili, { ...kayit, cocuklar: [cocuk("yas_18_ustu"), cocuk("yas_13_alti")] })!.numaraAcilabilir).toBe(true);
  });
  it("planlama, öğretmen, öğrenci, veli ve kimliksiz: kayıt dönmez", () => {
    expect(veliKaydiniFiltrele(rol("planlama"), kayit)).toBeNull();
    for (const tur of ["ogretmen", "ogrenci", "veli"] as const) expect(veliKaydiniFiltrele({ kullaniciId: "k", turler: [tur] }, kayit)).toBeNull();
    expect(veliKaydiniFiltrele(null, kayit)).toBeNull();
  });
  it("karar veritabanı izinleriyle verilir, rol adıyla değil", () => {
    const yalniz = (izinler: string[]): Kimlik => ({ kullaniciId: "k", turler: ["yonetici"], personelRolleri: ["super_yonetici"], izinler });
    expect(veliKaydiniFiltrele(yalniz([]), kayit)).toBeNull();
    expect(veliKaydiniFiltrele(yalniz(["veli.goruntule"]), kayit)!.numaraAcilabilir).toBe(false);
    expect(izinVarMi(yalniz(["veli.goruntule"]), "veli.baglanti")).toBe(false);
  });
  it("beklenmeyen alan çıktıya geçmez; boş iletişim boş kalır", () => {
    const metin = JSON.stringify(veliKaydiniFiltrele(rol("super_yonetici"), kayit));
    expect(metin).not.toContain("gizli");
    expect(metin).not.toContain("adres");
    const g = veliKaydiniFiltrele(rol("finans"), { ...kayit, telefon: null, eposta: null })!;
    expect([g.telefon, g.eposta]).toEqual([null, null]);
  });
  it("maskeler kısa girdide de içerik sızdırmaz", () => {
    expect(telefonMaskele("+90")).toBe("***");
    expect(epostaMaskele("")).toBe("***@***");
  });
});
