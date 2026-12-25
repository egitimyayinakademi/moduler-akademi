import { randomBytes } from "node:crypto";
import type { FastifyBaseLogger, FastifyRequest } from "fastify";
import { birincilHesapTuru, PAROLA_AYNI, parolaPolitikaIhlali, telefonNormalize, UygulamaHatasi, type AcikOturum, type HesapProfili, type HesapTuru, type OturumKullanicisi, type PersonelRolu } from "@akademi/shared";
import { type Baglam, type Sql, withTransaction } from "../../cekirdek/db/baglanti";
import type { YetkiKimligi } from "../../cekirdek/yetki";
import type { Depolar } from "../../depolar";
import { kodOzeti, kodUret, ozetlerEsit, rastgeleBelirtec, sha256 } from "./belirtec";
import { belirtecCikar } from "./cerez";
import type { KodGonderici } from "./kod-gonderici";
import { epostaNormalizeEt } from "./kullanici-depo";
import { parolaDogrula, parolaOzetle } from "./parola";
import type { KodHedefi, KullaniciYetkisi, SinirKapsami } from "./tipler";

export interface SinirAyari {
  limit: number;
  pencereSn: number;
}

export interface OturumAyarlari {
  kodSuresiSn: number;
  kodDenemeSiniri: number;
  oturumSuresiWebSn: number;
  oturumSuresiMobilSn: number;
  /** Yönetim hesapları (birincil tür yönetici; bütün personel rolleri) daha kısa oturum alır (kararlar/23). */
  yonetimOturumSuresiWebSn: number;
  yonetimOturumSuresiMobilSn: number;
  yenidenDogrulamaSn: number;
  /** Hesap başına kayan pencerede yanlış kod sınırı: aşılınca hesap kod ve parola adımında kilitlenir (B-05). */
  kodHataSiniri: SinirAyari;
  /** Şifre yenileme kodunda daha dar: kodu istemek için parola bilmek gerekmez, bu sayaç tahmine karşı tek hesap korumasıdır. */
  parolaKodHataSiniri: SinirAyari;
  sinirlar: Record<Exclude<SinirKapsami, "on_izleme_kullanici" | "veli_ara" | "veli_numara">, SinirAyari>;
  /**
   * GEÇİCİ ACİL DURUM (kullanıcı kararı 2026-12-14, e-posta sunucusu kapalı): true ise giriş kodu gönderilmez,
   * doğru parola tek başına oturum açar (ikinci faktör yok). Ortamda GIRIS_KODU_KAPALI=1. Varsayılan kapalı (false).
   */
  kodAdimiKapali?: boolean;
}

const ON_BES_DAKIKA = 15 * 60;
export const VARSAYILAN_OTURUM_AYARLARI: OturumAyarlari = {
  kodSuresiSn: 5 * 60,
  kodDenemeSiniri: 5,
  oturumSuresiWebSn: 14 * 24 * 3600,
  oturumSuresiMobilSn: 30 * 24 * 3600,
  yonetimOturumSuresiWebSn: 3 * 24 * 3600,
  yonetimOturumSuresiMobilSn: 7 * 24 * 3600,
  yenidenDogrulamaSn: 5 * 60,
  kodHataSiniri: { limit: 20, pencereSn: 24 * 3600 },
  parolaKodHataSiniri: { limit: 10, pencereSn: 24 * 3600 },
  sinirlar: {
    // Hesap+IP: bir kaynaktan hesap başına. Tam hesap kilidi çok daha yüksek: tek IP (10 deneme) kurbanı kilitleyemez.
    giris_hesap_ip: { limit: 10, pencereSn: ON_BES_DAKIKA },
    giris_hesap: { limit: 100, pencereSn: ON_BES_DAKIKA },
    giris_ip: { limit: 100, pencereSn: ON_BES_DAKIKA },
    kod_ip: { limit: 100, pencereSn: ON_BES_DAKIKA },
    yeniden_hesap: { limit: 10, pencereSn: ON_BES_DAKIKA },
    // Belirteç 256 bit: sınır tahmin için değil, parola özetleme maliyeti ve denetim şişmesi için.
    davet_ip: { limit: 20, pencereSn: ON_BES_DAKIKA },
    // SMS bombalama: kod gidecek NUMARA başına (K-2: üç kardeşin kodu aynı veli numarasına gider, hesap sayacı bunu göremez).
    kod_telefon: { limit: 10, pencereSn: ON_BES_DAKIKA },
    // Şifre yenileme: hesap sınırı e-posta özetine bağlıdır, hesap olmasa da aynı sayar (numaralandırma yok). Giriş sayaçlarını tüketmez.
    parola_ip: { limit: 30, pencereSn: ON_BES_DAKIKA },
    parola_hesap: { limit: 5, pencereSn: ON_BES_DAKIKA },
  },
};

