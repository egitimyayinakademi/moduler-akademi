import { createDecipheriv, createECDH, createHmac, createPublicKey, verify } from "node:crypto";
import { iletimAdresiGecerli } from "@akademi/shared";
import { describe, expect, it, vi } from "vitest";
import { bildirimKanallari, epostaKanali, pushKimligi } from "../src/moduller/bildirim/kanal-ayari";
import { EN_COK_GOVDE, govdeSifrele, pushGonder, vapidBasligi } from "../src/moduller/bildirim/push";

const b = (s: string) => Buffer.from(s, "base64url");
/** RFC 8291 ek A örneği. */
const RFC = {
  metin: "When I grow up, I want to be a watermelon",
  sunucuOzel: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
  cihazOzel: "q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94",
  cihazAcik: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
  gizli: "BTBZMqHH6r4Tts7J_aSIgg",
  tuz: "DGv6ra1nlYgDCS1FRnbzlw",
  govde: "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
};
const anahtar = () => { const e = createECDH("prime256v1"); e.generateKeys(); return { VAPID_ACIK: e.getPublicKey("base64url"), VAPID_GIZLI: Buffer.concat([Buffer.alloc(32), e.getPrivateKey()]).subarray(-32).toString("base64url"), VAPID_ILETISIM: "mailto:bilgi@ornek.test" }; };

/** Cihazın yaptığı: gövdeyi kendi özel anahtarıyla açar. */
function cihazAc(govde: Buffer, ozel: string, acik: string, gizli: string): string {
  const h = (k: Buffer, v: Buffer) => createHmac("sha256", k).update(v).digest();
  const tuz = govde.subarray(0, 16); const gonderen = govde.subarray(21, 21 + govde[20]!); const sifreli = govde.subarray(21 + govde[20]!);
  const e = createECDH("prime256v1"); e.setPrivateKey(b(ozel));
  const ikm = h(h(b(gizli), e.computeSecret(gonderen)), Buffer.concat([Buffer.from("WebPush: info\0"), b(acik), gonderen, Buffer.from([1])]));
  const prk = h(tuz, ikm);
  const d = createDecipheriv("aes-128-gcm", h(prk, Buffer.from("Content-Encoding: aes128gcm\0\x01")).subarray(0, 16), h(prk, Buffer.from("Content-Encoding: nonce\0\x01")).subarray(0, 12));
  d.setAuthTag(sifreli.subarray(-16));
  const acikMetin = Buffer.concat([d.update(sifreli.subarray(0, -16)), d.final()]);
  expect(acikMetin.at(-1)).toBe(2);
  return acikMetin.subarray(0, -1).toString();
}

describe("tarayıcı bildirimi şifrelemesi", () => {
  it("RFC 8291 ek A örneğiyle birebir aynı gövdeyi üretir", () => {
    const g = govdeSifrele(Buffer.from(RFC.metin), { acikAnahtar: RFC.cihazAcik, gizli: RFC.gizli }, { tuz: b(RFC.tuz), ozelAnahtar: b(RFC.sunucuOzel) });
    expect(g.toString("base64url")).toBe(RFC.govde);
  });
  it("her gönderimde farklı şifrelenir, cihaz açar; çok uzun gövde reddedilir", () => {
    const a = { acikAnahtar: RFC.cihazAcik, gizli: RFC.gizli };
    const [x, y] = [govdeSifrele(Buffer.from("İptal edildi"), a), govdeSifrele(Buffer.from("İptal edildi"), a)];
    expect(x.equals(y)).toBe(false);
    expect(cihazAc(x, RFC.cihazOzel, RFC.cihazAcik, RFC.gizli)).toBe("İptal edildi");
    expect(() => govdeSifrele(Buffer.alloc(EN_COK_GOVDE + 1), a)).toThrow();
  });
  it("VAPID başlığı: hedefin kökeni, 24 saatten kısa süre ve doğrulanabilir imza", () => {
    const o = anahtar(); const v = pushKimligi(o)!;
    const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(vapidBasligi(v, "https://fcm.googleapis.com/fcm/send/abc", 1000))!;
    expect(JSON.parse(b(m[2]!).toString())).toEqual({ aud: "https://fcm.googleapis.com", exp: 1000 + 43200, sub: "mailto:bilgi@ornek.test" });
    expect(m[4]).toBe(o.VAPID_ACIK);
    const p = b(o.VAPID_ACIK);
    const pub = createPublicKey({ key: { kty: "EC", crv: "P-256", x: p.subarray(1, 33).toString("base64url"), y: p.subarray(33).toString("base64url") }, format: "jwk" });
    expect(verify("sha256", Buffer.from(`${m[1]}.${m[2]}`), { key: pub, dsaEncoding: "ieee-p1363" }, b(m[3]!))).toBe(true);
  });
  it("yanıt kodları: 201 tamam, 404/410 abonelik ölmüş, 429/500 tekrar; yönlendirme izlenmez", async () => {
    const v = pushKimligi(anahtar())!; const a = { adres: "https://fcm.googleapis.com/x", acikAnahtar: RFC.cihazAcik, gizli: RFC.gizli };
    for (const [kod, beklenen] of [[201, "tamam"], [404, "oldu"], [410, "oldu"], [429, "tekrar"], [500, "tekrar"]] as const) {
      const f = vi.fn(async (_u: string, _s: RequestInit) => new Response(null, { status: kod }));
      expect(await pushGonder(v, a, { b: "x" }, f as unknown as typeof fetch)).toBe(beklenen);
      expect(f.mock.calls[0]![1]).toMatchObject({ redirect: "error", method: "POST" });
    }
  });
});

