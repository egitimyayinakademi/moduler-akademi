import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { MemoryRouter } from "react-router";
import { OturumSaglayici, type HesapTuru, type Kullanici, type OturumApi } from "../app/oturum";
import { RandevuDeposuSaglayici } from "../features/randevu/depoBaglami";
import type { RandevuDeposu } from "../features/randevu/data/randevuDeposu";
import { ApiHata } from "../shared/hata";

/**
 * jsdom'da matchMedia yok, screen sıfır: genişliğe göre mobil/web taklidi (L-19).
 * Varsayılan fare ve genişlik kadar ekran; dokunmatik cihaz `dokunmatik` ve `ekran` ile verilir.
 */
export function genisligiAyarla(px: number, secenek: { dokunmatik?: boolean; ekran?: readonly [number, number] } = {}) {
  Object.defineProperty(window, "innerWidth", { value: px, configurable: true });
  const [ekranG, ekranY] = secenek.ekran ?? [px, Math.max(px, 800)];
  Object.defineProperty(window, "screen", { value: { width: ekranG, height: ekranY }, configurable: true });
  window.matchMedia = ((sorgu: string) => {
    const m = /max-width:\s*(\d+)px/.exec(sorgu);
    return {
      matches: m ? px <= Number(m[1]) : sorgu.includes("pointer: coarse") ? !!secenek.dokunmatik : false,
      media: sorgu,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      onchange: null,
      dispatchEvent: () => false,
    } as unknown as MediaQueryList;
  }) as typeof window.matchMedia;
}

const TUR_IZINLERI: Record<HesapTuru, string[]> = {
  ogrenci: ["randevu.kendi.goruntule", "randevu.kendi.olustur", "randevu.kendi.iptal", "hak.kendi.goruntule", "odeme.kendi.goruntule"],
  ogretmen: ["oturum.kendi.goruntule", "yoklama.kendi.gir"],
  veli: ["cocuk.goruntule", "cocuk.randevu.goruntule", "odeme.cocuk.goruntule", "odeme.cocuk.yap"],
  yonetici: ["takvim.goruntule", "randevu.goruntule", "ogrenci.goruntule", "paket.goruntule", "finans.goruntule", "bildirim.goruntule", "ayar.goruntule"],
};

export function sahteKullanici(tur: HesapTuru = "ogrenci", ek: Partial<Kullanici> = {}): Kullanici {
  return { id: "k1", adSoyad: "Deniz Yılmaz", hesapTuru: tur, roller: [], izinler: TUR_IZINLERI[tur], ...ek };
}

/** Varsayılan: oturum yok, giriş ve kod başarılı. Test gereken ucu değiştirir. */
export function sahteOturumApi(ek: Partial<OturumApi> = {}): OturumApi {
  return {
    ben: async () => {
      throw new ApiHata("OTURUM_YOK");
    },
    giris: async () => ({ girisBileti: "bilet-1" }),
    kod: async () => sahteKullanici(),
    cikis: async () => {},
    yenidenDogrula: async () => {},
    ...ek,
  };
}

export function sar(
  ui: ReactElement,
  opts: { rol?: HesapTuru; kullanici?: Kullanici | null; api?: OturumApi; depo?: RandevuDeposu; yol?: string } = {},
) {
  const oturum = opts.kullanici !== undefined ? opts.kullanici : sahteKullanici(opts.rol ?? "ogrenci");
  return render(
    <OturumSaglayici oturum={oturum} api={opts.api ?? sahteOturumApi()}>
      <RandevuDeposuSaglayici depo={opts.depo}>
        <MemoryRouter initialEntries={[opts.yol ?? "/randevularim"]}>{ui}</MemoryRouter>
      </RandevuDeposuSaglayici>
    </OturumSaglayici>,
  );
}
