import { describe, expect, it } from "vitest";
import { ICE_AKTARIM_SATIR_SINIRI, ICE_AKTARIM_SUTUN_SINIRI, UygulamaHatasi } from "@akademi/shared";
import { denetimOzeti, imlecCoz, imlecUret } from "../src/moduller/denetim/denetim-servis";
import { csvAyristir, dogumTarihiCoz, ogrenciCsvDogrula } from "../src/moduller/ogrenci/ogrenci-csv";

const BUGUN = "2026-11-06";
const BASLIK = "ad,soyad,dogum_tarihi,veli_telefon,veli_eposta";
const dogrula = (...satirlar: string[]) => ogrenciCsvDogrula([BASLIK, ...satirlar].join("\n"), BUGUN);
function dosyaHatasi(ham: string): Record<string, unknown> {
  try { ogrenciCsvDogrula(ham, BUGUN); } catch (e) {
    expect(e).toBeInstanceOf(UygulamaHatasi);
    expect((e as UygulamaHatasi).kod).toBe("DOGRULAMA_HATASI");
    return (e as UygulamaHatasi).parametreler;
  }
  throw new Error("Hata bekleniyordu");
}

describe("csvAyristir", () => {
  it("tırnak, kaçış, ayırıcı ve satır sonları", () => {
    expect(csvAyristir('a,"b,c","d""e"\r\n"f\ng",h\ri,j\n', ",", 10)).toEqual([["a", "b,c", 'd"e'], ["f\ng", "h"], ["i", "j"]]);
  });
  it("kapanmamış tırnak ve kayıt sınırı dosya hatasıdır", () => {
    expect(() => csvAyristir('a,"b', ",", 10)).toThrow(UygulamaHatasi);
    expect(() => csvAyristir("a\nb\nc\n", ",", 2)).toThrow(UygulamaHatasi);
  });
});

