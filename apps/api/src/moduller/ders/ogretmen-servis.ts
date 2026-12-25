import {
  adSoyadAyir, OTURUM_KURALLARI, dersGerekceIstegiSemasi, dersSuzgecSemasi, ogretmenBranslarIstegiSemasi, ogretmenEkleIstegiCoz, ogretmenGuncelleIstegiSemasi, OGRETMEN_KURALLARI,
  PERSONEL_KURALLARI, telefonNormalize, UygulamaHatasi, type OgretmenAyrintisi, type OgretmenGorunumu,
} from "@akademi/shared";
import type { IslemBaglami } from "../../cekirdek/baglam";
import { type AktorIslemi, aktorIslemiKur, type AktorTx } from "../../cekirdek/db/aktor";
import type { Sql } from "../../cekirdek/db/baglanti";
import { kimlikCoz } from "../../cekirdek/kimlik-coz";
import type { Depolar } from "../../depolar";
import type { OgretmenAyrintiKaydi, OgretmenHedefi, OgretmenKaydi } from "./tipler";
import { DAVET_SURESI_SN, epostaNormalizeEt, rastgeleBelirtec, sha256 } from "../kimlik";

const YAZMA_IZNI = "ogretmen.duzenle";
const PERSONEL_IZNI = "personel.duzenle";

/** Liste görünümü: telefon, e-posta, bağlantı tür olarak yok (04/24, 04/30). */
const gorunum = (k: OgretmenKaydi): OgretmenGorunumu => ({
  id: k.id, kullaniciId: k.kullaniciId, adSoyad: `${k.ad} ${k.soyad}`.trim(), durum: k.durum, hesapDurumu: k.hesapDurumu,
  branslar: k.branslar, baglantiVar: k.baglantiVar, surum: k.surum,
});
const ayrintiGorunumu = (k: OgretmenAyrintiKaydi): OgretmenAyrintisi => ({ ...gorunum(k), eposta: k.eposta, telefon: k.telefon, sabitLink: k.sabitLink });

/**
 * G-02. Hesaba dokunan yazmalar personel danışma kilidiyle sıralanır: iletişim düzeltmesi son Süper sayımını etkileyebilir (B-6), hedef iki role sahip olabilir.
 * Kural kapısı L-11: öğretmen dışı personel rolü taşıyan hedefte `personel.duzenle` gerekir; kod telefona gider, aksi halde ikinci etken el değiştirirdi.
 * Değişiklik ve denetim aynı işlemde. Denetimde kişi verisi ve bağlantı değeri yok, yalnız alan adı. Davet belirteci işlem dışında üretilir: yeniden denemede aynı kalır.
 */
export class OgretmenServisi {
  private readonly islem: AktorIslemi;
  constructor(sql: Sql, private readonly d: Pick<Depolar, "ogretmen" | "kurs" | "personel" | "denetim" | "dersOturumu">) {
    this.islem = aktorIslemiKur(sql);
  }

  private yazim<T>(b: IslemBaglami, fn: (tx: AktorTx) => Promise<T>): Promise<T> {
    return this.islem(b, async (tx) => {
      await this.d.personel.yazmaKilidiAl(tx);
      // Kanca isteğin başında bakar; bu kilidi beklerken aktörün rolü alınmış olabilir.
      if (!(await this.d.personel.aktorIzniVar(b.aktorId, YAZMA_IZNI, tx))) throw new UygulamaHatasi("YETKISIZ", {});
      return fn(tx);
    });
  }

  /** Kural kilit altındaki rollere bakar. Süper de bu kapıdan geçer: kendisinde izin var. */
  private async personelKapisi(personelRoller: readonly string[], b: IslemBaglami, tx: AktorTx): Promise<void> {
    if (personelRoller.length === 0) return;
    if (!(await this.d.personel.aktorIzniVar(b.aktorId, PERSONEL_IZNI, tx))) {
      throw new UygulamaHatasi("YETKISIZ", { kural: OGRETMEN_KURALLARI.personelHedefi });
    }
  }

  private async hedef(id: string, b: IslemBaglami, tx: AktorTx): Promise<OgretmenHedefi> {
    const k = await this.d.ogretmen.kilitleVeOku(id, tx);
    if (!k) throw new UygulamaHatasi("BULUNAMADI", {});
    await this.personelKapisi(k.personelRoller, b, tx);
    return k;
  }

  private async bransKontrol(ids: readonly string[], tx: AktorTx): Promise<void> {
    if ((await this.d.kurs.aktifBranslariKilitle(ids, tx)).length !== ids.length) {
      throw new UygulamaHatasi("DOGRULAMA_HATASI", { alanlar: ["branslar"], kural: OGRETMEN_KURALLARI.bransGecersiz });
    }
  }

