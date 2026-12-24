import { useState } from "react";
import { izinVarMi, useOturum } from "../../app/oturum";
import { hataMetniDan } from "../../shared/hata";
import { gecersizKil, useSorgu } from "../../shared/sorgu";
import { yazmaHataMetni } from "../../shared/yazmaHatasi";
import { aranacakApi, paketIstegiApi, type AramaHedefi, type AramaSonucu, type Aranacak, type PaketIstegi } from "./api";
import type { AramaKisi } from "./model";

const ANAHTAR = "ogrenciler/aranacaklar";
export const ISTEK_ANAHTARI = "paketler/istekler";

/** "Ara": numara basılınca okunur (denetime yazılır); pencere kapanınca bellekten de düşer. */
export function useArama() {
  const [kisi, setKisi] = useState<AramaKisi | null>(null);
  const [hedef, setHedef] = useState<AramaHedefi | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const kapat = () => { setKisi(null); setHedef(null); setHata(null); };
  async function ac(k: AramaKisi) {
    setKisi(k); setHedef(null); setHata(null);
    try {
      const h = await aranacakApi.hedef(k.ogrenciId);
      setKisi((simdiki) => { if (simdiki?.ogrenciId === k.ogrenciId) setHedef(h); return simdiki; });
    } catch (e) { setHata(hataMetniDan(e)); }
  }
  return { kisi, hedef, hata, ac, kapat };
}
export type AramaCekirdegi = ReturnType<typeof useArama>;

/** Aranacaklar listesi, arama sonucu (görüşüldü 3 gün, ulaşılamadı yarına kadar gizler) ve geri alma. */
type Kim = Pick<Aranacak, "ogrenciId" | "ad">;
export function useAranacaklar() {
  const gorur = izinVarMi(useOturum(), "ogrenci.duzenle");
  const liste = useSorgu(gorur ? ANAHTAR : null, aranacakApi.listele);
  const arama = useArama();
  const [son, setSon] = useState<(Kim & { sonuc: AramaSonucu }) | null>(null);
  const [hata, setHata] = useState<string | null>(null);
  const [mesgul, setMesgul] = useState(false);
  async function isaretle(k: Kim, sonuc: AramaSonucu | null) {
    setMesgul(true); setHata(null);
    try {
      await aranacakApi.isaretle(k.ogrenciId, sonuc);
      setSon(sonuc ? { ogrenciId: k.ogrenciId, ad: k.ad, sonuc } : null);
      arama.kapat();
      gecersizKil(ANAHTAR);
    } catch (e) { setHata(yazmaHataMetni(e)); } finally { setMesgul(false); }
  }
  return { gorur, liste, arama, son, hata, mesgul, sonucla: (sonuc: AramaSonucu) => (arama.kisi ? isaretle(arama.kisi, sonuc) : undefined), geriAl: () => (son ? isaretle(son, null) : undefined), sonKapat: () => setSon(null) };
}
export type AranacaklarCekirdegi = ReturnType<typeof useAranacaklar>;

/** Öğrenci ve velilerin paket istekleri; satış açılınca kendiliğinden düşer. */
export function usePaketIstekleri() {
  const gorur = izinVarMi(useOturum(), "paket.duzenle");
  const liste = useSorgu(gorur ? ISTEK_ANAHTARI : null, aranacakApi.istekler);
  const [hata, setHata] = useState<string | null>(null);
  async function kapat(i: PaketIstegi) {
    setHata(null);
    try { await aranacakApi.istekKapat(i.ogrenciId); gecersizKil(ISTEK_ANAHTARI); } catch (e) { setHata(yazmaHataMetni(e)); }
  }
  return { gorur, liste, istekler: liste.veri ?? [], hata, kapat };
}

/** Öğrenci (kimliksiz) ya da veli (çocuk kimliğiyle): açık istek var mı, iste. */
export function usePaketIstegi(cocukId?: string) {
  const anahtar = `paket-istegi?kim=${cocukId ?? "ben"}`;
  const durum = useSorgu(anahtar, (s) => paketIstegiApi.oku(cocukId, s));
  const [mesgul, setMesgul] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  async function iste() {
    setMesgul(true); setHata(null);
    try { await paketIstegiApi.gonder(cocukId); gecersizKil(anahtar); } catch (e) { setHata(yazmaHataMetni(e)); } finally { setMesgul(false); }
  }
  return { hazir: durum.veri !== undefined, istekAt: durum.veri?.istekAt ?? null, mesgul, hata, iste };
}
