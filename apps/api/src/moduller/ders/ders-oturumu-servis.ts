import {
  gunEkle, haftaBasi, OTURUM_IPTAL_KAYNAGI_YONETIM, OTURUM_KURALLARI, oturumGuncelleIstegiSemasi, oturumIptalIstegiSemasi,
  oturumOlusturIstegiSemasi, oturumSuzgecSemasi, oturumYayinlaIstegiSemasi, oturumYayindanAlIstegiSemasi, PLAN_CAKISMA_GEREKCESI, planOnizlemeIstegiSemasi, RANDEVU_KURALLARI,
  SAAT_DEGISIKLIGI_SERBEST_SAAT, seriOlusturIstegiSemasi, seriOnizlemeIstegiSemasi, TAKVIM_EN_COK_GUN,
  TAKVIM_EN_COK_SATIR, UygulamaHatasi, type EtkilenenlerListesi, type OturumAyrintisi, type OturumGorunumu, type OturumIptalOnizlemesi, type OturumSuzgeci, type PlanOnizlemesi,
  type SeriOnizlemesi, type SeriSonucu,
} from "@akademi/shared";
import type { IslemBaglami } from "../../cekirdek/baglam";
import { type AktorIslemi, aktorIslemiKur, type AktorTx } from "../../cekirdek/db/aktor";
import type { Sql } from "../../cekirdek/db/baglanti";
import { kimlikCoz } from "../../cekirdek/kimlik-coz";
import type { Depolar } from "../../depolar";
import { randevulariTelafiyeAl, telafiGunSayisi } from "./telafi";
import type { OturumAyrintiKaydi, OturumCakismasi, OturumKaydi, OturumOgretmeni } from "./tipler";
import type { KursKaydi } from "../kurs";

const YAZMA_IZNI = "takvim.duzenle";
/** Karar 04/24: bağlantıyı Süper, Yönetici, Planlama, Destek görür; Finans görmez. Bu dört rolün ortak izni `ogretmen.goruntule`. */
const BAGLANTI_IZNI = "ogretmen.goruntule";
/** Etkilenenler listesi: öğrenci adı ve yaş sınıfı için randevu okuma izni; telefon için bağlantı kapısıyla aynı dört rol (Finans görmez, 04/24, 04/30). */
const RANDEVU_OKUMA_IZNI = "randevu.goruntule";
const SAAT_MS = 3_600_000;
const DAKIKA_MS = 60_000;

const dogrulama = (kural: string, ek: Record<string, unknown> = {}) => new UygulamaHatasi("DOGRULAMA_HATASI", { kural, ...ek });
const cakismaHatasi = (c: OturumCakismasi) => new UygulamaHatasi("OGRETMEN_CAKISMA", { dersAd: c.dersAd, baslangicAt: c.baslangicAt, bitisAt: c.bitisAt });
const an = (iso: string) => new Date(iso).getTime();
const ekle = (iso: string, ms: number) => new Date(an(iso) + ms).toISOString();

/** Liste görünümü: bağlantı değeri yok (G-16). */
const gorunum = (k: OturumKaydi): OturumGorunumu => ({
  id: k.id, kursId: k.kursId, kursAd: k.kursAd, bransId: k.bransId, ogretmenId: k.ogretmenId, ogretmenAd: k.ogretmenAd, seriId: k.seriId, seriSira: k.seriSira,
  seridenAyrildi: k.seridenAyrildi, baslangicAt: k.baslangicAt, bitisAt: k.bitisAt, sureDk: k.sureDk, tur: k.tur, min: k.min, max: k.max,
  rezervasyonKapanisAt: k.rezervasyonKapanisAt, durum: k.durum, planDegistiAt: k.planDegistiAt, linkModu: k.linkModu, baglantiVar: k.baglantiVar, surum: k.surum, randevuSayisi: k.randevuSayisi,
});

/** Derse özel bağlantı sabit odadan önce gelir (G-16, [KARAR]). */
export const cozulenBaglanti = (k: Pick<OturumAyrintiKaydi, "linkModu" | "ozelLink" | "sabitLink">): string | null => (k.linkModu === "derse_ozel" ? k.ozelLink : k.sabitLink);

interface OrtakGirdi {
  kursId: string; ogretmenId: string; sureDk?: number | undefined; tur?: "bireysel" | "grup" | undefined; min?: number | undefined; max?: number | undefined;
  linkModu: "ogretmen_sabit" | "derse_ozel"; durum: "taslak" | "yayinda";
}
interface Cozulmus {
  kurs: KursKaydi; ogretmen: OturumOgretmeni; tur: "bireysel" | "grup"; sureDk: number; min: number; max: number; baglantiCozulur: boolean;
}

/**
 * G-04..G-08, G-16. Yazmalar öğretmen profilini kilitler (02/6): aynı öğretmene yazanlar sıraya girer, EXCLUDE kilitlenmesi doğmaz ve
 * pasifleştirme ile yarış kapanır. Aynı öğretmene çakışma ayrıntılı yanıt için ön denetimle bulunur, veritabanı EXCLUDE'u son kapıdır.
 * Saat karşılaştırmaları `clock_timestamp()` ile (veritabanı saati). Değişiklik ve denetim aynı işlemde; denetimde bağlantı değeri ve kişi verisi yok.
 * Randevu (P7): `randevuSayisi` gerçek sayımdır; max indirimi ve saat/öğretmen değişimi yer tutan randevu varken kapalı, yayından alma randevu 0 ister,
 * ders iptali her randevuyu telafiye alır (hak/finans etkisi: karar 13).
 */
