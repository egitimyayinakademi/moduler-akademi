import {
  AYAR_TANIMLARI, DERS_BUL_EN_COK_GUN, DERS_BUL_EN_COK_SATIR, DERS_BUL_VARSAYILAN_GUN, DUZELTME_KURALLARI, HAFTALIK_EN_COK, HAK_NEDENLERI, OTURUM_KURALLARI, PLAN_ITIRAZI_GEREKCESI, RANDEVU_KURALLARI,
  beklemeIstegiSemasi, dersBulSuzgecSemasi, randevuAlIstegiSemasi, randevuIstisnaIstegiSemasi, randevuKendiIptalIstegiSemasi, randevuListeSuzgecSemasi,
  randevuPersonelAlIstegiSemasi, randevuPersonelIptalIstegiSemasi, randevularimSuzgecSemasi, UygulamaHatasi,
  type AyarAnahtari, type Bekleyen, type DersBulSatiri, type DersBulSonucu, type HaftalarSonucu, type PersonelRandevuGorunumu, type RandevuGorunumu, type RandevuListesi, type DersBaglantisi,
} from "@akademi/shared";
import type { IslemBaglami } from "../../cekirdek/baglam";
import { type AktorIslemi, aktorIslemiKur, type AktorTx } from "../../cekirdek/db/aktor";
import type { Sql } from "../../cekirdek/db/baglanti";
import { kimlikCoz } from "../../cekirdek/kimlik-coz";
import type { Depolar } from "../../depolar";
import { randevuBaglantisi } from "./randevu-baglantisi";
import { randevulariTelafiyeAl, telafiGunSayisi } from "./telafi";
import type { DersBulKaydi, RandevuKaydi, RandevuOgrencisi, RandevuOzetKaydi } from "./tipler";

const IZIN = {
  kendiOlustur: "randevu.kendi.olustur",
  kendiIptal: "randevu.kendi.iptal",
  kendiGoruntule: "randevu.kendi.goruntule",
  personelDuzenle: "randevu.duzenle",
  istisna: "randevu.istisna",
  veliGoruntule: "cocuk.randevu.goruntule",
  veliOlustur: "cocuk.randevu.olustur",
  veliIptal: "cocuk.randevu.iptal",
} as const;
const GUN_MS = 86_400_000;
const LISTE_SINIRI = 200;
const OTURUM_LISTE_SINIRI = 500;
/** Öğrenci başına en çok açık yer tutma (karar 04/34); DB tetikleyicisi `yer_tutma_azami` ikinci kilittir. */
const YER_TUTMA_EN_COK = 2;

const dogrulama = (kural: string, ek: Record<string, unknown> = {}) => new UygulamaHatasi("DOGRULAMA_HATASI", { kural, ...ek });
const an = (iso: string) => new Date(iso).getTime();

/** Randevuyu yapan: öğrencinin kendisi, 13 yaş altı çocuğun velisi (kararlar/17) ya da personel. Yalnız denetimde ayrılır; hak ve süre kuralları aynıdır. */
type Kaynak = "ogrenci" | "veli" | "personel";

/** Öğrenciye yalnız kendi randevusu: başka öğrenci alanı yok. */
export function ogrenciGorunumu(k: RandevuOzetKaydi): RandevuGorunumu {
  return {
    id: k.id, oturumId: k.oturumId, kursAd: k.kursAd, ogretmenAd: k.ogretmenAd, baslangicAt: k.baslangicAt, bitisAt: k.bitisAt, sureDk: k.sureDk, tur: k.tur,
    durum: k.durum, katilim: k.katilim, iptalSonuAt: k.iptalSonuAt, iptalEdilebilir: k.iptalEdilebilir, telafi: k.telafi, olusmaAt: k.olusmaAt,
    planItirazEdilebilir: k.planItirazEdilebilir, baglantiAcilisAt: k.baglantiAcilisAt, kayitBitisAt: k.kayitBitisAt, kayitAlinabilir: k.kayitAlinabilir, eksikKisi: k.eksikKisi,
    ...(k.yerTutma ? { yerTutma: { bitisAt: k.yerTutma.bitisAt, donuk: k.yerTutma.donuk } } : {}),
  };
}
const dersBulSatiri = (r: DersBulKaydi): DersBulSatiri => ({
  oturumId: r.oturumId, kursId: r.kursId, kursAd: r.kursAd, ogretmenAd: r.ogretmenAd, baslangicAt: r.baslangicAt, bitisAt: r.bitisAt, sureDk: r.sureDk, tur: r.tur,
  min: r.min, max: r.max, kalanYer: r.kalanYer, rezervasyonKapanisAt: r.rezervasyonKapanisAt, benimRandevum: r.benimRandevum, cakisiyor: r.cakisiyor, beklemede: r.beklemede,
  haftalik: r.haftalik, hak: r.hakBitisAt ? { bitisAt: r.hakBitisAt, telafi: r.hakTelafi } : null, iptalSonuAt: r.iptalSonuAt,
});
const personelGorunumu = (k: RandevuOzetKaydi): PersonelRandevuGorunumu => ({ ...ogrenciGorunumu(k), ogrenciId: k.ogrenciId, ogrenciAd: k.ogrenciAd, yasSinifi: k.yasSinifi });

