import type { Ref } from "react";
import { Girdi } from "../../ui";

interface Ozellikler {
  id: string;
  alanRef: Ref<HTMLInputElement>;
  etiket: string;
  gorunur: boolean;
  /** Şimdiki şifre mi, yeni şifre mi: parola yöneticisi doğru alanı doldurur. */
  tur?: "current-password" | "new-password";
  aciklama?: string;
  hata?: string | undefined;
  alanSinif?: string;
  sinif?: string;
  son?: boolean;
}

/** Denetimsiz şifre alanı: değer React durumuna ve DOM `value` özniteliğine geçmez, gönderimde ref'ten okunur (B-35). */
export function SifreAlani({ id, alanRef, etiket, gorunur, tur = "new-password", aciklama, hata, alanSinif, sinif, son }: Ozellikler) {
  return (
    <Girdi
      id={id}
      ref={alanRef}
      etiket={etiket}
      {...(alanSinif ? { alanSinif } : {})}
      {...(sinif ? { sinif } : {})}
      type={gorunur ? "text" : "password"}
      autoComplete={tur}
      autoCapitalize="none"
      autoCorrect="off"
      spellCheck={false}
      enterKeyHint={son ? "go" : "next"}
      aciklama={aciklama}
      hata={hata}
    />
  );
}
