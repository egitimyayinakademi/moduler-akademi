import { describe, expect, it } from "vitest";
import { basliklar, bolumSekmeleri, menuOgesiBul, webMenusu, WEB_MENU, yolEslesir } from "./navigasyon";
import type { Kullanici } from "./oturumApi";

type Rol = "super_yonetici" | "yonetici" | "finans" | "planlama" | "destek";
const ROLLER: Rol[] = ["super_yonetici", "yonetici", "finans", "planlama", "destek"];

/**
 * ekip/kararlar/04 madde 10, 12, 16: izin -> o izni alan roller. Bu tablo kararın kendisidir; kodu izlemez.
 * Menü kalemi bu izinlerle görünür; hangi rolün hangi izni aldığının sunucu tarafı ayrıca kendi testindedir.
 */
const KARAR: Record<string, Rol[]> = {
  "denetim.oku": ["super_yonetici", "yonetici"],
  "kurs.duzenle": ["super_yonetici", "yonetici", "planlama"],
  "personel.goruntule": ["super_yonetici"],
  "ogretmen.goruntule": ["super_yonetici", "yonetici", "planlama", "destek"],
  "veli.goruntule": ["super_yonetici", "yonetici", "destek", "finans"],
  "rapor.ders.goruntule": ["super_yonetici", "yonetici", "planlama"],
  "rapor.finans.goruntule": ["super_yonetici", "yonetici", "finans"],
};

const izinleri = (rol: Rol) => Object.entries(KARAR).filter(([, r]) => r.includes(rol)).map(([i]) => i);
const kullanici = (izinler: readonly string[]): Kullanici => ({ id: "k", adSoyad: "K", hesapTuru: "yonetici", roller: [], izinler });
const kalemler = (izinler: readonly string[]) => webMenusu(kullanici(izinler)).flatMap((g) => g.ogeler.map((o) => o.id));

/** Karar tablosundan beklenen menü: kalem -> görebilen roller. */
const BEKLENEN: Record<string, Rol[]> = {
  ogretmenler: ["super_yonetici", "yonetici", "planlama", "destek"],
  kurslar: ["super_yonetici", "yonetici", "planlama"],
  veliler: ["super_yonetici", "yonetici", "destek", "finans"],
  raporlar: ["super_yonetici", "yonetici", "planlama", "finans"],
  personel: ["super_yonetici"],
  denetim: ["super_yonetici", "yonetici"],
};

describe("menü izinleri, kararlarla birebir", () => {
  for (const [kalem, roller] of Object.entries(BEKLENEN)) {
    for (const rol of ROLLER) {
      const gorur = roller.includes(rol);
      it(`${rol} ${kalem} ${gorur ? "görür" : "görmez"}`, () => {
        expect(kalemler(izinleri(rol)).includes(kalem)).toBe(gorur);
      });
    }
  }

  it("iç içe yol kendi kalemine bağlanır; benzer önek karışmaz", () => {
    expect(yolEslesir("/ogretmenler/5", "/ogretmenler")).toBe(true);
    expect(yolEslesir("/ogretmenler", "/ogretmenler")).toBe(true);
    expect(yolEslesir("/ogretmenlerim", "/ogretmenler")).toBe(false);
    expect(menuOgesiBul(kullanici(["ogretmen.goruntule"]), "/ogretmenler/5")?.id).toBe("ogretmenler");
    expect(menuOgesiBul(kullanici(["ogretmen.goruntule"]), "/yok")).toBeUndefined();
  });

  it("Raporlar: iki rapor izninden biri yeter, ikisi de yoksa görünmez", () => {
    expect(kalemler(["rapor.ders.goruntule"])).toContain("raporlar");
    expect(kalemler(["rapor.finans.goruntule"])).toContain("raporlar");
    expect(kalemler(["finans.goruntule"])).not.toContain("raporlar");
  });

  it("Personel ve Ayarlar ayrı kalem, kendi izinleriyle; ikisi ve Denetim Yönetim başlığında", () => {
    const sistem = WEB_MENU.yonetici.find((g) => g.baslik === "Yönetim")!.ogeler;
    expect(sistem.find((o) => o.id === "personel")?.izin).toBe("personel.goruntule");
    expect(sistem.find((o) => o.id === "ayarlar")?.izin).toBe("ayar.goruntule");
    expect(sistem.find((o) => o.id === "denetim")?.izin).toBe("denetim.oku");
    expect(kalemler(["ayar.goruntule"])).not.toContain("personel");
    expect(kalemler(["personel.goruntule"])).not.toContain("ayarlar");
  });

  it("yönetim menüsü en çok altı başlık; tam yetkili hesap da altıyı aşmaz", () => {
    const hepsi = WEB_MENU.yonetici.flatMap((g) => g.ogeler).flatMap((o) => o.izin ?? []) as string[];
    expect(basliklar(kullanici(hepsi)).map((g) => g.baslik)).toEqual(["Genel Bakış", "Takvim", "Öğrenciler", "Öğretmenler", "Finans", "Yönetim"]);
  });

  it("bölüm sekmeleri yalnız izinli kalemleri taşır; tek kalemde sekme yok, yönetim dışı hesapta hiç yok", () => {
    const k = kullanici(["ogrenci.goruntule", "veli.goruntule"]);
    expect(bolumSekmeleri(k, "/ogrenciler/5")?.ogeler.map((o) => o.id)).toEqual(["ogrenciler", "veliler"]);
    expect(bolumSekmeleri(kullanici(["ogrenci.goruntule"]), "/ogrenciler")).toBeNull();
    expect(bolumSekmeleri({ ...k, hesapTuru: "ogrenci" }, "/ana")).toBeNull();
  });

  it("Öğretmenler ve Veliler artık öğrenci izniyle açılmaz", () => {
    const k = kalemler(["ogrenci.goruntule"]);
    expect(k).toContain("ogrenciler");
    expect(k).not.toContain("ogretmenler");
    expect(k).not.toContain("veliler");
  });
});