export class DersOturumuServisi {
  private readonly islem: AktorIslemi;
  constructor(sql: Sql, private readonly d: Pick<Depolar, "dersOturumu" | "personel" | "denetim" | "randevu" | "hakDefteri" | "ayar" | "isListesi">) {
    this.islem = aktorIslemiKur(sql);
  }

  private yazim<T>(b: IslemBaglami, fn: (tx: AktorTx) => Promise<T>): Promise<T> {
    return this.islem(b, async (tx) => {
      // Kanca isteğin başında bakar; işlem açılırken aktörün izni alınmış olabilir.
      if (!(await this.d.personel.aktorIzniVar(b.aktorId, YAZMA_IZNI, tx))) throw new UygulamaHatasi("YETKISIZ", {});
      return fn(tx);
    });
  }

  private denetle(eylem: string, tur: "ders_oturumu" | "ders_serisi", id: string, b: IslemBaglami, tx: AktorTx, ek: { sonra?: unknown; gerekce?: string } = {}) {
    return this.d.denetim.ekle({
      eylem, aktorId: b.aktorId, aktorRol: b.aktorRol, nesneTur: tur, nesneId: id, sonra: ek.sonra, gerekce: ek.gerekce ?? null, ip: b.ip, cihaz: b.cihaz, istekId: b.istekId,
    }, tx);
  }

  /** Takvim aralığı: tam olarak bir biçim. Gün/hafta [00:00 TR, ertesi 00:00 TR) ile; `::date` ile değil (02/10). */
  private async aralik(s: OturumSuzgeci, tx: AktorTx): Promise<{ bas: string; bit: string }> {
    const gecersiz = () => dogrulama(OTURUM_KURALLARI.aralikGecersiz, { alanlar: ["gun", "hafta", "baslangic", "bitis"] });
    const mutlak = s.baslangic !== undefined || s.bitis !== undefined;
    if ([s.gun !== undefined, s.hafta !== undefined, mutlak].filter(Boolean).length !== 1) throw gecersiz();
    if (s.gun !== undefined) return this.d.dersOturumu.yerelAralik(s.gun, gunEkle(s.gun, 1), tx);
    if (s.hafta !== undefined) {
      const pzt = haftaBasi(s.hafta);
      return this.d.dersOturumu.yerelAralik(pzt, gunEkle(pzt, 7), tx);
    }
    if (s.baslangic === undefined || s.bitis === undefined || an(s.bitis) <= an(s.baslangic) || an(s.bitis) - an(s.baslangic) > TAKVIM_EN_COK_GUN * 24 * SAAT_MS) throw gecersiz();
    return { bas: s.baslangic, bit: s.bitis };
  }

  async listele(sorgu: unknown, b: IslemBaglami): Promise<{ oturumlar: OturumGorunumu[]; baslangicAt: string; bitisAt: string; kesildi: boolean }> {
    const s = oturumSuzgecSemasi.parse(sorgu);
    return this.islem(b, async (tx) => {
      const a = await this.aralik(s, tx);
      const satirlar = await this.d.dersOturumu.listele({ ...a, ogretmenId: s.ogretmenId, kursId: s.kursId, durum: s.durum }, TAKVIM_EN_COK_SATIR + 1, tx);
      return { oturumlar: satirlar.slice(0, TAKVIM_EN_COK_SATIR).map(gorunum), baslangicAt: a.bas, bitisAt: a.bit, kesildi: satirlar.length > TAKVIM_EN_COK_SATIR };
    });
  }

  /** Bağlantı değeri yalnız `ogretmen.goruntule` sahibine verilir ve görüntüleme denetime yazılır, değer yazılmaz (04/24). */
  async ayrinti(idHam: string, b: IslemBaglami): Promise<OturumAyrintisi> {
    const id = kimlikCoz(idHam);
    return this.islem(b, async (tx) => {
      const k = await this.d.dersOturumu.ayrinti(id, tx);
      if (!k) throw new UygulamaHatasi("BULUNAMADI", {});
      let baglanti: string | null = null;
      const cozulen = cozulenBaglanti(k);
      if (cozulen && (await this.d.personel.aktorIzniVar(b.aktorId, BAGLANTI_IZNI, tx))) {
        await this.denetle("ders_oturumu.baglanti_goruntulendi", "ders_oturumu", id, b, tx, { sonra: { degisen: ["baglanti"] } });
        baglanti = cozulen;
      }
      return { ...gorunum(k), baglanti, iptalKaynak: k.iptalKaynak, iptalGerekce: k.iptalGerekce, yayinlanmaAt: k.yayinlanmaAt };
    });
  }

