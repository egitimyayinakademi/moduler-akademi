import { describe, expect, it } from "vitest";
import {
  bakiyeHesapla,
  birincilHesapTuru,
  bugunTR,
  girisIstegiSemasi,
  turIzinleri,
  HAK_ISARET_KURALI,
  HAK_SATIR_TURLERI,
  hakEtkisi,
  iadeHesapla,
  ikinciOnayGerekli,
  IKI_KISI_ONAY_IZINLERI,
  izinVarMi,
  kimlikNormalle,
  personelRolIzinleri,
  satirGecerliMi,
  tlBicimle,
  tldenKurusa,
  UygulamaHatasi,
  yasHesapla,
  yasSinifi,
  type HakSatiri,
  EPOSTA_BICIMI,
} from "../src/index";

describe("yasSinifi sınır günleri", () => {
  it("13. doğum günü öncesi 13 altı, günü 13-17", () => {
    expect(yasSinifi("2012-06-15", "2025-06-14")).toBe("yas_13_alti");
    expect(yasSinifi("2012-06-15", "2025-06-15")).toBe("yas_13_17");
  });
  it("18. doğum günü öncesi 13-17, günü 18+", () => {
    expect(yasSinifi("2008-06-15", "2026-06-14")).toBe("yas_13_17");
    expect(yasSinifi("2008-06-15", "2026-06-15")).toBe("yas_18_ustu");
  });
  it("yıl sonu / yıl başı sınırı", () => {
    expect(yasSinifi("2008-12-31", "2026-12-30")).toBe("yas_13_17");
    expect(yasSinifi("2008-12-31", "2026-12-31")).toBe("yas_18_ustu");
    expect(yasSinifi("2008-01-01", "2026-01-01")).toBe("yas_18_ustu");
  });
  it("29 Şubat doğumlu artık olmayan yılda 1 Mart'ta yaş alır", () => {
    expect(yasSinifi("2008-02-29", "2026-02-28")).toBe("yas_13_17");
    expect(yasSinifi("2008-02-29", "2026-03-01")).toBe("yas_18_ustu");
  });
  it("Date girdisi ve gelecekteki doğum tarihi", () => {
    expect(yasSinifi(new Date(Date.UTC(2000, 0, 1, 12)), new Date(Date.UTC(2026, 0, 1, 12)))).toBe("yas_18_ustu");
    expect(() => yasSinifi("2030-01-01", "2026-01-01")).toThrow();
  });
});

describe("yaş: Europe/Istanbul günü ve tarih doğrulaması", () => {
  it("bugunTR: UTC gün sonu TR'de ertesi gündür (00:00-03:00 hatası)", () => {
    expect(bugunTR(new Date("2026-06-14T21:00:00Z"))).toBe("2026-06-15"); // 00:00:00 TR
    expect(bugunTR(new Date("2026-06-14T20:59:59Z"))).toBe("2026-06-14"); // 23:59:59 TR
    expect(bugunTR(new Date("2026-12-31T21:30:00Z"))).toBe("2027-01-01");
  });
  it("18. yaş günü 00:00 TR'de yeni sınıf (UTC günü hâlâ önceki gün)", () => {
    const gecYarisi = new Date("2026-06-14T21:00:00Z"); // TR 15 Haziran 00:00:00
    const onceki = new Date("2026-06-14T20:59:59Z"); // TR 14 Haziran 23:59:59
    expect(yasSinifi("2008-06-15", gecYarisi)).toBe("yas_18_ustu");
    expect(yasSinifi("2008-06-15", onceki)).toBe("yas_13_17");
    expect(yasSinifi("2013-06-15", gecYarisi)).toBe("yas_13_17");
    expect(yasSinifi("2013-06-15", onceki)).toBe("yas_13_alti");
  });
  it("bugün verilmezse Türkiye bugünü kullanılır", () => {
    expect(yasHesapla("2000-01-01")).toBe(yasHesapla("2000-01-01", bugunTR()));
    expect(yasSinifi("1990-01-01")).toBe("yas_18_ustu");
  });
  it("geçersiz tarihler reddedilir", () => {
    for (const t of [
      "2012-99-99", "2012-02-30", "2011-02-29", "2012-13-01", "2012-00-10", "2012-02-30xyz",
      "2012-06-15T10:00", " 2012-06-15", "2012-6-15", "", "abc",
    ]) {
      expect(() => yasHesapla(t, "2026-01-01"), t).toThrow(RangeError);
      expect(() => yasHesapla("2000-01-01", t), t).toThrow(RangeError);
    }
    expect(() => yasHesapla(new Date(Number.NaN), "2026-01-01")).toThrow(RangeError);
    expect(yasHesapla("2012-02-29", "2026-01-01")).toBe(13); // artık yıl geçerli
  });
  it("gelecek doğum tarihi reddedilir (aynı yıl, ay ve gün dahil)", () => {
    expect(() => yasHesapla("2026-06-16", "2026-06-15")).toThrow("gelecekte");
    expect(() => yasHesapla("2026-07-01", "2026-06-15")).toThrow("gelecekte");
    expect(() => yasHesapla("2027-01-01", "2026-06-15")).toThrow("gelecekte");
    expect(yasHesapla("2026-06-15", "2026-06-15")).toBe(0);
  });
});

