import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { EYLEM_SECENEKLERI, EYLEMLER, NESNE_TURLERI } from "./katalog";

const API = join(__dirname, "../../../../api/src");
const kaynak = readdirSync(API, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".ts")).map((f) => readFileSync(join(API, f), "utf8")).join("\n");

/** Denetim ekranı tanımadığı kodu "Diğer işlem" yazar: para ve kişi işlemleri adsız kalmasın diye sunucunun yazdığı her kod katalogda aranır. */
describe("denetim kataloğu sunucuyla eşleşir", () => {
  it("sunucunun yazdığı her işlem kodunun metni var", () => {
    const kodlar = new Set([...kaynak.matchAll(/(?:denetle\((?:this\.\w+, )?|eylem: |[?:] )(?:\w+ \? )?"([a-z_]+(?:\.[a-z_]+)+)"/g)].map((m) => m[1]!));
    const izinler = /\.(goruntule|duzenle|oku|olustur|iptal|yap|gir|tam|talep|onay|istisna|baglanti|duzelt|parola_baglantisi|yukle)$|\.kendi\./;
    const eylemler = [...kodlar].filter((k) => !izinler.test(k) || k.startsWith("ice_aktarim."));
    expect(eylemler.length).toBeGreaterThan(80);
    expect(eylemler.filter((k) => !EYLEMLER[k])).toEqual([]);
  });
  it("nesne türlerinin adı var; süzgeçte aynı metin iki kez yok", () => {
    const turler = new Set([...kaynak.matchAll(/(?:nesneTur: |denetle\("[a-z_.]+", )"([a-z_]+)"/g)].map((m) => m[1]!));
    expect(turler.size).toBeGreaterThan(8);
    expect([...turler].filter((t) => !NESNE_TURLERI[t])).toEqual([]);
    const m = EYLEM_SECENEKLERI.map((s) => s.metin);
    expect(m.filter((x, i) => m.indexOf(x) !== i)).toEqual([]);
  });
});
