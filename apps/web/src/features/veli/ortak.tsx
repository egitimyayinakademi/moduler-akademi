import { useState } from "react";
import type { VeliGorunumu, VeliIletisimi } from "@akademi/shared";
import { Dugme } from "../../ui";
import { ogrenciApi } from "../ogrenci/api";

export const VELI_BOS = "Veli kaydı yok. Veliler öğrenci kaydında eklenir.";
export const aramaYok = (a: string) => `‘${a.trim()}’ ile eşleşen veli yok.`;

/**
 * Numara varsayılan kapalı (karar 28, 30): liste maskeli gelir; "Göster" ayrı istektir ve sunucuda denetime yazılır.
 * Açık değer yalnız bileşen durumunda tutulur (önbelleğe, adrese, depoya yazılmaz); satır değişince ya da "Gizle" ile kapanır.
 */
export function useNumaraAc(veli: VeliGorunumu) {
  const [acik, setAcik] = useState<VeliIletisimi | null>(null);
  const [bekliyor, setBekliyor] = useState(false);
  const [hata, setHata] = useState(false);
  const goster = async () => {
    if (bekliyor) return;
    setBekliyor(true);
    setHata(false);
    try { setAcik(await ogrenciApi.veliIletisim(veli.id)); } catch { setHata(true); } finally { setBekliyor(false); }
  };
  return { acik, bekliyor, hata, goster, gizle: () => setAcik(null) };
}
export type NumaraDurumu = ReturnType<typeof useNumaraAc>;

/** Maskeli numara aranmaz ve kopyalanmaz; açılan numara arama bağlantısı olur. Finans'ta açma yok. */
export function Numara({ veli, durum }: { veli: VeliGorunumu; durum: NumaraDurumu }) {
  const { acik, bekliyor, hata, goster, gizle } = durum;
  // Telefon yok ama e-posta var: açma düğmesi yine gerekir (uç ikisini birlikte döndürür).
  if (!veli.telefon && !(veli.eposta && veli.numaraAcilabilir)) return <span className="soluk">Kayıtlı değil</span>;
  const telefon = acik?.telefon ?? veli.telefon;
  return (
    <>
      {!telefon ? <span className="soluk">Kayıtlı değil</span> : acik?.telefon ? <a className="og-tel" href={`tel:${acik.telefon}`}>{telefon}</a> : <span aria-label="Maskeli numara">{telefon}</span>}
      {veli.numaraAcilabilir && (
        <>
          {" "}
          <Dugme tur="metin" onClick={acik ? gizle : goster} disabled={bekliyor}>{acik ? "Gizle" : "Göster"}</Dugme>
          {hata && <span role="alert" className="soluk"> Numara açılamadı. Tekrar deneyin.</span>}
        </>
      )}
    </>
  );
}

/** E-posta aynı kurala bağlıdır: açılana kadar maskeli. */
export const epostaMetni = (veli: VeliGorunumu, durum: NumaraDurumu): string | null => durum.acik?.eposta ?? veli.eposta;
