import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { oturumYokDinle } from "../shared/api";
import { onbellekTemizle } from "../shared/sorgu";
import { ApiHata, hataMetniDan } from "../shared/hata";
import { gercekOturumApi, type HesapTuru, type Kullanici, type OturumApi } from "./oturumApi";

export type { HesapTuru, Kullanici, OturumApi } from "./oturumApi";

export const HESAP_TURU_ADI: Record<HesapTuru, string> = {
  ogrenci: "Öğrenci",
  ogretmen: "Öğretmen",
  veli: "Veli",
  yonetici: "Yönetici",
};

/** ilk: açılışta oturum yok; sure: kullanım sırasında süresi bitti; cikis: kullanıcı çıktı. */
export type OturumYokNedeni = "ilk" | "sure" | "cikis";

export type OturumDurumu =
  | { durum: "yukleniyor" }
  | { durum: "hata"; mesaj: string }
  | { durum: "yok"; neden: OturumYokNedeni }
  | { durum: "var"; kullanici: Kullanici };

interface BaglamDegeri {
  durum: OturumDurumu;
  api: OturumApi;
  oturumAc: (k: Kullanici) => void;
  cikis: () => Promise<void>;
  yenidenYukle: () => void;
}

const Baglam = createContext<BaglamDegeri | null>(null);

/**
 * Oturumun tek kaynağı. `oturum` verilmezse açılışta /oturum/ben ile yüklenir;
 * testler `oturum` ile sahte kullanıcı (null = oturum yok) ve `api` ile sahte uçlar verir.
 */
export function OturumSaglayici({ oturum, api = gercekOturumApi, children }: { oturum?: Kullanici | null; api?: OturumApi; children: ReactNode }) {
  const [durum, setDurum] = useState<OturumDurumu>(() => {
    if (oturum === undefined) return { durum: "yukleniyor" };
    return oturum ? { durum: "var", kullanici: oturum } : { durum: "yok", neden: "ilk" };
  });
  const [deneme, setDeneme] = useState(0);

  useEffect(() => {
    if (oturum !== undefined) return;
    let canli = true;
    api.ben().then(
      (kullanici) => {
        if (canli) setDurum({ durum: "var", kullanici });
      },
      (e: unknown) => {
        if (!canli) return;
        if (e instanceof ApiHata && e.kod === "OTURUM_YOK") setDurum({ durum: "yok", neden: "ilk" });
        else setDurum({ durum: "hata", mesaj: hataMetniDan(e) });
      },
    );
    return () => {
      canli = false;
    };
  }, [api, oturum, deneme]);

  // Açık bir oturumdayken herhangi bir istek 401 OTURUM_YOK alırsa girişe temiz dönüş.
  useEffect(() => oturumYokDinle(() => setDurum((s) => (s.durum === "var" ? { durum: "yok", neden: "sure" } : s))), []);

  // Çıkışta ve süre bitiminde bellekteki liste kalmasın; aynı sekmede giren başka kişi görmesin.
  useEffect(() => {
    if (durum.durum === "yok") onbellekTemizle();
  }, [durum.durum]);

  const oturumAc = useCallback((kullanici: Kullanici) => setDurum({ durum: "var", kullanici }), []);

  const cikis = useCallback(async () => {
    try {
      await api.cikis();
    } catch (e) {
      // Sunucuda oturum zaten bittiyse çıkış başarılı sayılır; diğer hatalarda çerez duruyor olabilir.
      if (!(e instanceof ApiHata && e.kod === "OTURUM_YOK")) throw e;
    }
    setDurum({ durum: "yok", neden: "cikis" });
  }, [api]);

  const yenidenYukle = useCallback(() => {
    setDurum({ durum: "yukleniyor" });
    setDeneme((d) => d + 1);
  }, []);

  const deger = useMemo(() => ({ durum, api, oturumAc, cikis, yenidenYukle }), [durum, api, oturumAc, cikis, yenidenYukle]);
  return <Baglam.Provider value={deger}>{children}</Baglam.Provider>;
}

export function useOturumBaglami(): BaglamDegeri {
  const b = useContext(Baglam);
  if (!b) throw new Error("OturumSaglayici eksik");
  return b;
}

/** Yalnız oturum açıkken çizilen ağaçta kullanılır. */
export function useOturum(): Kullanici {
  const { durum } = useOturumBaglami();
  if (durum.durum !== "var") throw new Error("Açık oturum yok");
  return durum.kullanici;
}

/** Web ve mobil çıkış düğmelerinin ortak çekirdeği. */
export function useCikis() {
  const { cikis } = useOturumBaglami();
  const [mesgul, setMesgul] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const cikisYap = useCallback(async () => {
    setMesgul(true);
    setHata(null);
    try {
      await cikis();
    } catch (e) {
      setHata(hataMetniDan(e));
      setMesgul(false);
    }
  }, [cikis]);
  return { cikisYap, mesgul, hata };
}

export const izinVarMi = (kullanici: Kullanici, izin: string) => kullanici.izinler.includes(izin);
