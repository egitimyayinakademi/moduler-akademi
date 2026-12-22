import { sunucuSimdi } from "../../shared/api";
import { useCevrimici, useSorgu } from "../../shared/sorgu";
import { paketlerimApi } from "../paketlerim/api";
import { randevuApi } from "../randevu/api";
import { hakOzeti, odemeSatiri, siradakiRandevu } from "./model";

/** Web ve mobil ana sayfanın ortak çekirdeği. Üç sorgu bağımsızdır: ödeme yüklenemese de sıradaki ders görünür. */
export function useAna() {
  const cevrimici = useCevrimici();
  const randevular = useSorgu("randevularim?kapsam=yaklasan", (s) => randevuApi.randevularim("yaklasan", s));
  const paketler = useSorgu("paketlerim", paketlerimApi.paketler);
  const odemeler = useSorgu("odemelerim", paketlerimApi.odemeler);
  const liste = randevular.veri?.randevular ?? [];
  const siradaki = siradakiRandevu(liste, sunucuSimdi());
  return {
    cevrimici, randevular, paketler, siradaki,
    sonraki: liste.filter((r) => r.id !== siradaki?.id).slice(0, 3),
    bugun: new Date(randevular.veri?.sunucuSaati ?? Date.now()),
    hak: paketler.veri ? hakOzeti(paketler.veri) : null,
    odeme: odemeler.veri ? odemeSatiri(odemeler.veri.odemeler) : null,
  };
}
