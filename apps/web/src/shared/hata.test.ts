import { describe, expect, it } from "vitest";
import { HATA_KODLARI } from "../../../../packages/shared/src/hata";
import { ApiHata, hataMetni, hataMetniDan } from "./hata";

describe("hata kodu + parametre -> Türkçe metin", () => {
  it("sunucunun döndürebileceği her kodun kendi metni var", () => {
    for (const kod of HATA_KODLARI) {
      expect(hataMetni(kod), kod).not.toBe(hataMetni("BILINMEYEN"));
      expect(hataMetni(kod), kod).not.toContain(kod);
    }
  });
  it("öğretmen yetkinlik hatası kendi metnini taşır", () => {
    expect(hataMetni("OGRETMEN_YETKIN_DEGIL")).toContain("Başka bir öğretmen");
  });
  it("deneme sınırı metni sunucunun verdiği süreyi gösterir", () => {
    expect(hataMetni("COK_FAZLA_DENEME", { retryAfter: 90 })).toContain("2 dakika sonra");
    expect(hataMetni("COK_FAZLA_DENEME", { retryAfter: 86400 })).toContain("24 saat sonra");
    expect(hataMetni("COK_FAZLA_DENEME")).toContain("birkaç dakika sonra");
  });
  it("parametreyi yerleştirir", () => {
    expect(hataMetni("IPTAL_SURESI_GECTI", { saat: 24 })).toBe(
      "İptal süresi geçti. Randevuyu başlamadan en az 24 saat önce iptal edebilirsiniz.",
    );
  });
  it("bilinmeyen kod genel metne düşer, kod sızmaz", () => {
    const m = hataMetni("SUNUCU_GIZLI_KOD_9");
    expect(m).toBe(hataMetni("BILINMEYEN"));
    expect(m).not.toContain("GIZLI");
  });
  it("oturum kodlarının Türkçe metni var, genel metne düşmez", () => {
    for (const kod of ["GIRIS_BASARISIZ", "KOD_GECERSIZ", "COK_FAZLA_DENEME", "OTURUM_YOK", "YENIDEN_DOGRULAMA_GEREKLI"]) {
      expect(hataMetni(kod), kod).not.toBe(hataMetni("BILINMEYEN"));
      expect(hataMetni(kod), kod).not.toContain(kod);
    }
  });
  it("ders planlama kuralları genel doğrulama metni yerine açıklayıcı metin verir (canlıda BAGLANTI_YOK genel mesaj gösteriyordu)", () => {
    const genel = hataMetni("DOGRULAMA_HATASI");
    for (const kural of ["BAGLANTI_YOK", "GECMIS_ZAMAN", "KONTENJAN_TUTARSIZ", "OGRETMEN_PASIF", "KURS_PASIF", "OTURUM_DURUMU_UYGUN_DEGIL", "GEREKCE_GEREKLI"]) {
      const m = hataMetni("DOGRULAMA_HATASI", { kural });
      expect(m, kural).not.toBe(genel);
      expect(m, kural).not.toBe(hataMetni("BILINMEYEN"));
      expect(m, kural).not.toContain(kural);
    }
    expect(hataMetni("DOGRULAMA_HATASI", { kural: "BAGLANTI_YOK" })).toContain("Derse özel bağlantı");
    // Aynı ad, ağ hatası kodu olarak ayrı metin: kural yokken değişmez.
    expect(hataMetni("BAGLANTI_YOK")).toContain("Sunucuya ulaşılamadı");
  });
  it("giriş hatası hesabın var olup olmadığını belli etmez", () => {
    const m = hataMetni("GIRIS_BASARISIZ");
    expect(m).toMatch(/E-posta veya şifre/);
    expect(m).not.toMatch(/bulunamadı|kayıtlı|hesap|yok/i);
  });
  it("randevu kuralları kendi metnini taşır, kural adı sızmaz", () => {
    const durumlar: [string, string][] = [
      ["CAKISMA", "ZATEN_RANDEVU"], ["DOGRULAMA_HATASI", "RANDEVU_KAPALI"], ["DOGRULAMA_HATASI", "OGRENCI_PASIF"],
      ["DOGRULAMA_HATASI", "RANDEVU_DURUMU_UYGUN_DEGIL"], ["DOGRULAMA_HATASI", "RANDEVU_VAR"], ["YETKISIZ", "KENDI_KAYDI"],
      ["DOGRULAMA_HATASI", "MAX_RANDEVUDAN_AZ"], ["DOGRULAMA_HATASI", "RANDEVULU_DEGISIKLIK"], ["DOGRULAMA_HATASI", "OTURUM_BASLAMIS"],
      ["DOGRULAMA_HATASI", "DERS_BASLADI_YONETIM_GEREKLI"], ["DOGRULAMA_HATASI", "DERS_BASLAMADI"], ["DOGRULAMA_HATASI", "YOKLAMA_SURESI_GECTI"],
      ["DOGRULAMA_HATASI", "RANDEVU_LISTEDE_YOK"], ["DOGRULAMA_HATASI", "PLAN_DEGISMEDI"],
    ];
    const gorulen = new Set<string>();
    for (const [kod, kural] of durumlar) {
      const m = hataMetni(kod, { kural, mevcut: 4 });
      expect(m, kural).not.toBe(hataMetni(kod));
      expect(m, kural).not.toContain(kural);
      expect(m, kural).not.toContain("{");
      gorulen.add(m);
    }
    expect(gorulen.size).toBe(durumlar.length);
    expect(hataMetni("DOGRULAMA_HATASI", { kural: "MAX_RANDEVUDAN_AZ", mevcut: 4 })).toContain("(4)");
    expect(hataMetni("DOGRULAMA_HATASI", { kural: "BILINMEYEN_KURAL" })).toBe(hataMetni("DOGRULAMA_HATASI"));
  });
  it("ApiHata ve düz Error işlenir", () => {
    expect(hataMetniDan(new ApiHata("RANDEVU_BULUNAMADI"))).toContain("bulunamadı");
    expect(hataMetniDan(new Error("TypeError: x is undefined"))).toBe(hataMetni("BILINMEYEN"));
  });
});