  private denetle(eylem: string, kullaniciId: string, b: IslemBaglami, tx: AktorTx, ek: { sonra?: unknown; gerekce?: string } = {}) {
    return this.d.denetim.ekle({
      eylem, aktorId: b.aktorId, aktorRol: b.aktorRol, nesneTur: "kullanici", nesneId: kullaniciId, sonra: ek.sonra, gerekce: ek.gerekce ?? null,
      ip: b.ip, cihaz: b.cihaz, istekId: b.istekId,
    }, tx);
  }

  async listele(sorgu: unknown, b: IslemBaglami): Promise<OgretmenGorunumu[]> {
    const s = dersSuzgecSemasi.parse(sorgu);
    return (await this.islem(b, (tx) => this.d.ogretmen.listele(s, tx))).map(gorunum);
  }

  /** Telefon ve bağlantı görüntülemesi denetime yazılır, değer yazılmaz (04/24, 04/30). Denetim yazılamazsa veri dönmez. */
  async ayrinti(idHam: string, b: IslemBaglami): Promise<OgretmenAyrintisi> {
    const id = kimlikCoz(idHam);
    return this.islem(b, async (tx) => {
      const k = await this.d.ogretmen.ayrinti(id, tx);
      if (!k) throw new UygulamaHatasi("BULUNAMADI", {});
      await this.denetle("ogretmen.ayrinti_goruntulendi", k.kullaniciId, b, tx, { sonra: { degisen: ["telefon", "eposta", "sabit_link"] } });
      return ayrintiGorunumu(k);
    });
  }

  async ekle(govde: unknown, b: IslemBaglami): Promise<{ ogretmen: OgretmenGorunumu; davetBelirteci: string | null }> {
    const g = ogretmenEkleIstegiCoz(govde);
    if (g.tur === "mevcut") {
      if (g.kullaniciId === b.aktorId.toLowerCase()) throw new UygulamaHatasi("YETKISIZ", { kural: PERSONEL_KURALLARI.kendiRolu });
      return { ogretmen: await this.personeleRolEkle(g.kullaniciId, g.branslar, g.sabitLink, g.gerekce, b), davetBelirteci: null };
    }
    const davetBelirteci = rastgeleBelirtec();
    const ogretmen = await this.yazim(b, async (tx) => {
      await this.bransKontrol(g.branslar, tx);
      const kullaniciId = await this.d.ogretmen.hesapAc({ ...adSoyadAyir(g.adSoyad), eposta: epostaNormalizeEt(g.eposta), telefon: g.telefon, verenId: b.aktorId }, tx);
      const profilId = await this.d.ogretmen.profilEkle(kullaniciId, g.sabitLink, tx);
      await this.d.ogretmen.branslariDegistir({ ogretmenId: profilId, eklenecek: g.branslar, kaldirilacak: [], verenId: b.aktorId }, tx);
      await this.d.personel.davetYaz({ kullaniciId, olusturanId: b.aktorId, belirtecOzet: sha256(davetBelirteci), sureSn: DAVET_SURESI_SN }, tx);
      await this.denetle("ogretmen.olusturuldu", kullaniciId, b, tx, { sonra: { durum: "davet_bekliyor", roller: ["ogretmen"] }, gerekce: g.gerekce });
      return gorunum((await this.d.ogretmen.kilitleVeOku(profilId, tx))!);
    });
    return { ogretmen, davetBelirteci };
  }

  /** G-02 "var olan personele öğretmen rolü". Yalnız personel hesabı: öğrenci, veli, bilinmeyen aynı 404. Davet üretilmez, hesabın parolası vardır ya da davet bekler. */
  private personeleRolEkle(kullaniciId: string, branslar: readonly string[], sabitLink: string | null, gerekce: string, b: IslemBaglami): Promise<OgretmenGorunumu> {
    return this.yazim(b, async (tx) => {
      const k = await this.d.personel.kilitleVeOku(kullaniciId, tx);
      if (!k) throw new UygulamaHatasi("BULUNAMADI", {});
      await this.personelKapisi(k.roller, b, tx);
      if (await this.d.ogretmen.profilVarMi(kullaniciId, tx)) throw new UygulamaHatasi("CAKISMA", { alan: "kullaniciId" });
      if (!telefonNormalize(k.telefon)) throw new UygulamaHatasi("DOGRULAMA_HATASI", { alanlar: ["telefon"] });
      await this.bransKontrol(branslar, tx);
      await this.d.ogretmen.rolEkle(kullaniciId, b.aktorId, tx);
      const profilId = await this.d.ogretmen.profilEkle(kullaniciId, sabitLink, tx);
      await this.d.ogretmen.branslariDegistir({ ogretmenId: profilId, eklenecek: branslar, kaldirilacak: [], verenId: b.aktorId }, tx);
      await this.d.ogretmen.surumArtir(kullaniciId, tx);
      await this.denetle("ogretmen.rol_eklendi", kullaniciId, b, tx, { sonra: { roller: ["ogretmen"] }, gerekce });
      return gorunum((await this.d.ogretmen.kilitleVeOku(profilId, tx))!);
    });
  }

