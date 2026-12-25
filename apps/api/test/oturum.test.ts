import { describe, expect, it } from "vitest";
import type { FastifyBaseLogger } from "fastify";
import { basliklariMaskele, GIZLI, guvenilirVekilCoz, kokenListesi, urlMaskele } from "../src/cekirdek/guvenlik";
import { gelistirmeOrtamiMi, uretimOrtamiMi } from "../src/cekirdek/ortam";
import { buildApp } from "../src/app";
import type { Depolar } from "../src/depolar";
import { kodOzeti, kodUret, ozetlerEsit, rastgeleBelirtec, sha256 } from "../src/moduller/kimlik/belirtec";
import { cerezOku, OTURUM_CEREZI, oturumCereziSil, oturumCereziYaz } from "../src/moduller/kimlik/cerez";
import { GelistirmeKodGonderici, type KodGonderici, kodGondericiOlustur, KodGonderimHatasi, SmsKodGonderici } from "../src/moduller/kimlik/kod-gonderici";
import { parolaDogrula, parolaOzetle } from "../src/moduller/kimlik/parola";

const UCUZ = { N: 2 ** 10, r: 8, p: 1 };

describe("parola (scrypt)", () => {
  it("doğru parola geçer, yanlış geçmez, parametreler özetle saklanır", async () => {
    const o = await parolaOzetle("Gizli-123", UCUZ);
    expect(o).toMatch(/^scrypt\$1024\$8\$1\$[\w-]+\$[\w-]+$/);
    expect(o).not.toContain("Gizli-123");
    expect(await parolaDogrula("Gizli-123", o)).toBe(true);
    expect(await parolaDogrula("gizli-123", o)).toBe(false);
  });
  it("varsayılan parametreler ve aynı parolaya farklı tuz", async () => {
    const a = await parolaOzetle("x");
    expect(a.startsWith("scrypt$65536$8$2$")).toBe(true);
    expect(await parolaDogrula("x", a)).toBe(true);
    expect(await parolaOzetle("x", UCUZ)).not.toBe(await parolaOzetle("x", UCUZ));
  });
  it("Unicode bileşik/ayrışık yazım aynı paroladır", async () => {
    const o = await parolaOzetle("şifré".normalize("NFC"), UCUZ);
    expect(await parolaDogrula("şifré".normalize("NFD"), o)).toBe(true);
  });
  it("bozuk veya aşırı parametreli kayıt false döner, hata atmaz", async () => {
    for (const k of ["", "duz-parola", "scrypt$1$8$1$AAAA$AAAA", "scrypt$1048576000$8$1$AAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAA", "scrypt$1023$8$1$AAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAA"]) {
      expect(await parolaDogrula("x", k), k).toBe(false);
    }
  });
});

describe("belirteç ve kod", () => {
  it("kod 6 hane, belirteç en az 256 bit ve benzersiz", () => {
    for (let i = 0; i < 50; i++) expect(kodUret()).toMatch(/^\d{6}$/);
    expect(rastgeleBelirtec().length).toBeGreaterThanOrEqual(43);
    expect(rastgeleBelirtec()).not.toBe(rastgeleBelirtec());
  });
  it("özetler hex-64; kod özeti bilete bağlı; karşılaştırma doğru", () => {
    expect(sha256("a")).toMatch(/^[0-9a-f]{64}$/);
    expect(kodOzeti("bilet-1", "123456")).toMatch(/^[0-9a-f]{64}$/);
    expect(kodOzeti("bilet-1", "123456")).not.toBe(kodOzeti("bilet-2", "123456"));
    expect(ozetlerEsit("ab", "ab")).toBe(true);
    expect(ozetlerEsit("ab", "ac")).toBe(false);
    expect(ozetlerEsit("ab", "abc")).toBe(false);
  });
});