describe("para", () => {
  it("TL biçimleyici ve ayrıştırıcı", () => {
    expect(tlBicimle(125050n)).toBe("1.250,50 ₺");
    expect(tlBicimle(5n)).toBe("0,05 ₺");
    expect(tlBicimle(-100n)).toBe("-1,00 ₺");
    expect(tldenKurusa("1250,5")).toBe(125050n);
    expect(tldenKurusa("99.99")).toBe(9999n);
  });
});

describe("hak defteri bakiyesi (işaretli adet, DB sözleşmesi)", () => {
  it("DB satırları olduğu gibi: toplam = sum(adet)", () => {
    const s: HakSatiri[] = [
      { tur: "verildi", adet: 10 },
      { tur: "kullanildi", adet: -1 },
      { tur: "kullanildi", adet: -1 },
      { tur: "kullanildi", adet: -1 },
      { tur: "iade", adet: 1 },
      { tur: "telafi", adet: 2 },
      { tur: "aktarim_cikis", adet: -1 },
      { tur: "aktarim_giris", adet: 1 },
      { tur: "fark", adet: -1 },
      { tur: "fark", adet: 2 },
      { tur: "duzeltme", adet: -2 },
      { tur: "acilis", adet: 4 },
      { tur: "sure_sonu", adet: -1 },
    ];
    expect(bakiyeHesapla(s)).toBe(10 - 3 + 1 + 2 - 1 + 1 - 1 + 2 - 2 + 4 - 1);
    expect(bakiyeHesapla([])).toBe(0);
    expect(hakEtkisi({ tur: "kullanildi", adet: -1 })).toBe(-1);
  });
  it("tür başına işaret kuralı DB CHECK ile aynı (tam tablo)", () => {
    for (const tur of ["verildi", "aktarim_giris", "acilis"] as const) {
      expect(satirGecerliMi({ tur, adet: 1 })).toBe(true);
      expect(satirGecerliMi({ tur, adet: -1 })).toBe(false);
    }
    for (const tur of ["iade", "telafi"] as const) {
      const ok = { randevuId: "r", iptalId: "i" };
      expect(satirGecerliMi({ tur, adet: 1, ...ok })).toBe(true);
      expect(satirGecerliMi({ tur, adet: -1, ...ok })).toBe(false);
      expect(satirGecerliMi({ tur, adet: 1 })).toBe(false); // iptal olayı yok
      expect(satirGecerliMi({ tur, adet: 1, randevuId: "r" })).toBe(false);
      expect(satirGecerliMi({ tur, adet: 1, iptalId: "i" })).toBe(false); // iptalId randevuId ister
    }
    expect(satirGecerliMi({ tur: "duzeltme", adet: 1, iptalId: "i" })).toBe(false);
    expect(satirGecerliMi({ tur: "duzeltme", adet: 1, iptalId: "i", randevuId: "r" })).toBe(true);
    for (const tur of ["kullanildi", "aktarim_cikis", "sure_sonu"] as const) {
      expect(satirGecerliMi({ tur, adet: -1 })).toBe(true);
      expect(satirGecerliMi({ tur, adet: 1 })).toBe(false);
    }
    for (const tur of ["fark", "duzeltme"] as const) {
      expect(satirGecerliMi({ tur, adet: 3 })).toBe(true);
      expect(satirGecerliMi({ tur, adet: -3 })).toBe(true);
    }
    for (const tur of HAK_SATIR_TURLERI) expect(satirGecerliMi({ tur, adet: 0 })).toBe(false);
    expect(Object.keys(HAK_ISARET_KURALI).sort()).toEqual([...HAK_SATIR_TURLERI].sort());
  });
  it("geçersiz adet veya yanlış işaret reddedilir", () => {
    expect(() => bakiyeHesapla([{ tur: "verildi", adet: 0 }])).toThrow();
    expect(() => bakiyeHesapla([{ tur: "kullanildi", adet: -1.5 }])).toThrow();
    expect(() => bakiyeHesapla([{ tur: "duzeltme", adet: 0 }])).toThrow();
    expect(() => bakiyeHesapla([{ tur: "kullanildi", adet: 1 }])).toThrow(RangeError); // eski işaretsiz biçim
    expect(() => bakiyeHesapla([{ tur: "verildi", adet: -1 }])).toThrow(RangeError);
    expect(() => bakiyeHesapla([{ tur: "verildi", adet: Number.NaN }])).toThrow();
    expect(() => bakiyeHesapla([{ tur: "bilinmeyen" as never, adet: 1 }])).toThrow();
  });
});

