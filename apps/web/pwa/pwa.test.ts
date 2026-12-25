import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { swUret, varlikListesi } from "./swEklentisi";
import { KABUK_ILKESI } from "./ilke";
import { API_YOLLARI, sayfaIstegiMi, vekilAyarlari } from "./vekil";

const SABLON = readFileSync(join(__dirname, "sw-sablon.js"), "utf8");
const VARLIKLAR = ["/assets/index-abc.js", "/assets/index-def.css", "/index.html", "/manifest.webmanifest"];
const SURUM = "s2";

type Dinleyici = (olay: Record<string, unknown>) => void;

/** sw.js gerçek metniyle, sahte `self`, `caches`, `fetch` üstünde çalışır. */
function swKur() {
  const dinleyiciler: Record<string, Dinleyici> = {};
  const depo = new Map<string, Map<string, string>>([["akademi-statik-s1", new Map()], ["baska-uygulama", new Map()]]);
  const put = vi.fn();
  const cachesSahte = {
    open: vi.fn(async (ad: string) => {
      if (!depo.has(ad)) depo.set(ad, new Map());
      const c = depo.get(ad)!;
      return {
        addAll: vi.fn(async (l: string[]) => l.forEach((y) => c.set(y, `onbellek:${y}`))),
        match: vi.fn(async (y: string) => c.get(y)),
        put,
      };
    }),
    keys: vi.fn(async () => [...depo.keys()]),
    delete: vi.fn(async (ad: string) => depo.delete(ad)),
  };
  const fetchSahte = vi.fn(async () => "ag-yaniti" as unknown);
  const selfSahte = {
    addEventListener: (ad: string, f: Dinleyici) => { dinleyiciler[ad] = f; },
    location: { origin: "https://akademi.test" },
    clients: { claim: vi.fn(async () => {}), matchAll: vi.fn(async () => [] as { postMessage: unknown; focus: unknown }[]), openWindow: vi.fn(async () => null) },
    registration: { showNotification: vi.fn(async () => {}) },
    skipWaiting: vi.fn(),
  };
  const ResponseSahte = { error: () => "ag-hatasi" };
  new Function("self", "caches", "fetch", "Response", swUret(SABLON, SURUM, VARLIKLAR))(selfSahte, cachesSahte, fetchSahte, ResponseSahte);

  /** fetch olayını tetikler; respondWith çağrılmazsa null döner (istek tarayıcıya bırakıldı). */
  async function istek(yol: string, ek: { method?: string; mode?: string; origin?: string } = {}) {
    let yanit: unknown = null;
    let cevaplandi = false;
    dinleyiciler.fetch!({
      request: { url: `${ek.origin ?? "https://akademi.test"}${yol}`, method: ek.method ?? "GET", mode: ek.mode ?? "same-origin" },
      respondWith: (p: Promise<unknown>) => { cevaplandi = true; yanit = p; },
    });
    return cevaplandi ? await yanit : null;
  }
  async function bekle(ad: string, veri?: unknown, ek: Record<string, unknown> = {}) {
    let is: Promise<unknown> = Promise.resolve();
    dinleyiciler[ad]!({ waitUntil: (p: Promise<unknown>) => { is = p; }, data: veri, ...ek });
    await is;
  }
  return { istek, bekle, depo, put, fetchSahte, selfSahte };
}

