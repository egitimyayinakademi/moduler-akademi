import {
  adMaskele, adSoyadAyir, bagKapatIstegiSemasi, birincilIstegiSemasi, dogumTarihiDuzeltIstegiSemasi, iletisimIstegiSemasi, OGRENCI_DUZELTME_KURALLARI, ogrenciHesapIstegiSemasi, veliDavetIstegiSemasi, veliTelefonIstegiSemasi, VELI_ARAMA_SINIRI, VELI_NUMARA_SINIRI, kayitKurali, OGRENCI_KURALLARI, ogrenciKayitIstegiSemasi, ogrenciListeSorgusuSemasi, telefonNormalize, UygulamaHatasi, veliAraIstegiSemasi,
  veliBaglaIstegiSemasi, veliGirdisiVarMi, veliKaydiniFiltrele, veliListeSorgusuSemasi, yasSinifi,
  type Kimlik, type OgrenciAyrintisi, type OgrenciIsKalemi, type OgrenciIsKalemiTuru, type OgrenciListeSatiri, type OgrenciSatiri, type VeliAramaSonucu, type VeliGirdisi, type VeliGorunumu, type VeliIletisimi, type YasSinifi,
} from "@akademi/shared";
import type { IslemBaglami } from "../../cekirdek/baglam";
import { type AktorIslemi, aktorIslemiKur, type AktorTx } from "../../cekirdek/db/aktor";
import type { Sql } from "../../cekirdek/db/baglanti";
import { kimlikCoz } from "../../cekirdek/kimlik-coz";
import type { Depolar } from "../../depolar";
import { DAVET_SURESI_SN, epostaNormalizeEt, rastgeleBelirtec, sha256 } from "../kimlik";
import type { OgrenciDeposu } from "./tipler";

const satirGorunumu = (r: { id: string; ad: string; soyad: string; dogumTarihi: string; hesapDurumu: string; yaklasanDers: string | null }): OgrenciSatiri => ({
  id: r.id, adSoyad: `${r.ad} ${r.soyad}`.trim(), yasSinifi: yasSinifi(r.dogumTarihi) as YasSinifi, hesapDurumu: r.hesapDurumu, yaklasanDers: r.yaklasanDers,
});

/**
 * G-24..G-26. Yazma ve okuma tek `aktorIslemi` içinde; izin anahtarları işlem içinde yeniden doğrulanır (kancadan sonra rol alınmış olabilir).
 * Kişi verisi: liste telefon, e-posta, doğum tarihi taşımaz; ayrıntıda iletişim yalnız `ogrenci.duzenle`, doğum tarihi yalnız `ogrenci.tam`.
 * Veli numarası öğrenci yüzeylerinde hiçbir koşulda yok (karar 19). Denetimde kişi verisi yok, yalnız alan adı ve sayı.
 */
export class OgrenciServisi {
  private readonly islem: AktorIslemi;
  constructor(sql: Sql, private readonly d: Pick<Depolar, "ogrenci" | "personel" | "denetim" | "oturum">) {
    this.islem = aktorIslemiKur(sql);
  }

  private async izin(b: IslemBaglami, tx: AktorTx, ...anahtarlar: string[]): Promise<void> {
    for (const a of anahtarlar) {
      if (!(await this.d.personel.aktorIzniVar(b.aktorId, a, tx))) throw new UygulamaHatasi("YETKISIZ", {});
    }
  }

  private denetle(eylem: string, nesneTur: string, nesneId: string, b: IslemBaglami, tx: AktorTx, ek: { sonra?: unknown; gerekce?: string } = {}) {
    return this.d.denetim.ekle({
      eylem, aktorId: b.aktorId, aktorRol: b.aktorRol, nesneTur, nesneId, sonra: ek.sonra, gerekce: ek.gerekce ?? null,
      ip: b.ip, cihaz: b.cihaz, istekId: b.istekId,
    }, tx);
  }

  async listele(sorgu: unknown, b: IslemBaglami): Promise<OgrenciListeSatiri[]> {
    const s = ogrenciListeSorgusuSemasi.parse(sorgu);
    return this.islem(b, async (tx) => {
      const odemeAcik = await this.d.personel.aktorIzniVar(b.aktorId, "finans.goruntule", tx);
      if (s.suzgec === "odeme" && !odemeAcik) throw new UygulamaHatasi("YETKISIZ", {});
      return (await this.d.ogrenci.listele(s, odemeAcik, tx)).map((r) => ({ ...satirGorunumu(r), kalanHak: r.kalanHak, hakBitisAt: r.hakBitisAt, bitenHak: r.bitenHak, bekleyenOdeme: r.bekleyenOdeme }));
    });
  }

