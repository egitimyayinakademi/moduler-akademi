import {
  adMaskele, adSoyadAyir, kayitKurali, OGRENCI_KURALLARI, ogrenciKayitIstegiSemasi, ogrenciListeSorgusuSemasi, telefonNormalize, UygulamaHatasi, veliAraIstegiSemasi,
  veliBaglaIstegiSemasi, veliGirdisiVarMi, veliKaydiniFiltrele, veliListeSorgusuSemasi, yasSinifi,
  type Kimlik, type OgrenciAyrintisi, type OgrenciSatiri, type VeliAramaSonucu, type VeliGirdisi, type VeliGorunumu, type YasSinifi,
} from "@akademi/shared";
import { aktorIslemiKur, type AktorIslemi, type AktorTx } from "../db/aktor";
import type { Sql } from "../db/baglanti";
import { epostaNormalizeEt, type Depolar } from "../depo";
import { rastgeleBelirtec, sha256 } from "../oturum/belirtec";
import type { IslemBaglami } from "./baglam";
import { DAVET_SURESI_SN, kimlikCoz } from "./personel";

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
  constructor(sql: Sql, private readonly d: Pick<Depolar, "ogrenci" | "personel" | "denetim">) {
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

  async listele(sorgu: unknown, b: IslemBaglami): Promise<OgrenciSatiri[]> {
    const s = ogrenciListeSorgusuSemasi.parse(sorgu);
    return (await this.islem(b, (tx) => this.d.ogrenci.listele(s, tx))).map(satirGorunumu);
  }

  /** İletişim görüntülemesi denetime yazılır, değer yazılmaz (karar 30). Denetim yazılamazsa veri dönmez. */
  async ayrinti(idHam: string, b: IslemBaglami): Promise<OgrenciAyrintisi> {
    const id = kimlikCoz(idHam);
    return this.islem(b, async (tx) => {
      const k = await this.d.ogrenci.ayrinti(id, tx);
      if (!k) throw new UygulamaHatasi("BULUNAMADI", {});
      const iletisimAcik = await this.d.personel.aktorIzniVar(b.aktorId, "ogrenci.duzenle", tx);
      const dogumAcik = await this.d.personel.aktorIzniVar(b.aktorId, "ogrenci.tam", tx);
      const [veliler, randevular, hak] = [await this.d.ogrenci.veliler(id, tx), await this.d.ogrenci.randevular(id, tx), await this.d.ogrenci.kullanilabilirHak(id, tx)];
      if (iletisimAcik) await this.denetle("ogrenci.ayrinti_goruntulendi", "ogrenci", id, b, tx, { sonra: { degisen: ["telefon", "eposta"] } });
      return {
        ...satirGorunumu(k),
        dogumTarihi: dogumAcik ? k.dogumTarihi : null,
        eposta: iletisimAcik ? k.eposta : null,
        telefon: iletisimAcik ? k.telefon : null,
        kvkkOnayTarihi: k.kvkkOnayTarihi,
        veliler: veliler.map((v) => ({ veliId: v.veliId, adSoyad: `${v.ad} ${v.soyad}`.trim(), iliski: v.iliski as OgrenciAyrintisi["veliler"][number]["iliski"], birincil: v.birincil })),
        randevular: randevular.map((r) => ({ id: r.id, baslangic: r.baslangic, durum: r.durum, dersAd: r.dersAd })),
        kullanilabilirHak: hak,
      };
    });
  }

  /** Telefonla tam eşleşme. Bulunan veli yalnız maskeli adla döner; veli olmayan hesap ve bulunamayan aynı yanıtı verir (hesap türü sızmaz). */
  async veliAra(govde: unknown, b: IslemBaglami): Promise<VeliAramaSonucu> {
    const g = veliAraIstegiSemasi.parse(govde);
    return this.islem(b, async (tx) => {
      await this.izin(b, tx, "veli.baglanti");
      const v = await this.d.ogrenci.veliBulTelefon(g.telefon, tx);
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
      return { veliler: veliler.map((v) => ({ veliId: v.veliId, adSoyad: `${v.ad} ${v.soyad}`.trim(), iliski: v.iliski as OgrenciAyrintisi["veliler"][number]["iliski"], birincil: v.birincil })) };
    });
  }

  /** Veliler menüsü (20.2). Alan filtresi tek yerde: `veliKaydiniFiltrele` (karar 04/16, 04/28). İzinsiz rolde kayıt dönmez. */
  async veliListele(sorgu: unknown, b: IslemBaglami, kimlik: Kimlik | null | undefined): Promise<VeliGorunumu[]> {
    const s = veliListeSorgusuSemasi.parse(sorgu);
    const rows = await this.islem(b, (tx) => this.d.ogrenci.veliListele(s, tx));
    return rows.flatMap((r) => {
      const g = veliKaydiniFiltrele(kimlik, {
        id: r.id, adSoyad: `${r.ad} ${r.soyad}`.trim(), telefon: r.telefon, eposta: r.eposta,
        cocuklar: r.cocuklar.map((c) => ({ id: c.id, adSoyad: `${c.ad} ${c.soyad}`.trim(), yasSinifi: yasSinifi(c.dogumTarihi), dogumTarihi: c.dogumTarihi })),
      });
      return g ? [g] : [];
    });
  }
}
