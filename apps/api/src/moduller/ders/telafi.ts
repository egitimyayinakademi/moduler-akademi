import { AYAR_TANIMLARI, HAK_NEDENLERI, type AyarAnahtari } from "@akademi/shared";
import type { AktorTx } from "../../cekirdek/db/aktor";
import type { Depolar } from "../../depolar";

/** Tam sayı ayarı anlık okunur; tanımsız ya da bozuksa varsayılan (PLAN 4, 5). */
export async function ayarSayisi(d: Pick<Depolar, "ayar">, anahtar: AyarAnahtari, tx: AktorTx): Promise<number> {
  const a = (await d.ayar.listele(tx)).find((x) => x.anahtar === anahtar);
  return typeof a?.deger === "number" && Number.isInteger(a.deger) ? a.deger : (AYAR_TANIMLARI[anahtar].varsayilan as number);
}

/** `telafi.gecerlilik_gun`. */
export const telafiGunSayisi = (d: Pick<Depolar, "ayar">, tx: AktorTx): Promise<number> => ayarSayisi(d, "telafi.gecerlilik_gun", tx);

/** N3: telafi nedeni kaynağa göre ayrışır (`hak_defteri.neden` serbest metin, kısıt yalnız dolu olmasını ister); bilinmeyen kaynak `ders_iptali`. */
const telafiNedeni = (kaynak: string): string =>
  kaynak === "ogretmen_yapamadi" ? HAK_NEDENLERI.ogretmenYapamadi : kaynak === "plan_itirazi" ? HAK_NEDENLERI.planItirazi : HAK_NEDENLERI.dersIptali;

/**
 * Ders iptali ve "öğretmen yapamadı" için TEK telafi yolu (karar 13): her randevu için, aynı işlemde ve bu sırayla:
 * iptal olayı (randevu başına tek, DB UNIQUE) -> randevu `telafi_bekliyor` (son durum) -> 0 TL telafi paketi (bitiş = şimdi + gün) -> `telafi` +1 (iptal_id'li).
 * Çağıran oturumu kilitlemiş ve randevuları `id` sırasıyla kilitlemiştir; yalnız yer tutan (onay_bekliyor, onaylandi) randevular gelir, bu yüzden aynı randevuya
 * ikinci telafi yazılamaz (durum telafi_bekliyor'dan çıkmaz, DB UNIQUE ikinci kapıdır). Defter SQL'i burada değil: yalnız mevcut `satirEkle` çağrılır.
 */
export async function randevulariTelafiyeAl(
  d: Pick<Depolar, "randevu" | "hakDefteri">,
  g: {
    oturumId: string; tur: "bireysel" | "grup"; bransId: string; randevular: readonly { id: string; ogrenciId: string }[];
    olayKaynagi: string; gerekce: string; gunSayisi: number; aktorId: string;
  },
  tx: AktorTx,
): Promise<number> {
  let telafiSayisi = 0;
  for (const r of g.randevular) {
    // Yer tutma (hak harcanmadı): telafi doğmaz; randevu iptal olur, yer tutma kapanır (iade ve telafi yok).
    if (await d.randevu.yerTutmaAcikMi(r.id, tx)) {
      await d.randevu.iptalOlayiEkle({ randevuId: r.id, oturumId: g.oturumId, olusturanId: g.aktorId, kaynak: g.olayKaynagi, gerekce: g.gerekce }, tx);
      await d.randevu.durumDegistir(r.id, "iptal", tx);
      await d.randevu.yerTutmaIptalEt(r.id, tx);
      continue;
    }
    const olay = await d.randevu.iptalOlayiEkle({ randevuId: r.id, oturumId: g.oturumId, olusturanId: g.aktorId, kaynak: g.olayKaynagi, gerekce: g.gerekce }, tx);
    await d.randevu.durumDegistir(r.id, "telafi_bekliyor", tx);
    const paket = await d.randevu.telafiPaketiEkle({ ogrenciId: r.ogrenciId, tur: g.tur, bransId: g.bransId, randevuId: r.id, gunSayisi: g.gunSayisi }, tx);
    await d.hakDefteri.satirEkle({
      ogrenciPaketiId: paket.id, tur: "telafi", adet: 1, neden: telafiNedeni(g.olayKaynagi), randevuId: r.id, iptalId: olay, gecerlilikBitis: paket.bitisAt, olusturanId: g.aktorId,
    }, tx);
    telafiSayisi += 1;
  }
  return telafiSayisi;
}