  /** Kurs, öğretmen ve varsayılanlar. `kilit`: yazmada öğretmen profili kilitlenir, önizlemede yalnız okunur. */
  private async coz(g: OrtakGirdi, tx: AktorTx, kilit: boolean): Promise<Cozulmus> {
    const kurs = await this.d.dersOturumu.kursPaylasimliOku(g.kursId, tx);
    if (!kurs) throw new UygulamaHatasi("BULUNAMADI", {});
    if (!kurs.aktif) throw dogrulama(OTURUM_KURALLARI.kursPasif, { alanlar: ["kursId"] });
    const ogretmen = await (kilit ? this.d.dersOturumu.ogretmenKilitle(g.ogretmenId, tx) : this.d.dersOturumu.ogretmenOku(g.ogretmenId, tx));
    if (!ogretmen) throw new UygulamaHatasi("BULUNAMADI", {});
    if (ogretmen.durum !== "aktif") throw dogrulama(OTURUM_KURALLARI.ogretmenPasif, { alanlar: ["ogretmenId"] });
    if (!(await this.d.dersOturumu.yetkinMi(g.ogretmenId, g.kursId, tx))) throw new UygulamaHatasi("OGRETMEN_YETKIN_DEGIL", {});
    const tur = g.tur ?? kurs.varsayilanTur;
    const sureDk = g.sureDk ?? kurs.varsayilanSureDk;
    const min = g.min ?? (tur === "bireysel" ? 1 : kurs.varsayilanMin);
    const max = g.max ?? (tur === "bireysel" ? 1 : kurs.varsayilanMax);
    if (max < min || (tur === "bireysel" && (min !== 1 || max !== 1))) throw dogrulama(OTURUM_KURALLARI.kontenjanTutarsiz, { alanlar: ["min", "max"] });
    const baglantiCozulur = g.linkModu === "derse_ozel" || ogretmen.sabitLink !== null;
    if (g.durum === "yayinda" && !baglantiCozulur) throw dogrulama(OTURUM_KURALLARI.baglantiYok, { alanlar: ["linkModu"] });
    return { kurs, ogretmen, tur, sureDk, min, max, baglantiCozulur };
  }

  async olustur(govde: unknown, b: IslemBaglami): Promise<OturumGorunumu> {
    const g = oturumOlusturIstegiSemasi.parse(govde);
    return this.yazim(b, async (tx) => {
      const c = await this.coz(g, tx, true);
      const simdi = await this.d.dersOturumu.simdi(tx);
      if (an(g.baslangicAt) <= simdi.getTime()) throw dogrulama(OTURUM_KURALLARI.gecmisZaman, { alanlar: ["baslangicAt"] });
      const kapanis = g.rezervasyonKapanisAt ?? g.baslangicAt;
      if (an(kapanis) > an(g.baslangicAt)) throw new UygulamaHatasi("DOGRULAMA_HATASI", { alanlar: ["rezervasyonKapanisAt"] });
      const bitis = ekle(g.baslangicAt, c.sureDk * DAKIKA_MS);
      const [cakisma] = await this.d.dersOturumu.cakismalar(g.ogretmenId, [{ bas: g.baslangicAt, bit: bitis }], null, tx);
      if (cakisma) throw cakismaHatasi(cakisma);
      const k = await this.d.dersOturumu.ekle({
        kursId: g.kursId, ogretmenId: g.ogretmenId, baslangicAt: g.baslangicAt, sureDk: c.sureDk, tur: c.tur, min: c.min, max: c.max, rezervasyonKapanisAt: kapanis,
        durum: g.durum, linkModu: g.linkModu, ozelLink: g.linkModu === "derse_ozel" ? (g.ozelLink ?? null) : null, olusturanId: b.aktorId,
      }, tx);
      await this.denetle("ders_oturumu.olusturuldu", "ders_oturumu", k.id, b, tx, { sonra: { durum: k.durum, baslangicAt: k.baslangicAt, sureDk: k.sureDk, tur: k.tur } });
      return gorunum(k);
    });
  }