  /** İletişim görüntülemesi denetime yazılır, değer yazılmaz (karar 30). Denetim yazılamazsa veri dönmez. */
  async ayrinti(idHam: string, b: IslemBaglami): Promise<OgrenciAyrintisi> {
    const id = kimlikCoz(idHam);
    return this.islem(b, async (tx) => {
      const k = await this.d.ogrenci.ayrinti(id, tx);
      if (!k) throw new UygulamaHatasi("BULUNAMADI", {});
      const iletisimAcik = await this.d.personel.aktorIzniVar(b.aktorId, "ogrenci.duzenle", tx);
      const dogumAcik = await this.d.personel.aktorIzniVar(b.aktorId, "ogrenci.tam", tx);
      const [veliler, randevular, haklar] = [await this.d.ogrenci.veliler(id, tx), await this.d.ogrenci.randevular(id, tx), await this.d.ogrenci.haklar(id, tx)];
      if (iletisimAcik) await this.denetle("ogrenci.ayrinti_goruntulendi", "ogrenci", id, b, tx, { sonra: { degisen: ["telefon", "eposta"] } });
      return {
        ...satirGorunumu(k),
        dogumTarihi: dogumAcik ? k.dogumTarihi : null,
        eposta: iletisimAcik ? k.eposta : null,
        telefon: iletisimAcik ? k.telefon : null,
        kvkkOnayTarihi: k.kvkkOnayTarihi,
        davetBekliyor: k.davetBekliyor,
        veliler: this.veliSatirlari(veliler),
        randevular: randevular.map((r) => ({ id: r.id, baslangic: r.baslangic, durum: r.durum, dersAd: r.dersAd })),
        kullanilabilirHak: haklar.reduce((t, h) => t + h.adet, 0),
        haklar,
      };
    });
  }

  /** Telefonla tam eşleşme. Bulunan veli yalnız maskeli adla döner; veli olmayan hesap ve bulunamayan aynı yanıtı verir (hesap türü sızmaz). */
  async veliAra(govde: unknown, b: IslemBaglami): Promise<VeliAramaSonucu> {
    const g = veliAraIstegiSemasi.parse(govde);
    // Hız sınırı işlemin DIŞINDA sayılır: istek başarısız olsa da sayaç geri dönmez. Aktör başına; sınır numaralandırmayı yavaşlatır.
    const { sayac, kalanSn } = await this.d.oturum.sinirArtir("veli_ara", sha256(b.aktorId), VELI_ARAMA_SINIRI.pencereSn);
    if (sayac > VELI_ARAMA_SINIRI.limit) throw new UygulamaHatasi("COK_FAZLA_DENEME", { retryAfter: Math.max(1, kalanSn) });
    return this.islem(b, async (tx) => {
      await this.izin(b, tx, "veli.baglanti");
      const v = await this.d.ogrenci.veliBulTelefon(g.telefon, tx);
      // Her arama denetime girer (kim, ne zaman, bulundu mu); numara yazılmaz.
      await this.d.denetim.ekle({
        eylem: "veli.arandi", aktorId: b.aktorId, aktorRol: b.aktorRol, nesneTur: "veli", nesneId: v?.veliId ?? null, sonra: { bulundu: !!v },
        ip: b.ip, cihaz: b.cihaz, istekId: b.istekId,
      }, tx);
      return v ? { bulundu: true, veliId: v.veliId, maskeliAd: adMaskele(`${v.ad} ${v.soyad}`) } : { bulundu: false };
    });
  }

  /** Veli satırlarını bağlar. `ilkBag` true ise ilk veli birincil olur. Doğrulamalar yazmadan önce yapılır. */
  private async veliBagla(ogrenciId: string, veliler: readonly VeliGirdisi[], mevcutSayi: number, b: IslemBaglami, tx: AktorTx): Promise<void> {
    const gorulen = new Set<string>();
    for (const [i, v] of veliler.entries()) {
      const sira = mevcutSayi + i;
      if (sira >= 2) throw new UygulamaHatasi("CAKISMA", { kural: OGRENCI_KURALLARI.enFazlaIkiVeli });
      if (sira >= 1 && !v.gerekce) throw new UygulamaHatasi("DOGRULAMA_HATASI", { alanlar: ["gerekce"], kural: OGRENCI_KURALLARI.ikinciVeliGerekce });
      let veliId: string;
      if (veliGirdisiVarMi(v)) {
        if (gorulen.has(v.veliId)) throw new UygulamaHatasi("DOGRULAMA_HATASI", { alanlar: ["veliler"], kural: OGRENCI_KURALLARI.veliTekrar });
        const bulunan = await this.d.ogrenci.veliKilitle(v.veliId, tx);
        if (!bulunan) throw new UygulamaHatasi("BULUNAMADI", {});
        if (await this.d.ogrenci.bagVarMi(bulunan.veliId, ogrenciId, tx)) throw new UygulamaHatasi("DOGRULAMA_HATASI", { alanlar: ["veliler"], kural: OGRENCI_KURALLARI.veliTekrar });
        veliId = bulunan.veliId;
      } else {
        const tel = telefonNormalize(v.telefon)!;
        if (gorulen.has(tel)) throw new UygulamaHatasi("DOGRULAMA_HATASI", { alanlar: ["veliler"], kural: OGRENCI_KURALLARI.veliTekrar });
        gorulen.add(tel);
        const ad = adSoyadAyir(v.adSoyad);
        veliId = await this.d.ogrenci.veliHesapAc({ ...ad, eposta: v.eposta === undefined ? null : epostaNormalizeEt(v.eposta), telefon: v.telefon, verenId: b.aktorId }, tx);
      }
      gorulen.add(veliId);
      await this.d.ogrenci.bagEkle({ veliId, ogrenciId, iliski: v.iliski, birincil: sira === 0, gerekce: v.gerekce ?? null, ekleyenId: b.aktorId }, tx);
      await this.denetle("veli.baglandi", "ogrenci", ogrenciId, b, tx, { sonra: { veliId, iliski: v.iliski, birincil: sira === 0 }, ...(v.gerekce ? { gerekce: v.gerekce } : {}) });
    }
  }

