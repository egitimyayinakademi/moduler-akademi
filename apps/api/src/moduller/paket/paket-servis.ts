import { createHash } from "node:crypto";
import {
  DEKONT_ADET_SINIRI, DEKONT_KURALLARI, ODEME_ACIK_DURUMLARI, odemeIncelemeIstegiSemasi, type DekontOzeti, type DekontTuru, type OgrenciOdemeGorunumu,
  bankaBilgisiGuncelleIstegiSemasi, finansAyarAnahtariSemasi, finansAyarGuncelleIstegiSemasi, indirimTavaniKurus, odemeOnaylaIstegiSemasi, odemeReddetIstegiSemasi, PAKET_KURALLARI,
  paketPasiflestirIstegiSemasi, paketSuzgecSemasi, paketTanimiEkleIstegiSemasi, paketTanimiGuncelleIstegiSemasi, satisEkleIstegiSemasi, UygulamaHatasi,
  type BankaBilgisi, type BankaBilgisiGorunumu, type FinansAyarGorunumu, type OdemeDurumu, type OdemeGorunumu, type OdemeYontemi, type PaketTanimiGorunumu, type SatisDurumu, type SatisGorunumu,
} from "@akademi/shared";
import type { IslemBaglami } from "../../cekirdek/baglam";
import { type AktorIslemi, aktorIslemiKur, type AktorTx } from "../../cekirdek/db/aktor";
import type { Sql } from "../../cekirdek/db/baglanti";
import { kimlikCoz } from "../../cekirdek/kimlik-coz";
import type { Depolar } from "../../depolar";
import { dekontIcerigiDogrula } from "./dekont-dogrula";
import type { BankaBilgisiKaydi, DekontKaydi, FinansAyarKaydi, OdemeKaydi, PaketTanimiKaydi, SatisKaydi } from "./tipler";

const iso = (d: Date | null): string | null => (d ? d.toISOString() : null);

const tanimGorunumu = (k: PaketTanimiKaydi): PaketTanimiGorunumu => ({
  id: k.id, kod: k.kod, ad: k.ad, tur: k.tur, bransId: k.bransId, dersSayisi: k.dersSayisi, gecerlilikGun: k.gecerlilikGun,
  fiyatKurus: k.fiyatKurus, aktif: k.aktif, surum: k.surum,
});
const dekontOzeti = (k: DekontKaydi): DekontOzeti => ({ id: k.id, tur: k.tur as DekontTuru, bayt: k.bayt, olusmaAt: k.olusmaAt.toISOString() });
const odemeGorunumu = (o: OdemeKaydi): OdemeGorunumu => ({
  id: o.id, satisId: o.satisId, yontem: o.yontem as OdemeYontemi, tutarKurus: o.tutarKurus, durum: o.durum as OdemeDurumu, eslestirmeKodu: o.eslestirmeKodu,
  referans: o.referans, notMetni: o.notMetni, retNedeni: o.retNedeni, kararVerenId: o.kararVerenId, kararAt: iso(o.kararAt), ogrenciPaketiId: o.ogrenciPaketiId,
  araNot: o.araNot, dekont: o.dekont ? dekontOzeti(o.dekont) : null, olusmaAt: o.olusmaAt.toISOString(),
});
const satisGorunumu = (s: SatisKaydi): SatisGorunumu => ({
  id: s.id, ogrenciId: s.ogrenciId, paketTanimiId: s.paketTanimiId, dersSayisi: s.dersSayisi, gecerlilikGun: s.gecerlilikGun, dersTuru: s.dersTuru,
  bransId: s.bransId, listeKurus: s.listeKurus, indirimKurus: s.indirimKurus, netKurus: s.netKurus, durum: s.durum as SatisDurumu,
  olusturanId: s.olusturanId, olusmaAt: s.olusmaAt.toISOString(), yerTutmaSayisi: s.yerTutmaSayisi, odeme: s.odeme ? odemeGorunumu(s.odeme) : null,
});
const ayarGorunumu = (a: FinansAyarKaydi): FinansAyarGorunumu => ({
  anahtar: a.anahtar as FinansAyarGorunumu["anahtar"], deger: a.deger, surum: a.surum, guncellemeAt: a.guncellemeAt.toISOString(),
});

