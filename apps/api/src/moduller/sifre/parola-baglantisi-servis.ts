import { dersGerekceIstegiSemasi, PAROLA_BAGLANTISI_KURALLARI, PERSONEL_KURALLARI, UygulamaHatasi } from "@akademi/shared";
import type { IslemBaglami } from "../../cekirdek/baglam";
import { type AktorIslemi, aktorIslemiKur, type AktorTx } from "../../cekirdek/db/aktor";
import type { Sql } from "../../cekirdek/db/baglanti";
import { kimlikCoz } from "../../cekirdek/kimlik-coz";
import type { Depolar } from "../../depolar";
import { rastgeleBelirtec, sha256 } from "../kimlik";

const IZIN = "hesap.parola_baglantisi";
/** Davetten kısa: etkin bir hesabı açar. */
export const PAROLA_BAGLANTISI_SURESI_SN = 24 * 3600;
export type ParolaBaglantisiHedefi = "ogrenci" | "ogretmen" | "veli";

/**
 * Şifresini unutan ve kod alamayan kişi için tek kullanımlık yenileme bağlantısı (0031, kararlar/16). Karar 09 etkin hesaba davet verilmesini sessiz hesap devralma
 * yolu olduğu için yasaklar; bu ayrı akış o riski şöyle sınırlar: yalnız Süper ve Yönetici, gerekçe ve yeniden doğrulama (rota), denetim, 24 saat, hesap sahibine
 * bildirim, kullanılınca tüm oturumlar kapanır; personel rolü olan hesaba ve kişinin kendisine HİÇ üretilmez.
 */
export class ParolaBaglantisiServisi {
  private readonly islem: AktorIslemi;
  constructor(sql: Sql, private readonly d: Pick<Depolar, "ogrenci" | "ogretmen" | "oturum" | "personel" | "denetim">) {
    this.islem = aktorIslemiKur(sql);
  }

  private async hesap(tur: ParolaBaglantisiHedefi, id: string, tx: AktorTx): Promise<string> {
    const uygunDegil = () => new UygulamaHatasi("DOGRULAMA_HATASI", { alanlar: ["hesap"], kural: PAROLA_BAGLANTISI_KURALLARI.hesapUygunDegil });
    let kullaniciId: string | null;
    if (tur === "ogrenci") {
      const o = await this.d.ogrenci.kilitle(id, tx);
      if (!o) throw new UygulamaHatasi("BULUNAMADI", {});
      kullaniciId = o.kullaniciId;
    } else if (tur === "ogretmen") {
      const o = await this.d.ogretmen.kilitleVeOku(id, tx);
      if (!o) throw new UygulamaHatasi("BULUNAMADI", {});
      kullaniciId = o.kullaniciId;
    } else {
      const v = await this.d.ogrenci.veliHesabiKilitle(id, tx);
      if (!v) throw new UygulamaHatasi("BULUNAMADI", {});
      kullaniciId = v.kullaniciId;
    }
    // 13 yaş altı öğrencinin giriş hesabı yok; davet bekleyen, pasif ve kilitli hesap bu yolla açılmaz (davetin kendi akışı var).
    if (!kullaniciId) throw uygunDegil();
    const h = await this.d.personel.hesapKilitle(kullaniciId, tx);
    if (!h || h.silindi || h.durum !== "aktif") throw uygunDegil();
    return kullaniciId;
  }

  async uret(tur: ParolaBaglantisiHedefi, idHam: string, govde: unknown, b: IslemBaglami): Promise<{ parolaBelirteci: string }> {
    const id = kimlikCoz(idHam);
    const { gerekce } = dersGerekceIstegiSemasi.parse(govde);
    const parolaBelirteci = rastgeleBelirtec();
    await this.islem(b, async (tx) => {
      if (!(await this.d.personel.aktorIzniVar(b.aktorId, IZIN, tx))) throw new UygulamaHatasi("YETKISIZ", {});
      const kullaniciId = await this.hesap(tur, id, tx);
      if (kullaniciId === b.aktorId.toLowerCase()) throw new UygulamaHatasi("YETKISIZ", { kural: PERSONEL_KURALLARI.kendiRolu });
      if (await this.d.ogrenci.personelRoluVarMi(kullaniciId, tx)) throw new UygulamaHatasi("DOGRULAMA_HATASI", { alanlar: ["hesap"], kural: PAROLA_BAGLANTISI_KURALLARI.personelHesabi });
      await this.d.oturum.parolaBaglantisiYaz({ kullaniciId, olusturanId: b.aktorId, belirtecOzet: sha256(parolaBelirteci), sureSn: PAROLA_BAGLANTISI_SURESI_SN }, tx);
      await this.d.denetim.ekle({
        eylem: "hesap.parola_baglantisi_olusturuldu", aktorId: b.aktorId, aktorRol: b.aktorRol, nesneTur: "kullanici", nesneId: kullaniciId,
        sonra: { hesapTuru: tur }, gerekce, ip: b.ip, cihaz: b.cihaz, istekId: b.istekId,
      }, tx);
    });
    return { parolaBelirteci };
  }
}