  /** G-25. Yaş sunucuda hesaplanır; 18 altı veli olmadan kayıt tamamlanmaz. Kayıt ödeme ya da randevu değildir. */
  async kaydet(govde: unknown, b: IslemBaglami): Promise<{ ogrenci: OgrenciSatiri; davetBelirteci: string | null }> {
    const g = ogrenciKayitIstegiSemasi.parse(govde);
    const kural = kayitKurali(g.dogumTarihi);
    const yanlis = (alan: string, k: string) => new UygulamaHatasi("DOGRULAMA_HATASI", { alanlar: [alan], kural: k });
    if (!kural.hesap && (g.eposta !== undefined || g.telefon !== undefined)) throw yanlis(g.eposta !== undefined ? "eposta" : "telefon", OGRENCI_KURALLARI.girissizHesap);
    if (kural.epostaZorunlu && g.eposta === undefined) throw yanlis("eposta", OGRENCI_KURALLARI.epostaGerekli);
    if (kural.telefonZorunlu && g.telefon === undefined) throw yanlis("telefon", OGRENCI_KURALLARI.telefonGerekli);
    if (kural.veliYasak && g.veliler.length > 0) throw yanlis("veliler", OGRENCI_KURALLARI.veliBaglanamaz);
    if (kural.veliZorunlu && g.veliler.length === 0) throw yanlis("veliler", OGRENCI_KURALLARI.veliGerekli);

    const ad = adSoyadAyir(g.adSoyad);
    const davetBelirteci = kural.hesap ? rastgeleBelirtec() : null;
    const ogrenci = await this.islem(b, async (tx) => {
      await this.izin(b, tx, "ogrenci.duzenle", ...(g.veliler.length > 0 ? ["veli.baglanti"] : []));
      if (!g.yinelenenOnay && (await this.d.ogrenci.yinelenenVarMi(ad.ad, ad.soyad, g.dogumTarihi, tx))) {
        throw new UygulamaHatasi("CAKISMA", { kural: OGRENCI_KURALLARI.yinelenenKayit });
      }
      let kullaniciId: string | null = null;
      if (kural.hesap) {
        kullaniciId = await this.d.ogrenci.hesapAc({ ...ad, eposta: epostaNormalizeEt(g.eposta!), telefon: g.telefon ?? null, verenId: b.aktorId }, tx);
      }
      const id = await this.d.ogrenci.profilEkle({
        kullaniciId, ...ad, dogumTarihi: g.dogumTarihi, hesapDurumu: kural.hesap ? "aktif" : "girissiz", kvkkOnayTarihi: g.kvkkTarihi,
      }, tx);
      await this.veliBagla(id, g.veliler, 0, b, tx);
      if (kullaniciId && davetBelirteci) {
        await this.d.personel.davetYaz({ kullaniciId, olusturanId: b.aktorId, belirtecOzet: sha256(davetBelirteci), sureSn: DAVET_SURESI_SN }, tx);
      }
      await this.denetle("ogrenci.olusturuldu", "ogrenci", id, b, tx, {
        sonra: { yasSinifi: kural.sinif, hesap: kural.hesap, veliSayisi: g.veliler.length, kvkkOnay: true },
      });
      const k = (await this.d.ogrenci.ayrinti(id, tx))!;
      return satirGorunumu(k);
    });
    return { ogrenci, davetBelirteci };
  }

