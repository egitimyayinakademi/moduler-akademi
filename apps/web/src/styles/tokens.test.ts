import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const KOK = join(__dirname, "..");
const jetonlar = readFileSync(join(__dirname, "tokens.css"), "utf8");

type RGB = [number, number, number];

function hexten(h: string): RGB {
  const s = h.length === 4 ? [...h.slice(1)].map((c) => c + c).join("") : h.slice(1);
  return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
}

function hsl([r, g, b]: RGB) {
  const [R, G, B] = [r / 255, g / 255, b / 255];
  const mx = Math.max(R, G, B);
  const mn = Math.min(R, G, B);
  const d = mx - mn;
  const l = (mx + mn) / 2;
  if (d === 0) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h: number;
  if (mx === R) h = ((G - B) / d) % 6;
  else if (mx === G) h = (B - R) / d + 2;
  else h = (R - G) / d + 4;
  h = (h * 60 + 360) % 360;
  return { h, s, l };
}

function parlaklik([r, g, b]: RGB) {
  const k = [r, g, b].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * k[0] + 0.7152 * k[1] + 0.0722 * k[2];
}

function kontrast(a: RGB, b: RGB) {
  const [x, y] = [parlaklik(a), parlaklik(b)].sort((p, q) => q - p) as [number, number];
  return (x + 0.05) / (y + 0.05);
}

/** Mavi/turkuaz/indigo ve mavimsi gri: ton 170-260, doygunluk %5 üstü. */
function mavimsiMi(rgb: RGB) {
  const { h, s } = hsl(rgb);
  return s > 0.05 && h >= 170 && h <= 260;
}

function bloklar() {
  const acik = /:root\s*\{([^}]*)\}/.exec(jetonlar)?.[1] ?? "";
  const medya = /@media \(prefers-color-scheme: dark\)\s*\{\s*:root:not\(\[data-theme="light"\]\)\s*\{([^}]*)\}/.exec(jetonlar)?.[1] ?? "";
  const elle = /:root\[data-theme="dark"\]\s*\{([^}]*)\}/.exec(jetonlar)?.[1] ?? "";
  const oku = (b: string) => Object.fromEntries([...b.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1]!, m[2]!.trim()]));
  return { acik: oku(acik), koyuMedya: oku(medya), koyuElle: oku(elle) };
}

function renk(deger: string | undefined): RGB {
  if (!deger) throw new Error("jeton yok");
  if (deger.startsWith("#")) return hexten(deger);
  const m = /rgba?\(([^)]+)\)/.exec(deger);
  if (!m) throw new Error(`renk değil: ${deger}`);
  const p = m[1]!.split(",").map((x) => Number(x.trim()));
  return [p[0]!, p[1]!, p[2]!];
}

describe("tasarım jetonları", () => {
  const { acik, koyuMedya, koyuElle } = bloklar();

  it("üç blok da okunuyor", () => {
    expect(Object.keys(acik).length).toBeGreaterThan(25);
    expect(Object.keys(koyuElle).length).toBeGreaterThan(25);
  });

  it("otomatik koyu (medya sorgusu) ile elle koyu aynı değerleri taşır", () => {
    const { ["color-scheme"]: _a, ...a } = koyuMedya;
    expect(a).toEqual(koyuElle);
  });

  it("palette mavi, turkuaz, indigo veya mavimsi gri tonu yok (HSL ton 170-260), odak halkası dahil", () => {
    for (const [ad, blok] of [["açık", acik], ["koyu", koyuElle]] as const) {
      for (const [jeton, deger] of Object.entries(blok)) {
        if (!/^(#|rgba?\()/.test(deger)) continue;
        expect(mavimsiMi(renk(deger)), `${ad} --${jeton}: ${deger}`).toBe(false);
      }
    }
    expect(mavimsiMi(renk(acik.focus))).toBe(false);
    expect(mavimsiMi(renk(koyuElle.focus))).toBe(false);
  });

  it("mavi tonu yakalayıcı çalışıyor (öz-sınama)", () => {
    expect(mavimsiMi(hexten("#2563eb"))).toBe(true); // mavi
    expect(mavimsiMi(hexten("#14b8a6"))).toBe(true); // turkuaz
    expect(mavimsiMi(hexten("#4f46e5"))).toBe(true); // indigo
    expect(mavimsiMi(hexten("#64748b"))).toBe(true); // mavimsi gri
    expect(mavimsiMi(hexten("#e8b84a"))).toBe(false); // amber
  });

  it("kaynak dosyalarındaki sabit renk değerleri de mavisiz", () => {
    const bulunan: string[] = [];
    const gez = (dizin: string) => {
      for (const ad of readdirSync(dizin)) {
        const yol = join(dizin, ad);
        if (statSync(yol).isDirectory()) gez(yol);
        else if (/\.(css|tsx?)$/.test(ad) && !/\.test\./.test(ad)) {
          for (const m of readFileSync(yol, "utf8").matchAll(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/g)) {
            if (mavimsiMi(hexten(m[0]))) bulunan.push(`${ad}: ${m[0]}`);
          }
        }
      }
    };
    gez(KOK);
    expect(bulunan).toEqual([]);
  });

  it("tarayıcının varsayılan mavileri (dokunma vurgusu, seçim, form denetimi, otomatik doldurma) jetona bağlı", () => {
    const genel = readFileSync(join(__dirname, "global.css"), "utf8");
    expect(genel).toMatch(/-webkit-tap-highlight-color:\s*transparent/);
    expect(genel).toMatch(/::selection\s*\{[^}]*var\(--/);
    expect(genel).toMatch(/accent-color:\s*var\(--/);
    expect(genel).toMatch(/:-webkit-autofill/);
  });

  const ciftler: Array<[string, string, number]> = [
    ["ink", "bg", 4.5], ["ink", "surface", 4.5], ["muted", "surface", 4.5], ["muted", "bg", 4.5],
    ["mi", "soft", 4.5], ["on-fill", "fill", 4.5], ["on-chrome", "chrome", 4.5], ["chrome-muted", "chrome", 4.5],
    ["ok", "okbg", 4.5], ["warn", "warnbg", 4.5], ["bad", "badbg", 4.5], ["ink", "p2", 4.5], ["ink", "soft", 4.5],
    ["ink", "today", 4.5], ["ok", "surface", 4.5], ["focus", "bg", 3], ["focus", "surface", 3], ["focus", "chrome", 3],
  ];
  for (const [ad, blok] of [["açık", acik], ["koyu", koyuElle]] as const) {
    it(`kontrast AA (${ad} tema)`, () => {
      for (const [on, arka, esik] of ciftler) {
        if (on === "focus" && arka === "chrome") continue; // menüde odak halkası on-chrome renginde
        const oran = kontrast(renk(blok[on]), renk(blok[arka]));
        expect(oran, `${ad}: ${on} / ${arka} = ${oran.toFixed(2)}`).toBeGreaterThanOrEqual(esik);
      }
    });
  }
});