const bankaGorunumu = (k: BankaBilgisiKaydi): BankaBilgisiGorunumu => ({ banka: k.banka, surum: k.surum, guncellemeAt: k.guncellemeAt.toISOString() });

const TANIM_IZNI = "paket.duzenle";
const ODEME_IZNI = "finans.duzenle";
const AYAR_IZNI = "ayar.duzenle";
const AYAR_INDIRIM = "satis.indirim_tavan_yuzde";

/**
 * Faz 2 dilim 1 (G1-G5). Hak yazma ve ödeme kararı YALNIZ DEFINER işlevlerinde (0021); bu servis hak/paket satırı yazmaz. İzin kancası rotada
 * bakar, işlem açılırken servis aktörün iznini yeniden doğrular (L-3 deseni). Denetime tutar/IBAN/eşleştirme kodu yazılmaz (kapı 9): yalnız kimlik, yöntem, durum.
 * Ödeme onayında dört göz ve yetkiyi işlev içinde DB de doğrular; burada ilk bakış hızlı ret içindir.
 */
export class PaketServisi {
  private readonly islem: AktorIslemi;
  constructor(sql: Sql, private readonly d: Pick<Depolar, "paket" | "cocuk" | "kurs" | "personel" | "denetim" | "dekontDosya">) {
    this.islem = aktorIslemiKur(sql);
  }

  private yazim<T>(b: IslemBaglami, izin: string, fn: (tx: AktorTx) => Promise<T>): Promise<T> {
    return this.islem(b, async (tx) => {
      if (!(await this.d.personel.aktorIzniVar(b.aktorId, izin, tx))) throw new UygulamaHatasi("YETKISIZ", {});
      return fn(tx);
    });
  }

  private denetle(eylem: string, tur: string, id: string, b: IslemBaglami, tx: AktorTx, ek: { once?: unknown; sonra?: unknown; gerekce?: string | null } = {}) {
    return this.d.denetim.ekle({
      eylem, aktorId: b.aktorId, aktorRol: b.aktorRol, nesneTur: tur, nesneId: id, once: ek.once, sonra: ek.sonra, gerekce: ek.gerekce ?? null,
      ip: b.ip, cihaz: b.cihaz, istekId: b.istekId,
    }, tx);
  }

  private yenidenDogrula(b: IslemBaglami): void {
    if (b.yenidenDogrulamaGecerli !== true) throw new UygulamaHatasi("YENIDEN_DOGRULAMA_GEREKLI", {});
  }

  // ---- paket tanımı (G1) ----------------------------------------------------------------------------------------------------------------

  async tanimlar(sorgu: unknown, b: IslemBaglami): Promise<PaketTanimiGorunumu[]> {
    const s = paketSuzgecSemasi.parse(sorgu);
    return (await this.islem(b, (tx) => this.d.paket.tanimlar(s.aktif, tx))).map(tanimGorunumu);
  }

  async tanimEkle(govde: unknown, b: IslemBaglami): Promise<PaketTanimiGorunumu> {
    const g = paketTanimiEkleIstegiSemasi.parse(govde);
    return this.yazim(b, TANIM_IZNI, async (tx) => {
      // Branş kilidi pasifleştirmeyle sıralanır (kurs servisindeki desen).
      const br = await this.d.kurs.bransKilitle(g.bransId, tx);
      if (!br) throw new UygulamaHatasi("BULUNAMADI", {});
      if (!br.aktif) throw new UygulamaHatasi("DOGRULAMA_HATASI", { alanlar: ["bransId"], kural: PAKET_KURALLARI.bransPasif });
      const k = await this.d.paket.tanimEkle(g, tx);
      await this.denetle("paket.tanimi.olusturuldu", "paket_tanimi", k.id, b, tx, { sonra: { degisen: ["ad", "tur", "bransId", "dersSayisi", "gecerlilikGun", "fiyat"] } });
      return tanimGorunumu(k);
    });
  }