  /** B-43, L-11: telefon veya e-posta değişince açık oturum, kod ve davet kapanır. Aynı değer sürüm artırmaz, denetim yazmaz. */
  async guncelle(idHam: string, govde: unknown, b: IslemBaglami): Promise<OgretmenGorunumu> {
    const id = kimlikCoz(idHam);
    const g = ogretmenGuncelleIstegiSemasi.parse(govde);
    return this.yazim(b, async (tx) => {
      const k = await this.d.ogretmen.kilitleVeOku(id, tx);
      if (!k) throw new UygulamaHatasi("BULUNAMADI", {});
      if (k.kullaniciId === b.aktorId.toLowerCase()) throw new UygulamaHatasi("YETKISIZ", { kural: OGRETMEN_KURALLARI.kendiHesabi });
      await this.personelKapisi(k.personelRoller, b, tx);
      if (k.surum !== g.surum) throw new UygulamaHatasi("CAKISMA", { guncelSurum: k.surum });

      const ad = g.adSoyad ? adSoyadAyir(g.adSoyad) : undefined;
      const eposta = g.eposta === undefined ? undefined : epostaNormalizeEt(g.eposta);
      const degisen: string[] = [];
      if (ad && (ad.ad !== k.ad || ad.soyad !== k.soyad)) degisen.push("ad_soyad");
      if (eposta !== undefined && eposta !== k.eposta?.toLowerCase()) degisen.push("eposta");
      if (g.telefon !== undefined && g.telefon !== telefonNormalize(k.telefon)) degisen.push("telefon");
      if (g.sabitLink !== undefined && g.sabitLink !== k.sabitLink) degisen.push("sabit_link");
      if (degisen.length === 0) return gorunum(k);

      // P4-B1: sabit oda silinirse yayındaki gelecek dersler bağlantısız kalır; profil kilidi altında sayılır (ders yazımı da aynı profili kilitler).
      if (degisen.includes("sabit_link") && (g.sabitLink ?? null) === null) {
        const bagli = await this.d.dersOturumu.ogretmenSabitOdayaBagliDersler(id, 20, tx);
        if (bagli.toplam > 0) {
          throw new UygulamaHatasi("DOGRULAMA_HATASI", { kural: OTURUM_KURALLARI.baglantiYok, dersSayisi: bagli.toplam, dersler: bagli.dersler });
        }
      }

      const kimlikDegisti = degisen.includes("telefon") || degisen.includes("eposta");
      await this.d.ogretmen.hesapGuncelle({
        kullaniciId: k.kullaniciId, ad: ad?.ad, soyad: ad?.soyad,
        eposta: degisen.includes("eposta") ? eposta : undefined,
        telefon: degisen.includes("telefon") ? g.telefon : undefined,
      }, tx);
      if (degisen.includes("sabit_link")) await this.d.ogretmen.sabitLinkYaz(id, g.sabitLink ?? null, tx);
      await this.d.ogretmen.surumArtir(k.kullaniciId, tx);
      if (kimlikDegisti) {
        await this.d.ogretmen.oturumVeKodlariKapat(k.kullaniciId, tx);
        await this.d.personel.davetleriKapat(k.kullaniciId, tx);
      }
      await this.denetle("ogretmen.guncellendi", k.kullaniciId, b, tx, {
        sonra: { degisen, ...(kimlikDegisti ? { oturumlarKapandi: true } : {}) }, gerekce: g.gerekce,
      });
      return gorunum((await this.d.ogretmen.kilitleVeOku(id, tx))!);
    });
  }

