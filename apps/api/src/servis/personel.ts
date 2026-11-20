import {
  adSoyadAyir, personelEkleIstegiSemasi, personelGerekceIstegiSemasi, personelIletisimIstegiSemasi, PERSONEL_KURALLARI, personelRolleriIstegiKontrol,
  personelRollerIstegiSemasi, UygulamaHatasi, type PersonelGorunumu,
} from "@akademi/shared";
import { withTransaction, type Sql, type TransactionSql } from "../db/baglanti";
import { pgHataCevir } from "../db/pg-hata";
import { epostaNormalizeEt, type Depolar, type PersonelKaydi } from "../depo";
import { rastgeleBelirtec, sha256 } from "../oturum/belirtec";
import type { IslemBaglami } from "./baglam";

export const DAVET_SURESI_SN = 7 * 24 * 3600;
const YAZMA_IZNI = "personel.duzenle";
const SUPER = "super_yonetici";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** İzin listesi: yanıtta yalnız bu alanlar. Parola bilgisi, son giriş, personel dışı rol çıkmaz. */
function gorunum(k: PersonelKaydi): PersonelGorunumu {
  return {
    id: k.id,
    adSoyad: `${k.ad} ${k.soyad}`.trim(),
    eposta: k.eposta,
    telefon: k.telefon,
    roller: k.roller as PersonelGorunumu["roller"],
    durum: k.durum,
    surum: k.surum,
  };
}

/** Biçimsiz kimlik sorguya gitmez, bilinmeyenle aynı 404. Küçük harfe iner: büyük harfli UUID "kendi hesabı" denetimini atlayamaz. */
export function kimlikCoz(ham: string): string {
  if (!UUID.test(ham)) throw new UygulamaHatasi("BULUNAMADI", {});
  return ham.toLowerCase();
}

/**
 * Tüm yazmalar tek danışma kilidiyle sıralanır. Son Süper yönetici kuralı satır bazlı değildir (iki hesabın paralel kaldırılması
 * birbirini "hala bir tane var" görürdü), bu yüzden kilit genel: personel yazımı seyrek, bekleme önemsiz.
 * Değişiklik ve denetim aynı işlemde: denetim yazılamazsa değişiklik geri alınır.
 */
export class PersonelServisi {
  constructor(private readonly sql: Sql, private readonly d: Pick<Depolar, "personel" | "denetim">) {}

  async listele(): Promise<PersonelGorunumu[]> {
    return (await this.d.personel.listele()).map(gorunum);
  }

  private yazim<T>(b: IslemBaglami, fn: (tx: TransactionSql) => Promise<T>): Promise<T> {
    return withTransaction(this.sql, async (tx) => {
      await this.d.personel.yazmaKilidiAl(tx);
      // Kanca isteğin başında bakar; bu kilidi beklerken aktörün rolü alınmış olabilir.
      if (!(await this.d.personel.aktorIzniVar(b.aktorId, YAZMA_IZNI, tx))) throw new UygulamaHatasi("YETKISIZ", {});
      return fn(tx);
    });
  }

  private async hedef(id: string, tx: TransactionSql): Promise<PersonelKaydi> {
    const k = await this.d.personel.kilitleVeOku(id, tx);
    if (!k) throw new UygulamaHatasi("BULUNAMADI", {});
    return k;
  }

  private async sonSuperKorumasi(hedefId: string, tx: TransactionSql): Promise<void> {
    if ((await this.d.personel.digerAktifSuperSayisi(hedefId, tx)) === 0) {
      throw new UygulamaHatasi("DOGRULAMA_HATASI", { kural: PERSONEL_KURALLARI.sonSuper });
    }
  }

  private denetle(eylem: string, id: string, b: IslemBaglami, tx: TransactionSql, ek: { once?: unknown; sonra?: unknown; gerekce: string }) {
    // Denetimde kişi verisi yok: yalnız rol kodu ve durum. E-posta, telefon, ad, belirteç yazılmaz.
    return this.d.denetim.ekle({
      eylem, aktorId: b.aktorId, aktorRol: b.aktorRol, nesneTur: "kullanici", nesneId: id,
      once: ek.once, sonra: ek.sonra, gerekce: ek.gerekce, ip: b.ip, cihaz: b.cihaz, istekId: b.istekId,
    }, tx);
  }

