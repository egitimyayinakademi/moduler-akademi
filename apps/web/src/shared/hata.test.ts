import { describe, expect, it } from "vitest";
import { ApiHata, hataMetni, hataMetniDan } from "./hata";

describe("hata kodu + parametre -> Türkçe metin", () => {
  it("parametreyi yerleştirir", () => {
    expect(hataMetni("IPTAL_SURESI_GECTI", { saat: 24 })).toBe(
      "İptal süresi geçti. Randevuyu başlamadan en az 24 saat önce iptal edebilirsiniz.",
    );
    expect(hataMetni("IADE_TALEBI_VAR", { talepNo: "IT-1001" })).toContain("IT-1001");
  });
  it("bilinmeyen kod genel metne düşer, kod sızmaz", () => {
    const m = hataMetni("SUNUCU_GIZLI_KOD_9");
    expect(m).toBe(hataMetni("BILINMEYEN"));
    expect(m).not.toContain("GIZLI");
  });
  it("ApiHata ve düz Error işlenir", () => {
    expect(hataMetniDan(new ApiHata("RANDEVU_BULUNAMADI"))).toContain("bulunamadı");
    expect(hataMetniDan(new Error("TypeError: x is undefined"))).toBe(hataMetni("BILINMEYEN"));
  });
});