export type Istemci = "web" | "mobil";

/** Denetim ve sınırlama için istekten alınan bağlam. Parola/kod/belirteç içermez. */
export interface IstekBaglami {
  ip: string;
  cihaz: string | null;
  istekId: string;
  gunluk: FastifyBaseLogger;
}

export interface OturumKimligi extends YetkiKimligi {
  oturumId: string;
  kullanici: OturumKullanicisi;
}

function kullaniciGovdesi(id: string, ad: string, soyad: string, y: KullaniciYetkisi): OturumKullanicisi | null {
  const hesapTuru = birincilHesapTuru(y.turler);
  if (!hesapTuru) return null;
  return { id, adSoyad: `${ad} ${soyad}`.trim(), hesapTuru, roller: y.roller, izinler: y.izinler };
}

/** Hesap+IP sayaç anahtarı. Normalize e-postanın kenarında ve IP'de satır sonu olmadığı için ayırıcı karışmaz. */
function hesapIpAnahtari(eposta: string, ip: string): string {
  return `${eposta}\n${ip}`;
}

export class OturumServisi {
  /** Bilinmeyen e-postada da aynı maliyetle doğrulama yapılır (zamanlama farkı olmasın). */
  private readonly sahteOzet: Promise<string>;

  constructor(
    private readonly sql: Sql,
    private readonly d: Depolar,
    private readonly gonderici: KodGonderici,
    readonly ayar: OturumAyarlari,
  ) {
    this.sahteOzet = parolaOzetle(randomBytes(32).toString("hex"));
  }

  private denetim(eylem: string, b: IstekBaglami, ek: { aktorId?: string | null; nesneId?: string | null; sonra?: unknown } = {}, baglam?: Baglam) {
    return this.d.denetim.ekle({
      eylem, aktorId: ek.aktorId ?? null, nesneTur: "kullanici", nesneId: ek.nesneId ?? ek.aktorId ?? null,
      sonra: ek.sonra, ip: b.ip, cihaz: b.cihaz, istekId: b.istekId,
    }, baglam);
  }

  /** Çözülmüş kod hedefine bu gönderici kod yollayabilir mi. Gönderici bilgi vermezse telefon kanalı sayılır (SMS, geliştirme). */
  private hedefVar(k: { eposta: string | null }, h: KodHedefi): boolean {
    return this.gonderici.hedefVar ? this.gonderici.hedefVar({ telefon: h.telefon, eposta: k.eposta, kanal: h.kanal }) : telefonNormalize(h.telefon) !== null;
  }

  /**
   * Sayaç önce artar (eşzamanlı deneme aşamaz). Pencere içinde limit aşıldıysa 429.
   * `hedef` denetim kaydında hangi hesabın hedef alındığını gösterir: hesap sayaçlarında e-posta özeti (hesap aranmaz,
   * sınır numaralandırma vermez) ya da oturumdan bilinen aktör.
   */
  private async sinirDenetle(kapsam: keyof OturumAyarlari["sinirlar"], anahtar: string, b: IstekBaglami, hedef: { aktorId?: string; epostaOzet?: string } = {}): Promise<void> {
    const { limit, pencereSn } = this.ayar.sinirlar[kapsam];
    const { sayac, kalanSn } = await this.d.oturum.sinirArtir(kapsam, sha256(anahtar), pencereSn);
    if (sayac <= limit) return;
    if (sayac === limit + 1) {
      await this.denetim("oturum.sinir_asildi", b, { aktorId: hedef.aktorId, sonra: { kapsam, epostaOzet: hedef.epostaOzet } });
    }
    throw new UygulamaHatasi("COK_FAZLA_DENEME", { retryAfter: Math.max(1, kalanSn) });
  }