describe("iletim ayarları", () => {
  it("anahtarsız kapalı; yarım, bozuk ve birbirini tutmayan anahtar hata; hata iletisinde anahtar yok", () => {
    const o = anahtar();
    expect(pushKimligi({})).toBeNull();
    expect(bildirimKanallari({})).toEqual({ cihazAnahtari: null, epostaKanali: false });
    expect(bildirimKanallari(o)).toEqual({ cihazAnahtari: o.VAPID_ACIK, epostaKanali: false });
    for (const bozuk of [{ VAPID_ACIK: o.VAPID_ACIK }, { ...o, VAPID_GIZLI: "kisa" }, { ...o, VAPID_GIZLI: anahtar().VAPID_GIZLI }, { ...o, VAPID_ILETISIM: "bilgi" }]) {
      let ileti = "";
      try { pushKimligi(bozuk); } catch (e) { ileti = (e as Error).message; }
      expect(ileti).toMatch(/VAPID/);
      expect(ileti).not.toContain((bozuk as typeof o).VAPID_GIZLI ?? o.VAPID_GIZLI);
    }
  });
  it("e-posta bildirimi SMTP kurulu olsa da ayrıca açılmadıkça kapalı; site adresi ister", () => {
    const smtp = { SMTP_URL: "smtps://a:b@posta.ornek.test:465", EPOSTA_GONDEREN: "bilgi@ornek.test" };
    expect(epostaKanali(smtp)).toBeNull();
    expect(epostaKanali({ EPOSTA_BILDIRIM: "1" })).toBeNull();
    expect(() => epostaKanali({ ...smtp, EPOSTA_BILDIRIM: "1" })).toThrow(/GENEL_ADRES/);
    expect(epostaKanali({ ...smtp, EPOSTA_BILDIRIM: "1", WEB_ORIGIN: "https://online.ornek.test" })?.adres).toBe("https://online.ornek.test");
  });
  it("yalnız bilinen tarayıcı bildirim sunucuları kabul edilir", () => {
    for (const a of ["https://fcm.googleapis.com/fcm/send/x", "https://updates.push.services.mozilla.com/wpush/v2/x", "https://web.push.apple.com/x", "https://wns2-am3p.notify.windows.com/w/?token=x"]) expect(iletimAdresiGecerli(a), a).toBe(true);
    for (const a of ["http://fcm.googleapis.com/x", "https://localhost/x", "https://127.0.0.1/x", "https://fcm.googleapis.com.kotu.test/x", "https://kotu.test/fcm.googleapis.com", "https://fcm.googleapis.com:8443/x", "https://a:b@fcm.googleapis.com/x", "https://kotunotify.windows.com/x", "db:5432", ""]) expect(iletimAdresiGecerli(a), a).toBe(false);
  });
});
