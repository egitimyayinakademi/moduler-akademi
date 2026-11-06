import type { ButtonHTMLAttributes, Ref } from "react";

export type DugmeTuru = "ana" | "ikincil" | "metin";

const SINIF: Record<DugmeTuru, string> = { ana: "dugme", ikincil: "dugme-ikincil", metin: "dugme-metin" };

export interface DugmeOzellikleri extends ButtonHTMLAttributes<HTMLButtonElement> {
  tur?: DugmeTuru;
  /** Tam genişlik: mobilde başparmak erişimindeki ana eylem. */
  tam?: boolean;
  /** İş sürerken düğme kapanır ve `mesgulMetni` gösterir; çift gönderim olmaz. */
  mesgul?: boolean;
  mesgulMetni?: string;
  ref?: Ref<HTMLButtonElement>;
}

/** Hap düğme, en az 44 px. Varsayılan tip "button": form içinde yanlışlıkla gönderim olmaz. */
export function Dugme({ tur = "ana", tam, mesgul, mesgulMetni, className, children, disabled, type = "button", ...kalan }: DugmeOzellikleri) {
  const sinif = [SINIF[tur], tam ? "dugme-tam" : "", className ?? ""].filter(Boolean).join(" ");
  return (
    <button {...kalan} type={type} className={sinif} disabled={disabled || mesgul}>
      {mesgul && mesgulMetni ? mesgulMetni : children}
    </button>
  );
}