  /** G-26: var olan öğrenciye veli ekler (ikinci veli gerekçe ister, en fazla 2). Öğrenci satırı kilitlenir: paralel eklemeler sıraya girer. */
  async veliEkle(idHam: string, govde: unknown, b: IslemBaglami): Promise<{ veliler: OgrenciAyrintisi["veliler"] }> {
    const id = kimlikCoz(idHam);
    const g = veliBaglaIstegiSemasi.parse(govde);
    return this.islem(b, async (tx) => {
      await this.izin(b, tx, "veli.baglanti");
      const o = await this.d.ogrenci.kilitle(id, tx);
      if (!o) throw new UygulamaHatasi("BULUNAMADI", {});
      if (yasSinifi(o.dogumTarihi) === "yas_18_ustu") throw new UygulamaHatasi("DOGRULAMA_HATASI", { alanlar: ["veli"], kural: OGRENCI_KURALLARI.veliBaglanamaz });
      const sayi = await this.d.ogrenci.aktifBagSayisi(id, tx);
      await this.veliBagla(id, [g.veli], sayi, b, tx);
      const veliler = await this.d.ogrenci.veliler(id, tx);
      return { veliler: this.veliSatirlari(veliler) };
    });
  }

  /** Veliler menüsü (20.2). Alan filtresi tek yerde: `veliKaydiniFiltrele` (karar 04/16, 04/28). İzinsiz rolde kayıt dönmez. */
  async veliListele(sorgu: unknown, b: IslemBaglami, kimlik: Kimlik | null | undefined): Promise<VeliGorunumu[]> {
    const s = veliListeSorgusuSemasi.parse(sorgu);
    const rows = await this.islem(b, (tx) => this.d.ogrenci.veliListele(s, tx));
    return rows.flatMap((r) => {
      const g = veliKaydiniFiltrele(kimlik, {
        id: r.id, adSoyad: `${r.ad} ${r.soyad}`.trim(), telefon: r.telefon, eposta: r.eposta,
        cocuklar: r.cocuklar.map((c) => ({ id: c.id, adSoyad: `${c.ad} ${c.soyad}`.trim(), yasSinifi: yasSinifi(c.dogumTarihi) })),
      });
      return g ? [g] : [];
    });
  }

  /**
   * Numara açma (spec 20.2, karar 28/30): yalnız `veli.baglanti` (rota + servis). Her açış denetime yazılır, değer yazılmaz.
   * Listeye açık değer hiç gitmez; bu uç idempotent değil (değer idempotency kaydına girmesin).
   */
  async veliIletisimiAc(veliIdHam: string, b: IslemBaglami): Promise<VeliIletisimi> {
    const veliId = kimlikCoz(veliIdHam);
    // Hız sınırı işlemin DIŞINDA sayılır (başarısız istek sayacı geri almaz); aktör başına, toplu numara çekmeyi yavaşlatır.
    const { sayac, kalanSn } = await this.d.oturum.sinirArtir("veli_numara", sha256(b.aktorId), VELI_NUMARA_SINIRI.pencereSn);
    if (sayac > VELI_NUMARA_SINIRI.limit) throw new UygulamaHatasi("COK_FAZLA_DENEME", { retryAfter: Math.max(1, kalanSn) });
    return this.islem(b, async (tx) => {
      await this.izin(b, tx, "veli.baglanti");
      const k = await this.d.ogrenci.veliIletisim(veliId, tx);
      // Veli hesabı yalnız 18 yaş altı içindir: etkin bağlı 18 yaş altı çocuğu kalmayan velinin numarası açılmaz (olmayan veliyle aynı yanıt).
      if (!k || !k.uygun) throw new UygulamaHatasi("BULUNAMADI", {});
      await this.denetle("veli.numara_goruntulendi", "veli", veliId, b, tx, { sonra: { degisen: ["telefon", "eposta"] } });
      return { telefon: k.telefon, eposta: k.eposta };
    });
  }

  // ---- P6-3: kod hedefini değiştiren işlemler (K-P6-1: yalnız Süper/Yönetici = `ogrenci.tam`), iletişim ve doğum tarihi düzeltme ----------

  private veliSatirlari(veliler: Awaited<ReturnType<OgrenciDeposu["veliler"]>>): OgrenciAyrintisi["veliler"] {
    return veliler.map((v) => ({ veliId: v.veliId, adSoyad: `${v.ad} ${v.soyad}`.trim(), iliski: v.iliski as OgrenciAyrintisi["veliler"][number]["iliski"], birincil: v.birincil, davetBekliyor: v.davetBekliyor, epostaVar: v.epostaVar }));
  }

  /**
   * Hedef hesap aynı zamanda personelse (öğrenci/veli olup yönetici gibi): giriş kimliğine (e-posta, telefon, davet) yalnız Süper yönetici dokunur.
   * Aksi halde Destek/Yönetici, yetkili birinin kod hedefini kendi numarasına çekip hesabı ele geçirebilirdi (karar 09, PERSONEL_HEDEFI).
   */
  private async personelHedefiKoru(kullaniciId: string | null, b: IslemBaglami, tx: AktorTx): Promise<void> {
    if (!kullaniciId || !(await this.d.ogrenci.personelRoluVarMi(kullaniciId, tx))) return;
    if (!(await this.d.personel.aktorIzniVar(b.aktorId, "personel.duzenle", tx))) {
      throw new UygulamaHatasi("DOGRULAMA_HATASI", { alanlar: ["hesap"], kural: OGRENCI_DUZELTME_KURALLARI.personelHedefi });
    }
  }

