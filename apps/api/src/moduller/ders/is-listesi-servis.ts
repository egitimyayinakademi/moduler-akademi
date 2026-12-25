import { IS_KALEMI_TURLERI, IS_LISTESI_GERI_GUN, IS_LISTESI_YOKLAMA_GERI_GUN, IS_LISTESI_TUR_SINIRI, type IsKalemi, type IsKalemiTuru, type IsListesi } from "@akademi/shared";
import type { IslemBaglami } from "../../cekirdek/baglam";
import { type AktorIslemi, aktorIslemiKur } from "../../cekirdek/db/aktor";
import type { Sql } from "../../cekirdek/db/baglanti";
import type { Depolar } from "../../depolar";
import { ayarSayisi } from "./telafi";

/** Her kalem türünün kendi izin kapısı: hepsi gerekir, biri eksikse tür hiç dönmez (kalem sayısı bile sızmaz). Rota `takvim.goruntule` ister. */
const KALEM_IZINLERI: Readonly<Record<IsKalemiTuru, readonly string[]>> = {
  yoklama_eksik: ["takvim.goruntule"],
  min_alti: ["takvim.goruntule"],
  // Etkilenen öğrenci sayısı randevu verisidir.
  yapamadi: ["takvim.goruntule", "randevu.goruntule"],
  plan_degisti: ["takvim.goruntule", "randevu.goruntule"],
};

/**
 * G-22 personel iş listesi. Sorgu tabanlı (worker yok, bildirim yok): her istekte anlık hesaplanır. Eşikler ayarlardan:
 * `katilim.girme_sure_saat` (yoklama penceresi), `min_katilimci.kontrol_saat` (min altı). Kalemler ders düzeyindedir: kurs, öğretmen adı, saat, sayılar;
 * öğrenci adı ve telefon bu uçta yok (ayrıntı için `GET /ders-oturumlari/:id/etkilenenler`, orada telefon ayrıca izne bağlı). Yetkisiz tür görünmez.
 */
export class IsListesiServisi {
  private readonly islem: AktorIslemi;
  constructor(sql: Sql, private readonly d: Pick<Depolar, "isListesi" | "ayar" | "personel" | "dersOturumu">) {
    this.islem = aktorIslemiKur(sql);
  }

  async listele(b: IslemBaglami): Promise<IsListesi> {
    return this.islem(b, async (tx) => {
      const turler: IsKalemiTuru[] = [];
      for (const t of IS_KALEMI_TURLERI) {
        let tamam = true;
        for (const izin of KALEM_IZINLERI[t]) if (!(await this.d.personel.aktorIzniVar(b.aktorId, izin, tx))) { tamam = false; break; }
        if (tamam) turler.push(t);
      }
      const simdi = await this.d.dersOturumu.simdi(tx);
      if (turler.length === 0) return { kalemler: [], kesildi: false, sunucuSaati: simdi.toISOString() };
      const girmeSaat = await ayarSayisi(this.d, "katilim.girme_sure_saat", tx);
      const minKontrolSaat = await ayarSayisi(this.d, "min_katilimci.kontrol_saat", tx);
      const hepsi = await this.d.isListesi.kalemler({ turler, girmeSaat, minKontrolSaat, geriGun: IS_LISTESI_GERI_GUN, yoklamaGeriGun: IS_LISTESI_YOKLAMA_GERI_GUN, limit: IS_LISTESI_TUR_SINIRI }, tx);
      let kesildi = false;
      const kalemler: IsKalemi[] = [];
      for (const t of IS_KALEMI_TURLERI) {
        const bu = hepsi.filter((k) => k.tur === t);
        if (bu.length > IS_LISTESI_TUR_SINIRI) kesildi = true;
        kalemler.push(...bu.slice(0, IS_LISTESI_TUR_SINIRI));
      }
      return { kalemler, kesildi, sunucuSaati: simdi.toISOString() };
    });
  }
}