  async tanimGuncelle(idHam: string, govde: unknown, b: IslemBaglami): Promise<PaketTanimiGorunumu> {
    const id = kimlikCoz(idHam);
    const { surum, ...g } = paketTanimiGuncelleIstegiSemasi.parse(govde);
    return this.yazim(b, TANIM_IZNI, async (tx) => {
      const k = await this.d.paket.tanimKilitle(id, true, tx);
      if (!k) throw new UygulamaHatasi("BULUNAMADI", {});
      if (k.surum !== surum) throw new UygulamaHatasi("CAKISMA", { guncelSurum: k.surum });
      if (!k.aktif) throw new UygulamaHatasi("DOGRULAMA_HATASI", { kural: PAKET_KURALLARI.paketPasif });
      const degisen = (["ad", "dersSayisi", "gecerlilikGun", "fiyatKurus"] as const).filter((a) => k[a] !== g[a]);
      if (degisen.length === 0) return tanimGorunumu(k);
      const y = await this.d.paket.tanimGuncelle(id, g, tx);
      await this.denetle("paket.tanimi.guncellendi", "paket_tanimi", id, b, tx, { sonra: { degisen: degisen.map((a) => (a === "fiyatKurus" ? "fiyat" : a)) } });
      return tanimGorunumu(y);
    });
  }

  /** Satışı yapılmış paket silinmez, pasifleşir; açılmış satışlar ve verilmiş haklar sürer. */
  async tanimPasiflestir(idHam: string, govde: unknown, b: IslemBaglami): Promise<PaketTanimiGorunumu> {
    const id = kimlikCoz(idHam);
    const { gerekce } = paketPasiflestirIstegiSemasi.parse(govde);
    return this.yazim(b, TANIM_IZNI, async (tx) => {
      const k = await this.d.paket.tanimKilitle(id, true, tx);
      if (!k) throw new UygulamaHatasi("BULUNAMADI", {});
      if (!k.aktif) return tanimGorunumu(k);
      const y = await this.d.paket.tanimPasiflestir(id, gerekce, tx);
      await this.denetle("paket.tanimi.pasiflestirildi", "paket_tanimi", id, b, tx, { sonra: { durum: "pasif" }, gerekce });
      return tanimGorunumu(y);
    });
  }

  // ---- satış ve ödeme (G2, G3, G5) -------------------------------------------------------------------------------------------------------

  async satisEkle(govde: unknown, b: IslemBaglami): Promise<SatisGorunumu> {
    const g = satisEkleIstegiSemasi.parse(govde);
    // İndirim hassas işlem: yeniden doğrulama, işlem açılmadan (yazım/denetim yok).
    if (g.indirimKurus > 0) this.yenidenDogrula(b);
    return this.yazim(b, TANIM_IZNI, async (tx) => {
      const p = await this.d.paket.tanimKilitle(g.paketTanimiId, false, tx);
      if (!p) throw new UygulamaHatasi("BULUNAMADI", {});
      if (!p.aktif) throw new UygulamaHatasi("DOGRULAMA_HATASI", { alanlar: ["paketTanimiId"], kural: PAKET_KURALLARI.paketPasif });
      if (p.fiyatKurus <= 0) throw new UygulamaHatasi("DOGRULAMA_HATASI", { alanlar: ["paketTanimiId"], kural: PAKET_KURALLARI.paketPasif });
      const aktifBrans = await this.d.kurs.aktifBranslariKilitle([p.bransId], tx);
      if (!aktifBrans.includes(p.bransId)) throw new UygulamaHatasi("DOGRULAMA_HATASI", { alanlar: ["paketTanimiId"], kural: PAKET_KURALLARI.bransPasif });
      if (!(await this.d.paket.ogrenciSatisUygunMu(g.ogrenciId, tx))) {
        throw new UygulamaHatasi("DOGRULAMA_HATASI", { alanlar: ["ogrenciId"], kural: PAKET_KURALLARI.ogrenciUygunDegil });
      }
      if (g.indirimKurus > 0) {
        const tavan = (await this.d.paket.finansAyarlari(tx)).find((a) => a.anahtar === AYAR_INDIRIM)?.deger ?? 0;
        if (g.indirimKurus > indirimTavaniKurus(p.fiyatKurus, tavan)) {
          throw new UygulamaHatasi("DOGRULAMA_HATASI", { alanlar: ["indirimKurus"], kural: PAKET_KURALLARI.indirimTavaniAsildi });
        }
      }
      const s = await this.d.paket.satisEkle({
        ogrenciId: g.ogrenciId, paketTanimi: p, indirimKurus: g.indirimKurus, indirimGerekce: g.indirimGerekce ?? null, olusturanId: b.aktorId,
        yontem: g.yontem, referans: g.referans ?? null, notMetni: g.notMetni ?? null,
      }, tx);
      await this.denetle("satis.olusturuldu", "satis", s.id, b, tx, { sonra: { yontem: g.yontem, indirimVar: g.indirimKurus > 0 }, gerekce: g.indirimGerekce ?? null });
      return satisGorunumu(s);
    });
  }