  async branslariDegistir(idHam: string, govde: unknown, b: IslemBaglami): Promise<OgretmenGorunumu> {
    const id = kimlikCoz(idHam);
    const g = ogretmenBranslarIstegiSemasi.parse(govde);
    return this.yazim(b, async (tx) => {
      const k = await this.hedef(id, b, tx);
      if (k.surum !== g.surum) throw new UygulamaHatasi("CAKISMA", { guncelSurum: k.surum });
      const mevcut = k.branslar.map((x) => x.id);
      const eklenecek = g.branslar.filter((x) => !mevcut.includes(x));
      const kaldirilacak = mevcut.filter((x) => !g.branslar.includes(x));
      if (eklenecek.length === 0 && kaldirilacak.length === 0) return gorunum(k);
      await this.bransKontrol(eklenecek, tx);
      await this.d.ogretmen.branslariDegistir({ ogretmenId: id, eklenecek, kaldirilacak, verenId: b.aktorId }, tx);
      await this.d.ogretmen.surumArtir(k.kullaniciId, tx);
      await this.denetle("ogretmen.branslar_degisti", k.kullaniciId, b, tx, { sonra: { eklenenSayi: eklenecek.length, kaldirilanSayi: kaldirilacak.length } });
      return gorunum((await this.d.ogretmen.kilitleVeOku(id, tx))!);
    });
  }

  /** Karar 09 davet kuralı: yalnız davet bekleyen hesapta, eski davet aynı işlemde kapanır. Belirteç yanıtta bir kez; idempotent değil. */
  async davetYenile(idHam: string, govde: unknown, b: IslemBaglami): Promise<{ davetBelirteci: string }> {
    const id = kimlikCoz(idHam);
    const { gerekce } = dersGerekceIstegiSemasi.parse(govde);
    const davetBelirteci = rastgeleBelirtec();
    await this.yazim(b, async (tx) => {
      const k = await this.hedef(id, b, tx);
      if (k.hesapDurumu !== "davet_bekliyor") throw new UygulamaHatasi("DOGRULAMA_HATASI", { kural: PERSONEL_KURALLARI.davetDurumu });
      await this.d.personel.davetYaz({ kullaniciId: k.kullaniciId, olusturanId: b.aktorId, belirtecOzet: sha256(davetBelirteci), sureSn: DAVET_SURESI_SN }, tx);
      await this.denetle("ogretmen.davet_yenilendi", k.kullaniciId, b, tx, { gerekce });
    });
    return { davetBelirteci };
  }

  /**
   * Yalnız öğretmen hesabı: hesap pasif, rol biter, davet ve oturum kapanır. Personel rolü de varsa yalnız öğretmenlik biter, hesap ve diğer roller kalır.
   * G-02: başlangıcı gelecekte taslak/yayında dersi olan öğretmen pasifleşemez; dersler listelenir (400 OGRETMEN_GELECEK_DERS_VAR).
   * Profil kilidi altında sayılır; ders açma da aynı profili kilitler, yarış kapalı.
   */
  async pasiflestir(idHam: string, govde: unknown, b: IslemBaglami): Promise<OgretmenGorunumu> {
    const id = kimlikCoz(idHam);
    const { gerekce } = dersGerekceIstegiSemasi.parse(govde);
    return this.yazim(b, async (tx) => {
      const k = await this.d.ogretmen.kilitleVeOku(id, tx);
      if (!k) throw new UygulamaHatasi("BULUNAMADI", {});
      if (k.kullaniciId === b.aktorId.toLowerCase()) throw new UygulamaHatasi("YETKISIZ", { kural: OGRETMEN_KURALLARI.kendiHesabi });
      await this.personelKapisi(k.personelRoller, b, tx);
      if (k.durum === "pasif") return gorunum(k);
      const gelecek = await this.d.dersOturumu.ogretmenGelecekDersleri(id, 20, tx);
      if (gelecek.toplam > 0) {
        throw new UygulamaHatasi("DOGRULAMA_HATASI", { kural: OTURUM_KURALLARI.ogretmenGelecekDersVar, dersSayisi: gelecek.toplam, dersler: gelecek.dersler });
      }
      await this.d.ogretmen.profilPasiflestir(id, tx);
      await this.d.ogretmen.rolBitir(k.kullaniciId, tx);
      if (k.personelRoller.length === 0) {
        await this.d.personel.durumYaz(k.kullaniciId, "pasif", tx); // Açık oturumlar tetikleyiciyle iptal olur (0008).
        await this.d.personel.davetleriKapat(k.kullaniciId, tx);
      } else {
        await this.d.ogretmen.surumArtir(k.kullaniciId, tx);
      }
      await this.denetle("ogretmen.pasiflestirildi", k.kullaniciId, b, tx, { sonra: { durum: "pasif" }, gerekce });
      return gorunum((await this.d.ogretmen.kilitleVeOku(id, tx))!);
    });
  }
}
