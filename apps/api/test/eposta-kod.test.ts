import type { FastifyBaseLogger } from "fastify";
import { describe, expect, it } from "vitest";
import { EpostaAyariHatasi, epostaKodGondericiOlustur, gonderenCoz, smtpAyariCoz, SmtpEpostaSaglayici } from "../src/moduller/kimlik/eposta-saglayici";
import { EPOSTA_KOD_KONUSU, EpostaKodGonderici, epostaKodMetni, type EpostaSaglayici, gonderilebilirEpostaMi, kodGondericiOlustur, KodGonderimHatasi, type KodGonderimi } from "../src/moduller/kimlik/kod-gonderici";

const yakalayan = () => {
  const satirlar: unknown[] = [];
  const yaz = (...a: unknown[]) => { satirlar.push(a); };
  return { satirlar, gunluk: { info: yaz, warn: yaz, error: yaz } as unknown as FastifyBaseLogger };
};
const SIMDI = new Date("2026-11-23T12:00:00Z");
const gonderim = (ek: Partial<KodGonderimi> = {}): KodGonderimi => ({
  kullaniciId: "k1", telefon: null, eposta: "ayse@ornek.test", kod: "482913", amac: "giris", bitisAt: new Date(SIMDI.getTime() + 5 * 60_000), ...ek,
});