  /** Öğrencinin kodu şu an velisine mi gidiyor (hesap var, kendi numarası yok)? O zaman hedef değişimi oturum ve kodları kapatır. */
  private async kodVeliyeGidiyor(o: { kullaniciId: string | null }, ogrenciId: string, tx: AktorTx): Promise<boolean> {
    if (!o.kullaniciId) return false;
    const k = await this.d.ogrenci.ayrinti(ogrenciId, tx);
    return !telefonNormalize(k?.telefon ?? null);
  }

  /** Birincil veli bağını kapatır. 18 altında son veli kapatılamaz. Hedef değişirse oturum ve bekleyen kodlar kapanır. */
  async bagKapat(idHam: string, veliIdHam: string, govde: unknown, b: IslemBaglami): Promise<{ veliler: OgrenciAyrintisi["veliler"] }> {
    const id = kimlikCoz(idHam);
    const veliId = kimlikCoz(veliIdHam);
    const g = bagKapatIstegiSemasi.parse(govde);
    return this.islem(b, async (tx) => {
      await this.izin(b, tx, "veli.baglanti", "ogrenci.tam");
      const o = await this.d.ogrenci.kilitle(id, tx);
      if (!o) throw new UygulamaHatasi("BULUNAMADI", {});
      const bag = await this.d.ogrenci.bagKilitle(veliId, id, tx);
      if (!bag) throw new UygulamaHatasi("BULUNAMADI", {});
      if (yasSinifi(o.dogumTarihi) !== "yas_18_ustu" && (await this.d.ogrenci.aktifBagSayisi(id, tx)) <= 1) {
        throw new UygulamaHatasi("DOGRULAMA_HATASI", { alanlar: ["veli"], kural: OGRENCI_KURALLARI.veliGerekli });
      }
      await this.personelHedefiKoru(o.kullaniciId, b, tx);
      const hedefDegisir = bag.birincil && (await this.kodVeliyeGidiyor(o, id, tx));
      await this.d.ogrenci.bagKapat(bag.bagId, tx);
      if (hedefDegisir && o.kullaniciId) await this.d.ogrenci.oturumVeKodlariKapat(o.kullaniciId, tx);
      await this.denetle("veli.bag_kapandi", "ogrenci", id, b, tx, { sonra: { veliId, birincil: bag.birincil, oturumlarKapandi: hedefDegisir }, gerekce: g.gerekce });
      return { veliler: this.veliSatirlari(await this.d.ogrenci.veliler(id, tx)) };
    });
  }

  /** İkinci veliyi birincil yapar, eski birincil ikinciye iner. Kod hedefi değişir: oturum ve bekleyen kodlar kapanır. */
  async birincilYap(idHam: string, veliIdHam: string, govde: unknown, b: IslemBaglami): Promise<{ veliler: OgrenciAyrintisi["veliler"] }> {
    const id = kimlikCoz(idHam);
    const veliId = kimlikCoz(veliIdHam);
    const g = birincilIstegiSemasi.parse(govde);
    return this.islem(b, async (tx) => {
      await this.izin(b, tx, "veli.baglanti", "ogrenci.tam");
      const o = await this.d.ogrenci.kilitle(id, tx);
      if (!o) throw new UygulamaHatasi("BULUNAMADI", {});
      const yeni = await this.d.ogrenci.bagKilitle(veliId, id, tx);
      if (!yeni) throw new UygulamaHatasi("BULUNAMADI", {});
      if (yeni.birincil) throw new UygulamaHatasi("DOGRULAMA_HATASI", { alanlar: ["veli"], kural: OGRENCI_DUZELTME_KURALLARI.zatenBirincil });
      const eski = (await this.d.ogrenci.veliler(id, tx)).find((v) => v.birincil);
      const eskiBag = eski ? await this.d.ogrenci.bagKilitle(eski.veliId, id, tx) : null;
      if (!eskiBag) throw new UygulamaHatasi("BULUNAMADI", {});
      await this.personelHedefiKoru(o.kullaniciId, b, tx);
      const hedefDegisir = await this.kodVeliyeGidiyor(o, id, tx);
      await this.d.ogrenci.birincilDegistir({ eskiBagId: eskiBag.bagId, yeniBagId: yeni.bagId, gerekce: g.gerekce }, tx);
      if (hedefDegisir && o.kullaniciId) await this.d.ogrenci.oturumVeKodlariKapat(o.kullaniciId, tx);
      await this.denetle("veli.birincil_degisti", "ogrenci", id, b, tx, { sonra: { yeniVeliId: veliId, eskiVeliId: eski!.veliId, oturumlarKapandi: hedefDegisir }, gerekce: g.gerekce });
      return { veliler: this.veliSatirlari(await this.d.ogrenci.veliler(id, tx)) };
    });
  }