/**
 * G-10, G-12..G-15, G-23. Hak etkisi: randevuda `kullanildi` -1 (hakHarca), süre içi iptal ve istisnada `iade` +1 (özgün paket, bitiş korunur), para etkisi yok.
 * Kilit sırası (L-8, 02/6): öğrenci profili -> oturum (yeni randevu) / randevu (iptal) -> öğrenci paketi -> defter. Tüm yazmalar `aktorIslemi` içinde (3 deneme, L-9);
 * işlem içinde dış çağrı yok, `fn` yeniden çalışabilir. Hatalar kod + parametre; başka öğrencinin verisi ve kısıt adı yanıta çıkmaz.
 * Yaş kuralı: 13 yaş altı öğrenci randevuyu kendisi almaz/iptal etmez (hesabı yok): velisi (`cocukId` verilen çağrı) ya da yönetim yapar. 13-17 yaşta veli yalnız izler.
 */
export class RandevuServisi {
  private readonly islem: AktorIslemi;
  constructor(sql: Sql, private readonly d: Pick<Depolar, "randevu" | "cocuk" | "dersOturumu" | "hakDefteri" | "ayar" | "personel" | "denetim" | "bekleme">) {
    this.islem = aktorIslemiKur(sql);
  }

  private async izin(b: IslemBaglami, izin: string, tx: AktorTx): Promise<void> {
    if (!(await this.d.personel.aktorIzniVar(b.aktorId, izin, tx))) throw new UygulamaHatasi("YETKISIZ", {});
  }

  /** Ayar anlık okunur; tanımsız ya da bozuksa varsayılan (PLAN 4, 5). */
  private async ayarSayi(anahtar: AyarAnahtari, tx: AktorTx): Promise<number> {
    const a = (await this.d.ayar.listele(tx)).find((x) => x.anahtar === anahtar);
    return typeof a?.deger === "number" && Number.isInteger(a.deger) ? a.deger : (AYAR_TANIMLARI[anahtar].varsayilan as number);
  }

  private denetle(eylem: string, randevuId: string, b: IslemBaglami, tx: AktorTx, sonra: unknown, gerekce: string | null = null) {
    return this.d.denetim.ekle({
      eylem, aktorId: b.aktorId, aktorRol: b.aktorRol, nesneTur: "randevu", nesneId: randevuId, sonra, gerekce, ip: b.ip, cihaz: b.cihaz, istekId: b.istekId,
    }, tx);
  }

  /** Öğrencinin kendi profili. 13 yaş altı kendi adına işlem yapamaz; pasif/arşiv hesap reddedilir. */
  private kendiKontrol(og: RandevuOgrencisi | null): RandevuOgrencisi {
    if (!og) throw new UygulamaHatasi("BULUNAMADI", {});
    if (og.yasSinifi === "yas_13_alti") throw new UygulamaHatasi("YETKISIZ", {});
    if (og.hesapDurumu !== "aktif") throw dogrulama(RANDEVU_KURALLARI.ogrenciPasif);
    return og;
  }

