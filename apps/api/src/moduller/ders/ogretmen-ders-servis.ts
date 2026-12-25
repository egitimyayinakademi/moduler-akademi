import {
  BAGLANTI_KURALLARI, gunEkle, haftaBasi, OTURUM_IPTAL_KAYNAGI_OGRETMEN, OTURUM_KURALLARI, ogretmenProgramSuzgecSemasi, RANDEVU_KURALLARI, UygulamaHatasi, yapamadimIstegiSemasi, YOKLAMA_KURALLARI,
  yoklamaDuzeltIstegiSemasi, yoklamaTamamlaIstegiSemasi, type OgretmenDersAyrintisi, type OgretmenDersGorunumu, type OgretmenProgrami, type YapamadimOnizlemesi, type YapamadimSonucu,
  type YoklamaDuzeltSonucu, type YoklamaTamamlaSonucu, type DersBaglantisi,
} from "@akademi/shared";
import type { IslemBaglami } from "../../cekirdek/baglam";
import { type AktorIslemi, aktorIslemiKur, type AktorTx } from "../../cekirdek/db/aktor";
import type { Sql } from "../../cekirdek/db/baglanti";
import { kimlikCoz } from "../../cekirdek/kimlik-coz";
import type { Depolar } from "../../depolar";
import { cozulenBaglanti } from "./ders-oturumu-servis";
import { ayarSayisi, randevulariTelafiyeAl, telafiGunSayisi } from "./telafi";
import type { OgretmenDersSatiri, OturumAyrintiKaydi } from "./tipler";

const IZIN = {
  goruntule: "oturum.kendi.goruntule",
  yoklamaGir: "yoklama.kendi.gir",
  yapamadi: "oturum.kendi.yapamadi",
  personelYoklama: "yoklama.duzenle",
} as const;
const SAAT_MS = 3_600_000;
const PROGRAM_SINIRI = 500;

const dogrulama = (kural: string, ek: Record<string, unknown> = {}) => new UygulamaHatasi("DOGRULAMA_HATASI", { kural, ...ek });
const an = (iso: string) => new Date(iso).getTime();
const yok = () => new UygulamaHatasi("BULUNAMADI", {});

/**
 * G-17..G-20 (karar 14). Öğretmen yalnız kendi dersini görür ve yazar: sahiplik burada (izin yetmez); yabancı, olmayan ve taslak ders aynı 404.
 * Yoklama kaydı L-13 gereği tamamlamayla tek istekte yazılır (cihazda taslak): `yoklama` sürüm 1, hak defteri YAZILMAZ, hak randevuda düşmüştür.
 * Yapamadım, telafiyi ders iptaliyle aynı yoldan üretir (`randevulariTelafiyeAl`): hak/finans etkisi karar 14'te.
 * Kilit sırası: oturum -> randevular (id) -> (yapamadım) yeni telafi paketleri; öğrenci profili alınmaz (L-8, iptalEt ile aynı). Tamamlama ile yapamadım aynı oturum
 * kilidinde sıraya girer: ikincisi güncel durumu görür (tamamlanmış ya da iptal) ve reddedilir, telafi çiftlenmez.
 */
export class OgretmenDersServisi {
  private readonly islem: AktorIslemi;
  constructor(sql: Sql, private readonly d: Pick<Depolar, "ogretmenDers" | "dersOturumu" | "randevu" | "hakDefteri" | "ayar" | "personel" | "denetim">) {
    this.islem = aktorIslemiKur(sql);
  }

  private async izin(b: IslemBaglami, izin: string, tx: AktorTx): Promise<void> {
    if (!(await this.d.personel.aktorIzniVar(b.aktorId, izin, tx))) throw new UygulamaHatasi("YETKISIZ", {});
  }

  private denetle(eylem: string, oturumId: string, b: IslemBaglami, tx: AktorTx, sonra: unknown, gerekce: string | null = null) {
    return this.d.denetim.ekle({
      eylem, aktorId: b.aktorId, aktorRol: b.aktorRol, nesneTur: "ders_oturumu", nesneId: oturumId, sonra, gerekce, ip: b.ip, cihaz: b.cihaz, istekId: b.istekId,
    }, tx);
  }