  /** Finans ekranı: satış + ödeme. Bekleyenler `?odemeDurumu` ile süzülür. */
  async satislar(sorgu: unknown, b: IslemBaglami): Promise<SatisGorunumu[]> {
    const q = (sorgu ?? {}) as Record<string, unknown>;
    const allow = new Set(["durum", "ogrenciId", "odemeDurumu"]);
    for (const k of Object.keys(q)) if (!allow.has(k)) throw new UygulamaHatasi("DOGRULAMA_HATASI", { alanlar: [k] });
    const durum = typeof q.durum === "string" && q.durum !== "" ? q.durum : undefined;
    const odemeDurumu = typeof q.odemeDurumu === "string" && q.odemeDurumu !== "" ? q.odemeDurumu : undefined;
    const ogrenciId = typeof q.ogrenciId === "string" && q.ogrenciId !== "" ? kimlikCoz(q.ogrenciId) : undefined;
    if (durum !== undefined && !["odeme_bekliyor", "odendi", "iptal"].includes(durum)) throw new UygulamaHatasi("DOGRULAMA_HATASI", { alanlar: ["durum"] });
    return (await this.islem(b, (tx) => this.d.paket.satislar({ durum, odemeDurumu, ogrenciId }, tx))).map(satisGorunumu);
  }

  async odemeOnayla(idHam: string, govde: unknown, b: IslemBaglami): Promise<SatisGorunumu> {
    const id = kimlikCoz(idHam);
    odemeOnaylaIstegiSemasi.parse(govde ?? {});
    return this.yazim(b, ODEME_IZNI, async (tx) => {
      const once = await this.d.paket.satisBulOdemeden(id, tx);
      if (!once || !once.odeme) throw new UygulamaHatasi("BULUNAMADI", {});
      // Dört göz ve durum denetimi DB işlevinde de var (kaynak doğruluk); buradaki erken ret yalnız anlamlı hata içindir.
      const paketId = await this.d.paket.odemeOnayla(id, tx);
      await this.denetle("odeme.onaylandi", "odeme", id, b, tx, { once: { durum: once.odeme.durum }, sonra: { durum: "basarili", ogrenciPaketiId: paketId, yontem: once.odeme.yontem } });
      const sonra = await this.d.paket.satisBulOdemeden(id, tx);
      return satisGorunumu(sonra!);
    });
  }