describe("öğrenci CSV doğrulama", () => {
  it("geçerli yetişkin ve velili çocuk; yanıtta hücre değeri yok", () => {
    const s = dogrula("Ayşe,Yılmaz,1990-01-15,,", "Ali,Kaya,2012-05-01,05551234567,", "Can,Demir,15.03.2015,,veli@ornek.com");
    expect(s).toMatchObject({ toplam: 3, gecerli: 3, hatali: 0 });
    expect(s.satirlar.map((x) => x.satir)).toEqual([2, 3, 4]);
    const metin = JSON.stringify(s);
    for (const gizli of ["Ayşe", "Yılmaz", "1990", "0555", "veli@"]) expect(metin).not.toContain(gizli);
  });

  it("zorunlu alanlar", () => {
    const [a, b, c] = dogrula(",Yılmaz,1990-01-15,,", "Ayşe,,1990-01-15,,", "Ayşe,Yılmaz,,,").satirlar;
    expect(a!.hatalar).toEqual(["AD_ZORUNLU"]);
    expect(b!.hatalar).toEqual(["SOYAD_ZORUNLU"]);
    expect(c!.hatalar).toEqual(["DOGUM_TARIHI_ZORUNLU"]);
  });

  it.each(["2012", "2012-05", "2013-02-29", "31.02.2012", "05/01/2012", "1899-12-31", "abc"])("eksik ya da geçersiz tarih: %s", (t) => {
    expect(dogrula(`A,B,${t},05551234567,`).satirlar[0]!.hatalar).toEqual(["DOGUM_TARIHI_GECERSIZ"]);
  });

  it("gelecek tarih", () => {
    expect(dogrula("A,B,2026-11-07,05551234567,").satirlar[0]!.hatalar).toEqual(["DOGUM_TARIHI_GELECEK"]);
  });

  it("18 yaş sınırı doğum gününde değişir; altında veli iletişimi zorunlu", () => {
    expect(dogrula("A,B,2008-11-06,,").satirlar[0]!.hatalar).toEqual([]);
    expect(dogrula("A,B,2008-11-07,,").satirlar[0]!.hatalar).toEqual(["VELI_ILETISIM_ZORUNLU"]);
    expect(dogrula("A,B,2020-01-01,,").satirlar[0]!.hatalar).toEqual(["VELI_ILETISIM_ZORUNLU"]);
  });

  it("biçimsiz veli iletişimi", () => {
    const [a, b] = dogrula("A,B,2012-01-01,12ab,", "C,D,2012-01-01,,veli-ornek").satirlar;
    expect(a!.hatalar).toContain("VELI_TELEFON_GECERSIZ");
    expect(b!.hatalar).toContain("VELI_EPOSTA_GECERSIZ");
  });

  it("dosya içi yinelenen: büyük/küçük harf ve boşluk farkı atlatamaz, ilki geçerli kalır", () => {
    const s = dogrula("Ayşe  Nur,YILMAZ,1990-01-15,,", "ayşe nur,yılmaz,15.01.1990,,", "Ayşe Nur,Yılmaz,1990-01-16,,");
    expect(s.satirlar.map((x) => x.hatalar)).toEqual([[], ["YINELENEN_SATIR"], []]);
  });

  it.each(["=1+1", "+90555", "-1", "@SUM(A1)", " =1", "\t=1", " =1", "＝1", '"=1"'])("formül enjeksiyonu: %j", (h) => {
    expect(dogrula(`${h},B,1990-01-15,,`).satirlar[0]!.hatalar).toContain("FORMUL_ENJEKSIYONU");
  });

  it("formül kontrolü her hücrede, bilinmeyen sütun dahil", () => {
    const s = ogrenciCsvDogrula(`ad,soyad,dogum_tarihi,not\nA,B,1990-01-15,=HYPERLINK("x")`, BUGUN);
    expect(s.satirlar[0]!.hatalar).toEqual(["FORMUL_ENJEKSIYONU"]);
  });

  it("veli_telefon sütununda uluslararası biçim geçerli; başka sütunda ve formül içeriğinde değil", () => {
    expect(dogrula("A,B,1990-01-15,+905551234567,").satirlar[0]!.hatalar).toEqual([]);
    expect(dogrula("A,B,1990-01-15,+90 (555) 123 45 67,").satirlar[0]!.hatalar).toEqual([]);
    // B-31: başı + iken tire ve nokta aritmetik sayılır; başı + değilse ayraç serbest.
    for (const t of ["+90 (555) 123-45-67", "+90-555-123-45-67", "+90.555.123.45.67"]) {
      expect(dogrula(`A,B,1990-01-15,${t},`).satirlar[0]!.hatalar).toEqual(["FORMUL_ENJEKSIYONU"]);
    }
    expect(dogrula("A,B,1990-01-15,0555-123-45-67,").satirlar[0]!.hatalar).toEqual([]);
    expect(dogrula("A,B,1990-01-15,0555.123.45.67,").satirlar[0]!.hatalar).toEqual([]);
    expect(dogrula("A,B,1990-01-15,+90555,").satirlar[0]!.hatalar).toEqual(["VELI_TELEFON_GECERSIZ"]);
    expect(dogrula("A,B,1990-01-15,+1+SUM(A1),").satirlar[0]!.hatalar).toEqual(["FORMUL_ENJEKSIYONU"]);
    expect(dogrula("+905551234567,B,1990-01-15,,").satirlar[0]!.hatalar).toEqual(["FORMUL_ENJEKSIYONU"]);
  });

  it("sütun sayısı, uzun hücre, kontrol karakteri", () => {
    expect(dogrula("A,B,1990-01-15").satirlar[0]!.hatalar).toEqual(["SUTUN_SAYISI"]);
    expect(dogrula("A,B,1990-01-15,,,fazla").satirlar[0]!.hatalar).toEqual(["SUTUN_SAYISI"]);
    expect(dogrula(`${"x".repeat(201)},B,1990-01-15,,`).satirlar[0]!.hatalar).toEqual(["HUCRE_GECERSIZ"]);
    expect(dogrula("A\u0000x,B,1990-01-15,,").satirlar[0]!.hatalar).toEqual(["HUCRE_GECERSIZ"]);
  });

  it.each(["\u0085", "\u0080", "\u009f", "​", "‎", "‮", "⁠", "­", "﻿"])("gizlenen formül ve görünmez hücre (B-29): U+%s", (c) => {
    const yuk = dogrula(`"${c}=cmd()",B,1990-01-15,,`).satirlar[0]!.hatalar;
    expect(yuk).toContain("FORMUL_ENJEKSIYONU");
    expect(dogrula(`${c},B,1990-01-15,,`).satirlar[0]!.hatalar).toContain("AD_ZORUNLU");
    expect(dogrula(`A${c}li,B,1990-01-15,,`).satirlar[0]!.hatalar).toEqual(["HUCRE_GECERSIZ"]);
  });

  it.each(["+90 555\n123 45 67", "+90\r555 123 45 67", "+90\t555 123 45 67", "+90 555 123 45 67", "+90 555 123 45 67", "+90　555 123 45 67", "\n+905551234567"])(
    "istisna telefonda yalnız U+0020 boşluk (B-30): %j", (t) => {
      expect(dogrula(`A,B,1990-01-15,"${t}",`).satirlar[0]!.durum).toBe("hatali");
    });

  it.each(["Ali\n=cmd()", "Ali\r\nVeli", "Ali Veli", "Ali Veli"])("hücre içi satır sonu reddedilir (B-32): %j", (h) => {
    expect(dogrula(`"${h}",B,1990-01-15,,`).satirlar[0]!.hatalar).toContain("HUCRE_GECERSIZ");
  });

  it("sıradan sekme ve Türkçe karakterli ad geçerli kalır", () => {
    expect(dogrula('"Ayşe\tNur",Çağlar,1990-01-15,,').satirlar[0]!.hatalar).toEqual([]);
  });

  it("noktalı virgül, BOM, CRLF, Türkçe başlık; boş satır numara tüketir ama sayılmaz", () => {
    const s = ogrenciCsvDogrula("﻿Ad;Soyad;Doğum Tarihi;Veli Telefon;Veli E-posta\r\nA;B;1990-01-15;;\r\n\r\n;;;;\r\nC;D;1990-01-15;;\r\n", BUGUN);
    expect(s.toplam).toBe(2);
    expect(s.satirlar.map((x) => x.satir)).toEqual([2, 5]);
    expect(s.hatali).toBe(0);
  });

  it("dosya düzeyi hatalar", () => {
    expect(dosyaHatasi("").kural).toBe("BOS_DOSYA");
    expect(dosyaHatasi("\n\n").kural).toBe("BOS_DOSYA");
    expect(dosyaHatasi("ad,soyad\nA,B").kural).toBe("BASLIK_EKSIK");
    expect(dosyaHatasi("ad,soyad").eksik).toEqual(["dogum_tarihi"]);
    expect(dosyaHatasi("ad,AD,soyad,dogum_tarihi").kural).toBe("BASLIK_YINELENEN");
    expect(dosyaHatasi(`${BASLIK}\n"A,B`).kural).toBe("KAPANMAMIS_TIRNAK");
    expect(dosyaHatasi(`${BASLIK}\nA�,B,1990-01-15,,`).kural).toBe("KODLAMA_GECERSIZ");
  });

  it("satır sınırı: tam sınır geçer, bir fazlası dosya hatası", () => {
    const satir = (i: number) => `A${i},B,1990-01-15,,`;
    const tam = Array.from({ length: ICE_AKTARIM_SATIR_SINIRI }, (_, i) => satir(i));
    expect(dogrula(...tam).toplam).toBe(ICE_AKTARIM_SATIR_SINIRI);
    expect(dosyaHatasi([BASLIK, ...tam, satir(-1)].join("\n")).kural).toBe("SATIR_SINIRI");
  });

  it("dogumTarihiCoz iki biçimi aynı güne çevirir", () => {
    expect(dogumTarihiCoz("15.03.2015")).toBe("2015-03-15");
    expect(dogumTarihiCoz("2015-03-15")).toBe("2015-03-15");
  });
});