  /** Öğretmen profili oturumdan gelir (istekte yok). Profil yoksa ders yokmuş gibi 404. */
  private async ogretmenKimligi(b: IslemBaglami, tx: AktorTx, yaz = false): Promise<string> {
    // Yazma yollarında pasif profil reddedilir (Y2); okuma davranışı değişmez.
    const id = await this.d.ogretmenDers.ogretmenKimligi(b.aktorId, tx, yaz);
    if (!id) throw yok();
    return id;
  }

  /** N2: yönetim, kendi öğrenci kaydı ya da velisi olduğu öğrencinin bulunduğu dersin yoklamasını yazamaz (randevu istisnasıyla aynı mantık, 403 `KENDI_KAYDI`). */
  private async kendiKaydiYasak(oturumId: string, b: IslemBaglami, tx: AktorTx): Promise<void> {
    for (const ogrenciId of await this.d.ogretmenDers.oturumOgrenciIdleri(oturumId, tx)) {
      if (await this.d.randevu.ogrenciyleIliskili(b.aktorId, ogrenciId, tx)) throw new UygulamaHatasi("YETKISIZ", { kural: RANDEVU_KURALLARI.kendiKaydi });
    }
  }

  /** Kilitsiz sahiplik okuması: olmayan, başkasının ve taslak ders aynı 404. */
  private async kendiDers(id: string, ogretmenId: string, tx: AktorTx): Promise<OgretmenDersSatiri> {
    const s = await this.d.ogretmenDers.oku(id, tx);
    if (!s || s.ogretmenId !== ogretmenId || s.durum === "taslak") throw yok();
    return s;
  }

  /** Oturum satırını kilitler ve sahipliği kilit altında yeniden doğrular (öğretmen değişmiş olabilir). */
  private async kilitliDers(id: string, ogretmenId: string | null, tx: AktorTx): Promise<OturumAyrintiKaydi> {
    const o = await this.d.dersOturumu.kilitleVeOku(id, tx);
    if (!o || o.durum === "taslak" || (ogretmenId !== null && o.ogretmenId !== ogretmenId)) throw yok();
    return o;
  }

  private gorunum(s: OgretmenDersSatiri, simdi: number, girmeSaat: number): OgretmenDersGorunumu {
    const bitis = an(s.bitisAt) + girmeSaat * SAAT_MS;
    const yayinda = s.durum === "yayinda";
    return {
      id: s.id, kursAd: s.kursAd, baslangicAt: s.baslangicAt, bitisAt: s.bitisAt, sureDk: s.sureDk, tur: s.tur, durum: s.durum, kayitSayisi: s.kayitSayisi,
      yoklamaEksik: yayinda && simdi >= an(s.baslangicAt) ? s.yoklamaEksik : 0, yoklamaBitisAt: new Date(bitis).toISOString(),
      eylemler: { yoklamaGirilebilir: yayinda && simdi >= an(s.baslangicAt) && simdi <= bitis, yapamadim: yayinda && simdi < an(s.baslangicAt), derseGir: yayinda && simdi < an(s.bitisAt) }, iptalKaynak: s.iptalKaynak,
    };
  }

  /** Yazma sonrası yanıt: güncel satır + kayıtlar (aynı işlem, kilit altında). */
  private async sonuc(id: string, tx: AktorTx) {
    const simdi = (await this.d.dersOturumu.simdi(tx)).getTime();
    const saat = await ayarSayisi(this.d, "katilim.girme_sure_saat", tx);
    const s = (await this.d.ogretmenDers.oku(id, tx))!;
    return { ders: this.gorunum(s, simdi, saat), kayitlar: await this.d.ogretmenDers.kayitlar(id, tx) };
  }

  // ---- G-17: program ve ayrıntı ----