  /** POST /oturum/giris. Tüm başarısızlıklar aynı 401; neden yalnız denetim kaydında. */
  async giris(eposta: string, parola: string, b: IstekBaglami): Promise<{ girisBileti: string; kod?: string }> {
    const e = epostaNormalizeEt(eposta);
    const hedef = { epostaOzet: sha256(e) };
    await this.sinirDenetle("giris_ip", b.ip, b);
    // Önce hesap+IP: bu sınıra takılan deneme tam hesap sayacını artırmaz, tek kaynak hesabı kilitlemeye katkı yapamaz.
    await this.sinirDenetle("giris_hesap_ip", hesapIpAnahtari(e, b.ip), b, hedef);
    await this.sinirDenetle("giris_hesap", e, b, hedef);

    const k = await this.d.kullanici.epostaIleBul(e);
    // Kod hedefi (K-2): kendi numarası, yoksa yalnız 13-17 öğrencinin birincil velisi. Parola yanlış olsa da sorgu yapılır (zamanlama eşit).
    const kodHedefi = k ? await this.d.oturum.kodHedefiCoz(k.id) : null;
    const parolaDogru = await parolaDogrula(parola, k?.parolaHash ?? (await this.sahteOzet));
    const neden = !k ? "bilinmeyen_eposta"
      : !k.parolaHash ? "parola_tanimsiz"
      : !parolaDogru ? "parola"
      : k.durum !== "aktif" ? "hesap_durumu"
      : k.roller.length === 0 ? "rolsuz"
      // Kod gidecek numara yok (kendi yok, veli bağı kapalı/pasif/silinmiş, 18 yaş, ikinci veli): aynı 401 (karar 04/14, 04/19).
      // Doğru parola bile hesabın hedefsiz olduğunu öğrenemez.
      : !kodHedefi ? "kod_hedefi_yok"
      // Hedef var ama bu kanal ona kod gönderemiyor (pilotta e-posta, karar 04/46: veli kanalına göndermez, e-postası geçersiz): aynı 401.
      : !this.hedefVar(k, kodHedefi) ? (this.gonderici.hedefYokNedeni ?? "telefon_yok")
      : null;
    if (neden || !k || !kodHedefi) {
      await this.denetim("oturum.giris_basarisiz", b, { aktorId: k?.id, sonra: { neden, epostaOzet: k ? undefined : sha256(e) } });
      throw new UygulamaHatasi("GIRIS_BASARISIZ", {});
    }

    // Kod kilidi (B-05) yalnız parola doğruysa görünür: parolayı bilmeyen hesabın varlığını ya da kilidini öğrenemez.
    const { limit, pencereSn } = this.ayar.kodHataSiniri;
    const { kilitKalanSn } = await this.d.oturum.kodHataDurumu(k.id, "giris", limit, pencereSn);
    if (kilitKalanSn !== null) {
      await this.denetim("oturum.sinir_asildi", b, { aktorId: k.id, sonra: { kapsam: "kod_hata_hesap" } });
      throw new UygulamaHatasi("COK_FAZLA_DENEME", { retryAfter: Math.max(1, kilitKalanSn) });
    }

    // Telefon başı kota (K-2 koşul 4): parola doğruysa görünür; numara ve veli ilişkisi yanıta çıkmaz, anahtar yalnız özet.
    await this.sinirDenetle("kod_telefon", telefonNormalize(kodHedefi.telefon)!, b, { aktorId: k.id });

    const girisBileti = rastgeleBelirtec();
    const kod = kodUret();
    const bitisAt = await this.d.oturum.kodOlustur({
      kullaniciId: k.id, amac: "giris", biletOzet: sha256(girisBileti), kodOzet: kodOzeti(girisBileti, kod),
      sureSn: this.ayar.kodSuresiSn,
    });
    // Geçici acil durum: kod gönderilmez, rota aynı kodu hemen doğrular (kod istemciye hiç çıkmaz). Denetimde iz kalır.
    if (this.ayar.kodAdimiKapali) {
      await this.denetim("oturum.kod_atlandi", b, { aktorId: k.id, sonra: { neden: "giris_kodu_kapali" } });
      return { girisBileti, kod };
    }
    // Sağlayıcı hatası yanıtı değiştirmez: aynı 200, kullanıcı kod gelmeyince yeniden dener. Günlükte ve denetimde telefon, kod, sağlayıcı iletisi yok.
    let gitti = true;
    try {
      await this.gonderici.gonder({ kullaniciId: k.id, telefon: kodHedefi.telefon, eposta: k.eposta, kanal: kodHedefi.kanal, kod, amac: "giris", bitisAt }, b.gunluk);
    } catch {
      gitti = false;
      b.gunluk.error({ kullaniciId: k.id, amac: "giris" }, "dogrulama kodu gonderilemedi");
    }
    // Kanal denetimde görünür (numara değil): kodun veliye gittiği sonradan kanıtlanabilir.
    await this.denetim(gitti ? "oturum.kod_gonderildi" : "oturum.kod_gonderilemedi", b, { aktorId: k.id, sonra: { kanal: kodHedefi.kanal } });
    return { girisBileti };
  }