  /**
   * Randevusu yapılacak öğrenci. `cocukId` yoksa oturumdaki öğrenci; varsa aktörün 13 yaş altı bağlı çocuğu. Bağlı olmayan çocuk 404 (varlık sızmaz); bağlı ama 13+ ya da
   * randevu yetkisi kapalı bağlantı 403. DB'de `rls_veli_randevu` aynı koşulu yazmada yeniden arar.
   */
  private async hedef(b: IslemBaglami, cocukIdHam: string | undefined, izinler: { kendi: string; veli: string } | null, kilitle: boolean, tx: AktorTx): Promise<{ og: RandevuOgrencisi; kaynak: Kaynak }> {
    const dep = this.d.randevu;
    if (izinler) await this.izin(b, cocukIdHam === undefined ? izinler.kendi : izinler.veli, tx);
    if (cocukIdHam === undefined) return { og: this.kendiKontrol(kilitle ? await dep.ogrenciKilitleKendi(b.aktorId, tx) : await dep.ogrenciOkuKendi(b.aktorId, tx)), kaynak: "ogrenci" };
    const id = kimlikCoz(cocukIdHam);
    if (!(await this.d.cocuk.bagli(b.aktorId, id, tx))) throw new UygulamaHatasi("BULUNAMADI", {});
    if (!(await this.d.cocuk.randevuAlabilir(id, tx))) throw new UygulamaHatasi("YETKISIZ", {});
    const og = await (kilitle ? dep.ogrenciKilitle(id, tx) : dep.ogrenciOku(id, tx));
    if (!og) throw new UygulamaHatasi("BULUNAMADI", {});
    if (og.hesapDurumu !== "aktif" && og.hesapDurumu !== "girissiz") throw dogrulama(RANDEVU_KURALLARI.ogrenciPasif);
    return { og, kaynak: "veli" };
  }

  // ---- Randevu al (G-12, G-13) ----

  async kendiOlustur(govde: unknown, b: IslemBaglami, cocukId?: string): Promise<RandevuGorunumu> {
    const g = randevuAlIstegiSemasi.parse(govde);
    return this.islem(b, async (tx) => {
      const { og, kaynak } = await this.hedef(b, cocukId, { kendi: IZIN.kendiOlustur, veli: IZIN.veliOlustur }, true, tx);
      return ogrenciGorunumu(await this.olustur(og, g.oturumId, kaynak, b, tx));
    });
  }

  async personelOlustur(govde: unknown, b: IslemBaglami): Promise<PersonelRandevuGorunumu> {
    const g = randevuPersonelAlIstegiSemasi.parse(govde);
    return this.islem(b, async (tx) => {
      await this.izin(b, IZIN.personelDuzenle, tx);
      const og = await this.d.randevu.ogrenciKilitle(g.ogrenciId, tx);
      if (!og) throw new UygulamaHatasi("BULUNAMADI", {});
      // 13 yaş altı (girişsiz) dahil; pasif/arşiv hesap hâlâ reddedilir.
      if (og.hesapDurumu !== "aktif" && og.hesapDurumu !== "girissiz") throw dogrulama(RANDEVU_KURALLARI.ogrenciPasif);
      return personelGorunumu(await this.olustur(og, g.oturumId, "personel", b, tx));
    });
  }