describe("iadeHesapla (gerçek defter satırlarıyla: kullanildi = -1)", () => {
  const paket = (kullanilan: number): HakSatiri[] => [
    { tur: "verildi", adet: 3 },
    ...Array.from({ length: kullanilan }, (): HakSatiri => ({ tur: "kullanildi", adet: -1 })),
  ];

  it("basit: 1 kullanıldı, 2 kullanılmadı, 3000,00 TL / 3 ders", () => {
    const r = iadeHesapla({ odenenNetKurus: 300000n, paketDersSayisi: 3, satirlar: paket(1) });
    expect(r.iadeDers).toBe(2);
    expect(r.iadeKurus).toBe(200000n);
  });
  it("yuvarlama farkı son iadeye düşer, çoklu iade toplamı ödenene eşit", () => {
    const odenen = 10000n; // 100,00 TL / 3 ders
    const birinci = iadeHesapla({ odenenNetKurus: odenen, paketDersSayisi: 3, satirlar: paket(0), istenenDers: 1 });
    expect(birinci.iadeKurus).toBe(3333n);
    const ikinci = iadeHesapla({
      odenenNetKurus: odenen, paketDersSayisi: 3, satirlar: paket(0),
      oncekiIadeDers: 1, oncekiIadeKurus: birinci.iadeKurus, istenenDers: 1,
    });
    expect(ikinci.iadeKurus).toBe(3333n);
    const ucuncu = iadeHesapla({
      odenenNetKurus: odenen, paketDersSayisi: 3, satirlar: paket(0),
      oncekiIadeDers: 2, oncekiIadeKurus: birinci.iadeKurus + ikinci.iadeKurus, istenenDers: 1,
    });
    expect(ucuncu.iadeKurus).toBe(3334n); // yuvarlama farkı son iadede
    expect(birinci.iadeKurus + ikinci.iadeKurus + ucuncu.iadeKurus).toBe(odenen);
    expect(ucuncu.kalanIadeEdilebilirKurus).toBe(0n);
  });
  it("tek seferde tüm kullanılmayan dersler: tutar tam", () => {
    const r = iadeHesapla({ odenenNetKurus: 10000n, paketDersSayisi: 3, satirlar: paket(0) });
    expect(r.iadeKurus).toBe(10000n);
  });
  it("telafi ve açılış hakları tabana girmez", () => {
    const satirlar: HakSatiri[] = [
      { tur: "verildi", adet: 4 },
      { tur: "kullanildi", adet: -1 },
      { tur: "kullanildi", adet: -1 },
      { tur: "telafi", adet: 1 },
      { tur: "acilis", adet: 2 },
    ];
    // bakiye 5, telafi+açılış 3 düşülür: 2 ücretli kullanılmayan ders
    const r = iadeHesapla({ odenenNetKurus: 40000n, paketDersSayisi: 4, satirlar });
    expect(r.iadeDers).toBe(2);
    expect(r.iadeKurus).toBe(20000n);
  });
  it("negatif fark/düzeltme satırı bakiyeyi ve iadeyi düşürür", () => {
    const satirlar: HakSatiri[] = [
      { tur: "verildi", adet: 4 },
      { tur: "kullanildi", adet: -1 },
      { tur: "duzeltme", adet: -1 },
    ];
    const r = iadeHesapla({ odenenNetKurus: 40000n, paketDersSayisi: 4, satirlar });
    expect(r.iadeDers).toBe(2);
  });
  it("iade edilebilir dersi aşan istek reddedilir", () => {
    expect(() => iadeHesapla({ odenenNetKurus: 100n, paketDersSayisi: 3, satirlar: paket(2), istenenDers: 2 })).toThrow();
  });
});

