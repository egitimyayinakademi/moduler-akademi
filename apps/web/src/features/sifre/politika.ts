/** Şifre kuralları ve metinleri: davet, yenileme ve değiştirme ekranları aynı metni söyler. Son söz sunucudadır. */
export const SIFRE_EN_AZ = 10;
export const POLITIKA_IPUCU = `En az ${SIFRE_EN_AZ} karakter olmalı, e-postanızı içermemeli.`;

export interface YeniSifreHatalari {
  sifre?: string;
  tekrar?: string;
}

export function yeniSifreDenetle(sifre: string, tekrar: string): YeniSifreHatalari {
  if (sifre.length < SIFRE_EN_AZ) return { sifre: `Şifre en az ${SIFRE_EN_AZ} karakter olmalı.` };
  if (sifre !== tekrar) return { tekrar: "Şifreler aynı değil. İkisini de aynı yazın." };
  return {};
}

const KURAL_METNI: Record<string, string> = {
  PAROLA_EPOSTA_ICERIYOR: "Şifre e-postanızı içeremez.",
  PAROLA_COK_KISA: `Şifre en az ${SIFRE_EN_AZ} karakter olmalı.`,
  PAROLA_ZAYIF: "Bu şifre kolay tahmin ediliyor. Farklı karakterlerden oluşan, yaygın olmayan bir şifre seçin.",
  PAROLA_AYNI: "Yeni şifre şimdiki şifrenizle aynı. Farklı bir şifre yazın.",
};

/** Sunucunun `parametreler.kural` değeri için metin. */
export const politikaMetni = (kural: unknown): string => (typeof kural === "string" && KURAL_METNI[kural]) || `Bu şifre kabul edilmedi. ${POLITIKA_IPUCU}`;