  /** G-07. Saat/öğretmen: dersten 24 saat öncesine kadar serbest, sonrası gerekçeyle. Sürüm ile iyimser kilit. */
  async guncelle(idHam: string, govde: unknown, b: IslemBaglami): Promise<{ oturum: OturumGorunumu; telafiSayisi: number }> {
    const id = kimlikCoz(idHam);
    const g = oturumGuncelleIstegiSemasi.parse(govde);
    return this.yazim(b, async (tx) => {
      const dep = this.d.dersOturumu;
      const once = await dep.ayrinti(id, tx);
      if (!once) throw new UygulamaHatasi("BULUNAMADI", {});
      // Kilit sırası create ile aynı: önce öğretmen profili, sonra ders satırı.
      const hedefOgretmenId = g.ogretmenId ?? once.ogretmenId;
      const ogretmen = await dep.ogretmenKilitle(hedefOgretmenId, tx);
      if (!ogretmen) throw new UygulamaHatasi("BULUNAMADI", {});
      const o = await dep.kilitleVeOku(id, tx);
      if (!o) throw new UygulamaHatasi("BULUNAMADI", {});
      if (o.surum !== g.surum || (g.ogretmenId === undefined && o.ogretmenId !== hedefOgretmenId)) throw new UygulamaHatasi("CAKISMA", { guncelSurum: o.surum });
      const sifir = (oturum: OturumGorunumu) => ({ oturum, telafiSayisi: 0 });
      if (o.durum !== "taslak" && o.durum !== "yayinda") throw dogrulama(OTURUM_KURALLARI.durumUygunDegil, { durum: o.durum });

      const simdi = await dep.simdi(tx);
      const yeniBas = g.baslangicAt ?? o.baslangicAt;
      const saatDegisti = g.baslangicAt !== undefined && g.baslangicAt !== o.baslangicAt;
      const ogrDegisti = g.ogretmenId !== undefined && g.ogretmenId !== o.ogretmenId;
      const planDegisimi = saatDegisti || ogrDegisti;
      const randevu = o.durum === "yayinda" ? await dep.randevuSayisi(id, tx) : 0;

      if (planDegisimi && o.durum === "yayinda") {
        if (an(o.baslangicAt) <= simdi.getTime()) throw dogrulama(OTURUM_KURALLARI.oturumBaslamis);
        if (an(o.baslangicAt) - simdi.getTime() < SAAT_DEGISIKLIGI_SERBEST_SAAT * SAAT_MS && !g.gerekce) {
          throw dogrulama(OTURUM_KURALLARI.gerekceGerekli, { alanlar: ["gerekce"] });
        }
      }
      if (saatDegisti && an(yeniBas) <= simdi.getTime()) throw dogrulama(OTURUM_KURALLARI.gecmisZaman, { alanlar: ["baslangicAt"] });
      if (ogrDegisti) {
        if (ogretmen.durum !== "aktif") throw dogrulama(OTURUM_KURALLARI.ogretmenPasif, { alanlar: ["ogretmenId"] });
        if (!(await dep.yetkinMi(hedefOgretmenId, o.kursId, tx))) throw new UygulamaHatasi("OGRETMEN_YETKIN_DEGIL", {});
      }

      const min = g.min ?? o.min;
      const max = g.max ?? o.max;
      if (max < min || (o.tur === "bireysel" && (min !== 1 || max !== 1))) throw dogrulama(OTURUM_KURALLARI.kontenjanTutarsiz, { alanlar: ["min", "max"] });
      if (o.durum === "yayinda" && g.max !== undefined && max < randevu) throw dogrulama(OTURUM_KURALLARI.maxRandevudanAz, { alanlar: ["max"], mevcut: randevu });

      // Saat kayarsa kapanış aynı "kaç dakika önce" ile kayar; açıkça verilirse o geçerli.
      const yeniKapanis = g.rezervasyonKapanisAt ?? (saatDegisti ? ekle(o.rezervasyonKapanisAt, an(yeniBas) - an(o.baslangicAt)) : o.rezervasyonKapanisAt);
      if (an(yeniKapanis) > an(yeniBas)) throw new UygulamaHatasi("DOGRULAMA_HATASI", { alanlar: ["rezervasyonKapanisAt"] });

      const yeniMod = g.linkModu ?? o.linkModu;
      const yeniOzel = g.linkModu === undefined ? o.ozelLink : yeniMod === "derse_ozel" ? (g.ozelLink ?? null) : null;
      const linkDegisti = g.linkModu !== undefined && (yeniMod !== o.linkModu || yeniOzel !== o.ozelLink);
      if (o.durum === "yayinda" && !(yeniMod === "derse_ozel" || ogretmen.sabitLink !== null)) throw dogrulama(OTURUM_KURALLARI.baglantiYok, { alanlar: ["linkModu"] });

      if (planDegisimi) {
        const [cakisma] = await dep.cakismalar(hedefOgretmenId, [{ bas: yeniBas, bit: ekle(yeniBas, o.sureDk * DAKIKA_MS) }], id, tx);
        if (cakisma) throw cakismaHatasi(cakisma);
      }

      const degisen: string[] = [];
      if (saatDegisti) degisen.push("baslangic");
      if (ogrDegisti) degisen.push("ogretmen");
      if (min !== o.min || max !== o.max) degisen.push("kontenjan");
      if (yeniKapanis !== o.rezervasyonKapanisAt) degisen.push("kapanis");
      if (linkDegisti) degisen.push("baglanti");
      if (degisen.length === 0) return sifir(gorunum(o));

      // G-07 randevulu değişiklik (L-14): saat değişince öğrencinin başka yer tutan randevusuyla çakışanlar AYNI işlemde telafiye alınır (aksi halde DB EXCLUDE tüm
      // güncellemeyi geri alırdı). Önizlemedeki küme `telafiyeAlinacak` ile aynen gelmeli, değilse `PLAN_ONIZLEME_ESKI`. Kilit sırası: öğretmen -> oturum -> randevular (id).
      let telafiSayisi = 0;
      if (planDegisimi && o.durum === "yayinda" && randevu > 0) {
        await this.d.randevu.oturumRandevulariniKilitle(id, tx);
        const liste = await this.d.randevu.planRandevulari(id, yeniBas, ekle(yeniBas, o.sureDk * DAKIKA_MS), tx);
        const cakisanlar = liste.filter((x) => x.cakisiyor);
        const gercek = cakisanlar.map((x) => x.id).sort();
        const istenen = [...new Set(g.telafiyeAlinacak ?? [])].sort();
        if (gercek.length !== istenen.length || gercek.some((x, i) => x !== istenen[i])) throw new UygulamaHatasi("PLAN_ONIZLEME_ESKI", {});
        if (cakisanlar.length > 0) {
          telafiSayisi = await randevulariTelafiyeAl(this.d, {
            oturumId: id, tur: o.tur, bransId: o.bransId, randevular: cakisanlar.map((x) => ({ id: x.id, ogrenciId: x.ogrenciId })), olayKaynagi: "akademi",
            gerekce: PLAN_CAKISMA_GEREKCESI, gunSayisi: await telafiGunSayisi(this.d, tx), aktorId: b.aktorId,
          }, tx);
        }
      } else if (g.telafiyeAlinacak !== undefined && g.telafiyeAlinacak.length > 0) {
        throw new UygulamaHatasi("PLAN_ONIZLEME_ESKI", {});
      }

      const y = await dep.guncelle(id, {
        ...(saatDegisti ? { baslangicAt: yeniBas } : {}),
        ...(ogrDegisti ? { ogretmenId: hedefOgretmenId } : {}),
        ...(min !== o.min ? { min } : {}),
        ...(max !== o.max ? { max } : {}),
        ...(yeniKapanis !== o.rezervasyonKapanisAt ? { rezervasyonKapanisAt: yeniKapanis } : {}),
        ...(linkDegisti ? { linkModu: yeniMod, ozelLink: yeniOzel } : {}),
        planDegisti: planDegisimi && o.durum === "yayinda",
        seridenAyril: planDegisimi || linkDegisti,
      }, tx);
      // `iptal_sonu` yeniden hesabı: her yer tutan randevunun gördüğü süre korunur (eski sonu ders saati kadar kayar).
      if (saatDegisti && randevu > 0) await this.d.randevu.iptalSonlariniKaydir(id, o.baslangicAt, yeniBas, tx);
      await this.denetle("ders_oturumu.guncellendi", "ders_oturumu", id, b, tx, {
        sonra: { degisen, durum: y.durum, ...(planDegisimi && randevu > 0 ? { etkilenenSayisi: randevu, telafiSayisi } : {}) }, ...(g.gerekce ? { gerekce: g.gerekce } : {}),
      });
      return { oturum: gorunum((await dep.ayrinti(id, tx)) ?? y), telafiSayisi };
    });
  }

