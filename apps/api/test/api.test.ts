import { describe, expect, it } from "vitest";
import { hataGovdesiSemasi, type Kimlik } from "@akademi/shared";
import { buildApp } from "../src/app";
import { BellekIdempotencyDeposu } from "../src/idempotency";

const finans: Kimlik = { kullaniciId: "f1", turler: ["yonetici"], personelRolleri: ["finans"] };
const ogrenci: Kimlik = { kullaniciId: "o1", turler: ["ogrenci"] };

function kimlikBasliktan(istek: { headers: Record<string, unknown> }): Kimlik | null {
  const k = istek.headers["x-test-kimlik"];
  return k === "finans" ? finans : k === "ogrenci" ? ogrenci : null;
}

async function uygulama(ek = {}) {
  const app = await buildApp({ kimlikCozucu: kimlikBasliktan, ...ek });
  app.get("/korumali", { config: { izin: "iade.goruntule" } }, async () => ({ gizli: true }));
  app.get("/izinsiz-tanim", async () => ({ x: 1 }));
  app.get("/patlat", { config: { acik: true } }, async () => {
    throw new Error("iç ayrıntı: parola=123");
  });
  let sayac = 0;
  app.post("/yaz", { config: { izin: "iade.duzenle", idempotent: true } }, async (_i, c) => {
    sayac += 1;
    return c.status(201).send({ sayac });
  });
  return app;
}

describe("/saglik", () => {
  it("200 ve sunucu sürüm başlığı", async () => {
    const app = await uygulama();
    const r = await app.inject({ method: "GET", url: "/saglik" });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toEqual({ durum: "ok" });
    expect(r.headers["x-sunucu-surum"]).toBe("0.0.0");
  });
});

describe("hata sözleşmesi", () => {
  it("bilinmeyen yol {kod, parametreler} döner", async () => {
    const app = await uygulama();
    const r = await app.inject({ method: "GET", url: "/yok" });
    const govde = hataGovdesiSemasi.parse(r.json());
    expect(govde.kod).toBeDefined();
    expect(govde.parametreler).toEqual(expect.any(Object));
  });
  it("beklenmeyen hata 500 SUNUCU_HATASI, iç ayrıntı sızmaz", async () => {
    const app = await uygulama();
    const r = await app.inject({ method: "GET", url: "/patlat" });
    expect(r.statusCode).toBe(500);
    expect(r.json()).toEqual({ kod: "SUNUCU_HATASI", parametreler: {} });
    expect(r.body).not.toContain("parola");
  });
  it("bozuk JSON gövdesi 400 DOGRULAMA_HATASI", async () => {
    const app = await uygulama();
    const r = await app.inject({
      method: "POST", url: "/yaz", payload: "{bozuk",
      headers: { "content-type": "application/json", "x-test-kimlik": "finans" },
    });
    expect(r.statusCode).toBe(400);
    expect(r.json().kod).toBe("DOGRULAMA_HATASI");
  });
});

describe("yetki ara katmanı (varsayılan ret)", () => {
  it("izin bildirmeyen rota herkese kapalı", async () => {
    const app = await uygulama();
    const r = await app.inject({ method: "GET", url: "/izinsiz-tanim", headers: { "x-test-kimlik": "finans" } });
    expect(r.statusCode).toBe(403);
    expect(r.json().kod).toBe("YETKISIZ");
  });
  it("kimliksiz 401, yetkisiz 403, yetkili 200", async () => {
    const app = await uygulama();
    expect((await app.inject({ method: "GET", url: "/korumali" })).json().kod).toBe("KIMLIK_GEREKLI");
    const yasak = await app.inject({ method: "GET", url: "/korumali", headers: { "x-test-kimlik": "ogrenci" } });
    expect(yasak.statusCode).toBe(403);
    expect(yasak.json().kod).toBe("YETKISIZ");
    const ok = await app.inject({ method: "GET", url: "/korumali", headers: { "x-test-kimlik": "finans" } });
    expect(ok.statusCode).toBe(200);
  });
});

describe("Idempotency-Key", () => {
  const baslik = (anahtar?: string) => ({
    "x-test-kimlik": "finans",
    ...(anahtar ? { "idempotency-key": anahtar } : {}),
  });
  it("anahtarsız yazma 400", async () => {
    const app = await uygulama();
    const r = await app.inject({ method: "POST", url: "/yaz", payload: {}, headers: baslik() });
    expect(r.statusCode).toBe(400);
    expect(r.json().kod).toBe("IDEMPOTENCY_ANAHTARI_GEREKLI");
  });
  it("aynı anahtar ve aynı istek ilk yanıtı tekrarlar, işlem bir kez çalışır", async () => {
    const app = await uygulama();
    const a = await app.inject({ method: "POST", url: "/yaz", payload: { x: 1 }, headers: baslik("anahtar-0001") });
    const b = await app.inject({ method: "POST", url: "/yaz", payload: { x: 1 }, headers: baslik("anahtar-0001") });
    expect(a.json()).toEqual({ sayac: 1 });
    expect(b.json()).toEqual({ sayac: 1 });
    expect(b.statusCode).toBe(201);
    expect(b.headers["idempotency-replayed"]).toBe("true");
  });
  it("aynı anahtar farklı gövde 422", async () => {
    const app = await uygulama();
    await app.inject({ method: "POST", url: "/yaz", payload: { x: 1 }, headers: baslik("anahtar-0002") });
    const r = await app.inject({ method: "POST", url: "/yaz", payload: { x: 2 }, headers: baslik("anahtar-0002") });
    expect(r.statusCode).toBe(422);
    expect(r.json().kod).toBe("IDEMPOTENCY_CAKISMASI");
  });
});

