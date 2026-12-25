import type { Baglam, Sql } from "../../cekirdek/db/baglanti";
import type { IceAktarimDeposu, IceAktarimGecmisKaydi, IceAktarimGirdisi } from "./tipler";

/** Yalnız sayılar, kimlikler ve dosya özeti; satır verisi (ad, telefon, e-posta) bu arayüze hiç girmez (KVKK). */
export class PgIceAktarimDeposu implements IceAktarimDeposu {
  constructor(private readonly sql: Sql) {}

  private b(baglam?: Baglam): Baglam {
    return baglam ?? this.sql;
  }

  async ekle(g: IceAktarimGirdisi, baglam?: Baglam): Promise<{ id: string }> {
    const [r] = await this.b(baglam)<{ id: string }[]>`
      INSERT INTO sistem.ice_aktarim_kaydi (tur, asama, dosya_ozet, dosya_bayt, toplam, gecerli, hatali, olusturan_id)
      VALUES (${g.tur}, ${g.asama}, ${g.dosyaOzet}, ${g.dosyaBayt}, ${g.toplam}, ${g.gecerli}, ${g.hatali}, ${g.olusturanId})
      RETURNING id`;
    return { id: r!.id };
  }

  async paketTanimlari(baglam?: Baglam): Promise<Array<{ id: string; kod: string; dersSayisi: number }>> {
    const satirlar = await this.b(baglam)<{ id: string; kod: string; ders_sayisi: number }[]>`
      SELECT id, kod, ders_sayisi FROM paket.paket_tanimi WHERE aktif AND brans_id IS NOT NULL`;
    return satirlar.map((r) => ({ id: r.id, kod: r.kod, dersSayisi: r.ders_sayisi }));
  }

  async nesneEkle(kayitId: string, ogrenciId: string, baglam?: Baglam): Promise<void> {
    await this.b(baglam)`INSERT INTO sistem.ice_aktarim_nesne (kayit_id, ogrenci_id) VALUES (${kayitId}, ${ogrenciId})`;
  }

  async paketAc(g: { kayitId: string; ogrenciId: string; tanimId: string; kalan: number; bitis: string }, baglam?: Baglam): Promise<string> {
    // Bitiş günün sonu (Türkiye saati): "2027-03-01" tarihi o gün boyunca geçerlidir.
    const [r] = await this.b(baglam)<{ id: string }[]>`
      SELECT paket.ice_aktar_paket(${g.kayitId}, ${g.ogrenciId}, ${g.tanimId}, ${g.kalan}, (${g.bitis}::date + 1)::timestamp AT TIME ZONE 'Europe/Istanbul') AS id`;
    return r!.id;
  }

  async iptalEt(kayitId: string, baglam?: Baglam): Promise<{ id: string; ogrenciSayisi: number }> {
    const sql = this.b(baglam);
    const [say] = await sql<{ n: number }[]>`SELECT count(*)::int AS n FROM sistem.ice_aktarim_nesne WHERE kayit_id = ${kayitId}`;
    const [r] = await sql<{ id: string }[]>`SELECT paket.ice_aktarim_iptal(${kayitId}) AS id`;
    return { id: r!.id, ogrenciSayisi: say!.n };
  }

  async gecmis(baglam?: Baglam): Promise<IceAktarimGecmisKaydi[]> {
    const satirlar = await this.b(baglam)<{ id: string; asama: "uygulandi" | "iptal"; toplam: number; olusma_at: Date; iptal_edildi: boolean }[]>`
      SELECT k.id, k.asama, k.toplam, k.olusma_at,
             (k.asama = 'uygulandi' AND EXISTS (SELECT 1 FROM sistem.ice_aktarim_kaydi i WHERE i.asama = 'iptal' AND i.kaynak_id = k.id)) AS iptal_edildi
      FROM sistem.ice_aktarim_kaydi k WHERE k.asama IN ('uygulandi', 'iptal') ORDER BY k.olusma_at DESC LIMIT 50`;
    return satirlar.map((r) => ({ id: r.id, asama: r.asama, toplam: r.toplam, olusmaAt: r.olusma_at, iptalEdildi: r.iptal_edildi }));
  }
}
