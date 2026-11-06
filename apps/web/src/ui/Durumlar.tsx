import type { ReactNode } from "react";
import { Dugme } from "./Dugme";

/** Boş durum: ne olduğu ve varsa tek eylem. */
export function Bos({ baslik, children, eylem }: { baslik?: string; children?: ReactNode; eylem?: ReactNode }) {
  return (
    <div className="bos-durum">
      {baslik && <h2>{baslik}</h2>}
      {children && <p>{children}</p>}
      {eylem}
    </div>
  );
}

export function Yukleniyor({ metin = "Yükleniyor…" }: { metin?: string }) {
  return <p className="soluk" role="status">{metin}</p>;
}

/** Yükleme hatası: sunucu metni değil, istemcideki Türkçe metin gelir; varsa yeniden deneme eylemi. */
export function Hata({ children, tekrar }: { children: ReactNode; tekrar?: () => void }) {
  return (
    <div className="hata-durum">
      <p role="alert" className="sonuc sonuc-hata">{children}</p>
      {tekrar && <Dugme tur="ikincil" onClick={tekrar}>Tekrar dene</Dugme>}
    </div>
  );
}
