import { ODEME_ACIK_DURUMLARI, type SatisDurumu, type SatisGorunumu } from "@akademi/shared";
import type { EtiketTonu } from "../../ui";

export type SatisSuzgeci = "" | SatisDurumu;
export const SUZGEC_SECENEKLERI: readonly { deger: SatisSuzgeci; metin: string }[] = [
  { deger: "", metin: "Hepsi" }, { deger: "odendi", metin: "Ödenen" }, { deger: "odeme_bekliyor", metin: "Bekleyen" }, { deger: "iptal", metin: "İptal" },
];
/** `/satislar` en yeni 200 kaydı döner. */
export const LISTE_SINIRI = 200;

const DURUM: Record<string, { metin: string; ton: EtiketTonu }> = {
  bekleniyor: { metin: "Ödeme bekleniyor", ton: "uyari" }, kontrol: { metin: "Kontrol ediliyor", ton: "uyari" }, eksik_bilgi: { metin: "Eksik bilgi istendi", ton: "uyari" },
  tutar_uyusmazligi: { metin: "Tutar uyuşmuyor", ton: "uyari" }, yanlis_hesap: { metin: "Yanlış hesap", ton: "uyari" }, basarili: { metin: "Ödendi", ton: "ok" },
  reddedildi: { metin: "Reddedildi", ton: "sorun" }, iade_bekliyor: { metin: "İade sürecinde", ton: "notr" }, kismi_iade: { metin: "Kısmen iade edildi", ton: "notr" }, tam_iade: { metin: "İade edildi", ton: "notr" },
};
export const odemeDurumu = (s: SatisGorunumu): { metin: string; ton: EtiketTonu } =>
  (s.odeme && DURUM[s.odeme.durum]) || (s.durum === "iptal" ? { metin: "İptal", ton: "notr" } : { metin: "Beklemede", ton: "notr" });

const ALINMIS = new Set(["basarili", "iade_bekliyor", "kismi_iade", "tam_iade"]);
/** Listedeki satışların toplamı. Alınan: onaylanmış ödeme, sonradan yapılan iade düşülmez (iade tutarı bu listede yok). */
export function hesapOzeti(liste: readonly SatisGorunumu[]): { alinan: number; bekleyen: number } {
  let alinan = 0;
  let bekleyen = 0;
  for (const s of liste) {
    if (!s.odeme) continue;
    if (ALINMIS.has(s.odeme.durum)) alinan += s.odeme.tutarKurus;
    else if (s.durum === "odeme_bekliyor" && ODEME_ACIK_DURUMLARI.includes(s.odeme.durum)) bekleyen += s.odeme.tutarKurus;
  }
  return { alinan, bekleyen };
}
export const iadeVar = (liste: readonly SatisGorunumu[]) => liste.some((s) => s.odeme?.durum === "kismi_iade" || s.odeme?.durum === "tam_iade");