  /**
   * G-07 önizleme: yan etkisiz (yazma, denetim, kilit yok). `guncelle` ile aynı ön koşullar; sonuç etkilenen öğrenciler (ad + yaş sınıfı), çakışan öğrenciler ve
   * yazmada geri gönderilecek `telafiyeAlinacak`. Öğrenci verisi için `randevu.goruntule` da gerekir.
   */
  async planOnizle(idHam: string, govde: unknown, b: IslemBaglami): Promise<PlanOnizlemesi> {
    const id = kimlikCoz(idHam);
    const g = planOnizlemeIstegiSemasi.parse(govde);
    return this.yazim(b, async (tx) => {
      if (!(await this.d.personel.aktorIzniVar(b.aktorId, RANDEVU_OKUMA_IZNI, tx))) throw new UygulamaHatasi("YETKISIZ", {});
      const dep = this.d.dersOturumu;
      const o = await dep.ayrinti(id, tx);
      if (!o) throw new UygulamaHatasi("BULUNAMADI", {});
      if (o.durum !== "taslak" && o.durum !== "yayinda") throw dogrulama(OTURUM_KURALLARI.durumUygunDegil, { durum: o.durum });
      const hedefId = g.ogretmenId ?? o.ogretmenId;
      const ogretmen = await dep.ogretmenOku(hedefId, tx);
      const hedefAd = await dep.ogretmenAdi(hedefId, tx);
      if (!ogretmen || hedefAd === null) throw new UygulamaHatasi("BULUNAMADI", {});
      const simdi = (await dep.simdi(tx)).getTime();
      const yeniBas = g.baslangicAt ?? o.baslangicAt;
      const saatDegisti = yeniBas !== o.baslangicAt;
      const ogrDegisti = hedefId !== o.ogretmenId;
      const planDegisimi = saatDegisti || ogrDegisti;
      const yeniBit = ekle(yeniBas, o.sureDk * DAKIKA_MS);
      if (planDegisimi && o.durum === "yayinda" && an(o.baslangicAt) <= simdi) throw dogrulama(OTURUM_KURALLARI.oturumBaslamis);
      if (saatDegisti && an(yeniBas) <= simdi) throw dogrulama(OTURUM_KURALLARI.gecmisZaman, { alanlar: ["baslangicAt"] });
      if (ogrDegisti) {
        if (ogretmen.durum !== "aktif") throw dogrulama(OTURUM_KURALLARI.ogretmenPasif, { alanlar: ["ogretmenId"] });
        if (!(await dep.yetkinMi(hedefId, o.kursId, tx))) throw new UygulamaHatasi("OGRETMEN_YETKIN_DEGIL", {});
      }
      if (planDegisimi) {
        const [cakisma] = await dep.cakismalar(hedefId, [{ bas: yeniBas, bit: yeniBit }], id, tx);
        if (cakisma) throw cakismaHatasi(cakisma);
      }
      const liste = planDegisimi && o.durum === "yayinda" ? await this.d.randevu.planRandevulari(id, yeniBas, yeniBit, tx) : [];
      return {
        once: { baslangicAt: o.baslangicAt, bitisAt: o.bitisAt, ogretmenId: o.ogretmenId, ogretmenAd: o.ogretmenAd },
        sonra: { baslangicAt: yeniBas, bitisAt: yeniBit, ogretmenId: hedefId, ogretmenAd: hedefAd },
        gerekceGerekli: planDegisimi && o.durum === "yayinda" && an(o.baslangicAt) - simdi < SAAT_DEGISIKLIGI_SERBEST_SAAT * SAAT_MS,
        etkilenenOgrenciSayisi: liste.length,
        cakisanOgrenciSayisi: liste.filter((x) => x.cakisiyor).length,
        ogrenciler: liste.map((x) => ({ randevuId: x.id, ogrenciAd: x.ogrenciAd, yasSinifi: x.yasSinifi, cakisiyor: x.cakisiyor })),
        telafiyeAlinacak: liste.filter((x) => x.cakisiyor).map((x) => x.id).sort(),
      };
    });
  }

