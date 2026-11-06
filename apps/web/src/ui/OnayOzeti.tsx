import { useEffect, useRef, type FormEvent, type ReactNode } from "react";
import { Bildirim } from "./Bildirim";
import { Dugme } from "./Dugme";
import { MetinAlani } from "./Girdi";
import { AltSayfa, Pencere } from "./Katman";

interface Ozellikler {
  /** Web görünümü "pencere", mobil görünümü "alt-sayfa" verir; düzen seçimi görünümdedir. */
  kabuk: "pencere" | "alt-sayfa";
  baslik: string;
  /** İşlemin sonucu: ne değişecek, kaç kayıt etkilenecek. */
  children: ReactNode;
  onayMetni: string;
  onayla: () => void;
  vazgec: () => void;
  vazgecMetni?: string;
  mesgul?: boolean;
  mesgulMetni?: string;
  hata?: string | null;
  /** Verilirse gerekçe alanı çıkar. */
  gerekce?: { deger: string; degistir: (d: string) => void; hata?: string | undefined };
}

/** Kritik işlem onayı: sonuç özeti + gerekçe + eylem adını taşıyan düğme + Vazgeç (PLAN 10). */
export function OnayOzeti({ kabuk, baslik, children, onayMetni, onayla, vazgec, vazgecMetni = "Vazgeç", mesgul, mesgulMetni, hata, gerekce }: Ozellikler) {
  const mobil = kabuk === "alt-sayfa";
  const Kabuk = mobil ? AltSayfa : Pencere;
  const gerekceRef = useRef<HTMLTextAreaElement>(null);
  const gerekceHatasi = gerekce?.hata;

  useEffect(() => {
    if (gerekceHatasi) gerekceRef.current?.focus();
  }, [gerekceHatasi]);

  function gonder(olay: FormEvent) {
    olay.preventDefault();
    if (!mesgul) onayla();
  }

  return (
    <Kabuk etiket={baslik} kapat={mesgul ? undefined : vazgec}>
      <form className="onay" noValidate onSubmit={gonder} aria-busy={!!mesgul}>
        <h2>{baslik}</h2>
        <div className="onizleme" role="group" aria-label="İşlem özeti">{children}</div>
        {gerekce && (
          <MetinAlani
            ref={gerekceRef}
            etiket="Gerekçe"
            aciklama="Denetim kaydına yazılır. Kişi bilgisi yazmayın."
            rows={3}
            maxLength={500}
            value={gerekce.deger}
            hata={gerekce.hata}
            onChange={(e) => gerekce.degistir(e.target.value)}
          />
        )}
        {hata && <Bildirim ton="hata">{hata}</Bildirim>}
        <div className={mobil ? "onay-eylem-mobil" : "onay-eylem-web"}>
          <Dugme type="submit" tam={mobil} mesgul={!!mesgul} mesgulMetni={mesgulMetni ?? "Kaydediliyor…"}>{onayMetni}</Dugme>
          <Dugme tur="metin" tam={mobil} disabled={!!mesgul} onClick={vazgec}>{vazgecMetni}</Dugme>
        </div>
      </form>
    </Kabuk>
  );
}