  /** Öğrenci profili kilitli geldi (1. adım). 2. oturum kilidi, 3. kendi çakışması ve kontenjan, 4. hak, 5-6. randevu + `kullanildi`, 7. denetim. */
  private async olustur(og: RandevuOgrencisi, oturumId: string, kaynak: Kaynak, b: IslemBaglami, tx: AktorTx): Promise<RandevuOzetKaydi> {
    const dep = this.d.randevu;
    // Süresi dolmuş yer tutmalar kontenjan ve 2'lik sınırı tutmasın: öğrenci profili kilitliyken, oturum kilidinden önce (L-8) süpürülür. Aktörsüz DEFINER işlev, idempotent.
    await dep.yerTutmaSureleriniKapat(tx);
    const o = await this.d.dersOturumu.kilitleVeOku(oturumId, tx);
    // Öğrenci ve veli taslak dersin varlığını öğrenmez; personel taslakta `RANDEVU_KAPALI` görür.
    if (!o || (kaynak !== "personel" && o.durum === "taslak")) throw new UygulamaHatasi("BULUNAMADI", {});
    const simdi = (await this.d.dersOturumu.simdi(tx)).getTime();
    if (o.durum !== "yayinda" || simdi >= an(o.rezervasyonKapanisAt) || simdi >= an(o.baslangicAt)) throw dogrulama(RANDEVU_KURALLARI.randevuKapali);

    if (await dep.yerTutanVarMi(og.id, oturumId, tx)) throw new UygulamaHatasi("CAKISMA", { kural: RANDEVU_KURALLARI.zatenRandevu });
    const cakisma = await dep.ogrenciCakismasi(og.id, o.baslangicAt, o.bitisAt, tx);
    if (cakisma) throw new UygulamaHatasi("OGRENCI_CAKISMA", { ...cakisma });
    if ((await dep.yerTutanSayisi(oturumId, tx)) >= o.max) throw new UygulamaHatasi("KONTENJAN_DOLU", {});

    const hak = await dep.hakSec({ ogrenciId: og.id, tur: o.tur, bransId: o.bransId, dersBaslangicAt: o.baslangicAt }, tx);
    const iptalSaat = await this.ayarSayi("iptal.ucretsiz_sure_saat", tx);
    if (!hak) {
      // Ödemeden önce yer tutma (karar 04/34): hak yok ama aynı branş + türde açık bir ödeme var. Randevu onay_bekliyor, hak HARCANMAZ; ödeme onayında DB işlevi onaylar.
      const odemeId = await dep.yerTutmaOdemesi({ ogrenciId: og.id, tur: o.tur, bransId: o.bransId }, tx);
      if (!odemeId) throw new UygulamaHatasi("HAK_YOK", {});
      if ((await dep.acikYerTutmaSayisi(og.id, tx)) >= YER_TUTMA_EN_COK) throw new UygulamaHatasi("CAKISMA", { kural: RANDEVU_KURALLARI.yerTutmaLimiti });
      const yid = await dep.yerTutmaEkle({ oturumId, ogrenciId: og.id, odemeId, dersBaslangicAt: o.baslangicAt, iptalSaat, olusturanId: b.aktorId }, tx);
      await this.denetle("randevu.yer_tutuldu", yid, b, tx, { oturumId, ogrenciId: og.id, kaynak, odemeId });
      return (await dep.oku(yid, tx))!;
    }

    const id = await dep.ekle({ oturumId, ogrenciId: og.id, dersBaslangicAt: o.baslangicAt, iptalSaat, olusturanId: b.aktorId }, tx);
    await this.d.hakDefteri.hakHarca({ ogrenciPaketiId: hak.ogrenciPaketiId, randevuId: id, olusturanId: b.aktorId }, tx);
    await this.denetle("randevu.olusturuldu", id, b, tx, { oturumId, ogrenciId: og.id, kaynak, telafiHakki: hak.telafi });
    return (await dep.oku(id, tx))!;
  }

  // ---- Süre içi iptal (G-14) ----

  async kendiIptal(idHam: string, govde: unknown, b: IslemBaglami, cocukId?: string): Promise<RandevuGorunumu> {
    const id = kimlikCoz(idHam);
    randevuKendiIptalIstegiSemasi.parse(govde);
    return this.islem(b, async (tx) => {
      const { og, kaynak } = await this.hedef(b, cocukId, { kendi: IZIN.kendiIptal, veli: IZIN.veliIptal }, true, tx);
      const r = await this.d.randevu.kilitleVeOku(id, og.id, tx);
      if (!r) throw new UygulamaHatasi("BULUNAMADI", {});
      return ogrenciGorunumu(await this.sureIciIptal(r, null, b, tx, kaynak === "veli" ? "veli" : "ogrenci"));
    });
  }

  async personelIptal(idHam: string, govde: unknown, b: IslemBaglami): Promise<PersonelRandevuGorunumu> {
    const id = kimlikCoz(idHam);
    const g = randevuPersonelIptalIstegiSemasi.parse(govde);
    return this.islem(b, async (tx) => {
      await this.izin(b, IZIN.personelDuzenle, tx);
      const r = await this.profilSonraRandevu(id, tx);
      return personelGorunumu(await this.sureIciIptal(r, g.gerekce ?? null, b, tx));
    });
  }

  /** Personel akışı: önce öğrenci profili (02/6), sonra randevu. Profil kilidi için öğrenci kimliği kilitsiz okunur; kilit altında yeniden doğrulanır. */
  private async profilSonraRandevu(id: string, tx: AktorTx): Promise<RandevuKaydi> {
    const dep = this.d.randevu;
    const ogrenciId = await dep.ogrenciKimligi(id, tx);
    if (!ogrenciId) throw new UygulamaHatasi("BULUNAMADI", {});
    if (!(await dep.ogrenciKilitle(ogrenciId, tx))) throw new UygulamaHatasi("BULUNAMADI", {});
    const r = await dep.kilitleVeOku(id, ogrenciId, tx);
    if (!r) throw new UygulamaHatasi("BULUNAMADI", {});
    return r;
  }