  /** Veli numarası düzeltme: bu velinin kod hedefi olduğu tüm öğrencilerin oturum ve kodları kapanır. Numara denetime yazılmaz. */
  async veliTelefonDuzelt(veliIdHam: string, govde: unknown, b: IslemBaglami): Promise<{ etkilenenOgrenci: number }> {
    const veliId = kimlikCoz(veliIdHam);
    const g = veliTelefonIstegiSemasi.parse(govde);
    return this.islem(b, async (tx) => {
      await this.izin(b, tx, "veli.baglanti", "ogrenci.tam");
      const h = await this.d.ogrenci.veliHesabiKilitle(veliId, tx);
      if (!h) throw new UygulamaHatasi("BULUNAMADI", {});
      if (telefonNormalize(g.telefon) === telefonNormalize(h.telefon)) throw new UygulamaHatasi("DOGRULAMA_HATASI", { alanlar: ["telefon"], kural: OGRENCI_DUZELTME_KURALLARI.degisiklikYok });
      await this.personelHedefiKoru(h.kullaniciId, b, tx);
      await this.d.ogrenci.telefonYaz(h.kullaniciId, g.telefon, tx);
      const hedefler = await this.d.ogrenci.veliHedefOgrencileri(veliId, tx);
      for (const kid of hedefler) await this.d.ogrenci.oturumVeKodlariKapat(kid, tx);
      await this.denetle("veli.telefon_duzeltildi", "veli", veliId, b, tx, { sonra: { etkilenenOgrenci: hedefler.length }, gerekce: g.gerekce });
      return { etkilenenOgrenci: hedefler.length };
    });
  }

  /**
   * G-27, B-43: e-posta ve telefon düzeltme. Açık oturum ve bekleyen kodlar kapanır; yeniden doğrulama rotada. 13-17 öğrencinin
   * numarasına dokunmak kod hedefini değiştirir: K-P6-1 ruhuyla `ogrenci.tam` ister (Destek davet üretir, hedef değiştiremez).
   */
  async iletisimDuzelt(idHam: string, govde: unknown, b: IslemBaglami): Promise<{ degisen: string[] }> {
    const id = kimlikCoz(idHam);
    const g = iletisimIstegiSemasi.parse(govde);
    return this.islem(b, async (tx) => {
      await this.izin(b, tx, "ogrenci.duzenle");
      const o = await this.d.ogrenci.kilitle(id, tx);
      if (!o) throw new UygulamaHatasi("BULUNAMADI", {});
      if (!o.kullaniciId) throw new UygulamaHatasi("DOGRULAMA_HATASI", { alanlar: ["eposta"], kural: OGRENCI_DUZELTME_KURALLARI.hesapYok });
      await this.personelHedefiKoru(o.kullaniciId, b, tx);
      const sinif = yasSinifi(o.dogumTarihi);
      const telefonaDokunuyor = g.telefon !== undefined;
      if (telefonaDokunuyor && sinif === "yas_13_17") await this.izin(b, tx, "ogrenci.tam");
      const simdi = (await this.d.ogrenci.ayrinti(id, tx))!;
      const yeni: { eposta?: string; telefon?: string } = {};
      const degisen: string[] = [];
      if (g.eposta !== undefined && epostaNormalizeEt(g.eposta) !== epostaNormalizeEt(simdi.eposta ?? "")) { yeni.eposta = epostaNormalizeEt(g.eposta); degisen.push("eposta"); }
      if (g.telefon !== undefined && telefonNormalize(g.telefon) !== telefonNormalize(simdi.telefon)) { yeni.telefon = g.telefon; degisen.push("telefon"); }
      if (degisen.length === 0) throw new UygulamaHatasi("DOGRULAMA_HATASI", { alanlar: ["eposta"], kural: OGRENCI_DUZELTME_KURALLARI.degisiklikYok });
      await this.d.ogrenci.iletisimYaz(o.kullaniciId, yeni, tx);
      await this.d.ogrenci.oturumVeKodlariKapat(o.kullaniciId, tx);
      await this.denetle("ogrenci.iletisim_duzeltildi", "ogrenci", id, b, tx, { sonra: { degisen }, gerekce: g.gerekce });
      return { degisen };
    });
  }

