import { useId, type InputHTMLAttributes, type ReactNode, type Ref, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";

interface AlanOrtak {
  etiket: string;
  /** Alan altındaki hata metni; varsa alan aria-invalid olur ve metne bağlanır. */
  hata?: string | undefined;
  /** Alan altındaki kısa açıklama; ekran okuyucuya bağlanır. */
  aciklama?: ReactNode;
  /** Etiket + alan + hata sarmalının sınıfı. */
  alanSinif?: string;
  /** Girdi öğesinin sınıfı (varsayılan "girdi"). */
  sinif?: string;
}

function useAlan(id: string | undefined, hata: string | undefined, aciklama: ReactNode) {
  const uretilen = useId();
  const kimlik = id ?? uretilen;
  const hataId = hata ? `${kimlik}-hata` : undefined;
  const aciklamaId = aciklama ? `${kimlik}-aciklama` : undefined;
  return { kimlik, hataId, aciklamaId, describedBy: [aciklamaId, hataId].filter(Boolean).join(" ") || undefined };
}

function AlanAlti({ hata, hataId, aciklama, aciklamaId }: { hata: string | undefined; hataId: string | undefined; aciklama: ReactNode; aciklamaId: string | undefined }) {
  return (
    <>
      {aciklama && <p id={aciklamaId} className="alan-aciklama">{aciklama}</p>}
      {hata && <p id={hataId} className="alan-hata">{hata}</p>}
    </>
  );
}

export interface GirdiOzellikleri extends AlanOrtak, Omit<InputHTMLAttributes<HTMLInputElement>, "className"> {
  ref?: Ref<HTMLInputElement>;
  /** Alanın yanına oturan öğe (ör. şifreyi göster); `sarmalSinif` ile konumlanır. */
  sonEk?: ReactNode;
  sarmalSinif?: string;
  /** Hata metninin altına gelen öğe. */
  altEk?: ReactNode;
}

/** Etiketli metin alanı. Yazı 16 px (iOS'ta yakınlaşma olmaz), yükseklik en az 44 px. */
export function Girdi({ etiket, hata, aciklama, alanSinif, sinif = "girdi", id, sonEk, sarmalSinif, altEk, ...kalan }: GirdiOzellikleri) {
  const a = useAlan(id, hata, aciklama);
  const girdi = <input {...kalan} id={a.kimlik} className={sinif} aria-invalid={!!hata} aria-describedby={a.describedBy} />;
  return (
    <div className={alanSinif ?? "alan"}>
      <label htmlFor={a.kimlik}>{etiket}</label>
      {sonEk ? <div className={sarmalSinif}>{girdi}{sonEk}</div> : girdi}
      <AlanAlti hata={hata} hataId={a.hataId} aciklama={aciklama} aciklamaId={a.aciklamaId} />
      {altEk}
    </div>
  );
}

export interface MetinAlaniOzellikleri extends AlanOrtak, Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "className"> {
  ref?: Ref<HTMLTextAreaElement>;
}

export function MetinAlani({ etiket, hata, aciklama, alanSinif, sinif = "girdi girdi-cok", id, ...kalan }: MetinAlaniOzellikleri) {
  const a = useAlan(id, hata, aciklama);
  return (
    <div className={alanSinif ?? "alan"}>
      <label htmlFor={a.kimlik}>{etiket}</label>
      <textarea {...kalan} id={a.kimlik} className={sinif} aria-invalid={!!hata} aria-describedby={a.describedBy} />
      <AlanAlti hata={hata} hataId={a.hataId} aciklama={aciklama} aciklamaId={a.aciklamaId} />
    </div>
  );
}

export interface SecimSecenegi {
  deger: string;
  metin: string;
}

export interface SecimOzellikleri extends AlanOrtak, Omit<SelectHTMLAttributes<HTMLSelectElement>, "className"> {
  secenekler: readonly SecimSecenegi[];
  ref?: Ref<HTMLSelectElement>;
}

/** Tarayıcının kendi seçicisi: klavye ve dokunmatik davranışı platformdan gelir. */
export function Secim({ etiket, hata, aciklama, alanSinif, sinif = "girdi", id, secenekler, ...kalan }: SecimOzellikleri) {
  const a = useAlan(id, hata, aciklama);
  return (
    <div className={alanSinif ?? "alan"}>
      <label htmlFor={a.kimlik}>{etiket}</label>
      <select {...kalan} id={a.kimlik} className={sinif} aria-invalid={!!hata} aria-describedby={a.describedBy}>
        {secenekler.map((s) => (
          <option key={s.deger} value={s.deger}>{s.metin}</option>
        ))}
      </select>
      <AlanAlti hata={hata} hataId={a.hataId} aciklama={aciklama} aciklamaId={a.aciklamaId} />
    </div>
  );
}
