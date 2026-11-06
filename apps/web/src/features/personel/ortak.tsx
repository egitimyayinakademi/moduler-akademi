import { useEffect, useRef } from "react";
import { Etiket } from "../../ui";
import { durumBilgisi, ROLLER } from "./katalog";

export function DurumRozeti({ durum }: { durum: string }) {
  const d = durumBilgisi(durum);
  return <Etiket ton={d.ton}>{d.metin}</Etiket>;
}

/** Rol seçimi: Türkçe ad ve bir satır açıklama. Görünüm kendi yerleşim sınıfını verir. */
export function RolSecici({ secili, degistir, hata, sinif }: { secili: readonly string[]; degistir: (kod: string) => void; hata?: string | undefined; sinif: string }) {
  return (
    <fieldset className={sinif} aria-describedby={hata ? "personel-rol-hata" : undefined} data-hatali={hata ? "" : undefined}>
      <legend>Roller</legend>
      {ROLLER.map((r) => (
        <label key={r.kod}>
          <input type="checkbox" checked={secili.includes(r.kod)} onChange={() => degistir(r.kod)} />
          <span>
            <strong>{r.ad}</strong>
            <span className="soluk">{r.aciklama}</span>
          </span>
        </label>
      ))}
      {hata && <p id="personel-rol-hata" className="alan-hata">{hata}</p>}
    </fieldset>
  );
}

/** Form denemesi başarısız olunca odak ilk hatalı alana gider. */
export function useIlkHatayaOdak(sayac: number) {
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (sayac > 0) form.current?.querySelector<HTMLElement>('[aria-invalid="true"], fieldset[data-hatali] input')?.focus();
  }, [sayac]);
  return form;
}