describe("dört göz", () => {
  it("aynı kişi reddedilir", () => {
    expect(() => ikinciOnayGerekli("u1", "u1")).toThrowError(UygulamaHatasi);
    try {
      ikinciOnayGerekli("u1", "u1");
    } catch (e) {
      expect((e as UygulamaHatasi).kod).toBe("IKINCI_ONAY_GEREKLI");
    }
  });
  it("UUID büyük/küçük harf ve boşluk farkıyla atlatılamaz", () => {
    const id = "3F2504E0-4F89-11D3-9A0C-0305E82C3301";
    for (const b of [id.toLowerCase(), ` ${id} `, `\t${id.toLowerCase()}\n`]) {
      expect(() => ikinciOnayGerekli(id, b), b).toThrowError(UygulamaHatasi);
      expect(() => ikinciOnayGerekli(b, id), b).toThrowError(UygulamaHatasi);
    }
    expect(kimlikNormalle(` ${id} `)).toBe(id.toLowerCase());
  });
  it("boş veya boşluk kimlik reddedilir", () => {
    expect(() => ikinciOnayGerekli("", "u2")).toThrowError(UygulamaHatasi);
    expect(() => ikinciOnayGerekli("u1", "   ")).toThrowError(UygulamaHatasi);
  });
  it("farklı kişi geçer", () => {
    expect(() => ikinciOnayGerekli("u1", "u2")).not.toThrow();
  });
});