  /** Ödeme reddi hassas işlemdir (PLAN 3): yeniden doğrulama + gerekçe + denetim. Hak yazılmaz, satış iptal olur. */
  async odemeReddet(idHam: string, govde: unknown, b: IslemBaglami): Promise<SatisGorunumu> {
    const id = kimlikCoz(idHam);
    const { gerekce } = odemeReddetIstegiSemasi.parse(govde);
    this.yenidenDogrula(b);
    return this.yazim(b, ODEME_IZNI, async (tx) => {
      const once = await this.d.paket.satisBulOdemeden(id, tx);
      if (!once || !once.odeme) throw new UygulamaHatasi("BULUNAMADI", {});
      await this.d.paket.odemeReddet(id, gerekce, tx);
      await this.denetle("odeme.reddedildi", "odeme", id, b, tx, { once: { durum: once.odeme.durum }, sonra: { durum: "reddedildi" }, gerekce });
      const sonra = await this.d.paket.satisBulOdemeden(id, tx);
      return satisGorunumu(sonra!);
    });
  }

  // ---- dekont ve finans incelemesi (G4; karar 04/36) -----------------------------------------------------------------------------------

  /**
   * Dekont yükleme. İçerik imzayla doğrulanır (tür istemciden alınmaz), SHA-256 ile aynı dosyanın tekrarı ödeme içinde sessizce tek kayda iner,
   * başka ödemede de varsa `tekrarUyarisi` döner (engel değil: aynı dekont iki öğrencinin ortak ödemesi olabilir; finans karar verir).
   * Dosya önce yazılır; işlem hata verirse (yeniden deneme dahil) silinir. Yalnız havale ve açık durumdaki ödeme dekont alır; ödeme "kontrol"e geçer.
   */
  async dekontYukle(idHam: string, govde: unknown, b: IslemBaglami, kaynak: "personel" | "ogrenci" | "veli", cocukIdHam?: string): Promise<{ odeme: OdemeGorunumu; tekrarUyarisi: boolean }> {
    const id = kimlikCoz(idHam);
    const cocukId = kaynak === "veli" ? kimlikCoz(cocukIdHam ?? "") : null;
    const { tur, icerik } = dekontIcerigiDogrula(govde);
    const ozet = createHash("sha256").update(icerik).digest("hex");
    const calis = async (tx: AktorTx) => {
      // Öğrencide satır RLS ile yalnız kendi ödemesidir: başkasınınki 404 (varlığı sızmaz).
      const once = await this.d.paket.satisBulOdemeden(id, tx);
      if (!once || !once.odeme) throw new UygulamaHatasi("BULUNAMADI", {});
      if (cocukId !== null) {
        // Veli: ödeme yoldaki çocuğun olmalı ve bağlantının ödeme yetkisi açık olmalı. DB politikası (`rls_veli_odeme`) yazmada aynı koşulu yeniden arar.
        if (once.ogrenciId !== cocukId || !(await this.d.cocuk.bagli(b.aktorId, cocukId, tx))) throw new UygulamaHatasi("BULUNAMADI", {});
        if (!(await this.d.cocuk.odemeYapabilir(cocukId, tx))) throw new UygulamaHatasi("YETKISIZ", {});
      }
      const o = once.odeme;
      if (o.yontem !== "havale") throw new UygulamaHatasi("DOGRULAMA_HATASI", { kural: DEKONT_KURALLARI.yontemUygunDegil });
      if (!ODEME_ACIK_DURUMLARI.includes(o.durum as never)) throw new UygulamaHatasi("DOGRULAMA_HATASI", { kural: PAKET_KURALLARI.odemeDurumuUygunDegil });
      const adet = await this.d.paket.dekontSayKilitle(id, tx);
      const tekrarUyarisi = await this.d.paket.dekontBaskaOdemedeVarMi(ozet, id, tx);
      if (!(await this.d.paket.dekontOzetle(id, ozet, tx))) {
        if (adet >= DEKONT_ADET_SINIRI) throw new UygulamaHatasi("DOGRULAMA_HATASI", { kural: DEKONT_KURALLARI.cokFazla });
        const ad = await this.d.dekontDosya.yaz(icerik, tur);
        try {
          await this.d.paket.dekontEkle({ odemeId: id, ogrenciId: once.ogrenciId, dosyaAdi: ad, tur, bayt: icerik.length, ozet, yukleyenId: b.aktorId }, tx);
          if (o.durum !== "kontrol") await this.d.paket.odemeDurumGuncelle(id, "kontrol", undefined, tx);
          await this.denetle("dekont.yuklendi", "odeme", id, b, tx, { once: { durum: o.durum }, sonra: { durum: "kontrol", tur, kaynak } });
        } catch (e) {
          await this.d.dekontDosya.sil(ad);
          throw e;
        }
      }
      const sonra = await this.d.paket.satisBulOdemeden(id, tx);
      return { odeme: odemeGorunumu(sonra!.odeme!), tekrarUyarisi };
    };
    return kaynak === "personel" ? this.yazim(b, "odeme.dekont.yukle", calis) : this.islem(b, calis);
  }

