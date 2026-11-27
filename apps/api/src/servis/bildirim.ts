import { bildirimSuzgecSemasi, UygulamaHatasi, type BildirimGorunumu, type BildirimListesi } from "@akademi/shared";
import { aktorIslemiKur, type AktorIslemi } from "../db/aktor";
import type { Sql } from "../db/baglanti";
import type { BildirimKaydi, Depolar } from "../depo";
import type { IslemBaglami } from "./baglam";
import { kimlikCoz } from "./personel";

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
  constructor(sql: Sql, private readonly d: Pick<Depolar, "bildirim">) {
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
