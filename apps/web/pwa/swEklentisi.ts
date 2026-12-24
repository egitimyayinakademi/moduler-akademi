import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import type { Plugin } from "vite";
import { API_YOLLARI } from "./vekil.ts";

const BURASI = import.meta.dirname;
export const SABLON_YOLU = join(BURASI, "sw-sablon.js");
const ORTAK_DIZIN = resolve(BURASI, "..", "public");

function ortakDosyalar(dizin: string): string[] {
  return readdirSync(dizin).flatMap((ad) => {
    const yol = join(dizin, ad);
    return statSync(yol).isDirectory() ? ortakDosyalar(yol) : [`/${relative(ORTAK_DIZIN, yol).replaceAll("\\", "/")}`];
  });
}

/** Önbellek listesi yalnız derleme çıktısıdır; API yolu ya da harita dosyası giremez. Girerse derleme durur. */
export function varlikListesi(dosyalar: readonly string[]): string[] {
  const liste = [...new Set(dosyalar.filter((d) => !/\.(map|txt)$/.test(d) && d !== "/sw.js"))].sort();
  for (const d of liste) {
    if (API_YOLLARI.some((a) => d === a || d.startsWith(`${a}/`))) throw new Error(`Service worker listesine API yolu giremez: ${d}`);
  }
  return liste;
}

export function swUret(sablon: string, surum: string, varliklar: readonly string[]): string {
  return sablon.replace("__AKADEMI_SURUM__", surum).replace("__AKADEMI_VARLIKLAR__", JSON.stringify(varliklar));
}

/**
 * PWA kabuğu, bağımlılıksız: derleme sonunda sw.js üretir. Sürüm, içeriklerin özetidir; değişiklik yoksa sw.js değişmez
 * ve tarayıcı yeni sürüm görmez. Yalnız derlemede çalışır, geliştirme sunucusunda service worker yoktur.
 */
export function swEklentisi(): Plugin {
  return {
    name: "akademi-sw",
    apply: "build",
    enforce: "post",
    generateBundle(_secenekler, paket) {
      const ozet = createHash("sha256");
      const ortak = ortakDosyalar(ORTAK_DIZIN);
      for (const [ad, oge] of Object.entries(paket).sort(([a], [b]) => a.localeCompare(b))) {
        ozet.update(ad);
        ozet.update(oge.type === "chunk" ? oge.code : oge.source);
      }
      for (const yol of ortak) ozet.update(readFileSync(join(ORTAK_DIZIN, yol)));
      const varliklar = varlikListesi([...Object.keys(paket).map((a) => `/${a}`), ...ortak]);
      this.emitFile({
        type: "asset",
        fileName: "sw.js",
        source: swUret(readFileSync(SABLON_YOLU, "utf8"), ozet.digest("hex").slice(0, 16), varliklar),
      });
    },
  };
}