  /** POST /oturum/kod. Yanlış/süresi geçmiş/tükenmiş kod ve bilinmeyen bilet aynı 401. */
  private oturumSuresi(istemci: Istemci, tur: OturumKullanicisi["hesapTuru"]): number {
    if (tur === "yonetici") return istemci === "mobil" ? this.ayar.yonetimOturumSuresiMobilSn : this.ayar.yonetimOturumSuresiWebSn;
    return istemci === "mobil" ? this.ayar.oturumSuresiMobilSn : this.ayar.oturumSuresiWebSn;
  }

  async kodDogrula(girisBileti: string, kod: string, istemci: Istemci, b: IstekBaglami): Promise<{ belirtec: string; kullanici: OturumKullanicisi; maxAgeSn: number }> {
    await this.sinirDenetle("kod_ip", b.ip, b);
    const deneme = await this.d.oturum.kodDenemesi(sha256(girisBileti), "giris", this.ayar.kodDenemeSiniri);
    if (!deneme) {
      await this.denetim("oturum.kod_hatasi", b, { sonra: { deneme: null } });
      throw new UygulamaHatasi("KOD_GECERSIZ", {});
    }
    // Bu deneme de hata sayılarak toplanır: sınır doluysa doğru kod bile değerlendirilmez, kayan pencere paralelde de aşılmaz.
    const { limit, pencereSn } = this.ayar.kodHataSiniri;
    const { hata } = await this.d.oturum.kodHataDurumu(deneme.kullaniciId, "giris", limit, pencereSn);
    if (hata > limit || !ozetlerEsit(kodOzeti(girisBileti, kod), deneme.kodOzet)) {
      await this.denetim("oturum.kod_hatasi", b, { aktorId: deneme.kullaniciId, sonra: { deneme: deneme.denemeSayisi } });
      if (hata >= limit) await this.denetim("oturum.kod_kilitlendi", b, { aktorId: deneme.kullaniciId, sonra: { hata, pencereSn } });
      throw new UygulamaHatasi("KOD_GECERSIZ", {});
    }

    const belirtec = rastgeleBelirtec();
    const sonuc = await withTransaction(this.sql, async (tx) => {
      if (!(await this.d.oturum.kodTuket(deneme.kodId, tx))) return { neden: "kod_yarisi" } as const;
      // Önce hesap satırı kilitlenir (UPDATE): durum/rol değişikliği bu işlemle sıralanır, iptal tetikleyicisini
      // kaçıran yeni oturum doğamaz. Durum ve rol kilit altında okunur.
      await this.d.oturum.sonGirisIsaretle(deneme.kullaniciId, tx);
      const ozet = await this.d.oturum.kullaniciOzeti(deneme.kullaniciId, tx);
      const kullanici = ozet && kullaniciGovdesi(ozet.id, ozet.ad, ozet.soyad, ozet);
      if (!kullanici) return { neden: "hesap_durumu" } as const;
      // Kanal kilit altında yeniden çözülür: gönderimden sonra hedef kapandıysa (bağ kopması, 18 yaş) oturum doğmaz.
      const hedef = await this.d.oturum.kodHedefiCoz(deneme.kullaniciId, tx);
      if (!hedef) return { neden: "kod_hedefi_yok" } as const;
      const maxAgeSn = this.oturumSuresi(istemci, kullanici.hesapTuru);
      const { id } = await this.d.oturum.oturumOlustur({
        kullaniciId: deneme.kullaniciId, belirtecOzet: sha256(belirtec), istemci, cihaz: b.cihaz, ip: b.ip, sureSn: maxAgeSn,
        kodKanali: hedef.kanal,
      }, tx);
      await this.d.denetim.ekle({
        eylem: "oturum.giris_basarili", aktorId: deneme.kullaniciId, nesneTur: "oturum", nesneId: id,
        sonra: { istemci, kanal: hedef.kanal }, ip: b.ip, cihaz: b.cihaz, istekId: b.istekId,
      }, tx);
      // Sayaçlar yalnız TAM başarıda iner: parolayı bilen biri yeni kod üreterek hesap sınırını sıfırlayamaz.
      // Başarılı kod denemesi IP bütçesini tüketmez (okul NAT'ı); yalnız başarısız denemeler birikir.
      if (deneme.eposta) {
        const e = epostaNormalizeEt(deneme.eposta);
        await this.d.oturum.sinirSifirla("giris_hesap", sha256(e), tx);
        await this.d.oturum.sinirSifirla("giris_hesap_ip", sha256(hesapIpAnahtari(e, b.ip)), tx);
      }
      await this.d.oturum.sinirAzalt("giris_ip", sha256(b.ip), tx);
      await this.d.oturum.sinirAzalt("kod_ip", sha256(b.ip), tx);
      return { kullanici, maxAgeSn };
    });
    if ("neden" in sonuc) {
      // Paralel doğru kodu kaybeden istek ve kod adımında geçersizleşen hesap da iz bırakır (işlem geri alındıktan sonra).
      await this.denetim("oturum.kod_hatasi", b, { aktorId: deneme.kullaniciId, sonra: { neden: sonuc.neden } });
      throw new UygulamaHatasi("KOD_GECERSIZ", {});
    }
    return { belirtec, kullanici: sonuc.kullanici, maxAgeSn: sonuc.maxAgeSn };
  }

