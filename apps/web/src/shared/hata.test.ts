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
  it("giriş hatası hesabın var olup olmadığını belli etmez", () => {
    const m = hataMetni("GIRIS_BASARISIZ");
    expect(m).toMatch(/E-posta veya şifre/);
    expect(m).not.toMatch(/bulunamadı|kayıtlı|hesap|yok/i);
  });
  it("ApiHata ve düz Error işlenir", () => {
    expect(hataMetniDan(new ApiHata("RANDEVU_BULUNAMADI"))).toContain("bulunamadı");
    expect(hataMetniDan(new Error("TypeError: x is undefined"))).toBe(hataMetni("BILINMEYEN"));
  });
});
