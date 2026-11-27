import type { IceAktarimGecmisSatiri, IceAktarimIptalYaniti, IceAktarimUygulaYaniti, OnIzlemeYaniti } from "@akademi/shared";
import { apiGet, istek } from "../../shared/api";

export type { IceAktarimGecmisSatiri, IceAktarimIptalYaniti, IceAktarimUygulaYaniti, OnIzlemeYaniti };

/**
 * Sözleşme: apps/api/src/rota/index.ts (`/ice-aktarim/*`). Dosya metni yalnız bellekte durur ve istek gövdesi olarak gider;
 * yanıtta hücre değeri yoktur (satır numarası + hata kodu). Aktarım ve geri alma hassas işlemdir: API yeniden doğrulama ister.
 */
export const iceAktarApi = {
  /** `uygulama=1`: uygulama aşamasının kuralları (18 yaş altı için veli telefonu) ön izlemede de görünür. */
  onizle: (metin: string, signal?: AbortSignal) => istek<OnIzlemeYaniti>("/ice-aktarim/ogrenci/on-izleme?uygulama=1", { yontem: "POST", metin, signal }),
  uygula: (metin: string) => istek<IceAktarimUygulaYaniti>("/ice-aktarim/ogrenci/uygula", { yontem: "POST", metin }),
  iptal: (id: string) => istek<IceAktarimIptalYaniti>(`/ice-aktarim/${encodeURIComponent(id)}/iptal`, { yontem: "POST", govde: {} }),
  gecmis: async (signal: AbortSignal): Promise<IceAktarimGecmisSatiri[]> => {
    const y = await apiGet<{ aktarimlar?: IceAktarimGecmisSatiri[] }>("/ice-aktarim/gecmis", signal);
    return Array.isArray(y.aktarimlar) ? y.aktarimlar : [];
  },
};