describe("e-posta kodu (karar 46)", () => {
  describe("gonderilebilirEpostaMi", () => {
    it("geçerli adresler", () => {
      for (const e of ["a@b.co", "ayşe.yılmaz@ornek.com.tr", "a+etiket@b.com"]) expect(gonderilebilirEpostaMi(e), e).toBe(true);
    });
    it("başlık enjeksiyonu, boşluk, iki @, alan adında nokta yok, boş ve null reddedilir", () => {
      for (const e of ["a@b.co\r\nBcc: x@y.z", "a@b.co\nBcc: x@y.z", "a b@c.de", "a@@b.co", "a@b", "@b.co", "a@.co", "a@b.", "", "a<b>@c.de", "a@b.co,c@d.ef", 'a"@b.co']) {
        expect(gonderilebilirEpostaMi(e), JSON.stringify(e)).toBe(false);
      }
      expect(gonderilebilirEpostaMi(null)).toBe(false);
      expect(gonderilebilirEpostaMi(undefined)).toBe(false);
      expect(gonderilebilirEpostaMi("a".repeat(250) + "@b.co")).toBe(false);
    });
  });

  describe("epostaKodMetni", () => {
    it("kod ve süre var; bağlantı yok", () => {
      const m = epostaKodMetni("482913", 5);
      expect(m).toContain("Akademi giriş kodunuz: 482913");
      expect(m).toContain("5 dakika");
      expect(m).not.toMatch(/https?:|www\./i);
    });
  });

  describe("EpostaKodGonderici (sahte taşıyıcı; ağa çıkılmaz)", () => {
    it("üretimde kullanılabilir; konu ve metin doğru, kime = giriş e-postası; günlüğe hiçbir şey yazılmaz", async () => {
      const giden: [string, string, string][] = [];
      const { satirlar, gunluk } = yakalayan();
      const g = new EpostaKodGonderici({ gonder: async (k, s, m) => { giden.push([k, s, m]); } }, () => SIMDI);
      expect(g.yalnizGelistirme).toBe(false);
      await g.gonder(gonderim(), gunluk);
      expect(giden).toHaveLength(1);
      expect(giden[0]![0]).toBe("ayse@ornek.test");
      expect(giden[0]![1]).toBe(EPOSTA_KOD_KONUSU);
      expect(giden[0]![2]).toBe(epostaKodMetni("482913", 5));
      expect(satirlar).toEqual([]);
    });

    it("geçerlilik süresi iletide gerçek bitişten hesaplanır (en az 1 dakika)", async () => {
      const giden: string[] = [];
      const g = new EpostaKodGonderici({ gonder: async (_k, _s, m) => { giden.push(m); } }, () => SIMDI);
      await g.gonder(gonderim({ bitisAt: new Date(SIMDI.getTime() + 10 * 60_000) }), yakalayan().gunluk);
      await g.gonder(gonderim({ bitisAt: new Date(SIMDI.getTime() + 5_000) }), yakalayan().gunluk);
      expect(giden[0]).toContain("10 dakika");
      expect(giden[1]).toContain("1 dakika");
    });

    it("taşıyıcı hatası ayrıntısız hataya döner; adres, kod ve ileti hataya da günlüğe de geçmez", async () => {
      const { satirlar, gunluk } = yakalayan();
      const g = new EpostaKodGonderici({ gonder: async (k, _s, m) => { throw new Error(`smtp reddetti ${k} ${m} parola=GIZLI`); } });
      const hata = await g.gonder(gonderim(), gunluk).catch((e: unknown) => e);
      expect(hata).toBeInstanceOf(KodGonderimHatasi);
      const metin = JSON.stringify([String(hata), (hata as Error).stack, (hata as Error).cause, satirlar]);
      for (const gizli of ["482913", "ayse@ornek.test", "smtp reddetti", "GIZLI"]) expect(metin).not.toContain(gizli);
    });

    it("geçersiz ya da boş adres: taşıyıcı çağrılmaz", async () => {
      let cagri = 0;
      const g = new EpostaKodGonderici({ gonder: async () => { cagri++; } });
      for (const eposta of [null, undefined, "", "a@b", "a@b.co\r\nBcc: x@y.z"]) {
        await expect(g.gonder(gonderim({ eposta }), yakalayan().gunluk)).rejects.toBeInstanceOf(KodGonderimHatasi);
      }
      expect(cagri).toBe(0);
    });

    it("hedefVar: yalnız gönderilebilir e-posta; telefon önemsiz. Neden 'eposta_yok'", () => {
      const g = new EpostaKodGonderici({ gonder: async () => {} });
      expect(g.hedefVar({ telefon: null, eposta: "a@b.co" })).toBe(true);
      expect(g.hedefVar({ telefon: "+905551234567", eposta: null })).toBe(false);
      expect(g.hedefVar({ telefon: "+905551234567", eposta: "a b@c.de" })).toBe(false);
      expect(g.hedefYokNedeni).toBe("eposta_yok");
    });

    it("veli kanalı (13-17, kendi numarası yok): hedefVar false ve gonder reddeder; kod e-postaya gitmez (karar 04/46)", async () => {
      let cagri = 0;
      const g = new EpostaKodGonderici({ gonder: async () => { cagri++; } });
      expect(g.hedefVar({ telefon: "+905551234567", eposta: "a@b.co", kanal: "veli" })).toBe(false);
      expect(g.hedefVar({ telefon: "+905551234567", eposta: "a@b.co", kanal: "kendi" })).toBe(true);
      await expect(g.gonder(gonderim({ eposta: "a@b.co", kanal: "veli" }), yakalayan().gunluk)).rejects.toBeInstanceOf(KodGonderimHatasi);
      expect(cagri).toBe(0);
    });
  });

  describe("SmtpEpostaSaglayici", () => {
    it("gönderen, alıcı, konu ve düz metni taşıyıcıya aynen verir", async () => {
      const ilet: unknown[] = [];
      const s: EpostaSaglayici = new SmtpEpostaSaglayici({ sendMail: async (i) => { ilet.push(i); } }, "Akademi <no-reply@ornek.test>");
      await s.gonder("ayse@ornek.test", "Konu", "Metin");
      expect(ilet).toEqual([{ from: "Akademi <no-reply@ornek.test>", to: "ayse@ornek.test", subject: "Konu", text: "Metin" }]);
    });
  });

  describe("smtpAyariCoz", () => {
    it("smtp:// varsayılan 587 + STARTTLS zorunlu; smtps:// 465 + doğrudan TLS", () => {
      expect(smtpAyariCoz("smtp://k:p@posta.ornek.test")).toEqual({ host: "posta.ornek.test", port: 587, secure: false, requireTLS: true, auth: { user: "k", pass: "p" } });
      expect(smtpAyariCoz("smtps://k:p@posta.ornek.test")).toEqual({ host: "posta.ornek.test", port: 465, secure: true, requireTLS: false, auth: { user: "k", pass: "p" } });
      expect(smtpAyariCoz("smtp://posta.ornek.test:2525")).toEqual({ host: "posta.ornek.test", port: 2525, secure: false, requireTLS: true });
    });
    it("yüzde kodlu kullanıcı adı ve parola çözülür", () => {
      const a = smtpAyariCoz("smtp://no-reply%40ornek.test:p%40r%3Aola%2F1@posta.ornek.test");
      expect(a.auth).toEqual({ user: "no-reply@ornek.test", pass: "p@r:ola/1" });
    });
    it("geçersizler reddedilir; hata iletisinde adres ve parola yoktur", () => {
      const hatalar: unknown[] = [];
      for (const url of ["", "posta.ornek.test", "http://k:GIZLIPAROLA@posta.ornek.test", "smtp://k:GIZLIPAROLA@", "smtp://k:GIZLIPAROLA@posta.ornek.test:99999", "smtp://k:%E0%A4%A@posta.ornek.test"]) {
        try { smtpAyariCoz(url); hatalar.push(`kabul edildi: ${url}`); }
        catch (e) { expect(e).toBeInstanceOf(EpostaAyariHatasi); hatalar.push((e as Error).message); }
      }
      expect(hatalar.filter((h) => String(h).startsWith("kabul"))).toEqual([]);
      const hepsi = hatalar.join("|");
      expect(hepsi).not.toContain("GIZLIPAROLA");
      expect(hepsi).not.toContain("posta.ornek.test");
    });
  });

  describe("gonderenCoz", () => {
    it("düz adres ve 'Ad <adres>' biçimi", () => {
      expect(gonderenCoz("no-reply@ornek.test")).toBe("no-reply@ornek.test");
      expect(gonderenCoz("  Akademi <no-reply@ornek.test> ")).toBe("Akademi <no-reply@ornek.test>");
      expect(gonderenCoz("<no-reply@ornek.test>")).toBe("no-reply@ornek.test");
    });
    it("geçersiz adres ve başlık enjeksiyonu reddedilir", () => {
      for (const d of ["", "Akademi", "Akademi <yok>", "a@b.co\r\nBcc: x@y.z", "Ad\r\nBcc: x@y.z <a@b.co>", "<a@b.co> <c@d.ef>"]) {
        expect(() => gonderenCoz(d), JSON.stringify(d)).toThrow(EpostaAyariHatasi);
      }
    });
  });

  describe("epostaKodGondericiOlustur", () => {
    it("ikisi de yok: null (çağıran SMS/geliştirme yoluna düşer)", () => {
      expect(epostaKodGondericiOlustur({})).toBeNull();
      expect(epostaKodGondericiOlustur({ SMTP_URL: " ", EPOSTA_GONDEREN: "" })).toBeNull();
    });
    it("yalnız biri verilirse hata: yarım yapılandırma sessizce yanlış kanala düşmez", () => {
      expect(() => epostaKodGondericiOlustur({ SMTP_URL: "smtp://k:p@h.test" })).toThrow(/birlikte/);
      expect(() => epostaKodGondericiOlustur({ EPOSTA_GONDEREN: "a@b.co" })).toThrow(/birlikte/);
    });
    it("ikisi de geçerliyse EpostaKodGonderici (üretimde de kullanılabilir); ağa çıkılmaz", () => {
      const g = epostaKodGondericiOlustur({ NODE_ENV: "production", SMTP_URL: "smtp://k:p@h.test", EPOSTA_GONDEREN: "Akademi <no-reply@ornek.test>" });
      expect(g).toBeInstanceOf(EpostaKodGonderici);
      expect(g!.yalnizGelistirme).toBe(false);
    });
    it("geçersiz değer sunucu açılışını durdurur", () => {
      expect(() => epostaKodGondericiOlustur({ SMTP_URL: "http://h.test", EPOSTA_GONDEREN: "a@b.co" })).toThrow(EpostaAyariHatasi);
      expect(() => epostaKodGondericiOlustur({ SMTP_URL: "smtp://h.test", EPOSTA_GONDEREN: "yok" })).toThrow(EpostaAyariHatasi);
    });
    it("mevcut davranış bozulmadı: üretimde e-posta da SMS de yoksa kod göndericisi oluşturulamaz", () => {
      expect(epostaKodGondericiOlustur({ NODE_ENV: "production" }) ?? null).toBeNull();
      expect(() => kodGondericiOlustur({ NODE_ENV: "production" })).toThrow(/sunucu açılmaz/);
    });
  });
});