describe("denetim imleci ve özeti", () => {
  it("imleç gidiş-dönüş; bozuk ve aralık dışı reddedilir", () => {
    expect(imlecCoz(imlecUret("42"))).toBe("42");
    expect(imlecCoz(imlecUret("9223372036854775807"))).toBe("9223372036854775807");
    for (const k of ["9223372036854775808", "0", "-1", "1 OR 1=1", "01"]) expect(imlecCoz(imlecUret(k))).toBeNull();
    for (const k of ["", "abc", "!!!", Buffer.from("42").toString("base64url")]) expect(imlecCoz(k)).toBeNull();
  });

  it("özet yalnız izin listesinden: e-posta özeti, gerekçe, serbest metin girmez", () => {
    const g = { nesneId: "x", once: null };
    expect(denetimOzeti({ ...g, eylem: "ayar.guncellendi", once: { deger: 6 }, sonra: { deger: 8 } })).toBe("6 -> 8");
    expect(denetimOzeti({ ...g, eylem: "ayar.guncellendi", once: { deger: "gizli" }, sonra: { deger: 8 } })).toBeNull();
    expect(denetimOzeti({ ...g, eylem: "ice_aktarim.on_izleme", sonra: { toplam: 3, gecerli: 2, hatali: 1 } })).toBe("toplam=3 gecerli=2 hatali=1");
    expect(denetimOzeti({ ...g, eylem: "oturum.kod_hatasi", sonra: { neden: "kod_yarisi", epostaOzet: "abc" } })).toBe("neden=kod_yarisi");
    expect(denetimOzeti({ ...g, eylem: "oturum.sinir_asildi", sonra: { epostaOzet: "abc" } })).toBeNull();
    expect(denetimOzeti({ ...g, eylem: "oturum.kod_hatasi", sonra: { neden: "ali@ornek.com" } })).toBeNull();
    expect(denetimOzeti({ ...g, eylem: "bilinmeyen.eylem", sonra: { neden: "x" } })).toBeNull();
  });
});