describe("service worker", () => {
  let sw: ReturnType<typeof swKur>;
  beforeEach(async () => {
    sw = swKur();
    await sw.bekle("install");
  });

  it("kurulumda yalnız derleme listesi önbelleğe girer", () => {
    expect([...sw.depo.get(`akademi-statik-${SURUM}`)!.keys()].sort()).toEqual([...VARLIKLAR].sort());
  });

  const API_ORNEKLERI = [
    "/oturum/ben", "/oturum/giris", "/oturum/kod", "/oturum/cikis", "/oturum/yeniden-dogrula",
    "/ayarlar", "/ayarlar/iptal.ucretsiz_sure_saat", "/denetim", "/denetim?eylem=x&limit=50", "/ice-aktarim/ogrenci/on-izleme",
    "/personel", "/personel/1/roller", "/oturum/davet-kabul",
    "/randevular", "/api/herhangi", "/odemeler/1",
  ];
  for (const yol of API_ORNEKLERI) {
    it(`API ve kişisel veri yolu önbelleğe girmez, karşılanmaz: ${yol}`, async () => {
      expect(await sw.istek(yol)).toBeNull();
      expect(sw.fetchSahte).not.toHaveBeenCalled();
      expect(sw.put).not.toHaveBeenCalled();
    });
  }

  it("şablonda çalışma anı önbellek yazımı hiç yok (cache.put, cache.add tek öğe)", () => {
    expect(SABLON).not.toMatch(/\.put\(/);
    expect(SABLON).not.toMatch(/\.add\(/);
  });

  it("statik varlık önbellekten gelir, ağa çıkmaz", async () => {
    expect(await sw.istek("/assets/index-abc.js")).toBe("onbellek:/assets/index-abc.js");
    expect(sw.fetchSahte).not.toHaveBeenCalled();
  });

  it("sorgulu istek, POST ve başka köken dokunulmaz", async () => {
    expect(await sw.istek("/assets/index-abc.js?x=1")).toBeNull();
    expect(await sw.istek("/assets/index-abc.js", { method: "POST" })).toBeNull();
    expect(await sw.istek("/assets/index-abc.js", { origin: "https://baska.test" })).toBeNull();
  });

  it("sayfa açılışı önce ağdan gelir ve yazılmaz; /ayarlar gezinmesi JSON/önbellek karışmaz", async () => {
    expect(await sw.istek("/ayarlar", { mode: "navigate" })).toBe("ag-yaniti");
    expect(sw.put).not.toHaveBeenCalled();
    expect(sw.depo.get(`akademi-statik-${SURUM}`)!.has("/ayarlar")).toBe(false);
  });

  it("ağ yoksa gezinme kabuğa düşer (kişisel veri içermez)", async () => {
    sw.fetchSahte.mockRejectedValueOnce(new Error("ag yok"));
    expect(await sw.istek("/randevularim", { mode: "navigate" })).toBe("onbellek:/index.html");
  });

  it("yeni sürüm etkinleşince eski Akademi önbelleği silinir, başka önbelleğe dokunulmaz, sayfalar sahiplenilir", async () => {
    await sw.bekle("activate");
    expect(sw.depo.has("akademi-statik-s1")).toBe(false);
    expect(sw.depo.has(`akademi-statik-${SURUM}`)).toBe(true);
    expect(sw.depo.has("baska-uygulama")).toBe(true);
    expect(sw.selfSahte.clients.claim).toHaveBeenCalled();
  });

  it("bekleme yalnız SURUM_ATLA iletisiyle biter: kendiliğinden devreye girmez", async () => {
    expect(sw.selfSahte.skipWaiting).not.toHaveBeenCalled();
    await sw.bekle("message", { tip: "BASKA" });
    expect(sw.selfSahte.skipWaiting).not.toHaveBeenCalled();
    await sw.bekle("message", { tip: "SURUM_ATLA" });
    expect(sw.selfSahte.skipWaiting).toHaveBeenCalledOnce();
  });
});

describe("cihaz bildirimi", () => {
  const goster = async (veri: unknown) => { const sw = swKur(); await sw.bekle("push", veri); return sw.selfSahte.registration.showNotification.mock.calls[0] as unknown as [string, { body: string; data: { yol: string } }]; };
  const json = (v: unknown) => ({ json: () => v });
  it("başlık, metin ve uygulama içi yol; dış adres ve bozuk gövde güvenli varsayılana düşer", async () => {
    expect(await goster(json({ b: "Dersiniz iptal edildi", m: "Fizik", y: "/randevularim", i: "x" }))).toEqual(["Dersiniz iptal edildi", expect.objectContaining({ body: "Fizik", tag: "x", data: { yol: "/randevularim" } })]);
    for (const y of ["https://kotu.test", "//kotu.test", "javascript:x", 5, null]) expect((await goster(json({ b: "a", y })))[1].data.yol).toBe("/bildirimler");
    expect((await goster({ json: () => { throw new Error("bozuk"); } }))[0]).toBe("Yeni bildiriminiz var");
  });
  it("tıklanınca açık sekme öne gelir ve uygulama içinde gider; sekme yoksa açılır", async () => {
    const sw = swKur(); const close = vi.fn(); const n = { close, data: { yol: "/randevularim" } };
    await sw.bekle("notificationclick", undefined, { notification: n });
    expect(sw.selfSahte.clients.openWindow).toHaveBeenCalledWith("/randevularim");
    const sekme = { postMessage: vi.fn(), focus: vi.fn() };
    sw.selfSahte.clients.matchAll.mockResolvedValueOnce([sekme]);
    await sw.bekle("notificationclick", undefined, { notification: n });
    expect(sekme.postMessage).toHaveBeenCalledWith({ tip: "BILDIRIM_AC", yol: "/randevularim" });
    expect(sekme.focus).toHaveBeenCalled();
    expect(sw.selfSahte.clients.openWindow).toHaveBeenCalledOnce();
  });
});

describe("önbellek listesi", () => {
  it("harita dosyası ve sw.js girmez, sıralı ve tekil", () => {
    expect(varlikListesi(["/b.js", "/a.css", "/a.css", "/b.js.map", "/sw.js"])).toEqual(["/a.css", "/b.js"]);
  });

  for (const yol of API_YOLLARI) {
    it(`API yolu listeye girerse derleme durur: ${yol}`, () => {
      expect(() => varlikListesi([`${yol}/x`])).toThrow(/API yolu/);
      expect(() => varlikListesi([yol])).toThrow(/API yolu/);
    });
  }

  it("yer tutucular doldurulur", () => {
    const s = swUret(SABLON, "abc", ["/x.js"]);
    expect(s).toContain('const SURUM = "abc"');
    expect(s).toContain('const VARLIKLAR = ["/x.js"]');
    expect(s).not.toContain("__AKADEMI");
  });
});

describe("vekil", () => {
  it("sayfa isteği SPA'ya, fetch API'ye", () => {
    const tarayici = "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8";
    expect(sayfaIstegiMi({ method: "GET", headers: { accept: tarayici } })).toBe(true);
    expect(sayfaIstegiMi({ method: "GET", headers: { accept: "application/json" } })).toBe(false);
    expect(sayfaIstegiMi({ method: "PUT", headers: { accept: "text/html" } })).toBe(false);
    expect(sayfaIstegiMi({ method: "GET", headers: {} })).toBe(false);
  });

  it("her API yolu aynı hedefe gider ve HTML isteğinde kabuğa döner", () => {
    const a = vekilAyarlari("http://h:1");
    expect(Object.keys(a).sort()).toEqual(["/ayarlar", "/bildirimlerim", "/branslar", "/cocuklarim", "/denetim", "/ders-bul", "/ders-oturumlari", "/ders-serileri", "/duyurular", "/finans-ayarlari", "/hak-duzeltmeleri", "/iade-taleplerim", "/iadeler", "/ice-aktarim", "/is-listesi", "/kurslar", "/odemeler", "/odemelerim", "/odevlerim", "/ogrenciler", "/ogretmen", "/ogretmenler", "/oturum", "/paketler", "/paketlerim", "/personel", "/randevular", "/randevularim", "/rapor", "/satislar", "/veliler", "/yasal-metinler"]);
    for (const v of Object.values(a)) {
      expect(v.target).toBe("http://h:1");
      expect(v.bypass({ method: "GET", headers: { accept: "text/html" } } as never)).toBe("/index.html");
      expect(v.bypass({ method: "GET", headers: { accept: "application/json" } } as never)).toBeUndefined();
    }
  });
});

describe("manifest", () => {
  const m = JSON.parse(readFileSync(join(__dirname, "../public/manifest.webmanifest"), "utf8")) as {
    name: string; theme_color: string; background_color: string; display: string; icons: Array<{ src: string; purpose: string; sizes: string }>;
  };

  function ton(hex: string) {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
    const mx = Math.max(r, g, b);
    const mn = Math.min(r, g, b);
    const d = mx - mn;
    if (d === 0) return { h: 0, s: 0 };
    const h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return { h: h * 60, s: d / (1 - Math.abs(mx + mn - 1)) };
  }

  it("ad Akademi, kurulabilir simgeler var, dosyalar mevcut", () => {
    expect(m.name).toBe("Akademi");
    expect(m.display).toBe("standalone");
    expect(m.icons.some((i) => i.purpose === "maskable")).toBe(true);
    expect(m.icons.map((i) => i.sizes)).toEqual(expect.arrayContaining(["192x192", "512x512"]));
    for (const i of m.icons) expect(readFileSync(join(__dirname, "../public", i.src)).length).toBeGreaterThan(0);
  });

  it("tema ve zemin rengi mavi/turkuaz değil (HSL ton 170-260)", () => {
    for (const renk of [m.theme_color, m.background_color]) {
      const { h, s } = ton(renk);
      expect(s > 0.05 && h >= 170 && h <= 260, renk).toBe(false);
    }
  });
});

describe("üretim ters vekili (Caddyfile.web)", () => {
  it("kabuk CSP'si Caddy, Nginx örneği ve vite preview'da aynı", () => {
    const oku = (yol: string) => readFileSync(join(__dirname, "../../../deploy", yol), "utf8");
    expect(/header Content-Security-Policy "([^"]+)"/.exec(oku("docker/Caddyfile.web"))?.[1]).toBe(KABUK_ILKESI);
    expect(/add_header Content-Security-Policy "([^"]+)"/.exec(oku("nginx/akademi.conf.example"))?.[1]).toBe(KABUK_ILKESI);
  });

  it("API yolu listesi vekil.ts API_YOLLARI ile birebir aynı (yeni API yolu Caddy'ye eklenmezse canlıda 404 olur)", () => {
    const caddy = readFileSync(join(__dirname, "../../../deploy/docker/Caddyfile.web"), "utf8");
    const listeler = [...caddy.matchAll(/path_regexp \^\/\(([^)]+)\)\(\/\|\$\)/g)].map((m) => m[1]!.split("|").sort());
    expect(listeler.length).toBe(2);
    const beklenen = API_YOLLARI.map((y) => y.slice(1)).sort();
    for (const l of listeler) expect(l).toEqual(beklenen);
  });
});