  /**
   * POST /oturum/davet-kabul. Bilinmeyen, süresi dolmuş, kullanılmış belirteç ve pasif hesap aynı 401; neden yalnız denetimde.
   * Parola politikası belirteç doğrulandıktan sonra denetlenir: geçersiz belirteçte yanıt parolaya bağlı değildir.
   * Parola özeti işlem dışında üretilir (64 MiB, yüzlerce ms): satır kilidi bu sürece taşınmaz.
   */
  async davetKabul(belirtec: string, parola: string, b: IstekBaglami): Promise<void> {
    await this.sinirDenetle("davet_ip", b.ip, b);
    const ozet = sha256(belirtec);
    const davet = await this.d.personel.davetOku(ozet);
    const reddet = async (neden: string, kullaniciId?: string): Promise<never> => {
      await this.denetim("oturum.davet_basarisiz", b, { nesneId: kullaniciId, sonra: { neden } });
      throw new UygulamaHatasi("DAVET_GECERSIZ", {});
    };
    if (!davet) return reddet("bilinmeyen");
    const neden = davet.kullanildi ? "kullanilmis"
      : davet.suresiDoldu ? "suresi_dolmus"
      : davet.hesapDurumu !== "davet_bekliyor" || davet.hesapSilindi ? "hesap_durumu"
      : null;
    if (neden) return reddet(neden, davet.kullaniciId);

    const kural = parolaPolitikaIhlali(parola, davet.eposta);
    if (kural) throw new UygulamaHatasi("DOGRULAMA_HATASI", { alanlar: ["parola"], kural });
    const parolaOzeti = await parolaOzetle(parola);

    const yaris = await withTransaction(this.sql, async (tx) => {
      const hesap = await this.d.personel.hesapKilitle(davet.kullaniciId, tx);
      if (!hesap || hesap.silindi || hesap.durum !== "davet_bekliyor") return "hesap_durumu";
      if (!(await this.d.personel.davetTuket(ozet, tx))) return "kullanilmis";
      await this.d.personel.davetKabulEt(davet.kullaniciId, parolaOzeti, tx);
      await this.d.denetim.ekle({
        eylem: "personel.davet_kabul", aktorId: davet.kullaniciId, nesneTur: "kullanici", nesneId: davet.kullaniciId,
        sonra: { durum: "aktif" }, ip: b.ip, cihaz: b.cihaz, istekId: b.istekId,
      }, tx);
      return null;
    });
    if (yaris) await reddet(yaris, davet.kullaniciId);
  }

  // ---- Şifre değiştirme ve yenileme (ekip/kararlar/16_acilis_eksikleri.md) ----

  /** Kod gönderimi geçici kapalıysa (GIRIS_KODU_KAPALI=1, e-posta sunucusu yok) kodla yenileme de kapalıdır: gitmeyecek kod için kişiyi bekletmeyiz. */
  get parolaKoduAcik(): boolean {
    return this.ayar.kodAdimiKapali !== true;
  }

  /**
   * Şifre yenileme kodu ister. Yanıt ve süresi hesabın varlığına bağlı değildir: hesap araması ve gönderim `is` içinde yanıttan SONRA biter, bilet her zaman üretilir.
   * Kod yalnız hesabın kendi hedefine gider; veli numarasına giden 13-17 hesap ve iletişimi personelce yeni değişmiş hesap yönetimin bağlantısını kullanır.
   */
  async parolaKoduIste(eposta: string, b: IstekBaglami): Promise<{ bilet: string; is: Promise<void> }> {
    if (!this.parolaKoduAcik) throw new UygulamaHatasi("BULUNAMADI", {});
    const e = epostaNormalizeEt(eposta);
    await this.sinirDenetle("parola_ip", b.ip, b);
    await this.sinirDenetle("parola_hesap", e, b, { epostaOzet: sha256(e) });
    const bilet = rastgeleBelirtec();
    const is = this.parolaKoduGonder(e, bilet, b).catch(() => { b.gunluk.error({ amac: "parola" }, "sifre yenileme kodu gonderilemedi"); });
    return { bilet, is };
  }