  /** Taslak -> yayında. Çakışma taslakta zaten tutulmuştu; burada bağlantı, zaman ve yetkinlik (tetikleyici) denetlenir. Tekrar çağrı değişiklik yapmaz. */
  async yayinla(idHam: string, govde: unknown, b: IslemBaglami): Promise<OturumGorunumu> {
    const id = kimlikCoz(idHam);
    const g = oturumYayinlaIstegiSemasi.parse(govde);
    return this.yazim(b, async (tx) => {
      const dep = this.d.dersOturumu;
      const once = await dep.ayrinti(id, tx);
      if (!once) throw new UygulamaHatasi("BULUNAMADI", {});
      const ogretmen = await dep.ogretmenKilitle(once.ogretmenId, tx);
      const o = await dep.kilitleVeOku(id, tx);
      if (!ogretmen || !o) throw new UygulamaHatasi("BULUNAMADI", {});
      if (o.surum !== g.surum) throw new UygulamaHatasi("CAKISMA", { guncelSurum: o.surum });
      if (o.durum === "yayinda") return gorunum(o);
      if (o.durum !== "taslak") throw dogrulama(OTURUM_KURALLARI.durumUygunDegil, { durum: o.durum });
      if (an(o.baslangicAt) <= (await dep.simdi(tx)).getTime()) throw dogrulama(OTURUM_KURALLARI.gecmisZaman, { alanlar: ["baslangicAt"] });
      if (ogretmen.durum !== "aktif") throw dogrulama(OTURUM_KURALLARI.ogretmenPasif, { alanlar: ["ogretmenId"] });
      if (!(o.linkModu === "derse_ozel" || ogretmen.sabitLink !== null)) throw dogrulama(OTURUM_KURALLARI.baglantiYok, { alanlar: ["linkModu"] });
      const y = await dep.yayinla(id, tx);
      await this.denetle("ders_oturumu.yayinlandi", "ders_oturumu", id, b, tx, { sonra: { durum: "yayinda" } });
      return gorunum(y);
    });
  }

  /** Yayında -> taslak (G-07). Yer tutan randevu 0 ve ders başlamamış olmalı; tekrar çağrı değişiklik yapmaz. Kilit sırası yayinla ile aynı. */
  async yayindanAl(idHam: string, govde: unknown, b: IslemBaglami): Promise<OturumGorunumu> {
    const id = kimlikCoz(idHam);
    const g = oturumYayindanAlIstegiSemasi.parse(govde);
    return this.yazim(b, async (tx) => {
      const dep = this.d.dersOturumu;
      const once = await dep.ayrinti(id, tx);
      if (!once) throw new UygulamaHatasi("BULUNAMADI", {});
      const ogretmen = await dep.ogretmenKilitle(once.ogretmenId, tx);
      const o = await dep.kilitleVeOku(id, tx);
      if (!ogretmen || !o) throw new UygulamaHatasi("BULUNAMADI", {});
      if (o.surum !== g.surum) throw new UygulamaHatasi("CAKISMA", { guncelSurum: o.surum });
      if (o.durum === "taslak") return gorunum(o);
      if (o.durum !== "yayinda") throw dogrulama(OTURUM_KURALLARI.durumUygunDegil, { durum: o.durum });
      if (an(o.baslangicAt) <= (await dep.simdi(tx)).getTime()) throw dogrulama(OTURUM_KURALLARI.oturumBaslamis);
      const randevu = await dep.randevuSayisi(id, tx);
      if (randevu > 0) throw dogrulama(RANDEVU_KURALLARI.randevuVar, { mevcut: randevu });
      const y = await dep.yayindanAl(id, tx);
      await this.denetle("ders_oturumu.yayindan_alindi", "ders_oturumu", id, b, tx, { sonra: { durum: "taslak" } });
      return gorunum(y);
    });
  }