  async ekle(govde: unknown, b: IslemBaglami): Promise<{ personel: PersonelGorunumu; davetBelirteci: string }> {
    const g = personelEkleIstegiSemasi.parse(govde);
    personelRolleriIstegiKontrol(g.roller);
    const davetBelirteci = rastgeleBelirtec();
    try {
      const personel = await this.yazim(b, async (tx) => {
        const id = await this.d.personel.ekle({
          ...adSoyadAyir(g.adSoyad), eposta: epostaNormalizeEt(g.eposta), telefon: g.telefon, roller: g.roller, verenId: b.aktorId,
        }, tx);
        await this.d.personel.davetYaz({ kullaniciId: id, olusturanId: b.aktorId, belirtecOzet: sha256(davetBelirteci), sureSn: DAVET_SURESI_SN }, tx);
        const k = await this.hedef(id, tx);
        await this.denetle("personel.olusturuldu", id, b, tx, { sonra: { roller: k.roller, durum: k.durum }, gerekce: g.gerekce });
        return gorunum(k);
      });
      return { personel, davetBelirteci };
    } catch (e) {
      throw pgHataCevir(e);
    }
  }

  async rolleriDegistir(idHam: string, govde: unknown, b: IslemBaglami): Promise<PersonelGorunumu> {
    const id = kimlikCoz(idHam);
    if (id === b.aktorId.toLowerCase()) throw new UygulamaHatasi("YETKISIZ", { kural: PERSONEL_KURALLARI.kendiRolu });
    const g = personelRollerIstegiSemasi.parse(govde);
    personelRolleriIstegiKontrol(g.roller);
    return this.yazim(b, async (tx) => {
      const k = await this.hedef(id, tx);
      if (k.surum !== g.surum) throw new UygulamaHatasi("CAKISMA", { guncelSurum: k.surum });
      const eklenecek = g.roller.filter((r) => !k.roller.includes(r));
      const kaldirilacak = k.roller.filter((r) => !g.roller.includes(r));
      // Değişmeyen liste: sürüm artmaz, denetim şişmez (ayarlarla aynı, B-24).
      if (eklenecek.length === 0 && kaldirilacak.length === 0) return gorunum(k);
      if (kaldirilacak.includes(SUPER)) await this.sonSuperKorumasi(id, tx);
      await this.d.personel.rolleriDegistir({ kullaniciId: id, eklenecek, kaldirilacak, verenId: b.aktorId }, tx);
      const yeni = await this.hedef(id, tx);
      await this.denetle("personel.roller_degisti", id, b, tx, { once: { roller: k.roller }, sonra: { roller: yeni.roller }, gerekce: g.gerekce });
      return gorunum(yeni);
    });
  }

  async pasiflestir(idHam: string, govde: unknown, b: IslemBaglami): Promise<PersonelGorunumu> {
    const id = kimlikCoz(idHam);
    if (id === b.aktorId.toLowerCase()) throw new UygulamaHatasi("YETKISIZ", { kural: PERSONEL_KURALLARI.kendiniPasiflestirme });
    const { gerekce } = personelGerekceIstegiSemasi.parse(govde);
    return this.yazim(b, async (tx) => {
      const k = await this.hedef(id, tx);
      if (k.durum === "pasif") return gorunum(k);
      // B-47: kilitli hesap pasif + aktif ara yoluyla kilitten çıkamaz; kilit yalnız bilinçli bir kilit açma yoluyla kalkar (henüz yok).
      if (k.durum === "kilitli") throw new UygulamaHatasi("DOGRULAMA_HATASI", { kural: PERSONEL_KURALLARI.durumUygunDegil });
      if (k.roller.includes(SUPER)) await this.sonSuperKorumasi(id, tx);
      await this.d.personel.durumYaz(id, "pasif", tx); // Açık oturumlar tetikleyiciyle iptal olur (0008).
      await this.d.personel.davetleriKapat(id, tx);
      const yeni = await this.hedef(id, tx);
      await this.denetle("personel.pasiflestirildi", id, b, tx, { once: { durum: k.durum }, sonra: { durum: yeni.durum }, gerekce });
      return gorunum(yeni);
    });
  }