  /**
   * `now < iptal_sonu` ve durum Onaylandı: `iade` +1, özgün paketin bitişi korunur; para iadesi yok. Zaten iptal: değişiklik yok (ikinci iade yazılmaz).
   * Telafi bekleyen, tamamlanmış ya da katılmadı randevu bu uçla iptal edilmez (istisna ayrı uç).
   */
  private async sureIciIptal(r: RandevuKaydi, gerekce: string | null, b: IslemBaglami, tx: AktorTx, denetimKaynagi: "ogrenci" | "veli" = "ogrenci"): Promise<RandevuOzetKaydi> {
    const dep = this.d.randevu;
    if (r.durum === "iptal") return (await dep.oku(r.id, tx))!;
    // Yer tutma (hak harcanmadı): iptal iade yazmaz, süre sınırı yok (para ve hak etkisi olmadığından).
    if (r.durum === "onay_bekliyor" && (await dep.yerTutmaAcikMi(r.id, tx))) {
      await dep.iptalOlayiEkle({ randevuId: r.id, oturumId: r.oturumId, olusturanId: b.aktorId, kaynak: "ogrenci", gerekce }, tx);
      await dep.durumDegistir(r.id, "iptal", tx);
      await dep.yerTutmaIptalEt(r.id, tx);
      await this.denetle("randevu.yer_tutma_iptal_edildi", r.id, b, tx, { oturumId: r.oturumId, ogrenciId: r.ogrenciId, durum: "iptal", iade: false, ...(denetimKaynagi === "veli" ? { kaynak: "veli" } : {}) }, gerekce);
      return (await dep.oku(r.id, tx))!;
    }
    if (r.durum !== "onaylandi") throw dogrulama(RANDEVU_KURALLARI.durumUygunDegil, { durum: r.durum });
    const simdi = (await this.d.dersOturumu.simdi(tx)).getTime();
    if (simdi >= an(r.iptalSonuAt)) throw new UygulamaHatasi("IPTAL_SURESI_GECTI", { saat: await this.ayarSayi("iptal.ucretsiz_sure_saat", tx) });
    await this.iadeli(r, "ogrenci", gerekce, HAK_NEDENLERI.ogrenciIptali, b, tx);
    await this.denetle("randevu.iptal_edildi", r.id, b, tx, { oturumId: r.oturumId, ogrenciId: r.ogrenciId, durum: "iptal", kaynak: denetimKaynagi, iade: true }, gerekce);
    return (await dep.oku(r.id, tx))!;
  }

  /** Olay + durum + `iade` +1, aynı işlemde. Defter kuralları (harcama_no, öğrenci uyumu) veritabanında; burada yalnız mevcut `satirEkle` çağrılır. */
  private async iadeli(r: RandevuKaydi, kaynak: string, gerekce: string | null, neden: string, b: IslemBaglami, tx: AktorTx): Promise<void> {
    const dep = this.d.randevu;
    const paket = await dep.harcananPaket(r.id, tx);
    if (!paket) throw new UygulamaHatasi("SUNUCU_HATASI", {});
    const olay = await dep.iptalOlayiEkle({ randevuId: r.id, oturumId: r.oturumId, olusturanId: b.aktorId, kaynak, gerekce }, tx);
    await dep.durumDegistir(r.id, "iptal", tx);
    await this.d.hakDefteri.satirEkle({ ogrenciPaketiId: paket, tur: "iade", adet: 1, neden, randevuId: r.id, iptalId: olay, olusturanId: b.aktorId }, tx);
  }

  // ---- Plan itirazı (G-07, 01/5) ----