describe("iki kişi onayı izinleri", () => {
  const rol = (r: string) => ({ kullaniciId: "x", turler: ["yonetici"], personelRolleri: [r] }) as never;
  it("iade: süper yönetici, yönetici, finans talep eder ve onaylar; diğerleri yapamaz", () => {
    for (const r of ["super_yonetici", "yonetici", "finans"]) {
      expect(izinVarMi(rol(r), IKI_KISI_ONAY_IZINLERI.iadeTalep), r).toBe(true);
      expect(izinVarMi(rol(r), IKI_KISI_ONAY_IZINLERI.iadeOnayla), r).toBe(true);
    }
    for (const r of ["planlama", "destek"]) {
      expect(izinVarMi(rol(r), "iade.talep"), r).toBe(false);
      expect(izinVarMi(rol(r), "iade.onayla"), r).toBe(false);
    }
  });
  it("hak düzeltme: süper yönetici ve yönetici; finans yapamaz", () => {
    for (const r of ["super_yonetici", "yonetici"]) {
      expect(izinVarMi(rol(r), "hak.duzelt"), r).toBe(true);
      expect(izinVarMi(rol(r), "hak.duzelt.onayla"), r).toBe(true);
    }
    for (const r of ["finans", "planlama", "destek"]) {
      expect(izinVarMi(rol(r), "hak.duzelt"), r).toBe(false);
      expect(izinVarMi(rol(r), "hak.duzelt.onayla"), r).toBe(false);
    }
  });
  it("öğrenci, veli, öğretmen onay izni alamaz", () => {
    for (const t of ["ogrenci", "veli", "ogretmen"]) {
      const k = { kullaniciId: "x", turler: [t] } as never;
      for (const i of Object.values(IKI_KISI_ONAY_IZINLERI)) expect(izinVarMi(k, i)).toBe(false);
    }
  });
  it("personelRolIzinleri onay anahtarlarını rolün matrisine göre içerir", () => {
    expect(personelRolIzinleri("finans")).toContain("iade.onayla");
    expect(personelRolIzinleri("finans")).not.toContain("hak.duzelt.onayla");
  });
});

describe("oturum sözleşmesi", () => {
  it("birincil hesap türü önceliği; rolsüz null", () => {
    expect(birincilHesapTuru(["veli", "ogretmen"])).toBe("ogretmen");
    expect(birincilHesapTuru(["ogrenci", "yonetici"])).toBe("yonetici");
    expect(birincilHesapTuru(["ogrenci"])).toBe("ogrenci");
    expect(birincilHesapTuru([])).toBeNull();
  });
  it("hata kodları HTTP durumlarıyla eşlenir", () => {
    expect(new UygulamaHatasi("GIRIS_BASARISIZ").httpDurumu).toBe(401);
    expect(new UygulamaHatasi("KOD_GECERSIZ").httpDurumu).toBe(401);
    expect(new UygulamaHatasi("OTURUM_YOK").httpDurumu).toBe(401);
    expect(new UygulamaHatasi("COK_FAZLA_DENEME").httpDurumu).toBe(429);
    expect(new UygulamaHatasi("ISTEMCI_BASLIGI_GEREKLI").httpDurumu).toBe(403);
  });
  it("istek şemaları eksik veya aşırı uzun alanı reddeder", () => {
    expect(girisIstegiSemasi.safeParse({ eposta: "a@b.test", parola: "x" }).success).toBe(true);
    expect(girisIstegiSemasi.safeParse({ eposta: "a@b.test" }).success).toBe(false);
    expect(girisIstegiSemasi.safeParse({ eposta: "a@b.test", parola: "x".repeat(1025) }).success).toBe(false);
  });
  it("e-posta biçimi: NUL, iç boşluk, eksik @/alan adı reddedilir; kenar boşluğu ve Türkçe harf geçer", () => {
    const gecer = (eposta: string) => girisIstegiSemasi.safeParse({ eposta, parola: "x" }).success;
    for (const e of ["a@b.test", "  a@b.test\t", "AYŞE@ornek.com.tr", "ş.ı+etiket@alt.ornek.test"]) expect(gecer(e), e).toBe(true);
    for (const e of ["a\u0000@b.test", "a@b\u0000.test", "a@b", "@b.test", "a@", "a", "a b@c.test", "a@@b.test", "a@b@c.test", "a\u0007@b.test", " "]) expect(gecer(e), e).toBe(false);
  });
  it("e-posta biçimi doğrusal (B-18) ve kabul kümesi eski desenle birebir aynı", () => {
    const ESKI = /^[^\s@\p{Cc}]+@[^\s@\p{Cc}]+\.[^\s@\p{Cc}]+$/u;
    // Alfabedeki tüm kısa dizgiler: nokta, @ ve boşluk konumlarının bütün birleşimleri.
    const alfabe = ["a", ".", "@", " ", "ş", "\u0000"];
    let dizgiler = [""];
    for (let n = 0; n < 7; n++) dizgiler = dizgiler.flatMap((d) => alfabe.map((c) => d + c));
    for (const d of dizgiler) if (ESKI.test(d) !== EPOSTA_BICIMI.test(d)) throw new Error(JSON.stringify(d));
    for (const kotu of ["a@" + ".".repeat(1024 * 1024) + "@", "a@" + "b".repeat(1024 * 1024), "a".repeat(1024 * 1024), "a@b." + ".".repeat(1024 * 1024) + " "]) {
      const t0 = performance.now();
      expect(EPOSTA_BICIMI.test(kotu)).toBe(false);
      expect(performance.now() - t0).toBeLessThan(250);
    }
  });
  it("köken reddi 403", () => {
    expect(new UygulamaHatasi("KOKEN_REDDEDILDI").httpDurumu).toBe(403);
  });
});

