import Fastify from "fastify";
import { describe, expect, it } from "vitest";
import { hataIsleyiciKaydet } from "../src/cekirdek/hata-isleyici";
import { istekSiniriKaydet, sinirAnahtari } from "../src/cekirdek/istek-siniri";
import { buildApp } from "../src/app";

describe("genel istek sınırı", () => {
  const kur = (dakikada: number) => {
    const saat = { an: 0 };
    const app = Fastify({ trustProxy: "127.0.0.1" });
    hataIsleyiciKaydet(app);
    istekSiniriKaydet(app, dakikada, () => saat.an);
    app.get("/a", async () => "ok");
    app.get("/dar", { config: { dakikadaEnCok: 1 } }, async () => "ok");
    app.get("/muaf", { config: { sinirMuaf: true } }, async () => "ok");
    const git = (url: string, ip = "1.1.1.1") => app.inject({ url, headers: { "x-forwarded-for": ip } });
    return { git, saat };
  };

  it("sınır aşılınca 429 COK_ISTEK + Retry-After; başka IP etkilenmez; pencere dolunca açılır", async () => {
    const { git, saat } = kur(2);
    saat.an = 15_000;
    expect([(await git("/a")).statusCode, (await git("/a")).statusCode]).toEqual([200, 200]);
    const c = await git("/a");
    expect([c.statusCode, c.json(), c.headers["retry-after"]]).toEqual([429, { kod: "COK_ISTEK", parametreler: { retryAfter: 45 } }, "45"]);
    expect((await git("/a", "2.2.2.2")).statusCode).toBe(200);
    saat.an = 60_000;
    expect((await git("/a")).statusCode).toBe(200);
  });

  it("rotaya özel dar sınır yalnız o rotada; muaf rota sayılmaz; olmayan yol da sayılır", async () => {
    const { git } = kur(4);
    for (let i = 0; i < 10; i++) expect((await git("/muaf")).statusCode).toBe(200);
    expect([(await git("/dar")).statusCode, (await git("/dar")).statusCode, (await git("/a")).statusCode]).toEqual([200, 429, 200]);
    expect([(await git("/yok")).statusCode, (await git("/yok")).statusCode]).toEqual([404, 429]);
  });

  it("IPv6 /64 tek anahtar; IPv4 eşlemesi IPv4 sayılır", () => {
    expect(sinirAnahtari("2001:db8:0:1::5")).toBe(sinirAnahtari("2001:0db8::1:aaaa:bbbb:cccc:dddd"));
    expect(sinirAnahtari("2001:db8:0:1::5")).not.toBe(sinirAnahtari("2001:db8:0:2::5"));
    expect(sinirAnahtari("::ffff:1.2.3.4")).toBe("1.2.3.4");
  });

  it("üretimde ayar verilmese de açık; /saglik muaf", async () => {
    const app = await buildApp({ uretim: true });
    let son = 0;
    for (let i = 0; i < 1201; i++) son = (await app.inject({ url: "/yok" })).statusCode;
    expect(son).toBe(429);
    expect((await app.inject({ url: "/saglik" })).statusCode).toBe(200);
  });
});