describe("çerez", () => {
  it("okuma: ad eşleşir, boş değer yok sayılır", () => {
    expect(cerezOku(`a=1; ${OTURUM_CEREZI}=deger; b=2`, OTURUM_CEREZI)).toBe("deger");
    expect(cerezOku(`x${OTURUM_CEREZI}=deger`, OTURUM_CEREZI)).toBeUndefined();
    expect(cerezOku(`${OTURUM_CEREZI}=`, OTURUM_CEREZI)).toBeUndefined();
    expect(cerezOku(undefined, OTURUM_CEREZI)).toBeUndefined();
  });
  it("bayraklar: HttpOnly, SameSite=Lax, Path; Secure yalnız üretimde; silme Max-Age=0", () => {
    const g = oturumCereziYaz("b", 60, false);
    expect(g).toContain("HttpOnly");
    expect(g).toContain("SameSite=Lax");
    expect(g).toContain("Path=/");
    expect(g).toContain("Max-Age=60");
    expect(g).not.toContain("Secure");
    expect(oturumCereziYaz("b", 60, true)).toContain("; Secure");
    expect(oturumCereziSil(true)).toContain("Max-Age=0");
  });
});

describe("üretimde geliştirme göndericisi reddi", () => {
  const sahteDepolar = {} as Depolar;
  const sahteSql = {} as never;

  it("ortam algısı", () => {
    expect(uretimOrtamiMi({ NODE_ENV: "production" })).toBe(true);
    expect(uretimOrtamiMi({ NODE_ENV: " Production " })).toBe(true);
    expect(uretimOrtamiMi({ NODE_ENV: "development" })).toBe(false);
    expect(uretimOrtamiMi({ NODE_ENV: "test" })).toBe(false);
    expect(gelistirmeOrtamiMi({ NODE_ENV: "development" })).toBe(true);
    // Güvenli varsayılan: açıkça geliştirme denmedikçe üretim sayılır.
    for (const NODE_ENV of [undefined, "", "prod", "staging", "productıon", "Development", " development ", "dev"]) {
      expect(uretimOrtamiMi({ NODE_ENV }), String(NODE_ENV)).toBe(true);
      expect(gelistirmeOrtamiMi({ NODE_ENV }), String(NODE_ENV)).toBe(false);
    }
  });
  it("gönderici yalnız development/test ile oluşturulur", () => {
    for (const NODE_ENV of [undefined, "staging", "prod"]) {
      expect(() => new GelistirmeKodGonderici({ NODE_ENV }), String(NODE_ENV)).toThrow(/geliştirme kod göndericisi/);
    }
    expect(new GelistirmeKodGonderici({ NODE_ENV: "test" }).yalnizGelistirme).toBe(true);
    expect(() => new GelistirmeKodGonderici({ NODE_ENV: "production" })).toThrow(/geliştirme kod göndericisi/);
    expect(() => kodGondericiOlustur({ NODE_ENV: "production" })).toThrow(/sunucu açılmaz/);
    expect(kodGondericiOlustur({ NODE_ENV: "development" }).yalnizGelistirme).toBe(true);
  });
  it("buildApp üretimde geliştirme göndericisiyle açılmaz; gerçek gönderici açılır", async () => {
    const gelistirme = new GelistirmeKodGonderici({ NODE_ENV: "development" });
    await expect(buildApp({ uretim: true, depolar: sahteDepolar, oturum: { gonderici: gelistirme, sql: sahteSql } })).rejects.toThrow(/sunucu açılmaz/);
    const gercek: KodGonderici = { yalnizGelistirme: false, gonder: async () => {} };
    const app = await buildApp({ uretim: true, depolar: sahteDepolar, oturum: { gonderici: gercek, sql: sahteSql } });
    expect((await app.inject({ method: "GET", url: "/saglik" })).statusCode).toBe(200);
  });
  describe("SmsKodGonderici (test çifti; ağa çıkılmaz)", () => {
    const TELEFON = "0555 123 45 67";
    const gonderim = { kullaniciId: "k1", telefon: TELEFON, kod: "004217", amac: "giris" as const, bitisAt: new Date() };
    const yakalayan = () => {
      const satirlar: unknown[] = [];
      const yaz = (...a: unknown[]) => { satirlar.push(a); };
      return { satirlar, gunluk: { info: yaz, warn: yaz, error: yaz } as unknown as FastifyBaseLogger };
    };

    it("metin birebir, telefon E.164, üretimde kullanılabilir; günlüğe kod ve telefon yazılmaz", async () => {
      const giden: [string, string][] = [];
      const { satirlar, gunluk } = yakalayan();
      const g = new SmsKodGonderici({ gonder: async (t, m) => { giden.push([t, m]); } });
      expect(g.yalnizGelistirme).toBe(false);
      await g.gonder(gonderim, gunluk);
      expect(giden).toEqual([["+905551234567", "Akademi giriş kodunuz: 004217. Kimseyle paylaşmayın."]]);
      expect(satirlar).toEqual([]);
    });

    it("sağlayıcı hatası ayrıntısız hataya döner; ileti, telefon ve kod günlüğe de hataya da geçmez", async () => {
      const { satirlar, gunluk } = yakalayan();
      const g = new SmsKodGonderici({ gonder: async (t, m) => { throw new Error(`saglayici reddetti ${t} ${m}`); } });
      const hata = await g.gonder(gonderim, gunluk).catch((e: unknown) => e);
      expect(hata).toBeInstanceOf(KodGonderimHatasi);
      const metin = JSON.stringify([String(hata), (hata as Error).stack, (hata as Error).cause, satirlar]);
      for (const gizli of ["004217", "5551234567", "saglayici reddetti", "paylaşmayın"]) expect(metin).not.toContain(gizli);
    });

    it("numara yok ya da çevrilemez: sağlayıcı çağrılmaz", async () => {
      let cagri = 0;
      const g = new SmsKodGonderici({ gonder: async () => { cagri++; } });
      for (const telefon of [null, "", "abc", "02125551234"]) {
        await expect(g.gonder({ ...gonderim, telefon }, yakalayan().gunluk)).rejects.toBeInstanceOf(KodGonderimHatasi);
      }
      expect(cagri).toBe(0);
    });

    it("üretimde sağlayıcı yoksa oluşturulamaz (bugünkü davranış); sağlayıcıyla SMS", () => {
      expect(() => kodGondericiOlustur({ NODE_ENV: "production" })).toThrow(/sunucu açılmaz/);
      expect(() => kodGondericiOlustur({})).toThrow(/sunucu açılmaz/);
      expect(kodGondericiOlustur({ NODE_ENV: "production" }, { gonder: async () => {} })).toBeInstanceOf(SmsKodGonderici);
      expect(kodGondericiOlustur({ NODE_ENV: "test" })).toBeInstanceOf(GelistirmeKodGonderici);
    });
  });

  it("kod yalnız günlüğe gider; telefon yazılmaz", async () => {
    const satirlar: unknown[] = [];
    const gunluk = { info: (o: unknown) => { satirlar.push(o); } } as unknown as FastifyBaseLogger;
    await new GelistirmeKodGonderici({ NODE_ENV: "test" }).gonder({ kullaniciId: "k1", telefon: "905000000000", kod: "000111", amac: "giris", bitisAt: new Date() }, gunluk);
    expect(JSON.stringify(satirlar)).toContain("000111");
    expect(JSON.stringify(satirlar)).not.toContain("905000000000");
  });
});