  /**
   * "Bu değişiklik bana uymuyor": ders saati/öğretmeni randevudan SONRA değiştiyse (`plan_degisti_at` > randevu `olusma_at`), ders başlayana kadar `iptal_sonu` geçmiş olsa da
   * vazgeçilir; sonuç TELAFI (iade değil): ders iptali/yapamadım ile aynı ortak yol (`randevulariTelafiyeAl`, olay kaynağı `plan_itirazi`). Kilit sırası kendi iptaliyle aynı:
   * öğrenci profili -> randevu -> yeni telafi paketi. Zaten telafi bekleyen randevuda tekrar çağrı değişiklik yazmaz (ikinci telafi yok; DB UNIQUE ikinci kapıdır).
   * Öğrenci iptaliyle yarış: ikisi de aynı profil ve randevu kilidinde sıralanır, ikincisi güncel durumu görür (400), tek sonuç yazılır. Para etkisi yok.
   */
  async planItirazi(idHam: string, govde: unknown, b: IslemBaglami, cocukId?: string): Promise<RandevuGorunumu> {
    const id = kimlikCoz(idHam);
    randevuKendiIptalIstegiSemasi.parse(govde);
    return this.islem(b, async (tx) => {
      const { og, kaynak } = await this.hedef(b, cocukId, { kendi: IZIN.kendiIptal, veli: IZIN.veliIptal }, true, tx);
      const dep = this.d.randevu;
      const r = await dep.kilitleVeOku(id, og.id, tx);
      if (!r) throw new UygulamaHatasi("BULUNAMADI", {});
      if (r.durum === "telafi_bekliyor") return ogrenciGorunumu((await dep.oku(r.id, tx))!);
      if (r.durum !== "onaylandi" && r.durum !== "onay_bekliyor") throw dogrulama(RANDEVU_KURALLARI.durumUygunDegil, { durum: r.durum });
      const p = await dep.planBilgisi(r.id, tx);
      if (!p || p.oturumDurumu !== "yayinda") throw dogrulama(RANDEVU_KURALLARI.durumUygunDegil, { durum: r.durum });
      if ((await this.d.dersOturumu.simdi(tx)).getTime() >= an(p.baslangicAt)) throw dogrulama(OTURUM_KURALLARI.oturumBaslamis);
      if (!p.planDegistiAt || an(p.randevuOlusmaAt) >= an(p.planDegistiAt)) throw dogrulama(DUZELTME_KURALLARI.planDegismedi);

      // L-32: bağlantıyı aldıktan sonraki itiraz kendiliğinden telafi üretmez; ders yönetimin iş listesinde "planı değişti" kaleminde zaten durur.
      if (p.baglantiAlindi) throw dogrulama(DUZELTME_KURALLARI.baglantiAlindi);

      await randevulariTelafiyeAl(this.d, {
        oturumId: r.oturumId, tur: r.tur, bransId: r.bransId, randevular: [{ id: r.id, ogrenciId: r.ogrenciId }], olayKaynagi: "plan_itirazi",
        gerekce: PLAN_ITIRAZI_GEREKCESI, gunSayisi: await telafiGunSayisi(this.d, tx), aktorId: b.aktorId,
      }, tx);
      await this.denetle("randevu.plan_itirazi", r.id, b, tx, { oturumId: r.oturumId, ogrenciId: r.ogrenciId, durum: "telafi_bekliyor", kaynak: "plan_itirazi", telafi: true, ...(kaynak === "veli" ? { yapan: "veli" } : {}) });
      return ogrenciGorunumu((await dep.oku(r.id, tx))!);
    });
  }

  // ---- Ders bağlantısı (G-16, karar 04/24) ----

  /** Öğrencinin kendi dersi. Başka öğrencinin ya da olmayan randevu aynı 404. */
  async baglanti(idHam: string, b: IslemBaglami): Promise<DersBaglantisi> {
    const id = kimlikCoz(idHam);
    return this.islem(b, async (tx) => {
      await this.izin(b, IZIN.kendiGoruntule, tx);
      const og = this.kendiKontrol(await this.d.randevu.ogrenciOkuKendi(b.aktorId, tx));
      return randevuBaglantisi(this.d, id, og.id, "ogrenci", b, tx);
    });
  }

  // ---- İstisna (G-15, karar 04/21) ----

  /** Süre dışı iptal ya da "Katılmadı" için hak iadesi: gerekçe zorunlu, denetim, kendi/veli kaydına verilemez. Yeniden doğrulama rota düzeyinde. */
  async istisna(idHam: string, govde: unknown, b: IslemBaglami): Promise<PersonelRandevuGorunumu> {
    const id = kimlikCoz(idHam);
    const g = randevuIstisnaIstegiSemasi.parse(govde);
    return this.islem(b, async (tx) => {
      await this.izin(b, IZIN.istisna, tx);
      const ogrenciId = await this.d.randevu.ogrenciKimligi(id, tx);
      if (!ogrenciId) throw new UygulamaHatasi("BULUNAMADI", {});
      if (await this.d.randevu.ogrenciyleIliskili(b.aktorId, ogrenciId, tx)) throw new UygulamaHatasi("YETKISIZ", { kural: RANDEVU_KURALLARI.kendiKaydi });
      const r = await this.profilSonraRandevu(id, tx);
      if (r.durum !== "onaylandi" && r.durum !== "katilmadi") throw dogrulama(RANDEVU_KURALLARI.durumUygunDegil, { durum: r.durum });
      await this.iadeli(r, "istisna", g.gerekce, HAK_NEDENLERI.istisna, b, tx);
      await this.denetle("randevu.istisna_iade", id, b, tx, { oturumId: r.oturumId, ogrenciId: r.ogrenciId, once: r.durum, durum: "iptal", kaynak: "istisna", iade: true }, g.gerekce);
      return personelGorunumu((await this.d.randevu.oku(id, tx))!);
    });
  }

