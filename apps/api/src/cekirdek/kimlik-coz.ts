import { UygulamaHatasi } from "@akademi/shared";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Biçimsiz kimlik sorguya gitmez, bilinmeyenle aynı 404. Küçük harfe iner: büyük harfli UUID "kendi hesabı" denetimini atlayamaz. */
export function kimlikCoz(ham: string): string {
  if (!UUID.test(ham)) throw new UygulamaHatasi("BULUNAMADI", {});
  return ham.toLowerCase();
}