  /** Bugün ya da gün/hafta (İstanbul yerel günü). Taslak dersler öğretmene görünmez. */
  async program(sorgu: unknown, b: IslemBaglami): Promise<OgretmenProgrami> {
    const s = ogretmenProgramSuzgecSemasi.parse(sorgu);
    return this.islem(b, async (tx) => {
      await this.izin(b, IZIN.goruntule, tx);
      const ogretmenId = await this.ogretmenKimligi(b, tx);
      const dep = this.d.ogretmenDers;
      let bas: string;
      let bit: string;
      if (s.hafta !== undefined) {
        const pzt = haftaBasi(s.hafta);
        ({ bas, bit } = await this.d.dersOturumu.yerelAralik(pzt, gunEkle(pzt, 7), tx));
      } else {
        const gun = s.gun ?? (await dep.bugun(tx));
        ({ bas, bit } = await this.d.dersOturumu.yerelAralik(gun, gunEkle(gun, 1), tx));
      }
      const satirlar = await dep.program({ ogretmenId, bas, bit }, PROGRAM_SINIRI, tx);
      const simdi = await this.d.dersOturumu.simdi(tx);
      const saat = await ayarSayisi(this.d, "katilim.girme_sure_saat", tx);
      return { dersler: satirlar.map((x) => this.gorunum(x, simdi.getTime(), saat)), baslangicAt: bas, bitisAt: bit, sunucuSaati: simdi.toISOString() };
    });
  }

  async ayrinti(idHam: string, b: IslemBaglami): Promise<OgretmenDersAyrintisi> {
    const id = kimlikCoz(idHam);
    return this.islem(b, async (tx) => {
      await this.izin(b, IZIN.goruntule, tx);
      const s = await this.kendiDers(id, await this.ogretmenKimligi(b, tx), tx);
      const simdi = await this.d.dersOturumu.simdi(tx);
      const saat = await ayarSayisi(this.d, "katilim.girme_sure_saat", tx);
      return { ders: this.gorunum(s, simdi.getTime(), saat), kayitlar: await this.d.ogretmenDers.kayitlar(id, tx), sunucuSaati: simdi.toISOString() };
    });
  }

  /** Öğretmenin kendi dersinin bağlantısı: yayında ve bitmemiş derste, saat sınırı yok (odayı önceden hazırlar). Görüntüleme denetime yazılır, değer yazılmaz. */
  async baglanti(idHam: string, b: IslemBaglami): Promise<DersBaglantisi> {
    const id = kimlikCoz(idHam);
    return this.islem(b, async (tx) => {
      await this.izin(b, IZIN.goruntule, tx);
      const s = await this.kendiDers(id, await this.ogretmenKimligi(b, tx, true), tx);
      if (s.durum !== "yayinda" || (await this.d.dersOturumu.simdi(tx)).getTime() >= an(s.bitisAt)) throw dogrulama(BAGLANTI_KURALLARI.kapali);
      const o = await this.d.dersOturumu.ayrinti(id, tx);
      const baglanti = o && cozulenBaglanti(o);
      if (!baglanti) throw dogrulama(BAGLANTI_KURALLARI.eklenmemis);
      await this.denetle("ders_oturumu.baglanti_goruntulendi", id, b, tx, { degisen: ["baglanti"], kaynak: "ogretmen" });
      return { baglanti };
    });
  }

  // ---- G-18 + G-19: yoklama ve tamamlama (tek istek, L-13) ----

  /** Öğretmen: kendi dersi, `yoklama.kendi.gir`. */
  async tamamla(idHam: string, govde: unknown, b: IslemBaglami): Promise<YoklamaTamamlaSonucu> {
    const id = kimlikCoz(idHam);
    const g = yoklamaTamamlaIstegiSemasi.parse(govde);
    return this.islem(b, async (tx) => {
      await this.izin(b, IZIN.yoklamaGir, tx);
      const ogretmenId = await this.ogretmenKimligi(b, tx, true);
      await this.kendiDers(id, ogretmenId, tx);
      return this.tamamlaCekirdek(id, ogretmenId, g.yoklama, "ogretmen", b, tx);
    });
  }

  /** Yönetim: `yoklama.duzenle`, her ders (taslak hariç), yoklama penceresi içinde. Süresi geçmiş yoklama ve düzeltme: `yoklamaDuzelt` (G-21). */
  async personelTamamla(idHam: string, govde: unknown, b: IslemBaglami): Promise<YoklamaTamamlaSonucu> {
    const id = kimlikCoz(idHam);
    const g = yoklamaTamamlaIstegiSemasi.parse(govde);
    return this.islem(b, async (tx) => {
      await this.izin(b, IZIN.personelYoklama, tx);
      if (!(await this.d.ogretmenDers.oku(id, tx))) throw yok();
      await this.kendiKaydiYasak(id, b, tx);
      return this.tamamlaCekirdek(id, null, g.yoklama, "personel", b, tx);
    });
  }