  private async parolaKoduGonder(e: string, bilet: string, b: IstekBaglami): Promise<void> {
    const k = await this.d.kullanici.epostaIleBul(e);
    const hedef = k ? await this.d.oturum.kodHedefiCoz(k.id) : null;
    const { limit, pencereSn } = this.ayar.parolaKodHataSiniri;
    const neden = !k ? "bilinmeyen_eposta"
      : k.roller.length === 0 ? "rolsuz"
      : !(await this.d.oturum.parolaKoduAcikMi(k.id)) ? "hesap_durumu"
      : !hedef || hedef.kanal !== "kendi" ? "kod_hedefi_yok"
      : !this.hedefVar(k, hedef) ? (this.gonderici.hedefYokNedeni ?? "telefon_yok")
      : (await this.d.oturum.kodHataDurumu(k.id, "parola", limit, pencereSn)).kilitKalanSn !== null ? "kod_kilidi"
      : null;
    if (neden || !k || !hedef) {
      await this.denetim("oturum.parola_kodu_gonderilmedi", b, { nesneId: k?.id, sonra: { neden, epostaOzet: k ? undefined : sha256(e) } });
      return;
    }
    const kod = kodUret();
    const bitisAt = await this.d.oturum.kodOlustur({ kullaniciId: k.id, amac: "parola", biletOzet: sha256(bilet), kodOzet: kodOzeti(bilet, kod), sureSn: this.ayar.kodSuresiSn });
    let gitti = true;
    try {
      await this.gonderici.gonder({ kullaniciId: k.id, telefon: hedef.telefon, eposta: k.eposta, kanal: hedef.kanal, kod, amac: "parola", bitisAt }, b.gunluk);
    } catch {
      gitti = false;
      b.gunluk.error({ kullaniciId: k.id, amac: "parola" }, "dogrulama kodu gonderilemedi");
    }
    await this.denetim(gitti ? "oturum.parola_kodu_gonderildi" : "oturum.parola_kodu_gonderilmedi", b, { nesneId: k.id, sonra: gitti ? { kanal: hedef.kanal } : { neden: "gonderim_hatasi" } });
  }

  private parolaKuraliDenetle(parola: string, eposta: string | null): void {
    const kural = parolaPolitikaIhlali(parola, eposta);
    if (kural) throw new UygulamaHatasi("DOGRULAMA_HATASI", { alanlar: ["parola"], kural });
  }

  /**
   * Kodla yeni şifre. Yanlış, süresi geçmiş, tükenmiş kod ve bilinmeyen bilet aynı 401. E-postaya bağlı olmayan politika koddan ÖNCE denetlenir
   * (zayıf şifre deneme hakkı yakmaz, yanıt hesaba bağlı değildir); e-postaya bağlı kural yalnız doğru koddan sonra. Hesabın tüm oturumları kapanır, oturum AÇILMAZ.
   */
  async parolaYenile(bilet: string, kod: string, parola: string, b: IstekBaglami): Promise<void> {
    await this.sinirDenetle("parola_ip", b.ip, b);
    this.parolaKuraliDenetle(parola, null);
    const reddet = async (sonra: Record<string, unknown>, kullaniciId?: string): Promise<never> => {
      await this.denetim("oturum.parola_yenileme_basarisiz", b, { nesneId: kullaniciId, sonra: { yol: "kod", ...sonra } });
      throw new UygulamaHatasi("KOD_GECERSIZ", {});
    };
    const deneme = this.parolaKoduAcik ? await this.d.oturum.kodDenemesi(sha256(bilet), "parola", this.ayar.kodDenemeSiniri) : null;
    if (!deneme) return reddet({ neden: "bilinmeyen" });
    const { limit, pencereSn } = this.ayar.parolaKodHataSiniri;
    const { hata } = await this.d.oturum.kodHataDurumu(deneme.kullaniciId, "parola", limit, pencereSn);
    if (hata > limit || !ozetlerEsit(kodOzeti(bilet, kod), deneme.kodOzet)) return reddet({ neden: "kod", deneme: deneme.denemeSayisi }, deneme.kullaniciId);
    this.parolaKuraliDenetle(parola, deneme.eposta);

    const parolaOzeti = await parolaOzetle(parola);
    const neden = await withTransaction(this.sql, async (tx) => {
      // Hesap satırı önce kilitlenir: iletişim değişikliği, pasifleştirme ve ikinci yenileme bu işlemle sıralanır.
      await this.d.personel.hesapKilitle(deneme.kullaniciId, tx);
      if (!(await this.d.oturum.kodTuket(deneme.kodId, tx))) return "kod_yarisi";
      if (!(await this.d.oturum.parolaKoduAcikMi(deneme.kullaniciId, tx))) return "hesap_durumu";
      if (!(await this.d.oturum.parolaYaz({ kullaniciId: deneme.kullaniciId, parolaOzeti }, tx))) return "hesap_durumu";
      await this.girisSayaclariniSifirla(deneme.eposta, b, tx);
      await this.denetim("oturum.parola_yenilendi", b, { aktorId: deneme.kullaniciId, sonra: { yol: "kod" } }, tx);
      return null;
    });
    if (neden) return reddet({ neden }, deneme.kullaniciId);
  }