describe("CSRF: çerezli durum değiştiren istek", () => {
  async function uygulama() {
    const app = await buildApp({ kimlikCozucu: () => ({ kullaniciId: "k", turler: ["ogrenci"] }) });
    app.post("/yaz", { config: { oturumGerekli: true } }, async () => ({ ok: true }));
    app.get("/oku", { config: { oturumGerekli: true } }, async () => ({ ok: true }));
    return app;
  }
  const cerez = { cookie: `${OTURUM_CEREZI}=b` };

  it("X-Istemci yoksa 403, varsa geçer", async () => {
    const app = await uygulama();
    const yok = await app.inject({ method: "POST", url: "/yaz", headers: cerez });
    expect(yok.statusCode).toBe(403);
    expect(yok.json()).toEqual({ kod: "ISTEMCI_BASLIGI_GEREKLI", parametreler: {} });
    const bos = await app.inject({ method: "POST", url: "/yaz", headers: { ...cerez, "x-istemci": " " } });
    expect(bos.statusCode).toBe(403);
    expect((await app.inject({ method: "POST", url: "/yaz", headers: { ...cerez, "x-istemci": "web" } })).statusCode).toBe(200);
  });
  it("okuma, çerezsiz ve Bearer istekler başlık istemez; Bearer çerezi etkisizleştirir", async () => {
    const app = await uygulama();
    expect((await app.inject({ method: "GET", url: "/oku", headers: cerez })).statusCode).toBe(200);
    expect((await app.inject({ method: "POST", url: "/yaz" })).statusCode).toBe(200);
    expect((await app.inject({ method: "POST", url: "/yaz", headers: { authorization: "Bearer x" } })).statusCode).toBe(200);
    expect((await app.inject({ method: "POST", url: "/yaz", headers: { ...cerez, authorization: "Bearer x" } })).statusCode).toBe(200);
    // "Bearer" olmayan şema atlatma sayılmaz
    expect((await app.inject({ method: "POST", url: "/yaz", headers: { ...cerez, authorization: "Basic x" } })).statusCode).toBe(403);
  });
  it("bilinmeyen rotada da uygulanır", async () => {
    const app = await uygulama();
    expect((await app.inject({ method: "POST", url: "/yok", headers: cerez })).statusCode).toBe(403);
  });
  it("Origin varsa izin listesiyle karşılaştırılır: izinsiz 403 KOKEN_REDDEDILDI; Bearer ve çerezsiz istek muaf", async () => {
    const KOKEN = "http://localhost:5173";
    const app = await buildApp({ webKokenleri: [KOKEN], mobilKokenleri: ["capacitor://localhost"], kimlikCozucu: () => ({ kullaniciId: "k", turler: ["ogrenci"] }) });
    app.post("/yaz", { config: { oturumGerekli: true } }, async () => ({ ok: true }));
    const yaz = (headers: Record<string, string>) => app.inject({ method: "POST", url: "/yaz", headers });
    const b = { ...cerez, "x-istemci": "web" };
    expect((await yaz({ ...b, origin: KOKEN })).statusCode).toBe(200);
    expect((await yaz(b)).statusCode).toBe(200);
    for (const origin of ["http://kotu.test", "null", `${KOKEN}/`, "capacitor://localhost"]) {
      const r = await yaz({ ...b, origin });
      expect(r.statusCode, origin).toBe(403);
      expect(r.json().kod, origin).toBe("KOKEN_REDDEDILDI");
    }
    expect((await yaz({ origin: "http://kotu.test" })).statusCode).toBe(200);
    expect((await yaz({ authorization: "Bearer x", origin: "http://kotu.test" })).statusCode).toBe(200);
  });
});