  /**
   * Oturum kilitlenir, sonra aktif randevular `id` sırasıyla. Tamamlanmış ders: değişiklik yok, kayıtlı durum döner (tekrar çağrı güvenli).
   * Ders başlamadan ya da bitişten `katilim.girme_sure_saat` sonra reddedilir. Her aktif randevu için tam bir satır gerekir; eksik adlar `KATILIM_EKSIK.eksik`
   * ve hiçbir şey yazılmaz. Yazılanlar: yoklama (sürüm 1), randevu `tamamlandi` (katildi, gec_katildi) ya da `katilmadi`, oturum `tamamlandi`. Hak satırı YOK.
   */
  private async tamamlaCekirdek(
    id: string, ogretmenId: string | null, girisler: readonly { randevuId: string; durum: "katildi" | "gec_katildi" | "katilmadi" }[],
    kaynak: "ogretmen" | "personel", b: IslemBaglami, tx: AktorTx,
  ): Promise<YoklamaTamamlaSonucu> {
    const dep = this.d.ogretmenDers;
    const o = await this.kilitliDers(id, ogretmenId, tx);
    if (o.durum === "tamamlandi") return this.sonuc(id, tx);
    if (o.durum !== "yayinda") throw dogrulama(OTURUM_KURALLARI.durumUygunDegil, { durum: o.durum });
    const simdi = (await this.d.dersOturumu.simdi(tx)).getTime();
    if (simdi < an(o.baslangicAt)) throw dogrulama(YOKLAMA_KURALLARI.dersBaslamadi);
    const saat = await ayarSayisi(this.d, "katilim.girme_sure_saat", tx);
    if (simdi > an(o.bitisAt) + saat * SAAT_MS) throw dogrulama(YOKLAMA_KURALLARI.sureGecti, { saat });

    const aktifler = await dep.aktifRandevulariKilitle(id, tx);
    const aktifId = new Set(aktifler.map((r) => r.id));
    // Yabancı, iptal ve olmayan randevu aynı yanıtı verir (varlık sızmaz).
    if (girisler.some((y) => !aktifId.has(y.randevuId))) throw dogrulama(YOKLAMA_KURALLARI.randevuListedeYok);
    const girilen = new Set(girisler.map((y) => y.randevuId));
    const eksik = aktifler.filter((r) => !girilen.has(r.id)).map((r) => r.ogrenciAd).sort((a, c) => a.localeCompare(c, "tr"));
    if (eksik.length > 0) throw new UygulamaHatasi("KATILIM_EKSIK", { eksik });

    const sayim = { katildi: 0, gec_katildi: 0, katilmadi: 0 };
    for (const y of [...girisler].sort((a, c) => (a.randevuId < c.randevuId ? -1 : 1))) {
      await dep.yoklamaEkle({ randevuId: y.randevuId, durum: y.durum, girenId: b.aktorId }, tx);
      await this.d.randevu.durumDegistir(y.randevuId, y.durum === "katilmadi" ? "katilmadi" : "tamamlandi", tx);
      sayim[y.durum] += 1;
    }
    await dep.tamamla(id, tx);
    await this.denetle("ders_oturumu.tamamlandi", id, b, tx, { durum: "tamamlandi", kaynak, randevuSayisi: aktifler.length, ...sayim });
    return this.sonuc(id, tx);
  }

  // ---- G-21: yönetim yoklama düzeltme ----