  /** Eski şifreyi deneye deneye sınıra takılan kişi yeni şifresiyle hemen girebilsin. Yalnız bu IP'nin hesap sayacı; tam hesap ve IP sayaçları kalır. */
  private async girisSayaclariniSifirla(eposta: string | null, b: IstekBaglami, tx: Baglam): Promise<void> {
    if (eposta) await this.d.oturum.sinirSifirla("giris_hesap_ip", sha256(hesapIpAnahtari(epostaNormalizeEt(eposta), b.ip)), tx);
  }

  /** Yönetimin ürettiği tek kullanımlık bağlantıyla yeni şifre. Davet kabulüyle aynı kalıp: geçersizliğin nedeni yalnız denetimde. */
  async parolaBaglantisiKullan(belirtec: string, parola: string, b: IstekBaglami): Promise<void> {
    await this.sinirDenetle("parola_ip", b.ip, b);
    const ozet = sha256(belirtec);
    const reddet = async (neden: string, kullaniciId?: string): Promise<never> => {
      await this.denetim("oturum.parola_yenileme_basarisiz", b, { nesneId: kullaniciId, sonra: { yol: "baglanti", neden } });
      throw new UygulamaHatasi("DAVET_GECERSIZ", {});
    };
    const p = await this.d.oturum.parolaBaglantisiOku(ozet);
    if (!p) return reddet("bilinmeyen");
    const neden = p.kullanildi ? "kullanilmis"
      : p.suresiDoldu ? "suresi_dolmus"
      : p.hesapDurumu !== "aktif" || p.hesapSilindi ? "hesap_durumu"
      // Bağlantı üretildikten sonra personel rolü verilmiş hesap: bağlantı personel hesabını açamaz.
      : p.personelMi ? "personel_hesabi"
      : null;
    if (neden) return reddet(neden, p.kullaniciId);
    this.parolaKuraliDenetle(parola, p.eposta);
    const parolaOzeti = await parolaOzetle(parola);
    const yaris = await withTransaction(this.sql, async (tx) => {
      await this.d.personel.hesapKilitle(p.kullaniciId, tx);
      if (!(await this.d.oturum.parolaBaglantisiTuket(ozet, tx))) return "kullanilmis";
      if (((await this.d.oturum.kullaniciOzeti(p.kullaniciId, tx))?.personelRoller.length ?? 1) > 0) return "personel_hesabi";
      if (!(await this.d.oturum.parolaYaz({ kullaniciId: p.kullaniciId, parolaOzeti }, tx))) return "hesap_durumu";
      await this.girisSayaclariniSifirla(p.eposta, b, tx);
      await this.denetim("oturum.parola_yenilendi", b, { aktorId: p.kullaniciId, sonra: { yol: "baglanti" } }, tx);
      return null;
    });
    if (yaris) return reddet(yaris, p.kullaniciId);
  }

  /** Oturum içi değiştirme: mevcut şifre zorunlu, bu oturum açık kalır, hesabın diğer oturumları kapanır. */
  async parolaDegistir(k: OturumKimligi, mevcut: string, yeni: string, b: IstekBaglami): Promise<void> {
    await this.sinirDenetle("yeniden_hesap", k.kullaniciId, b, { aktorId: k.kullaniciId });
    const eskiOzet = await this.d.oturum.parolaOzeti(k.kullaniciId);
    if (!(await parolaDogrula(mevcut, eskiOzet ?? (await this.sahteOzet))) || !eskiOzet) {
      await this.denetim("oturum.parola_degistirme_basarisiz", b, { aktorId: k.kullaniciId });
      throw new UygulamaHatasi("GIRIS_BASARISIZ", {});
    }
    this.parolaKuraliDenetle(yeni, (await this.profil(k)).eposta);
    if (await parolaDogrula(yeni, eskiOzet)) throw new UygulamaHatasi("DOGRULAMA_HATASI", { alanlar: ["parola"], kural: PAROLA_AYNI });
    const parolaOzeti = await parolaOzetle(yeni);
    await withTransaction(this.sql, async (tx) => {
      if (!(await this.d.oturum.parolaYaz({ kullaniciId: k.kullaniciId, parolaOzeti, eskiOzet, haricOturumId: k.oturumId }, tx))) throw new UygulamaHatasi("CAKISMA", {});
      await this.d.oturum.sinirSifirla("yeniden_hesap", sha256(k.kullaniciId), tx);
      await this.denetim("oturum.parola_degisti", b, { aktorId: k.kullaniciId }, tx);
    });
  }

