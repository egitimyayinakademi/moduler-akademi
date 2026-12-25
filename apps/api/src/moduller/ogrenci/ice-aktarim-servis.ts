import { createHash } from "node:crypto";
import {
  adSoyadAyir, bugunTR, ICE_AKTARIM_HIZ_SINIRI, telefonNormalize, UygulamaHatasi, yasHesapla,
  type IceAktarimGecmisSatiri, type IceAktarimIptalYaniti, type IceAktarimUygulaYaniti, type OnIzlemeYaniti,
} from "@akademi/shared";
import type { IslemBaglami } from "../../cekirdek/baglam";
import { type AktorIslemi, aktorIslemiKur, type AktorTx } from "../../cekirdek/db/aktor";
import { type Sql, withTransaction } from "../../cekirdek/db/baglanti";
import { pgHataCevir } from "../../cekirdek/db/pg-hata";
import { kimlikCoz } from "../../cekirdek/kimlik-coz";
import type { Depolar } from "../../depolar";
import { epostaNormalizeEt } from "../kimlik";
import { type AktarimSatiri, ogrenciCsvCoz, ogrenciCsvDogrula, type PaketBilgisi } from "./ogrenci-csv";

/** Veli telefonu ya da e-postası başka hesaptaysa hangi satır olduğu eklenir (değer yazılmaz). Diğer hatalar olduğu gibi geçer: kilit hatasında işlem yeniden denenir. */
function satirCakismasi(e: unknown, satir: number): unknown {
  const c = pgHataCevir(e);
  return c instanceof UygulamaHatasi && c.kod === "CAKISMA" ? new UygulamaHatasi("CAKISMA", { ...c.parametreler, satir }) : e;
}

export class IceAktarimServisi {
  private readonly islem: AktorIslemi;
  constructor(private readonly sql: Sql, private readonly d: Pick<Depolar, "iceAktarim" | "denetim" | "oturum" | "ogrenci">) {
    this.islem = aktorIslemiKur(sql);
  }

  private async paketHaritasi(): Promise<Map<string, PaketBilgisi>> {
    const tanimlar = await this.d.iceAktarim.paketTanimlari();
    return new Map(tanimlar.map((t) => [t.kod.normalize("NFC").toLocaleLowerCase("tr-TR"), { id: t.id, dersSayisi: t.dersSayisi }]));
  }

