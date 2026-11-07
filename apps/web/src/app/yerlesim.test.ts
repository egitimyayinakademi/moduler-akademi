import { describe, expect, it } from "vitest";
import { genisligiAyarla } from "../test/yardimci";
import { mobilMi } from "./yerlesim";

describe("yerleşim, L-19", () => {
  it.each<[number, boolean, string]>([
    [375, true, "dar pencere"],
    [700, true, "sınır"],
    [701, false, "sınırın üstü, fare"],
    [1280, false, "masaüstü"],
  ])("%s px -> %s (%s)", (px, beklenen) => {
    genisligiAyarla(px);
    expect(mobilMi()).toBe(beklenen);
  });

  it("fare + kısa ekran web'de kalır", () => {
    genisligiAyarla(1280, { dokunmatik: false, ekran: [1280, 400] });
    expect(mobilMi()).toBe(false);
  });

  it("telefon yan çevrilince 844 px'te de mobil", () => {
    genisligiAyarla(844, { dokunmatik: true, ekran: [844, 390] });
    expect(mobilMi()).toBe(true);
  });

  it("dokunmatik tablet yan çevrilince web; klavye görünümü küçültse de ekran boyu değişmez, düzen sökülmez", () => {
    genisligiAyarla(1024, { dokunmatik: true, ekran: [1024, 768] });
    expect(mobilMi()).toBe(false);
    Object.defineProperty(window, "innerHeight", { value: 320, configurable: true });
    expect(mobilMi()).toBe(false);
  });
});
