import { describe, expect, it } from "vitest";
import { hakYetmeyenler } from "../src/randevu";

const g = (n: number) => new Date(Date.UTC(2031, 0, n)).toISOString();
const D = (...n: number[]) => n.map((x) => ({ oturumId: String(x), baslangicAt: g(x) }));

describe("hakYetmeyenler", () => {
  it("bitişi en yakın paket önce; paket bitişindeki ve sonrasındaki ders sayılmaz", () => {
    expect([...hakYetmeyenler(D(1, 8, 15), [{ bitisAt: g(30), kalan: 1 }, { bitisAt: g(10), kalan: 2 }])]).toEqual([]);
    expect([...hakYetmeyenler(D(1, 8, 15), [{ bitisAt: g(15), kalan: 5 }])]).toEqual(["15"]);
  });
  it("hak biterse sonraki tarihler kalır; seçim sırası önemsiz; hak yoksa hepsi", () => {
    expect([...hakYetmeyenler(D(15, 1, 8), [{ bitisAt: g(30), kalan: 2 }])]).toEqual(["15"]);
    expect(hakYetmeyenler(D(1, 8), []).size).toBe(2);
  });
});
