import { useCallback, useEffect, useRef, useState } from "react";
import { hataMetniDan } from "../../shared/hata";
import { useRandevuDeposu } from "./depoBaglami";
import { gecmis, yaklasanlar, type Randevu } from "./model";

export interface Sonuc {
  tamam: boolean;
  mesaj: string;
}

/** Web ve mobil görünümlerin ortak çekirdeği: aynı veri, aynı eylemler, farklı yerleşim. */
export function useRandevularim() {
  const depo = useRandevuDeposu();
  const [durum, setDurum] = useState<"yukleniyor" | "hazir" | "hata">("yukleniyor");
  const [randevular, setRandevular] = useState<Randevu[]>([]);
  const [hak, setHak] = useState(0);
  const [yuklemeHatasi, setYuklemeHatasi] = useState("");
  const canli = useRef(true);

  const yenile = useCallback(async () => {
    try {
      const [liste, bakiye] = await Promise.all([depo.listele(), depo.hakBakiyesi()]);
      if (!canli.current) return;
      setRandevular(liste);
      setHak(bakiye);
      setDurum("hazir");
    } catch (e) {
      if (!canli.current) return;
      setYuklemeHatasi(hataMetniDan(e));
      setDurum("hata");
    }
  }, [depo]);

  useEffect(() => {
    canli.current = true;
    void yenile();
    return () => {
      canli.current = false;
    };
  }, [yenile]);

  const calistir = useCallback(
    async (is: () => Promise<string>): Promise<Sonuc> => {
      try {
        const mesaj = await is();
        await yenile();
        return { tamam: true, mesaj };
      } catch (e) {
        await yenile();
        return { tamam: false, mesaj: hataMetniDan(e) };
      }
    },
    [yenile],
  );

  const hakkiniGeriVer = useCallback(
    (id: string) =>
      calistir(async () => {
        const { hakBakiyesi } = await depo.iptalEtVeHakkiGeriVer(id);
        return `Randevu iptal edildi. Ders hakkınız geri verildi, kalan hakkınız: ${hakBakiyesi}.`;
      }),
    [calistir, depo],
  );
  const baskaDerseGec = useCallback(
    (id: string) =>
      calistir(async () => {
        await depo.baskaDerseGec(id);
        return "Randevunuz 2 gün sonraya taşındı. Hakkınız harcanmadı.";
      }),
    [calistir, depo],
  );
  const paraIadesiIste = useCallback(
    (id: string) =>
      calistir(async () => {
        const { talepNo } = await depo.paraIadesiIste(id);
        return `Para iadesi talebiniz alındı (talep no: ${talepNo}). İki ayrı yönetici onayından sonra sonuçlanır.`;
      }),
    [calistir, depo],
  );

  return {
    durum,
    yuklemeHatasi,
    hak,
    yaklasan: yaklasanlar(randevular),
    gecmis: gecmis(randevular),
    yenile,
    hakkiniGeriVer,
    baskaDerseGec,
    paraIadesiIste,
  };
}

export type RandevularimCekirdek = ReturnType<typeof useRandevularim>;