// B-18. Eşik geliştirme makinesi (6 GB, yüklü) için bilinçli geniş: üretim VPS'inde de karesel davranışı yakalar, doğrusal girdiyi geçirir.
// En kötü doğrusal girdi ~100 ms mertebesinde; karesel kod 1 MiB'de dakikalar sürer.
describe("1 MiB en kötü girdiler doğrusal ve sınırlı (B-18)", () => {
  const MIB = 1024 * 1024;
  const dolgu = (parca: string, kalan: number) => parca.repeat(Math.ceil(kalan / parca.length)).slice(0, kalan);
  const girdiler: [string, string][] = [
    ["uzun e-posta hücresi", `${BASLIK}\nA,B,1990-01-15,,a@${dolgu(".", MIB - BASLIK.length - 40)}@\n`],
    ["uzun ad hücresi", `${BASLIK}\n${dolgu("x", MIB - BASLIK.length - 40)},B,1990-01-15,,\n`],
    ["başta boşluk", `${BASLIK}\n${dolgu(" ", MIB - BASLIK.length - 40)}=1,,,,\n`],
    ["tırnak kaçışı", `${BASLIK}\n"${dolgu('""', MIB - BASLIK.length - 40)}"\n`],
    ["çok sütunlu başlık", `${dolgu("x,", MIB - 40)}ad,soyad,dogum_tarihi\n`],
    ["çok sütunlu satır", `${BASLIK}\n${dolgu(",", MIB - BASLIK.length - 40)}\n`],
    ["çok satır (boş)", `${BASLIK}\n${dolgu("\n", MIB - BASLIK.length - 40)}`],
    ["sınırda geçerli satırlar", `${BASLIK}\n${Array.from({ length: ICE_AKTARIM_SATIR_SINIRI }, (_, i) => `Ad${i},Soyad${i},1990-01-15,05551234567,veli${i}@ornek.com`).join("\n")}`],
    ["sınırda sütun ve satır", `${Array.from({ length: ICE_AKTARIM_SUTUN_SINIRI }, (_, i) => (i < 3 ? ["ad", "soyad", "dogum_tarihi"][i] : `s${i}`)).join(",")}\n${`${"=1,".repeat(ICE_AKTARIM_SUTUN_SINIRI - 1)}=1\n`.repeat(ICE_AKTARIM_SATIR_SINIRI)}`],
    ["sınırda hücre ve satır", `${BASLIK}\n${dolgu(`${"a".repeat(200)},${"b".repeat(200)},1990-01-15,,a@${".".repeat(195)}\n`, MIB - BASLIK.length - 40)}`],
  ];

  it.each(girdiler)("%s: 750 ms altında biter", (_ad, girdi) => {
    expect(Buffer.byteLength(girdi)).toBeLessThanOrEqual(MIB);
    const t0 = performance.now();
    try { ogrenciCsvDogrula(girdi, BUGUN); } catch (e) { expect(e).toBeInstanceOf(UygulamaHatasi); }
    expect(performance.now() - t0).toBeLessThan(750);
  });

  it("sütun sınırı: tam sınır geçer, bir fazlası dosya hatası; satırda da geçerli", () => {
    const baslik = (n: number) => ["ad", "soyad", "dogum_tarihi", ...Array.from({ length: n - 3 }, (_, i) => `s${i}`)].join(",");
    expect(ogrenciCsvDogrula(`${baslik(ICE_AKTARIM_SUTUN_SINIRI)}\n`, BUGUN).toplam).toBe(0);
    expect(dosyaHatasi(`${baslik(ICE_AKTARIM_SUTUN_SINIRI + 1)}\n`)).toMatchObject({ kural: "SUTUN_SINIRI", enCok: ICE_AKTARIM_SUTUN_SINIRI });
    expect(dosyaHatasi(`${BASLIK}\n${",".repeat(ICE_AKTARIM_SUTUN_SINIRI)}\n`).kural).toBe("SUTUN_SINIRI");
  });

  it("hücre ayrıştırmada kesilir: bellek ve sonraki işler sınırlı girdi görür", () => {
    expect(csvAyristir(`${"x".repeat(5000)},b\n`, ",", 10)[0]!.map((h) => h.length)).toEqual([201, 1]);
    expect(csvAyristir(`"${'""'.repeat(5000)}",b\n`, ",", 10)[0]!.map((h) => h.length)).toEqual([201, 1]);
  });

  it("sınırı aşan e-posta hücresinde içerik denetimi yapılmaz, yalnız HUCRE_GECERSIZ", () => {
    expect(dogrula(`A,B,1990-01-15,,a@${".".repeat(5000)}@`).satirlar[0]!.hatalar).toEqual(["HUCRE_GECERSIZ"]);
  });
});