describe("X-Istemci-Surum", () => {
  it("eski sürüm 426, yeni sürüm ve başlıksız geçer", async () => {
    const app = await uygulama({ enAzIstemciSurumu: "1.2.0" });
    const eski = await app.inject({ method: "GET", url: "/saglik", headers: { "x-istemci-surum": "1.1.9" } });
    expect(eski.statusCode).toBe(426);
    expect(eski.json()).toEqual({ kod: "ISTEMCI_SURUMU_ESKI", parametreler: { enAzSurum: "1.2.0", gelen: "1.1.9" } });
    expect((await app.inject({ method: "GET", url: "/saglik", headers: { "x-istemci-surum": "1.10.0" } })).statusCode).toBe(200);
    expect((await app.inject({ method: "GET", url: "/saglik" })).statusCode).toBe(200);
  });
});

describe("403 gövdesi izin anahtarını sızdırmaz", () => {
  it("yetkisiz yanıt yalnız {kod, parametreler}; izin adı gövdede yok, günlükte var", async () => {
    const satirlar: string[] = [];
    const app = await uygulama({
      log: { level: "warn", stream: { write: (s: string) => { satirlar.push(s); } } },
    });
    const r = await app.inject({ method: "GET", url: "/korumali", headers: { "x-test-kimlik": "ogrenci" } });
    expect(r.statusCode).toBe(403);
    expect(r.json()).toEqual({ kod: "YETKISIZ", parametreler: {} });
    expect(r.body).not.toContain("iade.goruntule");
    expect(satirlar.join("")).toContain("iade.goruntule");
  });
});

describe("güvenlik başlıkları", () => {
  it("başarı, 404 ve hata yanıtlarında asgari başlıklar var", async () => {
    const app = await uygulama();
    for (const url of ["/saglik", "/yok", "/patlat"]) {
      const r = await app.inject({ method: "GET", url });
      expect(r.headers["x-content-type-options"]).toBe("nosniff");
      expect(r.headers["referrer-policy"]).toBe("no-referrer");
      expect(r.headers["cache-control"]).toBe("no-store");
      expect(r.headers["x-frame-options"]).toBe("DENY");
      expect(String(r.headers["content-security-policy"])).toContain("default-src 'none'");
      expect(r.headers["strict-transport-security"]).toBeUndefined();
    }
  });
  it("hsts yalnız istenince eklenir", async () => {
    const app = await uygulama({ hsts: true });
    const r = await app.inject({ method: "GET", url: "/saglik" });
    expect(r.headers["strict-transport-security"]).toContain("max-age=");
  });
});

describe("istek günlüğü maskeleme", () => {
  it("Authorization, çerez ve hassas sorgu değeri günlüğe düz yazılmaz", async () => {
    const satirlar: string[] = [];
    const app = await uygulama({ log: { level: "info", stream: { write: (s: string) => { satirlar.push(s); } } } });
    await app.inject({
      method: "GET", url: "/saglik?token=GIZLI-SORGU-DEGERI",
      headers: { authorization: "Bearer GIZLI-BELIRTEC", cookie: "sid=GIZLI-CEREZ" },
    });
    const gunluk = satirlar.join("");
    expect(gunluk.length).toBeGreaterThan(0);
    for (const gizli of ["GIZLI-BELIRTEC", "GIZLI-CEREZ", "GIZLI-SORGU-DEGERI"]) {
      expect(gunluk).not.toContain(gizli);
    }
  });
});

describe("idempotency uçuş kilidi", () => {
  it("aynı anahtarla eşzamanlı iki istek: biri işlenir, diğeri 409 IDEMPOTENCY_ISLENIYOR; sonra kayıtlı yanıt", async () => {
    const app = await uygulama();
    let say = 0;
    let birak!: () => void;
    const kapi = new Promise<void>((r) => { birak = r; });
    app.post("/yavas", { config: { izin: "iade.duzenle", idempotent: true } }, async (_i, c) => {
      say += 1;
      await kapi;
      return c.status(201).send({ say });
    });
    const h = { "x-test-kimlik": "finans", "idempotency-key": "yavas-anahtar-1" };
    const ilk = app.inject({ method: "POST", url: "/yavas", payload: { a: 1 }, headers: h });
    await new Promise((r) => setTimeout(r, 50));
    const ikinci = await app.inject({ method: "POST", url: "/yavas", payload: { a: 1 }, headers: h });
    expect(ikinci.statusCode).toBe(409);
    expect(ikinci.json().kod).toBe("IDEMPOTENCY_ISLENIYOR");
    birak();
    expect((await ilk).statusCode).toBe(201);
    const tekrar = await app.inject({ method: "POST", url: "/yavas", payload: { a: 1 }, headers: h });
    expect(tekrar.headers["idempotency-replayed"]).toBe("true");
    expect(say).toBe(1);
  });
  it("sahipsiz kilit süre dolunca düşer; kilit bırakılınca yeniden alınır", async () => {
    let t = 1000;
    const depo = new BellekIdempotencyDeposu(100, () => t);
    expect(await depo.kilitle("k")).toBe(true);
    expect(await depo.kilitle("k")).toBe(false);
    t += 101;
    expect(await depo.kilitle("k")).toBe(true);
    await depo.kilidiBirak("k");
    expect(await depo.kilitle("k")).toBe(true);
  });
});
