import { afterEach, describe, expect, it, vi } from "vitest";
import { apiGet, apiPost, istek, oturumYokDinle, sunucuSimdi } from "./api";
import { ApiHata, hataMetni, hataMetniDan } from "./hata";

function fetchSahte(yanit: () => Response | Promise<Response>) {
  const f = vi.fn(async (_yol: string, _ayar?: RequestInit) => yanit());
  vi.stubGlobal("fetch", f);
  return f;
}

const json = (govde: unknown, status: number) =>
  new Response(JSON.stringify(govde), { status, headers: { "Content-Type": "application/json" } });

afterEach(() => vi.unstubAllGlobals());

describe("API istemcisi", () => {
  it("çerez ve X-Istemci başlığıyla gönderir, gövdeyi JSON yapar", async () => {
    const f = fetchSahte(() => json({ durum: "kod_gerekli" }, 200));
    await apiPost("/oturum/giris", { eposta: "a@b.c", parola: "x" });
    const [yol, ayar] = f.mock.calls[0]!;
    expect(yol).toBe("/oturum/giris");
    expect(ayar?.method).toBe("POST");
    expect(ayar?.credentials).toBe("include");
    expect(ayar?.headers).toMatchObject({ "X-Istemci": "web", "Content-Type": "application/json" });
    expect(ayar?.body).toBe(JSON.stringify({ eposta: "a@b.c", parola: "x" }));
  });

  it("204 boş yanıtı kabul eder; gövdesiz POST'ta Content-Type göndermez", async () => {
    const f = fetchSahte(() => new Response(null, { status: 204 }));
    await expect(apiPost("/oturum/cikis")).resolves.toBeUndefined();
    expect(f.mock.calls[0]![1]?.headers).not.toHaveProperty("Content-Type");
    expect(f.mock.calls[0]![1]?.headers).toMatchObject({ "X-Istemci": "web" });
  });

  it("{kod, parametreler} ApiHata olur", async () => {
    fetchSahte(() => json({ kod: "COK_FAZLA_DENEME", parametreler: { saniye: 60 } }, 429));
    const hata = await apiPost("/oturum/giris", {}).catch((e: unknown) => e);
    expect(hata).toBeInstanceOf(ApiHata);
    expect((hata as ApiHata).kod).toBe("COK_FAZLA_DENEME");
    expect((hata as ApiHata).parametreler).toEqual({ saniye: 60 });
  });

  it("ağ hatası BAGLANTI_YOK, biçimsiz gövde BILINMEYEN, boş ağ geçidi hatası BAGLANTI_YOK", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("failed"); }));
    await expect(apiGet("/x")).rejects.toMatchObject({ kod: "BAGLANTI_YOK" });
    fetchSahte(() => new Response("<html>hata</html>", { status: 500 }));
    await expect(apiGet("/x")).rejects.toMatchObject({ kod: "BILINMEYEN" });
    fetchSahte(() => new Response("", { status: 502 }));
    await expect(apiGet("/x")).rejects.toMatchObject({ kod: "BAGLANTI_YOK" });
  });

  it("signal ve ek başlık fetch'e geçer; iptal BAGLANTI_YOK sayılmaz", async () => {
    const f = fetchSahte(() => json({}, 200));
    const k = new AbortController();
    await istek("/x", { yontem: "POST", govde: {}, signal: k.signal, basliklar: { "Idempotency-Key": "a" } });
    expect(f.mock.calls[0]![1]?.signal).toBe(k.signal);
    expect(f.mock.calls[0]![1]?.headers).toMatchObject({ "Idempotency-Key": "a", "X-Istemci": "web" });

    k.abort();
    vi.stubGlobal("fetch", vi.fn(async () => { throw new DOMException("iptal", "AbortError"); }));
    await expect(apiGet("/x", k.signal)).rejects.toMatchObject({ name: "AbortError" });
    fetchSahte(() => json({}, 200));
    await expect(apiGet("/x", k.signal)).rejects.toMatchObject({ name: "AbortError" });
  });

  it("sunucuSaati farkı L-29: cihaz saati yanlışsa düzeltir; biçimsiz değer yok sayılır", async () => {
    const ileri = new Date(Date.now() + 3_600_000).toISOString();
    fetchSahte(() => json({ sunucuSaati: ileri }, 200));
    await apiGet("/x");
    expect(Math.abs(sunucuSimdi() - Date.parse(ileri))).toBeLessThan(2_000);
    fetchSahte(() => json({ sunucuSaati: "dün" }, 200));
    await apiGet("/x");
    expect(Math.abs(sunucuSimdi() - Date.parse(ileri))).toBeLessThan(2_000);
    fetchSahte(() => json({ sunucuSaati: new Date().toISOString() }, 200));
    await apiGet("/x");
    expect(Math.abs(sunucuSimdi() - Date.now())).toBeLessThan(2_000);
  });

  it("hata parametresindeki dizi sayıya iner (KATILIM_EKSIK)", async () => {
    fetchSahte(() => json({ kod: "KATILIM_EKSIK", parametreler: { eksik: ["a", "b", "c"] } }, 409));
    const hata = await apiPost("/x", {}).catch((e: unknown) => e);
    expect((hata as ApiHata).parametreler).toEqual({ eksikSayisi: 3 });
    expect(hataMetniDan(hata)).toBe("3 öğrencinin katılımı girilmedi.");
    expect(hataMetni("KATILIM_EKSIK")).toBe("Birkaç öğrencinin katılımı girilmedi.");
  });

  it("yalnız 401 OTURUM_YOK dinleyiciye haber verir", async () => {
    const dinleyici = vi.fn();
    const birak = oturumYokDinle(dinleyici);
    fetchSahte(() => json({ kod: "GIRIS_BASARISIZ", parametreler: {} }, 401));
    await apiPost("/x").catch(() => {});
    expect(dinleyici).not.toHaveBeenCalled();
    fetchSahte(() => json({ kod: "OTURUM_YOK", parametreler: {} }, 401));
    await apiGet("/x").catch(() => {});
    expect(dinleyici).toHaveBeenCalledTimes(1);
    birak();
    await apiGet("/x").catch(() => {});
    expect(dinleyici).toHaveBeenCalledTimes(1);
  });
});