  // ---- Listeler (G-23, G-10) ----

  async randevularim(sorgu: unknown, b: IslemBaglami): Promise<RandevuListesi<RandevuGorunumu>> {
    const s = randevularimSuzgecSemasi.parse(sorgu);
    return this.islem(b, async (tx) => {
      const og = this.kendiKontrol(await this.d.randevu.ogrenciOkuKendi(b.aktorId, tx));
      const liste = await this.d.randevu.ogrenciListesi(og.id, s.kapsam, LISTE_SINIRI, tx);
      return { randevular: liste.map(ogrenciGorunumu), sunucuSaati: (await this.d.dersOturumu.simdi(tx)).toISOString() };
    });
  }

  /** Personel: bir dersin ya da bir öğrencinin randevuları. Öğrenci adı ve yaş sınıfı; doğum tarihi, telefon, veli yok. */
  async personelListele(sorgu: unknown, b: IslemBaglami): Promise<RandevuListesi<PersonelRandevuGorunumu>> {
    const s = randevuListeSuzgecSemasi.parse(sorgu);
    return this.islem(b, async (tx) => {
      const dep = this.d.randevu;
      let liste: RandevuOzetKaydi[];
      if (s.oturumId !== undefined) {
        liste = await dep.oturumListesi(s.oturumId, OTURUM_LISTE_SINIRI, tx);
        if (s.ogrenciId !== undefined) liste = liste.filter((x) => x.ogrenciId === s.ogrenciId);
        if (s.kapsam !== undefined) {
          const simdi = (await this.d.dersOturumu.simdi(tx)).getTime();
          const yaklasan = (x: RandevuOzetKaydi) => x.durum === "onaylandi" && an(x.bitisAt) > simdi;
          liste = liste.filter((x) => (s.kapsam === "yaklasan") === yaklasan(x));
        }
      } else {
        const ogrenciId = s.ogrenciId!;
        liste = s.kapsam
          ? await dep.ogrenciListesi(ogrenciId, s.kapsam, LISTE_SINIRI, tx)
          : [...(await dep.ogrenciListesi(ogrenciId, "yaklasan", LISTE_SINIRI, tx)), ...(await dep.ogrenciListesi(ogrenciId, "gecmis", LISTE_SINIRI, tx))];
      }
      return { randevular: liste.map(personelGorunumu), sunucuSaati: (await this.d.dersOturumu.simdi(tx)).toISOString() };
    });
  }

  /**
   * Bekleme listesi (0035, kararlar/18). Randevu alma yetkisi ve öğrenci kuralları randevuyla aynıdır (13 yaş altında veli); hak düşmez, randevu alınmaz.
   * Doluluk, kapanış, sınır ve sahiplik DB işlevinde. İkisi de yinelenebilir: aynı istek aynı sonucu verir.
   */
  async bekle(oturumIdHam: string, govde: unknown, b: IslemBaglami, cocukId?: string): Promise<{ beklemede: boolean }> {
    const id = kimlikCoz(oturumIdHam);
    const { beklemede } = beklemeIstegiSemasi.parse(govde);
    return this.islem(b, async (tx) => {
      const { og, kaynak } = await this.hedef(b, cocukId, { kendi: IZIN.kendiOlustur, veli: IZIN.veliOlustur }, false, tx);
      if (beklemede) {
        // Süresi dolmuş yer tutma dersi boşuna dolu göstermesin (randevu almadaki adımın aynısı).
        await this.d.randevu.yerTutmaSureleriniKapat(tx);
        await this.d.bekleme.gir(id, og.id, tx);
      } else if (!(await this.d.bekleme.cik(id, og.id, tx))) return { beklemede: false };
      await this.d.denetim.ekle({ eylem: beklemede ? "bekleme.girildi" : "bekleme.cikildi", aktorId: b.aktorId, aktorRol: b.aktorRol, nesneTur: "ders_oturumu", nesneId: id, sonra: { ogrenciId: og.id, kaynak }, gerekce: null, ip: b.ip, cihaz: b.cihaz, istekId: b.istekId }, tx);
      return { beklemede };
    });
  }