  /** Davet yenileme: eski belirteç geçersiz, yenisi yanıtta bir kez. Yalnız davet bekleyen hesap. */
  async davetYenile(idHam: string, b: IslemBaglami): Promise<{ davetBelirteci: string }> {
    const id = kimlikCoz(idHam);
    const belirtec = rastgeleBelirtec();
    await this.islem(b, async (tx) => {
      await this.izin(b, tx, "ogrenci.duzenle");
      const o = await this.d.ogrenci.kilitle(id, tx);
      if (!o) throw new UygulamaHatasi("BULUNAMADI", {});
      if (!o.kullaniciId) throw new UygulamaHatasi("DOGRULAMA_HATASI", { alanlar: ["ogrenci"], kural: OGRENCI_DUZELTME_KURALLARI.hesapYok });
      await this.personelHedefiKoru(o.kullaniciId, b, tx);
      const hesap = await this.d.personel.hesapKilitle(o.kullaniciId, tx);
      if (!hesap || hesap.silindi || hesap.durum !== "davet_bekliyor") throw new UygulamaHatasi("DOGRULAMA_HATASI", { alanlar: ["ogrenci"], kural: OGRENCI_DUZELTME_KURALLARI.davetGerekmiyor });
      await this.d.personel.davetYaz({ kullaniciId: o.kullaniciId, olusturanId: b.aktorId, belirtecOzet: sha256(belirtec), sureSn: DAVET_SURESI_SN }, tx);
      await this.denetle("ogrenci.davet_yenilendi", "ogrenci", id, b, tx);
    });
    return { davetBelirteci: belirtec };
  }

  /**
   * Veli daveti: kayıtta ve içe aktarımda veliye bağlantı üretilmez, hesap bu uçla açılır (yenileme de budur). Bağlantıyı alan çocuğun programını, ödemesini görür
   * ve onun adına işlem yapar: bu yüzden öğrenci davetinden dar, yalnız `ogrenci.tam` (Süper/Yönetici) + yeniden doğrulama + gerekçe. Etkin hesaba üretilmez (karar 09).
   */
  async veliDavet(veliIdHam: string, govde: unknown, b: IslemBaglami): Promise<{ davetBelirteci: string }> {
    const veliId = kimlikCoz(veliIdHam);
    const g = veliDavetIstegiSemasi.parse(govde);
    const belirtec = rastgeleBelirtec();
    await this.islem(b, async (tx) => {
      await this.izin(b, tx, "veli.baglanti", "ogrenci.tam");
      const h = await this.d.ogrenci.veliHesabiKilitle(veliId, tx);
      if (!h) throw new UygulamaHatasi("BULUNAMADI", {});
      await this.personelHedefiKoru(h.kullaniciId, b, tx);
      const hesap = await this.d.personel.hesapKilitle(h.kullaniciId, tx);
      if (!hesap || hesap.silindi || hesap.durum !== "davet_bekliyor") throw new UygulamaHatasi("DOGRULAMA_HATASI", { alanlar: ["veli"], kural: OGRENCI_DUZELTME_KURALLARI.davetGerekmiyor });
      // Veli hesabı yalnız 18 yaş altı içindir: etkin bağlı böyle bir çocuğu kalmamış veliye giriş açılmaz.
      const i = await this.d.ogrenci.veliIletisim(veliId, tx);
      if (!i?.uygun) throw new UygulamaHatasi("BULUNAMADI", {});
      const yeni = g.eposta === undefined ? null : epostaNormalizeEt(g.eposta);
      if (!yeni && !i.eposta) throw new UygulamaHatasi("DOGRULAMA_HATASI", { alanlar: ["eposta"], kural: OGRENCI_DUZELTME_KURALLARI.veliEpostaGerekli });
      const epostaDegisti = yeni !== null && yeni !== epostaNormalizeEt(i.eposta ?? "");
      if (epostaDegisti) await this.d.ogrenci.iletisimYaz(h.kullaniciId, { eposta: yeni }, tx);
      await this.d.personel.davetYaz({ kullaniciId: h.kullaniciId, olusturanId: b.aktorId, belirtecOzet: sha256(belirtec), sureSn: DAVET_SURESI_SN }, tx);
      await this.denetle("veli.davet_olusturuldu", "veli", veliId, b, tx, { sonra: { epostaDegisti }, gerekce: g.gerekce });
    });
    return { davetBelirteci: belirtec };
  }

