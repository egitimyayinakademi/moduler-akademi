import { BAGLANTI_ACILIS_DK, BAGLANTI_KURALLARI, UygulamaHatasi, baglantiAcilisAni, type DersBaglantisi } from "@akademi/shared";
import type { IslemBaglami } from "../../cekirdek/baglam";
import type { AktorTx } from "../../cekirdek/db/aktor";
import type { Depolar } from "../../depolar";

const kural = (k: string, ek: Record<string, unknown> = {}) => new UygulamaHatasi("DOGRULAMA_HATASI", { kural: k, ...ek });

/**
 * Öğrenci ve velinin ortak bağlantı kapısı (karar 04/24): onaylı randevu, yayındaki ders, dersten 30 dk önce ile ders bitişi arası. Sahiplik çağıranda;
 * `ogrenciId` ile eşleşmeyen randevu 404. Alınma anı randevuya yazılır (L-32), görüntüleme denetime yazılır, bağlantının değeri HİÇBİR yere yazılmaz.
 */
export async function randevuBaglantisi(
  d: Pick<Depolar, "randevu" | "dersOturumu" | "denetim">, randevuId: string, ogrenciId: string, kaynak: "ogrenci" | "veli", b: IslemBaglami, tx: AktorTx,
): Promise<DersBaglantisi> {
  const r = await d.randevu.baglantiBilgisi(randevuId, ogrenciId, tx);
  if (!r) throw new UygulamaHatasi("BULUNAMADI", {});
  const simdi = (await d.dersOturumu.simdi(tx)).getTime();
  if (r.durum !== "onaylandi" || r.oturumDurumu !== "yayinda" || simdi >= new Date(r.bitisAt).getTime()) throw kural(BAGLANTI_KURALLARI.kapali);
  const acilisAt = baglantiAcilisAni(r.baslangicAt);
  if (simdi < new Date(acilisAt).getTime()) throw kural(BAGLANTI_KURALLARI.acilmadi, { acilisAt, dakika: BAGLANTI_ACILIS_DK });
  if (!r.baglanti) throw kural(BAGLANTI_KURALLARI.eklenmemis);
  if (!(await d.randevu.baglantiAlindi(randevuId, tx))) throw kural(BAGLANTI_KURALLARI.kapali);
  await d.denetim.ekle({
    eylem: "randevu.baglanti_goruntulendi", aktorId: b.aktorId, aktorRol: b.aktorRol, nesneTur: "randevu", nesneId: randevuId,
    sonra: { kaynak }, ip: b.ip, cihaz: b.cihaz, istekId: b.istekId,
  }, tx);
  return { baglanti: r.baglanti };
}
