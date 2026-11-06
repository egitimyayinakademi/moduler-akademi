import { describe, expect, it } from "vitest";
import { defineScreen, ekranBul, kayitliEkranlar } from "./defineScreen";
import { TUM_EKRANLAR } from "./ekranlar";
import { WEB_MENU, MOBIL_SEKMELER } from "./navigasyon";

describe("web/mobil parity", () => {
  it("en az bir ekran kayıtlı", () => {
    expect(TUM_EKRANLAR.length).toBeGreaterThan(0);
  });

  it("kayıtlı her ekranın web ve mobil görünümü var ve ikisi farklı bileşen", () => {
    for (const e of kayitliEkranlar()) {
      expect(typeof e.web, `${e.id} web`).toBe("function");
      expect(typeof e.mobile, `${e.id} mobil`).toBe("function");
      expect(e.web, `${e.id}: aynı bileşen`).not.toBe(e.mobile);
    }
  });

  it("giriş ekranı kayıtlı, kabuksuz, web ve mobili ayrı", () => {
    const giris = ekranBul("giris");
    expect(giris?.kabuksuz).toBe(true);
    expect(giris?.web).not.toBe(giris?.mobile);
  });

  it("davet ekranı kayıtlı, kabuksuz, izinsiz, web ve mobili ayrı; belirteç yerleşim değişimine dayanır", () => {
    const davet = ekranBul("davet");
    expect(davet?.kabuksuz).toBe(true);
    expect(davet?.izin).toBeNull();
    expect(davet?.yol).toBe("/davet");
    expect(davet?.web).not.toBe(davet?.mobile);
    expect(davet?.saglayici).toBeTypeOf("function");
  });

  it("Personel, Ayarlar ve Denetim kayıtlı, izinli, web ve mobili ayrı; menüde karşılıkları var", () => {
    expect(ekranBul("personel")?.saglayici).toBeTypeOf("function");
    for (const [id, izin] of [["personel", "personel.goruntule"], ["ayarlar", "ayar.goruntule"], ["denetim", "denetim.oku"]] as const) {
      const e = ekranBul(id);
      expect(e?.izin).toBe(izin);
      expect(e?.web).not.toBe(e?.mobile);
      const oge = WEB_MENU.yonetici.flatMap((g) => g.ogeler).find((o) => o.id === id);
      expect(oge?.izin).toBe(izin);
      expect(oge?.yol).toBe(e?.yol);
    }
  });

  it("görünüm eksik kayıt derleme zamanında hata verir (ts-expect-error) ve çalışma zamanında atar", () => {
    const Bos = () => null;
    expect(() =>
      // @ts-expect-error mobil görünüm verilmedi: TypeScript hatası beklenir
      defineScreen({ id: "x-eksik-mobil", baslik: "X", yol: "/x", izin: "p", web: Bos }),
    ).toThrow(/mobil görünüm eksik/);
    expect(() =>
      // @ts-expect-error web görünüm verilmedi: TypeScript hatası beklenir
      defineScreen({ id: "x-eksik-web", baslik: "X", yol: "/x", izin: "p", mobile: Bos }),
    ).toThrow(/web görünümü eksik/);
  });

  it("aynı bileşen iki yerlesim için verilemez", () => {
    const Ayni = () => null;
    expect(() => defineScreen({ id: "x-ayni", baslik: "X", yol: "/x", izin: "p", web: Ayni, mobile: Ayni })).toThrow(/ayrı tasarım/);
  });

  it("her rolün mobil gezinmesi 4 sekme (Menü ayrıca eklenir), web menüsü 5 grup adından biri", () => {
    const gruplar = ["Bugün", "Program", "İnsanlar", "Para", "Sistem"];
    for (const rol of ["ogrenci", "ogretmen", "veli", "yonetici"] as const) {
      expect(MOBIL_SEKMELER[rol]).toHaveLength(4);
      for (const g of WEB_MENU[rol]) expect(gruplar).toContain(g.baslik);
    }
  });
});