  /**
   * Yalnız ön izleme: kisi tablolarına YAZMAZ (gerçek aktarım Faz 2). Satır verisi yalnız yanıtın kod listesine dönüşür;
   * kayıtta ve denetimde sayılar ile dosya özeti durur. Dosya düzeyi hatada kayıt oluşmaz.
   */
  async ogrenciOnIzleme(govde: unknown, b: IslemBaglami, uygulama = false): Promise<OnIzlemeYaniti> {
    await this.hizDenetle(b);
    if (typeof govde !== "string") throw new UygulamaHatasi("DOGRULAMA_HATASI", { kural: "GOVDE_METIN_OLMALI" });
    const sonuc = ogrenciCsvDogrula(govde, bugunTR(), { paketler: await this.paketHaritasi(), uygula: uygulama });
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

  /**
   * Uygulama (Faz 2 dilim 6, karar 39): aynı dosya, ön izlemeyle aynı kurallar; TEK HATALI SATIR varsa hiçbir şey yazılmaz. Tek işlemde: kayıt, girişsiz
   * öğrenciler (KVKK onayı boş), 18 yaş altında veli, isteğe bağlı paket + 'acilis' hak (DEFINER). Sistemde olan öğrenci atlanır (paketi açılmaz).
   * Satır verisi (ad, telefon, e-posta) kayda ve denetime yazılmaz; yalnız sayılar, dosya özeti ve oluşan kimlikler.
   */
  async ogrenciUygula(govde: unknown, b: IslemBaglami): Promise<IceAktarimUygulaYaniti> {
    if (b.yenidenDogrulamaGecerli !== true) throw new UygulamaHatasi("YENIDEN_DOGRULAMA_GEREKLI", {});
    await this.hizDenetle(b);
    if (typeof govde !== "string") throw new UygulamaHatasi("DOGRULAMA_HATASI", { kural: "GOVDE_METIN_OLMALI" });
    const bugun = bugunTR();
    const { sonuc, gecerliSatirlar } = ogrenciCsvCoz(govde, bugun, { paketler: await this.paketHaritasi(), uygula: true });
    if (sonuc.toplam === 0) throw new UygulamaHatasi("DOGRULAMA_HATASI", { kural: "BOS_DOSYA" });
    if (sonuc.hatali > 0) throw new UygulamaHatasi("DOGRULAMA_HATASI", { kural: "AKTARIM_HATALI_SATIR", hatali: sonuc.hatali });
    const dosyaOzet = createHash("sha256").update(govde, "utf8").digest("hex");
    const paketli = gecerliSatirlar.some((r) => r.paket !== null);

    return this.islem(b, async (tx) => {
      const { id: kayitId } = await this.d.iceAktarim.ekle({
        tur: paketli ? "ogrenci_paket" : "ogrenci", asama: "uygulandi", dosyaOzet, dosyaBayt: Buffer.byteLength(govde, "utf8"),
        toplam: sonuc.toplam, gecerli: sonuc.gecerli, hatali: 0, olusturanId: b.aktorId,
      }, tx);
      let olusturulan = 0, mevcutAtlanan = 0, paketAcilan = 0, hakToplam = 0;
      for (const r of gecerliSatirlar) {
        if (await this.d.ogrenci.yinelenenVarMi(r.ad, r.soyad, r.dogum, tx)) { mevcutAtlanan++; continue; }
        const ogrenciId = await this.d.ogrenci.profilEkle({
          kullaniciId: null, ad: r.ad, soyad: r.soyad, dogumTarihi: r.dogum, hesapDurumu: "girissiz", kvkkOnayTarihi: null,
        }, tx);
        await this.d.iceAktarim.nesneEkle(kayitId, ogrenciId, tx);
        olusturulan++;
        if (yasHesapla(r.dogum, bugun) < 18) {
          try {
            await this.veliBagla(ogrenciId, r, b, tx);
          } catch (e) {
            throw satirCakismasi(e, r.satir);
          }
        }
        if (r.paket) {
          await this.d.iceAktarim.paketAc({ kayitId, ogrenciId, tanimId: r.paket.tanimId, kalan: r.paket.kalan, bitis: r.paket.bitis }, tx);
          paketAcilan++;
          hakToplam += r.paket.kalan;
        }
      }
      await this.d.denetim.ekle({
        eylem: "ice_aktarim.uygulandi", aktorId: b.aktorId, aktorRol: b.aktorRol, nesneTur: "ice_aktarim", nesneId: kayitId,
        sonra: { tur: paketli ? "ogrenci_paket" : "ogrenci", toplam: sonuc.toplam, olusturulan, mevcutAtlanan, paketAcilan, hakToplam },
        ip: b.ip, cihaz: b.cihaz, istekId: b.istekId,
      }, tx);
      return { kayitId, olusturulan, mevcutAtlanan, paketAcilan, hakToplam };
    });
  }

  /** Veli hesabı telefonla açılır (davet bekliyor, davet üretilmez); aynı telefonlu veli varsa o bağlanır (kardeşler). */
  private async veliBagla(ogrenciId: string, r: AktarimSatiri, b: IslemBaglami, tx: AktorTx): Promise<void> {
    const mevcut = await this.d.ogrenci.veliBulTelefon(r.veliTelefon, tx);
    let veliId: string;
    if (mevcut) {
      const kilitli = await this.d.ogrenci.veliKilitle(mevcut.veliId, tx);
      if (!kilitli) throw new UygulamaHatasi("BULUNAMADI", {});
      veliId = kilitli.veliId;
    } else {
      const ad = r.veliAdSoyad ? adSoyadAyir(r.veliAdSoyad) : { ad: "Veli", soyad: r.soyad };
      veliId = await this.d.ogrenci.veliHesapAc({
        ...ad, eposta: r.veliEposta ? epostaNormalizeEt(r.veliEposta) : null, telefon: telefonNormalize(r.veliTelefon) ?? r.veliTelefon, verenId: b.aktorId,
      }, tx);
    }
    await this.d.ogrenci.bagEkle({ veliId, ogrenciId, iliski: "veli", birincil: true, gerekce: null, ekleyenId: b.aktorId }, tx);
  }

  /** Toplu iptal: DEFINER işlev yalnız hiç kullanılmamış aktarımı geri alır (ters 'duzeltme' satırı); biri kullanılmışsa HİÇBİR ŞEY yapılmaz. */
  async iptalEt(idHam: string, b: IslemBaglami): Promise<IceAktarimIptalYaniti> {
    if (b.yenidenDogrulamaGecerli !== true) throw new UygulamaHatasi("YENIDEN_DOGRULAMA_GEREKLI", {});
    const kayitId = kimlikCoz(idHam);
    return this.islem(b, async (tx) => {
      const { id, ogrenciSayisi } = await this.d.iceAktarim.iptalEt(kayitId, tx);
      await this.d.denetim.ekle({
        eylem: "ice_aktarim.iptal", aktorId: b.aktorId, aktorRol: b.aktorRol, nesneTur: "ice_aktarim", nesneId: kayitId,
        sonra: { iptalKaydi: id, ogrenciSayisi }, ip: b.ip, cihaz: b.cihaz, istekId: b.istekId,
      }, tx);
      return { kayitId, iptalEdilen: ogrenciSayisi };
    });
  }

  async gecmis(): Promise<IceAktarimGecmisSatiri[]> {
    const k = await this.d.iceAktarim.gecmis();
    return k.map((r) => ({ id: r.id, asama: r.asama, toplam: r.toplam, olusmaAt: r.olusmaAt.toISOString(), iptalEdildi: r.iptalEdildi }));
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