  /** İndirme: her görüntüleme denetime yazılır (dosya adı/değer yazılmaz). Öğrencide RLS yalnız kendi ödemesini gösterir. */
  async dekontIndir(idHam: string, b: IslemBaglami): Promise<{ icerik: Buffer; tur: DekontTuru }> {
    const id = kimlikCoz(idHam);
    return this.islem(b, async (tx) => {
      const s = await this.d.paket.satisBulOdemeden(id, tx);
      const k = s?.odeme?.dekont;
      if (!k) throw new UygulamaHatasi("BULUNAMADI", {});
      const icerik = await this.d.dekontDosya.oku(k.dosyaAdi);
      await this.denetle("dekont.goruntulendi", "odeme", id, b, tx, { sonra: { dekontId: k.id } });
      return { icerik, tur: k.tur as DekontTuru };
    });
  }

  /** Finans incelemesi: ödeme karara bağlanmadan ara sonuç (eksik bilgi, tutar uyuşmazlığı, yanlış hesap) + öğrenciye görünen not. */
  async odemeIncele(idHam: string, govde: unknown, b: IslemBaglami): Promise<SatisGorunumu> {
    const id = kimlikCoz(idHam);
    const g = odemeIncelemeIstegiSemasi.parse(govde);
    return this.yazim(b, ODEME_IZNI, async (tx) => {
      const once = await this.d.paket.satisBulOdemeden(id, tx);
      if (!once || !once.odeme) throw new UygulamaHatasi("BULUNAMADI", {});
      if (!ODEME_ACIK_DURUMLARI.includes(once.odeme.durum as never)) throw new UygulamaHatasi("DOGRULAMA_HATASI", { kural: PAKET_KURALLARI.odemeDurumuUygunDegil });
      await this.d.paket.odemeDurumGuncelle(id, g.durum, g.gerekce, tx);
      await this.denetle("odeme.incelendi", "odeme", id, b, tx, { once: { durum: once.odeme.durum }, sonra: { durum: g.durum }, gerekce: g.gerekce });
      return satisGorunumu((await this.d.paket.satisBulOdemeden(id, tx))!);
    });
  }

  /** Öğrencinin kendi ödemeleri (RLS: yalnız kendi satırları). Personel kimlikleri ve iç alanlar yok. */
  async ogrenciOdemeleri(b: IslemBaglami, kartAcik = false): Promise<OgrenciOdemeGorunumu[]> {
    const liste = await this.islem(b, (tx) => this.d.paket.satislar({}, tx));
    return liste.filter((s) => s.odeme).map((s) => {
      const o = s.odeme!;
      return {
        odemeId: o.id, satisId: s.id, dersSayisi: s.dersSayisi, netKurus: s.netKurus, yontem: o.yontem as OdemeYontemi, durum: o.durum as OdemeDurumu,
        eslestirmeKodu: o.eslestirmeKodu, araNot: o.araNot, retNedeni: o.retNedeni, dekont: o.dekont ? dekontOzeti(o.dekont) : null, olusmaAt: o.olusmaAt.toISOString(),
        // Son karar DB'de (paket.kart_odeme_baslat); burası yalnız düğmeyi gösterip göstermemek için.
        kartlaOdenebilir: kartAcik && o.durum === "bekleniyor" && (o.yontem === "havale" || o.yontem === "kart"),
      };
    });
  }

