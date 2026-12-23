import { describe, expect, it } from "vitest";
import { takvimMetni } from "./takvimDosyasi";

describe("takvim dosyası", () => {
  const d = { id: "r1", kursAd: "Şan; başlangıç, çok uzun adlı ağırbaşlı öğrenciler için şarkı söyleme çalışması", ogretmenAd: "Ayşe\nKaya", baslangicAt: "2031-03-04T10:00:00.000Z", bitisAt: "2031-03-04T11:00:00Z" };
  const m = takvimMetni(d, new Date("2031-01-01T00:00:00Z"));
  it("UTC zaman, kaçışlı metin, satır başı enjeksiyonu yok", () => {
    expect(m).toContain("DTSTART:20310304T100000Z\r\nDTEND:20310304T110000Z\r\n");
    const duz = m.replace(/\r\n /g, "");
    expect(duz).toContain("SUMMARY:Şan\\; başlangıç\\, ");
    expect(duz).toContain("Ayşe\\nKaya");
    expect(m).not.toMatch(/https?:/);
  });
  it("satırlar 75 baytı geçmez", () => {
    for (const s of m.split("\r\n")) expect(new TextEncoder().encode(s).length).toBeLessThanOrEqual(75);
  });
});