describe("izinVarMi: veritabanından çözülmüş izinler", () => {
  it("izinler verildiyse tek kaynak odur (matris yok sayılır)", () => {
    const k = { kullaniciId: "a", turler: ["yonetici"], personelRolleri: ["super_yonetici"], izinler: ["iade.onayla"] } as const;
    expect(izinVarMi(k, "iade.onayla")).toBe(true);
    expect(izinVarMi(k, "personel.tam")).toBe(false);
    expect(izinVarMi({ kullaniciId: "a", turler: ["ogrenci"], izinler: [] }, "randevu.kendi.olustur")).toBe(false);
  });
  it("hesap türü izinleri dışa açık", () => {
    expect(turIzinleri("ogretmen")).toContain("yoklama.kendi.gir");
  });
});

describe("izinVarMi varsayılan ret", () => {
  it("kimlik yok, bilinmeyen izin, rolsüz yönetici reddedilir", () => {
    expect(izinVarMi(null, "ogrenci.goruntule")).toBe(false);
    expect(izinVarMi({ kullaniciId: "a", turler: ["yonetici"], personelRolleri: ["super_yonetici"] }, "olmayan.izin")).toBe(false);
    expect(izinVarMi({ kullaniciId: "a", turler: ["yonetici"] }, "ogrenci.goruntule")).toBe(false);
  });
  it("PLAN matrisi", () => {
    const finans = { kullaniciId: "f", turler: ["yonetici"], personelRolleri: ["finans"] } as const;
    const destek = { kullaniciId: "d", turler: ["yonetici"], personelRolleri: ["destek"] } as const;
    const sup = { kullaniciId: "s", turler: ["yonetici"], personelRolleri: ["super_yonetici"] } as const;
    expect(izinVarMi(finans, "iade.duzenle")).toBe(true);
    expect(izinVarMi(finans, "hak_duzeltme.duzenle")).toBe(false);
    expect(izinVarMi(destek, "iade.goruntule")).toBe(false);
    expect(izinVarMi(destek, "ogrenci.duzenle")).toBe(true);
    expect(izinVarMi(sup, "personel.tam")).toBe(true);
  });
  it("personel rolü yalnız yönetici türünde geçerli; öğrenci yönetim izni alamaz", () => {
    const sahte = { kullaniciId: "x", turler: ["ogrenci"], personelRolleri: ["super_yonetici"] } as const;
    expect(izinVarMi(sahte, "personel.tam")).toBe(false);
    expect(izinVarMi(sahte, "randevu.kendi.olustur")).toBe(true);
  });
});