describe("TRUST_PROXY", () => {
  it("üretimde boş değer açılışı durdurur; geliştirmede yok sayılır", () => {
    for (const ham of [undefined, "", "   "]) {
      expect(() => guvenilirVekilCoz(ham, true), String(ham)).toThrow(/TRUST_PROXY/);
      expect(guvenilirVekilCoz(ham, false), String(ham)).toBeUndefined();
    }
  });
  it("yok: bilinçli doğrudan yayın, her ortamda vekil yok; diğer değerler aynen geçer", () => {
    for (const uretim of [true, false]) {
      expect(guvenilirVekilCoz("yok", uretim)).toBeUndefined();
      expect(guvenilirVekilCoz(" YOK ", uretim)).toBeUndefined();
      expect(guvenilirVekilCoz("loopback", uretim)).toBe("loopback");
    }
  });
  it("köken listesi virgülle ayrılır, boşluk ve boş öğe atılır", () => {
    expect(kokenListesi(" http://a.test , ,capacitor://localhost")).toEqual(["http://a.test", "capacitor://localhost"]);
    expect(kokenListesi("")).toEqual([]);
  });
});

describe("günlük maskesi", () => {
  it("belirteç, bilet ve e-posta adları sorguda ve başlıkta gizlenir", () => {
    expect(urlMaskele("/x?belirtec=a&girisBileti=b&eposta=c&sayfa=2")).toBe(`/x?belirtec=${GIZLI}&girisBileti=${GIZLI}&eposta=${GIZLI}&sayfa=2`);
    expect(basliklariMaskele({ "x-belirtec": "a", "x-giris-bileti": "b", "x-eposta": "c", "x-istemci": "web" })).toEqual({
      "x-belirtec": GIZLI, "x-giris-bileti": GIZLI, "x-eposta": GIZLI, "x-istemci": "web",
    });
  });
});

