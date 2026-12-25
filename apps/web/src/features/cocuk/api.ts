import type { CocukDersi, CocukListesi, CocukOdemeleri, CocukOdemesi, CocukOzeti, CocukProgrami, HakKirilimi } from "@akademi/shared";
import { apiGet, apiPost } from "../../shared/api";
import { ApiHata } from "../../shared/hata";
import { bankaCoz } from "../banka/api";
import { dekontGonder, kartSayfasiAl } from "../paketlerim/api";

export type { CocukDersi, CocukListesi, CocukOdemeleri, CocukOdemesi, CocukOzeti, CocukProgrami };

const metin = (v: unknown): v is string => typeof v === "string";
const sayi = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const nesne = (v: unknown): Record<string, unknown> => { if (!v || typeof v !== "object") throw new ApiHata("BILINMEYEN"); return v as Record<string, unknown>; };
const dizi = (v: unknown): Record<string, unknown>[] => { if (!Array.isArray(v)) throw new ApiHata("BILINMEYEN"); return v.map(nesne); };
const hata = (): never => { throw new ApiHata("BILINMEYEN"); };

/** Döküm eski sunucudan gelmeyebilir: o zaman yalnız toplam görünür. */
const haklarCoz = (y: unknown): HakKirilimi[] => (y === undefined ? [] : dizi(y).map((h) => ({ bransAd: metin(h.bransAd) ? h.bransAd : null, dersTuru: h.dersTuru === "grup" ? "grup" : h.dersTuru === "bireysel" ? "bireysel" : hata(), adet: sayi(h.adet) ? h.adet : hata(), bitisAt: metin(h.bitisAt) ? h.bitisAt : hata() })));

/** Biçim dışı yanıt hata sayılır (yanlış çocuğun ya da yanlış tutarın gösterilmesinden iyidir). Sözleşme: apps/api/src/moduller/veli/cocuk-rota.ts. */
export function cocuklarCoz(y: unknown): CocukListesi {
  return { cocuklar: dizi(nesne(y).cocuklar).map((c) => ({ id: metin(c.id) ? c.id : hata(), ad: metin(c.ad) ? c.ad : hata(), randevuAlabilir: c.randevuAlabilir === true, odemeYapabilir: c.odemeYapabilir === true, kalanHak: sayi(c.kalanHak) ? c.kalanHak : hata(), hakBitisAt: metin(c.hakBitisAt) ? c.hakBitisAt : null, bitenHak: sayi(c.bitenHak) ? c.bitenHak : hata(), haklar: haklarCoz(c.haklar) })) };
}

export function programCoz(y: unknown): CocukProgrami {
  const r = nesne(y);
  return {
    sunucuSaati: metin(r.sunucuSaati) ? r.sunucuSaati : hata(),
    dersler: dizi(r.dersler).map((d) => ({
      id: metin(d.id) ? d.id : hata(), kursAd: metin(d.kursAd) ? d.kursAd : hata(), ogretmenAd: metin(d.ogretmenAd) ? d.ogretmenAd : hata(),
      baslangicAt: metin(d.baslangicAt) ? d.baslangicAt : hata(), bitisAt: metin(d.bitisAt) ? d.bitisAt : hata(), sureDk: sayi(d.sureDk) ? d.sureDk : hata(),
      tur: d.tur === "grup" ? "grup" : d.tur === "bireysel" ? "bireysel" : hata(),
      durum: metin(d.durum) ? (d.durum as CocukDersi["durum"]) : hata(), katilim: metin(d.katilim) ? d.katilim : null, baglantiAcilisAt: metin(d.baglantiAcilisAt) ? d.baglantiAcilisAt : null,
      kayitBitisAt: metin(d.kayitBitisAt) ? d.kayitBitisAt : null, kayitAlinabilir: d.kayitAlinabilir === true, eksikKisi: sayi(d.eksikKisi) ? d.eksikKisi : null,
      iptalEdilebilir: d.iptalEdilebilir === true, iptalSonuAt: metin(d.iptalSonuAt) ? d.iptalSonuAt : null, planItirazEdilebilir: d.planItirazEdilebilir === true,
    })),
  };
}

export function odemelerCoz(y: unknown): CocukOdemeleri {
  return {
    odemeler: dizi(nesne(y).odemeler).map((o) => ({
      id: metin(o.id) ? o.id : hata(), dersSayisi: sayi(o.dersSayisi) ? o.dersSayisi : hata(), dersTuru: o.dersTuru === "grup" ? "grup" : o.dersTuru === "bireysel" ? "bireysel" : hata(),
      tutarKurus: sayi(o.tutarKurus) ? o.tutarKurus : hata(), yontem: o.yontem === "elden" ? "elden" : o.yontem === "havale" ? "havale" : o.yontem === "kart" ? "kart" : hata(),
      durum: metin(o.durum) ? o.durum : hata(), olusmaAt: metin(o.olusmaAt) ? o.olusmaAt : hata(),
      eslestirmeKodu: metin(o.eslestirmeKodu) ? o.eslestirmeKodu : null, araNot: metin(o.araNot) ? o.araNot : null,
      dekontVar: o.dekontVar === true, kartlaOdenebilir: o.kartlaOdenebilir === true,
    })),
    banka: bankaCoz(nesne(y).banka),
  };
}

const kok = (cocukId: string) => `/cocuklarim/${encodeURIComponent(cocukId)}`;

export const cocukApi = {
  cocuklar: async (s?: AbortSignal) => cocuklarCoz(await apiGet("/cocuklarim", s)),
  program: async (id: string, kapsam: "yaklasan" | "gecmis", s?: AbortSignal) => programCoz(await apiGet(`/cocuklarim/${encodeURIComponent(id)}/program?kapsam=${kapsam}`, s)),
  odemeler: async (id: string, s?: AbortSignal) => odemelerCoz(await apiGet(`/cocuklarim/${encodeURIComponent(id)}/odemeler`, s)),
  /** 13 yaş altı çocuğun randevusu (kararlar/17). Yanıt gövdesi kullanılmaz, liste yeniden okunur. */
  randevuBirak: async (cocukId: string, randevuId: string, tur: "iptal" | "plan-itirazi", basliklar: Record<string, string>): Promise<void> => {
    await apiPost(`${kok(cocukId)}/randevular/${encodeURIComponent(randevuId)}/${tur}`, {}, basliklar);
  },
  kartBaslat: (cocukId: string, odemeId: string) => kartSayfasiAl(`${kok(cocukId)}/odemeler/${encodeURIComponent(odemeId)}/kart`),
  dekontYukle: (cocukId: string, odemeId: string, dosya: File) => dekontGonder(`${kok(cocukId)}/odemeler/${encodeURIComponent(odemeId)}/dekont`, dosya),
};