  /** İstekten gerçek oturum kimliği. Süresi geçmiş, iptal edilmiş, aktif olmayan veya rolsüz: null. */
  async kimlikCoz(istek: FastifyRequest): Promise<OturumKimligi | null> {
    const belirtec = belirtecCikar(istek);
    if (!belirtec) return null;
    const o = await this.d.oturum.oturumCoz(sha256(belirtec), this.ayar.yenidenDogrulamaSn);
    if (!o) return null;
    const kullanici = kullaniciGovdesi(o.kullaniciId, o.ad, o.soyad, o);
    if (!kullanici) return null;
    return {
      kullaniciId: o.kullaniciId,
      turler: o.turler as HesapTuru[],
      personelRolleri: o.personelRoller as PersonelRolu[],
      izinler: o.izinler,
      oturumId: o.oturumId,
      yenidenDogrulamaGecerli: o.yenidenDogrulamaGecerli,
      kullanici,
    };
  }

  /** Oturum sahibinin kendi bilgisi. Hesap arada silindiyse oturum da geçersizdir. */
  async profil(k: OturumKimligi): Promise<HesapProfili> {
    const p = await this.d.kullanici.profil(k.kullaniciId);
    if (!p) throw new UygulamaHatasi("OTURUM_YOK", {});
    return p;
  }

  /** İptal ve denetim tek işlemde: denetim yazılamazsa oturum açık kalır, istek 500 döner. */
  async cikis(k: OturumKimligi, b: IstekBaglami): Promise<void> {
    await withTransaction(this.sql, async (tx) => {
      await this.d.oturum.oturumIptal(k.oturumId, tx);
      await this.denetim("oturum.cikis", b, { aktorId: k.kullaniciId }, tx);
    });
  }

  /** Hesabın açık oturumları: kullanıcı tanımadığı cihazı görebilsin. Yalnız kendi hesabı. */
  async acikOturumlar(k: OturumKimligi): Promise<AcikOturum[]> {
    return (await this.d.oturum.acikOturumlar(k.kullaniciId)).map((o) => ({ ...o, buOturum: o.id === k.oturumId }));
  }

  /** Bu oturum dışındakileri kapatır. Yalnız yetki azaltır: yeniden doğrulama istenmez, yinelenebilir. */
  async digerOturumlariKapat(k: OturumKimligi, b: IstekBaglami): Promise<number> {
    return withTransaction(this.sql, async (tx) => {
      const kapatilan = await this.d.oturum.digerOturumlariIptal(k.kullaniciId, k.oturumId, tx);
      if (kapatilan > 0) await this.denetim("oturum.digerleri_kapatildi", b, { aktorId: k.kullaniciId, sonra: { kapatilan } }, tx);
      return kapatilan;
    });
  }

  /** Parola başarılıysa YALNIZ bu oturum için süre başlar. Hak, sayaç ve denetim tek işlemde: denetimsiz hak açılmaz. */
  async yenidenDogrula(k: OturumKimligi, parola: string, b: IstekBaglami): Promise<void> {
    await this.sinirDenetle("yeniden_hesap", k.kullaniciId, b, { aktorId: k.kullaniciId });
    const ozet = await this.d.oturum.parolaOzeti(k.kullaniciId);
    if (!(await parolaDogrula(parola, ozet ?? (await this.sahteOzet))) || !ozet) {
      await this.denetim("oturum.yeniden_dogrulama_basarisiz", b, { aktorId: k.kullaniciId });
      throw new UygulamaHatasi("GIRIS_BASARISIZ", {});
    }
    await withTransaction(this.sql, async (tx) => {
      await this.d.oturum.yenidenDogrulamaIsaretle(k.oturumId, tx);
      await this.d.oturum.sinirSifirla("yeniden_hesap", sha256(k.kullaniciId), tx);
      await this.denetim("oturum.yeniden_dogrulama_basarili", b, { aktorId: k.kullaniciId }, tx);
    });
  }
}