describe("yetki: oturumGerekli ve yenidenDogrulama", () => {
  it("oturum yok 401 OTURUM_YOK; yeniden doğrulama alanı yoksa veya false ise 403", async () => {
    const kimlikler: Record<string, unknown> = {
      taze: { kullaniciId: "a", turler: ["ogrenci"], yenidenDogrulamaGecerli: true },
      bayat: { kullaniciId: "a", turler: ["ogrenci"], yenidenDogrulamaGecerli: false },
      alansiz: { kullaniciId: "a", turler: ["ogrenci"] },
    };
    const app = await buildApp({
      kimlikCozucu: (i) => (kimlikler[String(i.headers["x-k"])] as never) ?? null,
    });
    app.get("/ben", { config: { oturumGerekli: true } }, async () => ({ ok: true }));
    app.get("/hassas", { config: { oturumGerekli: true, yenidenDogrulama: true } }, async () => ({ ok: true }));
    const yok = await app.inject({ method: "GET", url: "/ben" });
    expect(yok.statusCode).toBe(401);
    expect(yok.json().kod).toBe("OTURUM_YOK");
    expect((await app.inject({ method: "GET", url: "/hassas", headers: { "x-k": "taze" } })).statusCode).toBe(200);
    for (const k of ["bayat", "alansiz"]) {
      const r = await app.inject({ method: "GET", url: "/hassas", headers: { "x-k": k } });
      expect(r.statusCode).toBe(403);
      expect(r.json().kod).toBe("YENIDEN_DOGRULAMA_GEREKLI");
    }
  });
});

describe("istemci IP (hız sınırı anahtarı)", () => {
  async function ipDon(guvenilirVekil?: string) {
    const app = await buildApp({ guvenilirVekil });
    app.get("/ip", { config: { acik: true } }, async (i) => ({ ip: i.ip }));
    return app;
  }
  const istek = { method: "GET", url: "/ip", remoteAddress: "127.0.0.1", headers: { "x-forwarded-for": "203.0.113.9" } } as const;
  it("vekil tanımsızsa X-Forwarded-For yok sayılır (sahteleyerek sınır atlatılamaz)", async () => {
    expect((await (await ipDon()).inject(istek)).json().ip).toBe("127.0.0.1");
  });
  it("güvenilen vekil arkasında gerçek IP görülür; başka adresten gelen başlık yok sayılır", async () => {
    const app = await ipDon("loopback");
    expect((await app.inject(istek)).json().ip).toBe("203.0.113.9");
    expect((await app.inject({ ...istek, remoteAddress: "198.51.100.1" })).json().ip).toBe("198.51.100.1");
  });
});

describe("CORS (WEB_ORIGIN)", () => {
  const KOKEN = "http://localhost:5173";
  it("izinli köken: kimlik bilgili başlıklar ve ön kontrol 204; X-Istemci izinli", async () => {
    const app = await buildApp({ webKokenleri: [KOKEN] });
    const on = await app.inject({
      method: "OPTIONS", url: "/oturum/giris",
      headers: { origin: KOKEN, "access-control-request-method": "POST", "access-control-request-headers": "x-istemci" },
    });
    expect(on.statusCode).toBe(204);
    expect(on.headers["access-control-allow-origin"]).toBe(KOKEN);
    expect(on.headers["access-control-allow-credentials"]).toBe("true");
    expect(String(on.headers["access-control-allow-headers"])).toContain("X-Istemci");
    const r = await app.inject({ method: "GET", url: "/saglik", headers: { origin: KOKEN } });
    expect(r.headers["access-control-allow-origin"]).toBe(KOKEN);
  });
  it("izinsiz köken ve boş liste başlık almaz", async () => {
    const app = await buildApp({ webKokenleri: [KOKEN] });
    const r = await app.inject({
      method: "OPTIONS", url: "/saglik",
      headers: { origin: "https://kotu.example", "access-control-request-method": "POST" },
    });
    expect(r.headers["access-control-allow-origin"]).toBeUndefined();
    const bos = await (await buildApp()).inject({ method: "GET", url: "/saglik", headers: { origin: KOKEN } });
    expect(bos.headers["access-control-allow-origin"]).toBeUndefined();
  });
  it("mobil köken CORS alır ama kimlik bilgisi (çerez) izni almaz", async () => {
    const app = await buildApp({ mobilKokenleri: ["capacitor://localhost"] });
    const r = await app.inject({ method: "GET", url: "/saglik", headers: { origin: "capacitor://localhost" } });
    expect(r.headers["access-control-allow-origin"]).toBe("capacitor://localhost");
    expect(r.headers["access-control-allow-credentials"]).toBeUndefined();
  });
});