  /**
   * `yoklama.duzenle` (Süper, Yönetici, Planlama); öğretmen buraya giremez. Gerekçe zorunlu, denetim, her yazı yeni yoklama sürümü (`duzeltme = true`, 02/8).
   * İki durum, ikisi de oturum kilidi altında (oturum -> randevular `id`):
   * - Ders `yayinda` (öğretmen süresi içinde girmedi ya da pencere kapandı): ders başlamış olmalı; her aktif randevu için tam bir satır gerekir (`KATILIM_EKSIK`),
   *   yazılır, randevu `tamamlandi`/`katilmadi` olur ve ders AYNI işlemde `tamamlandi` olur. Girilene kadar ders "Tamamlandı" sayılmaz [KARAR], iş listesinde kalır.
   * - Ders `tamamlandi`: yalnız kayıtlı durumdan FARKLI satırlar yeni sürüm yazar; randevu `tamamlandi` <-> `katilmadi` (0015 geçişi). Hiçbiri farklı değilse değişiklik yok (200).
   * Hak defterine HİÇBİR satır yazılmaz: hak randevuda düşmüştür, Katıldı <-> Katılmadı hak değiştirmez (hak iadesi G-15 istisnasıdır).
   */
  async yoklamaDuzelt(idHam: string, govde: unknown, b: IslemBaglami): Promise<YoklamaDuzeltSonucu> {
    const id = kimlikCoz(idHam);
    const g = yoklamaDuzeltIstegiSemasi.parse(govde);
    return this.islem(b, async (tx) => {
      await this.izin(b, IZIN.personelYoklama, tx);
      const dep = this.d.ogretmenDers;
      await this.kendiKaydiYasak(id, b, tx);
      const o = await this.kilitliDers(id, null, tx);
      if (o.durum !== "yayinda" && o.durum !== "tamamlandi") throw dogrulama(OTURUM_KURALLARI.durumUygunDegil, { durum: o.durum });
      if ((await this.d.dersOturumu.simdi(tx)).getTime() < an(o.baslangicAt)) throw dogrulama(YOKLAMA_KURALLARI.dersBaslamadi);

      const kayitlar = await dep.yoklamaRandevulariniKilitle(id, tx);
      const mevcut = new Map(kayitlar.map((r) => [r.id, r]));
      // Yabancı, iptal ve olmayan randevu aynı yanıtı verir (varlık sızmaz).
      if (g.yoklama.some((y) => !mevcut.has(y.randevuId))) throw dogrulama(YOKLAMA_KURALLARI.randevuListedeYok);
      const hedef = (d: "katildi" | "gec_katildi" | "katilmadi") => (d === "katilmadi" ? "katilmadi" : "tamamlandi");

      const degisimler: { randevuId: string; once: string | null; sonra: string }[] = [];
      if (o.durum === "yayinda") {
        const girilen = new Set(g.yoklama.map((y) => y.randevuId));
        const eksik = kayitlar.filter((r) => !girilen.has(r.id)).map((r) => r.ogrenciAd).sort((a, c) => a.localeCompare(c, "tr"));
        if (eksik.length > 0) throw new UygulamaHatasi("KATILIM_EKSIK", { eksik });
        for (const y of [...g.yoklama].sort((a, c) => (a.randevuId < c.randevuId ? -1 : 1))) {
          await dep.yoklamaDuzeltmeEkle({ randevuId: y.randevuId, durum: y.durum, girenId: b.aktorId, gerekce: g.gerekce }, tx);
          await this.d.randevu.durumDegistir(y.randevuId, hedef(y.durum), tx);
          degisimler.push({ randevuId: y.randevuId, once: null, sonra: y.durum });
        }
        await dep.tamamla(id, tx);
      } else {
        for (const y of [...g.yoklama].sort((a, c) => (a.randevuId < c.randevuId ? -1 : 1))) {
          const r = mevcut.get(y.randevuId)!;
          if (r.yoklama === y.durum) continue;
          await dep.yoklamaDuzeltmeEkle({ randevuId: y.randevuId, durum: y.durum, girenId: b.aktorId, gerekce: g.gerekce }, tx);
          if (r.durum !== hedef(y.durum)) await this.d.randevu.durumDegistir(y.randevuId, hedef(y.durum), tx);
          degisimler.push({ randevuId: y.randevuId, once: r.yoklama, sonra: y.durum });
        }
      }
      if (degisimler.length > 0) {
        await this.denetle("ders_oturumu.yoklama_duzeltildi", id, b, tx, { durum: "tamamlandi", gecGiris: o.durum === "yayinda", degisenSayisi: degisimler.length, degisimler }, g.gerekce);
      }
      return { ...(await this.sonuc(id, tx)), degisenSayisi: degisimler.length };
    });
  }