  /** G-11 önizleme: yan etkisiz. Kişi verisi yok, yalnız sayı. Zaten iptal: sıfır; tamamlanmış ders iptal edilmez. */
  async iptalOnizle(idHam: string, b: IslemBaglami): Promise<OturumIptalOnizlemesi> {
    const id = kimlikCoz(idHam);
    return this.yazim(b, async (tx) => {
      const o = await this.d.dersOturumu.ayrinti(id, tx);
      if (!o) throw new UygulamaHatasi("BULUNAMADI", {});
      if (o.durum === "iptal") return { durum: o.durum, etkilenenOgrenciSayisi: 0, telafiSayisi: 0 };
      if (o.durum !== "taslak" && o.durum !== "yayinda") throw dogrulama(OTURUM_KURALLARI.durumUygunDegil, { durum: o.durum });
      const n = await this.d.dersOturumu.iptalOnizleme(id, tx);
      return { durum: o.durum, etkilenenOgrenciSayisi: n.ogrenci, telafiSayisi: n.randevu };
    });
  }

  /**
   * K-9 elle arama listesi: iptalle (yönetim ya da öğretmen) telafiye alınanlar, plan çakışmasıyla telafiye alınanlar ve planı değişen yayındaki dersin eski öğrencileri.
   * `takvim.goruntule` (rota) + `randevu.goruntule` (öğrenci adı, yaş sınıfı). Telefon yalnız `ogretmen.goruntule` sahibine (Süper, Yönetici, Planlama, Destek) verilir:
   * 18 yaş altında birincil velinin, yoksa öğrencinin kendi telefonu; yetkisiz yanıtta telefon anahtarı hiç yoktur. Telefon dönen istek denetime yazılır, değer yazılmaz (04/30).
   */
  async etkilenenler(idHam: string, b: IslemBaglami): Promise<EtkilenenlerListesi> {
    const id = kimlikCoz(idHam);
    return this.islem(b, async (tx) => {
      if (!(await this.d.personel.aktorIzniVar(b.aktorId, RANDEVU_OKUMA_IZNI, tx))) throw new UygulamaHatasi("YETKISIZ", {});
      const o = await this.d.dersOturumu.ayrinti(id, tx);
      if (!o) throw new UygulamaHatasi("BULUNAMADI", {});
      const telefonlu = await this.d.personel.aktorIzniVar(b.aktorId, BAGLANTI_IZNI, tx);
      const ogrenciler = await this.d.isListesi.etkilenenler(id, telefonlu, tx);
      if (telefonlu && ogrenciler.length > 0) await this.denetle("ders_oturumu.etkilenenler_goruntulendi", "ders_oturumu", id, b, tx, { sonra: { degisen: ["telefon"], sayi: ogrenciler.length } });
      return { oturumId: o.id, kursAd: o.kursAd, baslangicAt: o.baslangicAt, durum: o.durum, iptalKaynak: o.iptalKaynak, planDegistiAt: o.planDegistiAt, ogrenciler };
    });
  }

  /**
   * Taslak/yayındaki ders iptal edilir, geri dönüş yok (01/4); satır silinmez. Gerekçe zorunlu. Zaten iptal: değişiklik yok (ikinci telafi yazılmaz).
   * Yer tutan her randevu aynı işlemde telafiye alınır (G-11): iptal olayı (kaynak `akademi`, gerekçe), randevu `telafi_bekliyor`, 0 TL telafi paketi (bitiş = şimdi +
   * `telafi.gecerlilik_gun`) ve `telafi` +1. Kilit sırası oturum -> randevular (id) -> yeni paketler; öğrenci profili alınmaz (L-8). Eşzamanlı randevu oturum kilidinde
   * sıraya girer ve iptalden sonra `RANDEVU_KAPALI` alır. Para iadesi yok (karar 04/4, 04/29 [DOĞRULA]).
   */
  async iptalEt(idHam: string, govde: unknown, b: IslemBaglami): Promise<{ oturum: OturumGorunumu; telafiSayisi: number }> {
    const id = kimlikCoz(idHam);
    const { gerekce } = oturumIptalIstegiSemasi.parse(govde);
    return this.yazim(b, async (tx) => {
      const dep = this.d.dersOturumu;
      const o = await dep.kilitleVeOku(id, tx);
      if (!o) throw new UygulamaHatasi("BULUNAMADI", {});
      if (o.durum === "iptal") return { oturum: gorunum(o), telafiSayisi: 0 };
      if (o.durum !== "taslak" && o.durum !== "yayinda") throw dogrulama(OTURUM_KURALLARI.durumUygunDegil, { durum: o.durum });
      const randevular = await this.d.randevu.oturumRandevulariniKilitle(id, tx);
      const gun = await telafiGunSayisi(this.d, tx);
      const y = await dep.iptalEt(id, OTURUM_IPTAL_KAYNAGI_YONETIM, gerekce, tx);
      await randevulariTelafiyeAl(this.d, {
        oturumId: id, tur: o.tur, bransId: o.bransId, randevular, olayKaynagi: "akademi", gerekce, gunSayisi: gun, aktorId: b.aktorId,
      }, tx);
      await this.denetle("ders_oturumu.iptal_edildi", "ders_oturumu", id, b, tx, {
        sonra: { durum: "iptal", kaynak: OTURUM_IPTAL_KAYNAGI_YONETIM, telafiSayisi: randevular.length }, gerekce,
      });
      // Yanıttaki randevuSayisi telafiye alınanlar düştükten sonraki hâl (yer tutan 0).
      return { oturum: gorunum((await dep.ayrinti(id, tx)) ?? y), telafiSayisi: randevular.length };
    });
  }