describe("öğrenci CSV: paket ve kalan hak sütunları (dilim 6)", () => {
  const paketler = new Map([["pk-10", { id: "t1", dersSayisi: 10 }]]);
  const BUGUN = "2026-11-27";
  const dogrula = (csv: string, uygula = false) => ogrenciCsvDogrula(csv, BUGUN, { paketler, uygula });
  const B = "ad,soyad,dogum_tarihi,paket_kodu,kalan_hak,bitis_tarihi";

  it("üç sütun ya hep ya hiç: yarım başlık dosya hatası, yarım satır PAKET_ALANLARI_EKSIK", () => {
    expect(() => dogrula("ad,soyad,dogum_tarihi,paket_kodu\nA,B,2000-01-01,PK-10")).toThrowError(UygulamaHatasi);
    const s = dogrula(`${B}\nA,B,2000-01-01,PK-10,3,2027-01-01\nC,D,2000-01-01,PK-10,,\nE,F,2000-01-01,,,`);
    expect(s.satirlar.map((x) => x.hatalar)).toEqual([[], ["PAKET_ALANLARI_EKSIK"], []]);
  });

  it("kod büyük/küçük harfe duyarsız; bilinmeyen kod, sıfır/fazla/kesirli hak, geçmiş/biçimsiz bitiş hatalı", () => {
    const s = dogrula(`${B}\nA,B,2000-01-01,pk-10,10,2027-01-01\nA,B2,2000-01-01,YOK,1,2027-01-01\nA,B3,2000-01-01,PK-10,0,2027-01-01\nA,B4,2000-01-01,PK-10,11,2027-01-01\nA,B5,2000-01-01,PK-10,1.5,2027-01-01\nA,B6,2000-01-01,PK-10,2,2026-11-27\nA,B7,2000-01-01,PK-10,2,yarin`);
    expect(s.satirlar.map((x) => x.hatalar)).toEqual([
      [], ["PAKET_KODU_BILINMIYOR"], ["KALAN_HAK_GECERSIZ"], ["KALAN_HAK_GECERSIZ"], ["KALAN_HAK_GECERSIZ"], ["BITIS_TARIHI_GECERSIZ"], ["BITIS_TARIHI_GECERSIZ"],
    ]);
  });

  it("formül başlangıcı yeni sütunlarda da reddedilir", () => {
    expect(dogrula(`${B}\nA,B,2000-01-01,=PK-10,2,2027-01-01`).satirlar[0]!.hatalar).toContain("FORMUL_ENJEKSIYONU");
  });

  it("uygulama aşamasında 18 yaş altı için veli TELEFONU şart; yalnız e-posta yetmez", () => {
    const csv = "ad,soyad,dogum_tarihi,veli_eposta\nA,B,2015-01-01,v@ornek.test";
    expect(dogrula(csv).satirlar[0]!.hatalar).toEqual([]);
    expect(dogrula(csv, true).satirlar[0]!.hatalar).toEqual(["VELI_TELEFON_ZORUNLU"]);
  });
});