  // ---- G-20: dersi yapamadım ----

  /** Yan etkisiz: telafiye alınacak (yer tutan) öğrenci sayısı. Aynı sahiplik ve durum kuralları; reddedilecek isteği önizleme de reddeder. */
  async yapamadimOnizle(idHam: string, b: IslemBaglami): Promise<YapamadimOnizlemesi> {
    const id = kimlikCoz(idHam);
    return this.islem(b, async (tx) => {
      await this.izin(b, IZIN.yapamadi, tx);
      const s = await this.kendiDers(id, await this.ogretmenKimligi(b, tx, true), tx);
      await this.yapamadimKurallari(s, tx);
      return { etkilenenOgrenciSayisi: s.kayitSayisi };
    });
  }

  /** Y1 (P9 QA, lider kararı): öğretmen yalnız ders başlamadan önce "yapamadım" der; başladıysa yönetim iptal yolu kullanılır. */
  private async yapamadimKurallari(s: { durum: string; baslangicAt: string; bitisAt: string }, tx: AktorTx): Promise<void> {
    if (s.durum !== "yayinda") throw dogrulama(OTURUM_KURALLARI.durumUygunDegil, { durum: s.durum });
    const simdi = (await this.d.dersOturumu.simdi(tx)).getTime();
    const saat = await ayarSayisi(this.d, "katilim.girme_sure_saat", tx);
    if (simdi > an(s.bitisAt) + saat * SAAT_MS) throw dogrulama(YOKLAMA_KURALLARI.sureGecti, { saat });
    if (simdi >= an(s.baslangicAt)) throw dogrulama(YOKLAMA_KURALLARI.dersBasladiYonetimGerekli);
  }

  /**
   * Ders `iptal` (kaynak `ogretmen`, gerekçe), her yer tutan randevu için iptal olayı `ogretmen_yapamadi` + telafi (`randevulariTelafiyeAl`, karar 13 yolu).
   * Tamamlanmış ders reddedilir (L-28). Zaten kendi iptal ettiyse değişiklik yok (ikinci telafi yazılmaz). Yönetim iptali yapılmış dersi öğretmen "yapamadım" yapamaz.
   * İş listesi işareti (K-8, G-22): `iptal_kaynak = 'ogretmen'` ders ve telafi_bekliyor randevuları; ayrı kolon yok.
   */
  async yapamadim(idHam: string, govde: unknown, b: IslemBaglami): Promise<YapamadimSonucu> {
    const id = kimlikCoz(idHam);
    const { gerekce } = yapamadimIstegiSemasi.parse(govde);
    return this.islem(b, async (tx) => {
      await this.izin(b, IZIN.yapamadi, tx);
      const ogretmenId = await this.ogretmenKimligi(b, tx, true);
      await this.kendiDers(id, ogretmenId, tx);
      const o = await this.kilitliDers(id, ogretmenId, tx);
      if (o.durum === "iptal" && o.iptalKaynak === OTURUM_IPTAL_KAYNAGI_OGRETMEN) return { ders: (await this.sonuc(id, tx)).ders, telafiSayisi: 0 };
      await this.yapamadimKurallari(o, tx);

      const randevular = await this.d.randevu.oturumRandevulariniKilitle(id, tx);
      const gun = await telafiGunSayisi(this.d, tx);
      await this.d.dersOturumu.iptalEt(id, OTURUM_IPTAL_KAYNAGI_OGRETMEN, gerekce, tx);
      const telafiSayisi = await randevulariTelafiyeAl(this.d, {
        oturumId: id, tur: o.tur, bransId: o.bransId, randevular, olayKaynagi: "ogretmen_yapamadi", gerekce, gunSayisi: gun, aktorId: b.aktorId,
      }, tx);
      await this.denetle("ders_oturumu.yapamadi", id, b, tx, { durum: "iptal", kaynak: OTURUM_IPTAL_KAYNAGI_OGRETMEN, telafiSayisi }, gerekce);
      return { ders: (await this.sonuc(id, tx)).ders, telafiSayisi };
    });
  }
}