  // ---- finans ayarı (dört göz anahtarı, indirim tavanı) ----------------------------------------------------------------------------------

  async finansAyarlari(b: IslemBaglami): Promise<FinansAyarGorunumu[]> {
    return (await this.islem(b, (tx) => this.d.paket.finansAyarlari(tx))).map(ayarGorunumu);
  }

  /** Dört göz anahtarını kapatmak ve tavanı değiştirmek hassastır: yeniden doğrulama (rota) + gerekçe + eski/yeni değer denetimde. */
  async finansAyarGuncelle(anahtarHam: string, govde: unknown, b: IslemBaglami): Promise<FinansAyarGorunumu> {
    const a = finansAyarAnahtariSemasi.safeParse(anahtarHam);
    if (!a.success) throw new UygulamaHatasi("BULUNAMADI", {});
    const g = finansAyarGuncelleIstegiSemasi.parse(govde);
    if (a.data === "odeme.dort_goz" && g.deger > 1) throw new UygulamaHatasi("DOGRULAMA_HATASI", { alanlar: ["deger"] });
    return this.yazim(b, AYAR_IZNI, async (tx) => {
      const k = await this.d.paket.finansAyarKilitle(a.data, tx);
      if (!k) throw new UygulamaHatasi("BULUNAMADI", {});
      if (k.surum !== g.surum) throw new UygulamaHatasi("CAKISMA", { guncelSurum: k.surum });
      if (k.deger === g.deger) return ayarGorunumu(k);
      const y = await this.d.paket.finansAyarGuncelle(a.data, g.deger, b.aktorId, tx);
      await this.denetle("finans_ayar.guncellendi", "finans_ayar", a.data, b, tx, { once: { deger: k.deger }, sonra: { deger: y.deger }, gerekce: g.gerekce });
      return ayarGorunumu(y);
    });
  }

  // ---- havale için banka bilgisi (karar 04/35, 0031) ----------------------------------------------------------------------------------

  /** Finans ve satış ekranı ile Ayarlar. */
  async bankaBilgisi(b: IslemBaglami): Promise<BankaBilgisiGorunumu> {
    return bankaGorunumu(await this.islem(b, (tx) => this.d.paket.bankaBilgisi(tx)));
  }

  /** Öğrenciye yalnız hesap bilgisi (sürüm ve zaman yok); girilmemişse null. */
  async havaleBankasi(b: IslemBaglami): Promise<BankaBilgisi | null> {
    return (await this.islem(b, (tx) => this.d.paket.bankaBilgisi(tx))).banka;
  }

  /** Yanlış ya da kötü niyetli IBAN parayı başka hesaba götürür: `ayar.duzenle` + yeniden doğrulama (rota) + gerekçe + sürüm. Denetimde IBAN yok, yalnız son dört hane. */
  async bankaBilgisiGuncelle(govde: unknown, b: IslemBaglami): Promise<BankaBilgisiGorunumu> {
    const g = bankaBilgisiGuncelleIstegiSemasi.parse(govde);
    return this.yazim(b, AYAR_IZNI, async (tx) => {
      const k = await this.d.paket.bankaBilgisiKilitle(tx);
      if (k.surum !== g.surum) throw new UygulamaHatasi("CAKISMA", { guncelSurum: k.surum });
      const degisen = (["hesapSahibi", "bankaAdi", "iban"] as const).filter((a) => (k.banka?.[a] ?? null) !== (g.banka?.[a] ?? null));
      if (degisen.length === 0) return bankaGorunumu(k);
      const y = await this.d.paket.bankaBilgisiYaz(g.banka, b.aktorId, tx);
      const son4 = (x: BankaBilgisi | null) => x?.iban.slice(-4) ?? null;
      await this.denetle("banka_bilgisi.guncellendi", "banka_bilgisi", "1", b, tx, { once: { son4: son4(k.banka) }, sonra: { degisen, son4: son4(y.banka) }, gerekce: g.gerekce });
      return bankaGorunumu(y);
    });
  }
}