  /** Yönetim: dersin bekleme listesi, giriş sırasıyla. */
  async bekleyenler(oturumIdHam: string, b: IslemBaglami): Promise<{ bekleyenler: Bekleyen[] }> {
    const id = kimlikCoz(oturumIdHam);
    return this.islem(b, async (tx) => ({ bekleyenler: await this.d.bekleme.bekleyenler(id, tx) }));
  }

  /** Ders Bul (G-12): açık dersler + öğrencinin düşecek hakkı. Öğrenci kimliği istekte yok, oturumdan gelir (L-15). Taslak ve iptal görünmez. */
  async dersBul(sorgu: unknown, b: IslemBaglami, cocukId?: string): Promise<DersBulSonucu> {
    const s = dersBulSuzgecSemasi.parse(sorgu);
    return this.islem(b, async (tx) => {
      const { og } = await this.hedef(b, cocukId, cocukId === undefined ? null : { kendi: IZIN.kendiGoruntule, veli: IZIN.veliGoruntule }, false, tx);
      const simdi = await this.d.dersOturumu.simdi(tx);
      const bas = s.baslangic ?? simdi.toISOString();
      const bit = s.bitis ?? new Date(simdi.getTime() + DERS_BUL_VARSAYILAN_GUN * GUN_MS).toISOString();
      if (an(bit) <= an(bas) || an(bit) - an(bas) > DERS_BUL_EN_COK_GUN * GUN_MS) throw dogrulama(OTURUM_KURALLARI.aralikGecersiz, { alanlar: ["baslangic", "bitis"] });
      const iptalSaat = await this.ayarSayi("iptal.ucretsiz_sure_saat", tx);
      const rows = await this.d.randevu.dersBul({ ogrenciId: og.id, bas, bit, kursId: s.kursId, iptalSaat }, DERS_BUL_EN_COK_SATIR + 1, tx);
      return {
        dersler: rows.slice(0, DERS_BUL_EN_COK_SATIR).map(dersBulSatiri),
        baslangicAt: bas, bitisAt: bit, kesildi: rows.length > DERS_BUL_EN_COK_SATIR, sunucuSaati: simdi.toISOString(),
      };
    });
  }

  /**
   * Haftalık dersin birlikte alınabilecek tarihleri (kararlar/22): seçilen ders ve aynı serinin sonraki tarihleri, kullanılabilir haklarla. Yalnız okur;
   * her tarih `kendiOlustur` ile ayrı randevu olarak alınır (kilit, kontenjan, çakışma ve hak orada yeniden denetlenir). Kapalı, taslak ya da olmayan ders 404.
   */
  async haftalar(oturumIdHam: string, b: IslemBaglami, cocukId?: string): Promise<HaftalarSonucu> {
    const id = kimlikCoz(oturumIdHam);
    return this.islem(b, async (tx) => {
      const { og } = await this.hedef(b, cocukId, { kendi: IZIN.kendiOlustur, veli: IZIN.veliOlustur }, false, tx);
      const simdi = await this.d.dersOturumu.simdi(tx);
      const iptalSaat = await this.ayarSayi("iptal.ucretsiz_sure_saat", tx);
      const rows = await this.d.randevu.dersBul({
        ogrenciId: og.id, bas: simdi.toISOString(), bit: new Date(simdi.getTime() + 366 * GUN_MS).toISOString(), seriden: id, iptalSaat,
      }, DERS_BUL_EN_COK_SATIR, tx);
      const bas = rows.findIndex((r) => r.oturumId === id);
      if (bas < 0) throw new UygulamaHatasi("BULUNAMADI", {});
      return {
        dersler: rows.slice(bas, bas + HAFTALIK_EN_COK).map(dersBulSatiri),
        haklar: await this.d.randevu.kullanilabilirHaklar({ ogrenciId: og.id, oturumId: id }, tx), sunucuSaati: simdi.toISOString(),
      };
    });
  }
}
