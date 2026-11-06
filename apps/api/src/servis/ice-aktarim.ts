import { createHash } from "node:crypto";
import { ICE_AKTARIM_HIZ_SINIRI, UygulamaHatasi, type OnIzlemeYaniti } from "@akademi/shared";
import { withTransaction, type Sql } from "../db/baglanti";
import type { Depolar } from "../depo";
import type { IslemBaglami } from "./baglam";
import { ogrenciCsvDogrula } from "./ogrenci-csv";

export class IceAktarimServisi {
  constructor(private readonly sql: Sql, private readonly d: Pick<Depolar, "iceAktarim" | "denetim" | "oturum">) {}

  /**
   * Yalnız ön izleme: kisi tablolarına YAZMAZ (gerçek aktarım Faz 2). Satır verisi yalnız yanıtın kod listesine dönüşür;
   * kayıtta ve denetimde sayılar ile dosya özeti durur. Dosya düzeyi hatada kayıt oluşmaz.
   */
  async ogrenciOnIzleme(govde: unknown, b: IslemBaglami): Promise<OnIzlemeYaniti> {
    await this.hizDenetle(b);
    if (typeof govde !== "string") throw new UygulamaHatasi("DOGRULAMA_HATASI", { kural: "GOVDE_METIN_OLMALI" });
    const sonuc = ogrenciCsvDogrula(govde);
    const dosyaOzet = createHash("sha256").update(govde, "utf8").digest("hex");
    const dosyaBayt = Buffer.byteLength(govde, "utf8");

    const kayitId = await withTransaction(this.sql, async (tx) => {
      const { id } = await this.d.iceAktarim.ekle({
        tur: "ogrenci", asama: "on_izleme", dosyaOzet, dosyaBayt,
        toplam: sonuc.toplam, gecerli: sonuc.gecerli, hatali: sonuc.hatali, olusturanId: b.aktorId,
      }, tx);
      await this.d.denetim.ekle({
        eylem: "ice_aktarim.on_izleme", aktorId: b.aktorId, aktorRol: b.aktorRol, nesneTur: "ice_aktarim", nesneId: id,
        sonra: { tur: "ogrenci", toplam: sonuc.toplam, gecerli: sonuc.gecerli, hatali: sonuc.hatali },
        ip: b.ip, cihaz: b.cihaz, istekId: b.istekId,
      }, tx);
      return id;
    });
    return { kayitId, ...sonuc };
  }

  /** Ayrıştırmadan önce: sayaç önce artar (eşzamanlı istek aşamaz), dosya hatası da sayılır. Anahtar kullanıcı kimliğinin özeti. */
  private async hizDenetle(b: IslemBaglami): Promise<void> {
    const { limit, pencereSn } = ICE_AKTARIM_HIZ_SINIRI;
    const ozet = createHash("sha256").update(b.aktorId, "utf8").digest("hex");
    const { sayac, kalanSn } = await this.d.oturum.sinirArtir("on_izleme_kullanici", ozet, pencereSn);
    if (sayac <= limit) return;
    if (sayac === limit + 1) {
      await this.d.denetim.ekle({
        eylem: "oturum.sinir_asildi", aktorId: b.aktorId, aktorRol: b.aktorRol,
        sonra: { kapsam: "on_izleme_kullanici" }, ip: b.ip, cihaz: b.cihaz, istekId: b.istekId,
      });
    }
    throw new UygulamaHatasi("COK_ISTEK", { retryAfter: Math.max(1, kalanSn) });
  }
}
