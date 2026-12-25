import { bildirimAboneligiBirakSemasi, bildirimAboneligiSemasi, bildirimSuzgecSemasi, bildirimTercihiSemasi, UygulamaHatasi, type BildirimAyarlari, type BildirimGorunumu, type BildirimListesi } from "@akademi/shared";
import type { IslemBaglami } from "../../cekirdek/baglam";
import { type AktorIslemi, aktorIslemiKur } from "../../cekirdek/db/aktor";
import type { Sql } from "../../cekirdek/db/baglanti";
import { kimlikCoz } from "../../cekirdek/kimlik-coz";
import type { Depolar } from "../../depolar";
import type { BildirimKaydi } from "./tipler";

const gorunum = (k: BildirimKaydi): BildirimGorunumu => ({
  id: k.id, olay: k.olay, baslik: k.baslik, metin: k.metin, hedefYol: k.hedefYol, olusmaAt: k.olusmaAt.toISOString(), okunduAt: k.okunduAt ? k.okunduAt.toISOString() : null,
});

/**
 * Bildirim merkezi (Faz 3 dilim 1). İzin aranmaz: her oturum açmış hesap (yönetim, öğretmen, öğrenci, veli) kendi bildirimini görür; kaynak sahipliği her sorguda
 * `alici_id = aktör` ve RLS ile sağlanır. Başkasının bildirimi bilinmeyenle aynı 404 (varlık sızmaz). Okundu işareti doğal olarak idempotenttir.
 * Denetim kaydı yok: kişisel okuma durumu, para/hak/yetki değildir.
 */
export class BildirimServisi {
  private readonly islem: AktorIslemi;
  constructor(sql: Sql, private readonly d: Pick<Depolar, "bildirim">, private readonly kanal: { cihazAnahtari: string | null; epostaKanali: boolean } = { cihazAnahtari: null, epostaKanali: false }) {
    this.islem = aktorIslemiKur(sql);
  }

  async listele(sorgu: unknown, b: IslemBaglami): Promise<BildirimListesi> {
    const s = bildirimSuzgecSemasi.parse(sorgu);
    return this.islem(b, async (tx) => {
      const satirlar = await this.d.bildirim.listele({ aliciId: b.aktorId, yalnizOkunmamis: s.okunmamis, limit: s.limit, oncesi: s.oncesi ?? null }, tx);
      const okunmamisSayisi = await this.d.bildirim.okunmamisSayisi(b.aktorId, tx);
      const son = satirlar[satirlar.length - 1];
      return { bildirimler: satirlar.map(gorunum), okunmamisSayisi, sonraki: satirlar.length === s.limit && son ? son.olusmaAt.toISOString() : null };
    });
  }

  async ayarlar(b: IslemBaglami): Promise<BildirimAyarlari> {
    return this.islem(b, async (tx) => ({ ...this.kanal, eposta: await this.d.bildirim.epostaAcik(tx) }));
  }

  /** Abonelik oturuma bağlanır: çıkış yapılınca ya da oturum kapatılınca bu cihaza iletim kendiliğinden durur. Aynı istek yinelenebilir. */
  async aboneOl(govde: unknown, oturumId: string | undefined, b: IslemBaglami): Promise<{ tamam: true }> {
    const g = bildirimAboneligiSemasi.parse(govde);
    if (!this.kanal.cihazAnahtari) throw new UygulamaHatasi("DOGRULAMA_HATASI", { kural: "BILDIRIM_KANALI_KAPALI" });
    if (!oturumId) throw new UygulamaHatasi("OTURUM_YOK", {});
    await this.islem(b, (tx) => this.d.bildirim.aboneOl({ oturumId, ...g }, tx));
    return { tamam: true };
  }

  async abonelikBirak(govde: unknown, b: IslemBaglami): Promise<{ tamam: true }> {
    const g = bildirimAboneligiBirakSemasi.parse(govde);
    await this.islem(b, (tx) => this.d.bildirim.abonelikBirak(g.adres, tx));
    return { tamam: true };
  }

  async tercihYaz(govde: unknown, b: IslemBaglami): Promise<BildirimAyarlari> {
    const g = bildirimTercihiSemasi.parse(govde);
    await this.islem(b, (tx) => this.d.bildirim.epostaYaz(g.eposta, tx));
    return { ...this.kanal, eposta: g.eposta };
  }

  async okunduYap(idHam: string, b: IslemBaglami): Promise<{ okunmamisSayisi: number }> {
    const id = kimlikCoz(idHam);
    return this.islem(b, async (tx) => {
      if (!(await this.d.bildirim.okunduYap(id, b.aktorId, tx))) throw new UygulamaHatasi("BULUNAMADI", {});
      return { okunmamisSayisi: await this.d.bildirim.okunmamisSayisi(b.aktorId, tx) };
    });
  }

  async tumunuOkunduYap(b: IslemBaglami): Promise<{ isaretlenen: number; okunmamisSayisi: number }> {
    return this.islem(b, async (tx) => {
      const isaretlenen = await this.d.bildirim.tumunuOkunduYap(b.aktorId, tx);
      return { isaretlenen, okunmamisSayisi: await this.d.bildirim.okunmamisSayisi(b.aktorId, tx) };
    });
  }
}