  /**
   * B-43: yanlış girilen e-posta/telefon düzeltme. Giriş kimliğine ve kod hedefine dokunur: yalnız `personel.duzenle` (Süper), yeniden doğrulama rotada,
   * gerekçe zorunlu, kendi hesabı değil (kilitlenme). Açık oturumlar ve bekleyen kodlar kapanır; denetimde değer yok, yalnız alan adı.
   */
  async iletisimDuzelt(idHam: string, govde: unknown, b: IslemBaglami): Promise<PersonelGorunumu> {
    const id = kimlikCoz(idHam);
    if (id === b.aktorId.toLowerCase()) throw new UygulamaHatasi("YETKISIZ", { kural: PERSONEL_KURALLARI.kendiniPasiflestirme });
    const g = personelIletisimIstegiSemasi.parse(govde);
    try {
      return await this.yazim(b, async (tx) => {
        const k = await this.hedef(id, tx);
        const yeni: { eposta?: string; telefon?: string } = {};
        const degisen: string[] = [];
        if (g.eposta !== undefined && epostaNormalizeEt(g.eposta) !== epostaNormalizeEt(k.eposta ?? "")) { yeni.eposta = epostaNormalizeEt(g.eposta); degisen.push("eposta"); }
        if (g.telefon !== undefined && g.telefon !== k.telefon) { yeni.telefon = g.telefon; degisen.push("telefon"); }
        if (degisen.length === 0) throw new UygulamaHatasi("DOGRULAMA_HATASI", { kural: PERSONEL_KURALLARI.durumUygunDegil });
        await this.d.personel.iletisimYaz(id, yeni, tx);
        await this.d.personel.oturumVeKodlariKapat(id, tx);
        const sonra = await this.hedef(id, tx);
        await this.denetle("personel.iletisim_duzeltildi", id, b, tx, { sonra: { degisen }, gerekce: g.gerekce });
        return gorunum(sonra);
      });
    } catch (e) {
      throw pgHataCevir(e);
    }
  }

  /** Daveti hiç kabul etmemiş (parolasız) hesap aktif olmaz, davet beklemeye döner: yeni davet gerekir. Eski oturumlar dirilmez. */
  async aktiflestir(idHam: string, govde: unknown, b: IslemBaglami): Promise<PersonelGorunumu> {
    const id = kimlikCoz(idHam);
    const { gerekce } = personelGerekceIstegiSemasi.parse(govde);
    return this.yazim(b, async (tx) => {
      const k = await this.hedef(id, tx);
      if (k.durum === "aktif") return gorunum(k);
      if (k.durum !== "pasif") throw new UygulamaHatasi("DOGRULAMA_HATASI", { kural: PERSONEL_KURALLARI.durumUygunDegil });
      // Eski, telefonsuz ve parolasız hesap davet bekleyemez (CHECK 0011): sessiz 500 yerine açık hata.
      if (!k.parolaVar && !k.telefon) throw new UygulamaHatasi("DOGRULAMA_HATASI", { alanlar: ["telefon"], kural: PERSONEL_KURALLARI.durumUygunDegil });
      await this.d.personel.durumYaz(id, k.parolaVar ? "aktif" : "davet_bekliyor", tx);
      const yeni = await this.hedef(id, tx);
      await this.denetle("personel.aktiflestirildi", id, b, tx, { once: { durum: k.durum }, sonra: { durum: yeni.durum }, gerekce });
      return gorunum(yeni);
    });
  }

  /** Yalnız davet bekleyen hesapta: aktif hesapta davet, parola sıfırlama yoluna dönüşür. Eski davet aynı işlemde kapanır. */
  async davetYenile(idHam: string, govde: unknown, b: IslemBaglami): Promise<{ davetBelirteci: string }> {
    const id = kimlikCoz(idHam);
    const { gerekce } = personelGerekceIstegiSemasi.parse(govde);
    const davetBelirteci = rastgeleBelirtec();
    await this.yazim(b, async (tx) => {
      const k = await this.hedef(id, tx);
      if (k.durum !== "davet_bekliyor") throw new UygulamaHatasi("DOGRULAMA_HATASI", { kural: PERSONEL_KURALLARI.davetDurumu });
      await this.d.personel.davetYaz({ kullaniciId: id, olusturanId: b.aktorId, belirtecOzet: sha256(davetBelirteci), sureSn: DAVET_SURESI_SN }, tx);
      await this.denetle("personel.davet_yenilendi", id, b, tx, { gerekce });
    });
    return { davetBelirteci };
  }
}
