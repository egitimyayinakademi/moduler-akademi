import { describe, expect, it } from "vitest";
import {
  AYAR_ANAHTARLARI, AYAR_TANIMLARI, ayarAnahtariMi, ayarGuncelleIstegiSemasi, ayarKuraliIhlali,
  denetimSorguSemasi, DENETIM_LIMIT_EN_COK,
} from "../src";

describe("ayar tanımları", () => {
  it("varsayılanlar PLAN ile aynı ve kendi şemasından geçer", () => {
    const beklenen = {
      "iptal.ucretsiz_sure_saat": 6, "telafi.gecerlilik_gun": 60, "min_katilimci.kontrol_saat": 24,
      "katilim.girme_sure_saat": 24, "hak.bitis_bildirim_gun": [7, 1], "hatirlatma.saat": [24, 1],
    };
    for (const a of AYAR_ANAHTARLARI) {
      expect(AYAR_TANIMLARI[a].varsayilan).toEqual(beklenen[a]);
      expect(AYAR_TANIMLARI[a].sema.parse(AYAR_TANIMLARI[a].varsayilan)).toEqual(beklenen[a]);
    }
  });

  it.each([
    ["iptal.ucretsiz_sure_saat", 0], ["iptal.ucretsiz_sure_saat", 169], ["iptal.ucretsiz_sure_saat", 1.5],
    ["iptal.ucretsiz_sure_saat", "6"], ["iptal.ucretsiz_sure_saat", true], ["iptal.ucretsiz_sure_saat", null],
    ["iptal.ucretsiz_sure_saat", [6]], ["telafi.gecerlilik_gun", 366], ["min_katilimci.kontrol_saat", 337],
    ["hak.bitis_bildirim_gun", []], ["hak.bitis_bildirim_gun", 7], ["hak.bitis_bildirim_gun", [7, 7]],
    ["hak.bitis_bildirim_gun", [91]], ["hak.bitis_bildirim_gun", [1, 2, 3, 4, 5, 6]], ["hatirlatma.saat", [0]],
    ["hatirlatma.saat", ["1"]],
  ] as const)("%s: %j reddedilir", (a, d) => {
    expect(AYAR_TANIMLARI[a].sema.safeParse(d).success).toBe(false);
  });

  it("liste büyükten küçüğe saklanır", () => {
    expect(AYAR_TANIMLARI["hatirlatma.saat"].sema.parse([1, 48, 24])).toEqual([48, 24, 1]);
  });

  it("nesne özelliği adları anahtar sayılmaz", () => {
    for (const a of ["__proto__", "constructor", "toString", ""]) expect(ayarAnahtariMi(a)).toBe(false);
  });
});

describe("[KARAR] min kontrol > ücretsiz iptal", () => {
  const d = (m: number, i: number) => ({ "min_katilimci.kontrol_saat": m, "iptal.ucretsiz_sure_saat": i });
  it("uzunsa geçer; eşit ve kısa ihlaldir, parametre taşır", () => {
    expect(ayarKuraliIhlali(d(24, 6))).toBeNull();
    expect(ayarKuraliIhlali(d(7, 6))).toBeNull();
    expect(ayarKuraliIhlali(d(6, 6))).toEqual({ kural: "MIN_KONTROL_IPTALDEN_UZUN_OLMALI", minKontrolSaat: 6, ucretsizIptalSaat: 6 });
    expect(ayarKuraliIhlali(d(5, 6))?.minKontrolSaat).toBe(5);
  });
});

describe("ayar güncelleme isteği", () => {
  const taban = { deger: 8, surum: 1, gerekce: "Pilot talebi" };
  it("gerekçe zorunlu, boşluk gerekçe sayılmaz, kontrol karakteri reddedilir", () => {
    expect(ayarGuncelleIstegiSemasi.safeParse(taban).success).toBe(true);
    const { gerekce: _, ...gerekcesiz } = taban;
    expect(ayarGuncelleIstegiSemasi.safeParse(gerekcesiz).success).toBe(false);
    expect(ayarGuncelleIstegiSemasi.safeParse({ ...taban, gerekce: "     " }).success).toBe(false);
    expect(ayarGuncelleIstegiSemasi.safeParse({ ...taban, gerekce: "abc\u0000def" }).success).toBe(false);
    expect(ayarGuncelleIstegiSemasi.safeParse({ ...taban, gerekce: "x".repeat(501) }).success).toBe(false);
  });
  it("sürüm pozitif tam sayı; fazla alan reddedilir", () => {
    expect(ayarGuncelleIstegiSemasi.safeParse({ ...taban, surum: 0 }).success).toBe(false);
    expect(ayarGuncelleIstegiSemasi.safeParse({ ...taban, surum: "1" }).success).toBe(false);
    expect(ayarGuncelleIstegiSemasi.safeParse({ ...taban, guncelleyenId: "x" }).success).toBe(false);
  });
});

describe("denetim sorgusu", () => {
  it("boş parametre süzgeç değildir; limit en çok 100", () => {
    expect(denetimSorguSemasi.parse({ eylem: "", nesne: "", aktor: "", baslangic: "", bitis: "", imlec: "", limit: "" })).toEqual({});
    expect(denetimSorguSemasi.parse({ limit: "100" }).limit).toBe(DENETIM_LIMIT_EN_COK);
    for (const limit of ["101", "0", "-1", "1.5", "abc"]) expect(denetimSorguSemasi.safeParse({ limit }).success).toBe(false);
  });
  it("biçimsiz süzgeç reddedilir", () => {
    for (const q of [{ aktor: "x" }, { baslangic: "dun" }, { eylem: "a\u0000b" }, { eylem: ["a", "b"] }, { baska: "1" }, { nesne: "a b" }]) {
      expect(denetimSorguSemasi.safeParse(q).success).toBe(false);
    }
  });
});
