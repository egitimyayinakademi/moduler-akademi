import type { HakDuzeltmeGorunumu, IadeOnizlemeGorunumu, IadeTalebiGorunumu, SatisGorunumu } from "@akademi/shared";
import { apiGet, apiPost } from "../../shared/api";
import { listeCoz, type Sema } from "../../shared/sozlesme";

export type { HakDuzeltmeGorunumu, IadeOnizlemeGorunumu, IadeTalebiGorunumu };

const sayi = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const metin = (v: unknown): v is string => typeof v === "string";
const nesne = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object";

/** Biçim dışı satır listeden düşer: para ve hak düğmeleri yalnız doğrulanmış kayıttan açılır. */
const iadeSemasi: Sema<IadeTalebiGorunumu> = {
  safeParse: (v) => {
    const tamam = nesne(v) && metin(v.id) && metin(v.ogrenciPaketiId) && metin(v.ogrenciId) && sayi(v.istenenDers) && sayi(v.hesapKurus) && metin(v.durum)
      && (v.kaynak === "ogrenci" || v.kaynak === "personel") && metin(v.talepEdenId) && metin(v.olusmaAt);
    return tamam ? { success: true, data: v as unknown as IadeTalebiGorunumu } : { success: false };
  },
};
const duzeltmeSemasi: Sema<HakDuzeltmeGorunumu> = {
  safeParse: (v) => {
    const tamam = nesne(v) && metin(v.id) && metin(v.ogrenciPaketiId) && metin(v.ogrenciId) && sayi(v.adet) && v.adet !== 0 && metin(v.gerekce) && metin(v.durum)
      && metin(v.talepEdenId) && metin(v.olusmaAt);
    return tamam ? { success: true, data: v as unknown as HakDuzeltmeGorunumu } : { success: false };
  },
};
const satisSemasi: Sema<SatisGorunumu> = {
  safeParse: (v) => (nesne(v) && metin(v.id) && sayi(v.dersSayisi) && metin(v.olusmaAt) ? { success: true, data: v as unknown as SatisGorunumu } : { success: false }),
};

function onizlemeCoz(v: unknown): IadeOnizlemeGorunumu {
  const o = nesne(v) ? v.onizleme : null;
  if (!nesne(o) || !sayi(o.odenenNetKurus) || !sayi(o.kullanilmayanDers) || !sayi(o.iadeDers) || !sayi(o.iadeKurus) || !sayi(o.kalanIadeDers) || !sayi(o.kalanIadeKurus) || !sayi(o.paketDersSayisi)) {
    throw new Error("onizleme_bicimi");
  }
  return o as unknown as IadeOnizlemeGorunumu;
}

/** Ödemesi onaylanmış ve hak tanımlanmış paket (talep açılabilecek tek tür). */
export interface PaketSecenegi { ogrenciPaketiId: string; dersSayisi: number; dersTuru: string; netKurus: number; olusmaAt: string }

const anahtarli = (anahtar: string) => ({ "Idempotency-Key": anahtar });
const iy = (id: string, ek: string) => `/iadeler/${encodeURIComponent(id)}${ek}`;
const dy = (id: string, ek: string) => `/hak-duzeltmeleri/${encodeURIComponent(id)}${ek}`;

/**
 * Sözleşme: apps/api/src/moduller/paket/iade-rota.ts, ekip/faz2/03_iade_duzeltme.md. Tutar istemciden gönderilmez; hesap sunucuda yapılır ve onay/tamamlamada yeniden hesaplanır.
 * İki kişi kuralı, durum ve bakiye denetimi API ve veritabanındadır; buradaki engeller yalnız kolaylıktır.
 */
export const iadeApi = {
  iadeler: async (signal: AbortSignal) => listeCoz<IadeTalebiGorunumu>(iadeSemasi, await apiGet("/iadeler", signal), "iadeler"),
  duzeltmeler: async (signal: AbortSignal) => listeCoz<HakDuzeltmeGorunumu>(duzeltmeSemasi, await apiGet("/hak-duzeltmeleri", signal), "duzeltmeler"),
  onizle: async (ogrenciPaketiId: string, istenenDers: number | null, signal: AbortSignal): Promise<IadeOnizlemeGorunumu> => {
    const q = new URLSearchParams({ ogrenciPaketiId });
    if (istenenDers !== null) q.set("istenenDers", String(istenenDers));
    return onizlemeCoz(await apiGet(`/iadeler/onizleme?${q.toString()}`, signal));
  },
  /** Öğrencinin ödenmiş paketleri (satış kaydından). Telafi paketleri satış değildir, burada çıkmaz. */
  paketler: async (ogrenciId: string, signal: AbortSignal): Promise<PaketSecenegi[]> => {
    const q = new URLSearchParams({ ogrenciId, durum: "odendi" });
    const liste = listeCoz<SatisGorunumu>(satisSemasi, await apiGet(`/satislar?${q.toString()}`, signal), "satislar");
    return liste
      .filter((s) => typeof s.odeme?.ogrenciPaketiId === "string")
      .map((s) => ({ ogrenciPaketiId: s.odeme!.ogrenciPaketiId!, dersSayisi: s.dersSayisi, dersTuru: s.dersTuru, netKurus: s.netKurus, olusmaAt: s.olusmaAt }));
  },
  iadeTalepEt: (g: { ogrenciPaketiId: string; istenenDers?: number; gerekce: string }, anahtar: string) => apiPost("/iadeler", g, anahtarli(anahtar)),
  iadeOnayla: (id: string, anahtar: string) => apiPost(iy(id, "/onayla"), {}, anahtarli(anahtar)),
  iadeReddet: (id: string, gerekce: string, anahtar: string) => apiPost(iy(id, "/reddet"), { gerekce }, anahtarli(anahtar)),
  iadeIptal: (id: string, anahtar: string) => apiPost(iy(id, "/iptal"), {}, anahtarli(anahtar)),
  iadeTamamla: (id: string, bankaReferansi: string, anahtar: string) => apiPost(iy(id, "/tamamla"), { bankaReferansi }, anahtarli(anahtar)),
  duzeltmeTalepEt: (g: { ogrenciPaketiId: string; adet: number; gerekce: string }, anahtar: string) => apiPost("/hak-duzeltmeleri", g, anahtarli(anahtar)),
  duzeltmeOnayla: (id: string, anahtar: string) => apiPost(dy(id, "/onayla"), {}, anahtarli(anahtar)),
  duzeltmeReddet: (id: string, gerekce: string, anahtar: string) => apiPost(dy(id, "/reddet"), { gerekce }, anahtarli(anahtar)),
  duzeltmeIptal: (id: string, anahtar: string) => apiPost(dy(id, "/iptal"), {}, anahtarli(anahtar)),
};
