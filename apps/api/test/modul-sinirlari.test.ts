import { readdirSync, readFileSync } from "node:fs";
import { join, posix, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Modül sınırları (ekip/kararlar/23). Kural bozulursa testi gevşetmeden önce bağımlılığın gerçekten gerekli olduğuna karar verin;
 * izin eklemek bilinçli bir tasarım kararıdır ve kararlar/23'e yazılır.
 */
const SRC = join(__dirname, "..", "src");

/** Modül -> kullanabileceği modüller (hem içe aktarma hem `d.<depo>` erişimi). Döngü kurulamaz (aşağıdaki test). */
const IZINLI: Record<string, readonly string[]> = {
  denetim: [],
  ayar: ["denetim"],
  kimlik: ["denetim"],
  bildirim: ["kimlik"],
  duyuru: ["denetim"],
  ogrenci: ["denetim", "kimlik"],
  kurs: ["denetim", "kimlik"],
  paket: ["denetim", "kimlik", "kurs", "ogrenci"],
  ders: ["ayar", "denetim", "kimlik", "kurs", "ogrenci", "paket"],
  rapor: ["denetim"],
  sifre: ["denetim", "ders", "kimlik", "ogrenci"],
  veli: ["ders", "ogrenci", "paket"],
  odev: ["denetim", "ders", "ogrenci", "rapor"],
  yasal: ["denetim", "ders", "kimlik", "ogrenci"],
  aranacak: ["denetim", "ders", "ogrenci"],
  zamanli: ["denetim", "ders"],
};

/** `Depolar` alanı -> sahibi olan modül. */
const DEPO_SAHIBI: Record<string, string> = {
  hakDefteri: "paket", paket: "paket", dekontDosya: "paket", iade: "paket",
  denetim: "denetim", ayar: "ayar",
  kullanici: "kimlik", oturum: "kimlik", personel: "kimlik",
  ogrenci: "ogrenci", iceAktarim: "ogrenci", cocuk: "ogrenci",
  kurs: "kurs",
  ogretmen: "ders", dersOturumu: "ders", randevu: "ders", ogretmenDers: "ders", isListesi: "ders", bekleme: "ders",
  bildirim: "bildirim", rapor: "rapor", yasal: "yasal", odev: "odev", duyuru: "duyuru", aranacaklar: "aranacak",
};

/** Modülün doğrudan yazabildiği tablolar. Başkasının tablosuna yazma yalnız burada açıkça yazılırsa olur; okuma (JOIN) serbesttir. */
const HESAP_TABLOLARI = ["kimlik.dogrulama_kodu", "kimlik.kullanici", "kimlik.kullanici_rol", "kimlik.oturum"];
const YAZILAN: Record<string, readonly string[]> = {
  ayar: ["sistem.ayar"],
  denetim: ["sistem.denetim_kaydi"],
  kimlik: [...HESAP_TABLOLARI, "kimlik.giris_siniri", "kimlik.parola_baglantisi", "kimlik.personel_davet", "sistem.denetim_kaydi"],
  bildirim: ["bildirim.bildirim"],
  // Öğrenci ve öğretmen kaydı, profil ile giriş hesabını aynı işlemde açar ya da kapatır.
  ogrenci: [...HESAP_TABLOLARI, "kisi.ogrenci_profili", "kisi.veli", "kisi.veli_ogrenci", "sistem.ice_aktarim_kaydi", "sistem.ice_aktarim_nesne"],
  kurs: ["ders.brans", "ders.kurs"],
  paket: ["paket.banka_bilgisi", "paket.dekont", "paket.finans_ayar", "paket.hak_defteri", "paket.odeme", "paket.paket_tanimi", "paket.satis"],
  // Telafi hakkı randevu iptaliyle aynı işlemde doğar.
  ders: [...HESAP_TABLOLARI, "kisi.ogretmen_profili", "paket.ogrenci_paketi", "ders.ders_oturumu", "ders.ders_serisi", "ders.iptal_olayi", "ders.ogretmen_brans", "ders.randevu", "ders.yer_tutma", "ders.yoklama"],
  rapor: ["kisi.ogretmen_ucreti"],
  yasal: ["kimlik.yasal_metin"],
};

/** SQL yalnız `*-depo.ts` içinde yazılır. İstisnalar: işlem açıcı ve tek seferlik ilk yönetici betiği. */
const SQL_ISTISNASI = ["cekirdek/db/aktor.ts", "moduller/kimlik/ilk-yonetici.ts"];

const yorumsuz = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/[^\n]*/g, "$1");
const dosyalar = readdirSync(SRC, { recursive: true, encoding: "utf8" })
  .filter((f) => f.endsWith(".ts"))
  .map((f) => {
    const yol = relative(SRC, join(SRC, f)).split(sep).join("/");
    const kod = yorumsuz(readFileSync(join(SRC, f), "utf8"));
    const hedefler = [...kod.matchAll(/(?:\bfrom\s+|\bimport\s*\(\s*|\bimport\s+)["'](\.[^"']+)["']/g)].map((m) => posix.normalize(posix.join(posix.dirname(yol), m[1]!)));
    return { yol, kod, hedefler, modul: yol.startsWith("moduller/") ? yol.split("/")[1]! : null };
  });
const moduller = [...new Set(dosyalar.flatMap((d) => d.modul ?? []))].sort();
const izinli = (modul: string, hedef: string) => modul === hedef || (IZINLI[modul] ?? []).includes(hedef);

describe("modül sınırları", () => {
  it("her modülün izin satırı ve index.ts dosyası var; listede olmayan modül yok", () => {
    expect(moduller).toEqual(Object.keys(IZINLI).sort());
    for (const m of moduller) expect(dosyalar.some((d) => d.yol === `moduller/${m}/index.ts`), m).toBe(true);
  });

  it("izinler döngü kurmaz", () => {
    const gez = (m: string, yol: string[]): void => {
      if (yol.includes(m)) throw new Error(`döngü: ${[...yol, m].join(" > ")}`);
      for (const h of IZINLI[m]!) gez(h, [...yol, m]);
    };
    for (const m of moduller) gez(m, []);
  });

  it("başka modül yalnız index.ts üzerinden ve yalnız izinliyse kullanılır; çekirdek hiçbir modülü bilmez", () => {
    const bulgu: string[] = [];
    for (const d of dosyalar) {
      for (const h of d.hedefler) {
        const [ust, modul, ...ic] = h.split("/");
        if (ust !== "moduller") {
          if (d.modul && !(ust === "cekirdek" || h === "depolar")) bulgu.push(`${d.yol} -> ${h} (modül yalnız çekirdek, depolar ve modül kullanır)`);
          if (d.yol.startsWith("cekirdek/") && ust !== "cekirdek") bulgu.push(`${d.yol} -> ${h} (çekirdek dışarıyı bilmez)`);
          continue;
        }
        if (d.yol.startsWith("cekirdek/")) bulgu.push(`${d.yol} -> ${h} (çekirdek modül bilmez)`);
        else if (d.modul === modul) continue;
        else if (ic.length > 0) bulgu.push(`${d.yol} -> ${h} (modülün iç dosyası)`);
        else if (d.modul && !izinli(d.modul, modul!)) bulgu.push(`${d.yol} -> ${h} (izin yok)`);
      }
    }
    expect(bulgu).toEqual([]);
  });

  it("servisler yalnız kendi ya da izinli modülün deposunu kullanır", () => {
    const depolar = dosyalar.find((d) => d.yol === "depolar.ts")!.kod;
    const alanlar = [...depolar.slice(depolar.indexOf("interface Depolar"), depolar.indexOf("interface DepoSecenekleri")).matchAll(/^\s+(\w+): \w+;/gm)].map((m) => m[1]!);
    expect(alanlar.sort()).toEqual(Object.keys(DEPO_SAHIBI).sort());
    const desen = new RegExp(`\\b(?:d|depolar)\\.(${alanlar.join("|")})\\b`, "g");
    const bulgu: string[] = [];
    let sayi = 0;
    for (const d of dosyalar) {
      if (!d.modul) continue;
      for (const m of d.kod.matchAll(desen)) {
        sayi++;
        if (!izinli(d.modul, DEPO_SAHIBI[m[1]!]!)) bulgu.push(`${d.yol} -> ${m[0]}`);
      }
      // Bütün depoları parçalayarak almak denetimi atlatır.
      if (/\{[^}]*\}\s*=\s*(?:this\.)?(?:d|depolar)\s*;/.test(d.kod)) bulgu.push(`${d.yol}: depolar parçalanarak alınmış`);
    }
    expect(bulgu).toEqual([]);
    expect(sayi).toBeGreaterThan(200);
  });

  it("SQL yalnız depo dosyalarında yazılır", () => {
    const bulgu = dosyalar
      .filter((d) => !d.yol.endsWith("-depo.ts") && !SQL_ISTISNASI.includes(d.yol))
      .filter((d) => /\b(?:sql|tx)(?:<[^`;]*>)?`/.test(d.kod))
      .map((d) => d.yol);
    expect(bulgu).toEqual([]);
  });

  it("modül yalnız kendine yazılmış tablolara yazar", () => {
    const bulgu: string[] = [];
    let sayi = 0;
    for (const d of dosyalar) {
      for (const m of d.kod.matchAll(/\b(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+([a-z_]+\.[a-z_]+)/g)) {
        sayi++;
        if (d.modul && !(YAZILAN[d.modul] ?? []).includes(m[1]!)) bulgu.push(`${d.yol} -> ${m[1]}`);
      }
    }
    expect(bulgu).toEqual([]);
    expect(sayi).toBeGreaterThan(80);
  });
});