  /** Girişsiz öğrenciye (13'e girdi ya da içe aktarıldı) hesap ve davet. Yaş kuralları kayıttakiyle aynı (`kayitKurali`); profil, randevu ve haklar yerinde kalır. */
  async hesapAc(idHam: string, govde: unknown, b: IslemBaglami): Promise<{ davetBelirteci: string }> {
    const id = kimlikCoz(idHam);
    const g = ogrenciHesapIstegiSemasi.parse(govde);
    const belirtec = rastgeleBelirtec();
    const yanlis = (alan: string, kural: string) => new UygulamaHatasi("DOGRULAMA_HATASI", { alanlar: [alan], kural });
    await this.islem(b, async (tx) => {
      await this.izin(b, tx, "ogrenci.duzenle");
      const o = await this.d.ogrenci.kilitle(id, tx);
      if (!o) throw new UygulamaHatasi("BULUNAMADI", {});
      if (o.kullaniciId) throw new UygulamaHatasi("CAKISMA", { kural: OGRENCI_DUZELTME_KURALLARI.hesapVar });
      const kural = kayitKurali(o.dogumTarihi);
      if (!kural.hesap) throw yanlis("eposta", OGRENCI_KURALLARI.girissizHesap);
      if (kural.telefonZorunlu && g.telefon === undefined) throw yanlis("telefon", OGRENCI_KURALLARI.telefonGerekli);
      if (kural.veliZorunlu && (await this.d.ogrenci.aktifBagSayisi(id, tx)) === 0) throw yanlis("veli", OGRENCI_KURALLARI.veliGerekli);
      if (g.telefon === undefined && !(await this.d.ogrenci.veliHedefiVarMi(id, tx))) throw yanlis("telefon", OGRENCI_KURALLARI.telefonGerekli);
      const p = (await this.d.ogrenci.ayrinti(id, tx))!;
      const kullaniciId = await this.d.ogrenci.hesapAc({ ad: p.ad, soyad: p.soyad, eposta: epostaNormalizeEt(g.eposta), telefon: g.telefon ?? null, verenId: b.aktorId }, tx);
      await this.d.ogrenci.hesapBagla(id, kullaniciId, g.kvkkTarihi, tx);
      await this.d.personel.davetYaz({ kullaniciId, olusturanId: b.aktorId, belirtecOzet: sha256(belirtec), sureSn: DAVET_SURESI_SN }, tx);
      await this.denetle("ogrenci.hesap_acildi", "ogrenci", id, b, tx, { sonra: { yasSinifi: kural.sinif, kvkkOnay: true }, gerekce: g.gerekce });
    });
    return { davetBelirteci: belirtec };
  }

  /**
   * Doğum tarihi düzeltme (L-12): yalnız `ogrenci.tam` + gerekçe + yeniden doğrulama. Yaş sınıfı değişirse hesabın oturum ve kodları
   * kapanır; sonuç iş listesine kendiliğinden düşer (sorgu tabanlı). Hesabı bozacak sınıf değişimleri reddedilir. Denetimde tarih yok, yalnız sınıflar.
   */
  async dogumTarihiDuzelt(idHam: string, govde: unknown, b: IslemBaglami): Promise<OgrenciSatiri> {
    const id = kimlikCoz(idHam);
    const g = dogumTarihiDuzeltIstegiSemasi.parse(govde);
    return this.islem(b, async (tx) => {
      await this.izin(b, tx, "ogrenci.tam");
      const o = await this.d.ogrenci.kilitle(id, tx);
      if (!o) throw new UygulamaHatasi("BULUNAMADI", {});
      if (g.dogumTarihi === o.dogumTarihi) throw new UygulamaHatasi("DOGRULAMA_HATASI", { alanlar: ["dogumTarihi"], kural: OGRENCI_DUZELTME_KURALLARI.degisiklikYok });
      const eski = yasSinifi(o.dogumTarihi);
      const yeni = yasSinifi(g.dogumTarihi);
      const uygunsuz = (alan: string, kural: string) => new UygulamaHatasi("DOGRULAMA_HATASI", { alanlar: [alan], kural });
      if (eski !== yeni && o.kullaniciId) {
        if (yeni === "yas_13_alti") throw uygunsuz("dogumTarihi", OGRENCI_DUZELTME_KURALLARI.yasSinifiUygunsuz);
        const k = (await this.d.ogrenci.ayrinti(id, tx))!;
        if (yeni === "yas_18_ustu" && !telefonNormalize(k.telefon)) throw uygunsuz("telefon", OGRENCI_KURALLARI.telefonGerekli);
        if (yeni === "yas_13_17" && (await this.d.ogrenci.aktifBagSayisi(id, tx)) === 0) throw uygunsuz("veli", OGRENCI_KURALLARI.veliGerekli);
      }
      await this.d.ogrenci.dogumTarihiYaz(id, g.dogumTarihi, tx);
      if (eski !== yeni && o.kullaniciId) await this.d.ogrenci.oturumVeKodlariKapat(o.kullaniciId, tx);
      await this.denetle("ogrenci.dogum_tarihi_duzeltildi", "ogrenci", id, b, tx, { sonra: { eskiSinif: eski, yeniSinif: yeni, oturumlarKapandi: eski !== yeni && !!o.kullaniciId }, gerekce: g.gerekce });
      return satirGorunumu((await this.d.ogrenci.ayrinti(id, tx))!);
    });
  }

  /** Öğrenci iş listesi kalemleri: sorgu tabanlı, salt okunur. Kod gönderilemeyen kalem yöneticiye iletilecek iştir (K-P6-1). */
  async isKalemleri(b: IslemBaglami): Promise<OgrenciIsKalemi[]> {
    return this.islem(b, async (tx) => {
      await this.izin(b, tx, "ogrenci.duzenle");
      return (await this.d.ogrenci.isKalemleri(100, tx)).map((r) => ({
        tur: r.tur as OgrenciIsKalemiTuru, ogrenciId: r.ogrenciId, adSoyad: `${r.ad} ${r.soyad}`.trim(), kalanGun: r.kalanGun,
      }));
    });
  }
}