  /** Ortak: seri tarihleri, çakışmalar (öğretmenin kendi dersleri). */
  private async seriHazirla(g: { ilkGun: string; yerelSaat: string; haftaSayisi: number } & OrtakGirdi, tx: AktorTx, kilit: boolean) {
    const c = await this.coz(g, tx, kilit);
    const dep = this.d.dersOturumu;
    const tarihler = await dep.seriTarihleri({ ilkGun: g.ilkGun, yerelSaat: g.yerelSaat, haftaSayisi: g.haftaSayisi, sureDk: c.sureDk }, tx);
    const simdi = (await dep.simdi(tx)).getTime();
    const cakismalar = await dep.cakismalar(g.ogretmenId, tarihler.map((t) => ({ bas: t.baslangicAt, bit: t.bitisAt })), null, tx);
    const ilkCakisma = new Map<number, OturumCakismasi>();
    for (const x of cakismalar) if (!ilkCakisma.has(x.indeks)) ilkCakisma.set(x.indeks, x);
    return { c, tarihler, simdi, ilkCakisma };
  }

  /** Yan etkisiz (L-21): hiçbir şey yazılmaz, denetim yok. Çakışan tarihler işaretli döner. */
  async seriOnizle(govde: unknown, b: IslemBaglami): Promise<SeriOnizlemesi> {
    const g = seriOnizlemeIstegiSemasi.parse(govde);
    return this.islem(b, async (tx) => {
      if (!(await this.d.personel.aktorIzniVar(b.aktorId, YAZMA_IZNI, tx))) throw new UygulamaHatasi("YETKISIZ", {});
      const { c, tarihler, simdi, ilkCakisma } = await this.seriHazirla(g, tx, false);
      if (tarihler.some((t) => an(t.baslangicAt) <= simdi)) throw dogrulama(OTURUM_KURALLARI.gecmisZaman, { alanlar: ["ilkGun", "yerelSaat"] });
      return {
        sureDk: c.sureDk,
        tarihler: tarihler.map((t, i) => {
          const x = ilkCakisma.get(i);
          return { ...t, cakisma: x ? { dersAd: x.dersAd, baslangicAt: x.baslangicAt, bitisAt: x.bitisAt } : null };
        }),
      };
    });
  }

  /**
   * G-06: her oturum bağımsız satır + seri kimliği, tek işlem. Çakışan tarih atlanır ve yanıtta bildirilir; hepsi çakışırsa `OGRETMEN_CAKISMA`.
   * Öğretmen kilidi altında hesaplandığı için önizleme ile yazma arasındaki yarış yalnız kilit beklemeye yol açar; 23P01 olursa tümü geri alınır.
   */
  async seriOlustur(govde: unknown, b: IslemBaglami): Promise<SeriSonucu> {
    const g = seriOlusturIstegiSemasi.parse(govde);
    return this.yazim(b, async (tx) => {
      const dep = this.d.dersOturumu;
      const { c, tarihler, simdi, ilkCakisma } = await this.seriHazirla(g, tx, true);
      const secilen = tarihler.map((t, i) => ({ t, i })).filter(({ t }) => g.siralar === undefined || g.siralar.includes(t.sira));
      if (secilen.length === 0) throw new UygulamaHatasi("DOGRULAMA_HATASI", { alanlar: ["siralar"] });
      if (secilen.some(({ t }) => an(t.baslangicAt) <= simdi)) throw dogrulama(OTURUM_KURALLARI.gecmisZaman, { alanlar: ["ilkGun", "yerelSaat"] });
      const atlananlar = secilen.filter(({ i }) => ilkCakisma.has(i)).map(({ t }) => ({ sira: t.sira, baslangicAt: t.baslangicAt, neden: "CAKISMA" as const }));
      const yazilacak = secilen.filter(({ i }) => !ilkCakisma.has(i));
      if (yazilacak.length === 0) throw cakismaHatasi(ilkCakisma.get(secilen[0]!.i)!);

      const seriId = await dep.seriEkle({ kursId: g.kursId, ogretmenId: g.ogretmenId, haftaSayisi: g.haftaSayisi, yerelSaat: g.yerelSaat, sureDk: c.sureDk, olusturanId: b.aktorId }, tx);
      const oturumlar: OturumGorunumu[] = [];
      for (const { t } of yazilacak) {
        const k = await dep.ekle({
          kursId: g.kursId, ogretmenId: g.ogretmenId, seriId, seriSira: t.sira, baslangicAt: t.baslangicAt, sureDk: c.sureDk, tur: c.tur, min: c.min, max: c.max,
          rezervasyonKapanisAt: ekle(t.baslangicAt, -g.kapanisOnceDk * DAKIKA_MS), durum: g.durum, linkModu: g.linkModu,
          ozelLink: g.linkModu === "derse_ozel" ? (g.ozelLink ?? null) : null, olusturanId: b.aktorId,
        }, tx);
        oturumlar.push(gorunum(k));
      }
      await this.denetle("ders_serisi.olusturuldu", "ders_serisi", seriId, b, tx, {
        sonra: { durum: g.durum, oturumSayisi: oturumlar.length, atlananSayisi: atlananlar.length, haftaSayisi: g.haftaSayisi },
      });
      return { seriId, oturumlar, atlananlar };
    });
  }
}
