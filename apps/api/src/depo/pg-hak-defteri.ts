import postgres from "postgres";
import { satirGecerliMi, UygulamaHatasi } from "@akademi/shared";
import { withTransaction, type Baglam, type Sql, type TransactionSql } from "../db/baglanti";
import type {
  HakDefteriDeposu, HakHarcamaGirdisi, HakHarcamaSonucu, HakSatiriGirdisi, HakSatiriKaydi,
} from "./arayuzler";

interface SatirSatiri {
  id: string; ogrenci_paketi_id: string; tur: HakSatiriKaydi["tur"]; adet: number;
  neden: string | null; randevu_id: string | null;
}
const kayda = (r: SatirSatiri): HakSatiriKaydi => ({
  id: r.id, ogrenciPaketiId: r.ogrenci_paketi_id, tur: r.tur, adet: r.adet, neden: r.neden, randevuId: r.randevu_id,
});

/** PostgreSQL hatasını sözleşme hata koduna çevirir (veritabanı kısıtları ikinci kilittir). */
function hataCevir(e: unknown, paketId?: string): never {
  if (e instanceof postgres.PostgresError) {
    // trigger paket.hak_bakiye_negatif_olmasin ve CHECK ihlali
    if (e.code === "23514") {
      if (/bakiye/i.test(e.message)) throw new UygulamaHatasi("BAKIYE_YETERSIZ", paketId ? { ogrenciPaketiId: paketId } : {});
      throw new UygulamaHatasi("DOGRULAMA_HATASI", {});
    }
    if (e.code === "23505") throw new UygulamaHatasi("CAKISMA", { kisit: e.constraint_name ?? null });
    if (e.code === "23503") throw new UygulamaHatasi("BULUNAMADI", {});
  }
  throw e;
}

export class PgHakDefteriDeposu implements HakDefteriDeposu {
  constructor(private readonly sql: Sql) {}

  private b(baglam?: Baglam): Baglam {
    return baglam ?? this.sql;
  }

  async bakiye(ogrenciPaketiId: string, baglam?: Baglam): Promise<number> {
    const sql = this.b(baglam);
    const [r] = await sql<{ bakiye: number }[]>`
      SELECT bakiye::int AS bakiye FROM paket.hak_bakiye WHERE ogrenci_paketi_id = ${ogrenciPaketiId}`;
    if (!r) throw new UygulamaHatasi("BULUNAMADI", { ogrenciPaketiId });
    return r.bakiye;
  }

  async satirEkle(g: HakSatiriGirdisi, baglam?: Baglam): Promise<HakSatiriKaydi> {
    const sql = this.b(baglam);
    // İşaret sözleşmesi (packages/shared hak-defteri.ts) DB CHECK ile aynıdır; ihlal veritabanına gitmeden reddedilir.
    if (!satirGecerliMi({ tur: g.tur, adet: g.adet })) throw new UygulamaHatasi("DOGRULAMA_HATASI", {});
    try {
      const [r] = await sql<SatirSatiri[]>`
        INSERT INTO paket.hak_defteri
          (ogrenci_paketi_id, tur, adet, tutar_kurus, neden, randevu_id, odeme_id, iptal_id,
           gecerlilik_bitis, olusturan_id, idem_anahtari)
        VALUES (${g.ogrenciPaketiId}, ${g.tur}, ${g.adet}, ${g.tutarKurus ?? null}, ${g.neden ?? null},
                ${g.randevuId ?? null}, ${g.odemeId ?? null}, ${g.iptalId ?? null},
                ${g.gecerlilikBitis ?? null}, ${g.olusturanId ?? null}, ${g.idemAnahtari ?? null})
        RETURNING id, ogrenci_paketi_id, tur, adet, neden, randevu_id`;
      return kayda(r!);
    } catch (e) {
      return hataCevir(e, g.ogrenciPaketiId);
    }
  }

  async hakHarca(g: HakHarcamaGirdisi, baglam?: Baglam): Promise<HakHarcamaSonucu> {
    return withTransaction(this.b(baglam), async (tx) => {
      // Paket satırını kilitle: aynı pakette eşzamanlı harcamalar sıraya girer.
      const [paket] = await tx<{ durum: string; bitis_at: Date }[]>`
        SELECT durum, bitis_at FROM paket.ogrenci_paketi WHERE id = ${g.ogrenciPaketiId} FOR UPDATE`;
      if (!paket) throw new UygulamaHatasi("BULUNAMADI", { ogrenciPaketiId: g.ogrenciPaketiId });
      return this.harcaKilitli(tx, g, paket);
    });
  }

  private async harcaKilitli(
    tx: TransactionSql, g: HakHarcamaGirdisi, paket: { durum: string; bitis_at: Date },
  ): Promise<HakHarcamaSonucu> {
    if (paket.durum !== "aktif" || paket.bitis_at.getTime() <= Date.now()) {
      throw new UygulamaHatasi("BAKIYE_YETERSIZ", { ogrenciPaketiId: g.ogrenciPaketiId, neden: "paket_gecersiz" });
    }
    const [tekrar] = await tx`
      SELECT 1 FROM paket.hak_defteri WHERE randevu_id = ${g.randevuId} AND tur = 'kullanildi'`;
    if (tekrar) throw new UygulamaHatasi("CAKISMA", { randevuId: g.randevuId });
    const [b] = await tx<{ bakiye: number }[]>`
      SELECT COALESCE(sum(adet), 0)::int AS bakiye FROM paket.hak_defteri WHERE ogrenci_paketi_id = ${g.ogrenciPaketiId}`;
    const mevcut = b?.bakiye ?? 0;
    if (mevcut < 1) throw new UygulamaHatasi("BAKIYE_YETERSIZ", { ogrenciPaketiId: g.ogrenciPaketiId, bakiye: mevcut });
    try {
      const [r] = await tx<{ id: string }[]>`
        INSERT INTO paket.hak_defteri (ogrenci_paketi_id, tur, adet, randevu_id, olusturan_id)
        VALUES (${g.ogrenciPaketiId}, 'kullanildi', -1, ${g.randevuId}, ${g.olusturanId ?? null})
        RETURNING id`;
      return { satirId: r!.id, kalanBakiye: mevcut - 1 };
    } catch (e) {
      return hataCevir(e, g.ogrenciPaketiId);
    }
  }

  async ogrenciIcinHakHarca(
    g: { ogrenciId: string; randevuId: string; simdi?: Date; olusturanId?: string | null },
    baglam?: Baglam,
  ) {
    return withTransaction(this.b(baglam), async (tx) => {
      const simdi = g.simdi ?? new Date();
      // Bitişi en yakın önce; hepsi sabit sırada kilitlenir (ölümcül kilit olmasın).
      const paketler = await tx<{ id: string; durum: string; bitis_at: Date }[]>`
        SELECT id, durum, bitis_at FROM paket.ogrenci_paketi
        WHERE ogrenci_id = ${g.ogrenciId} AND durum = 'aktif' AND baslangic_at <= ${simdi} AND bitis_at > ${simdi}
        ORDER BY bitis_at, id FOR UPDATE`;
      for (const p of paketler) {
        const [b] = await tx<{ bakiye: number }[]>`
          SELECT COALESCE(sum(adet), 0)::int AS bakiye FROM paket.hak_defteri WHERE ogrenci_paketi_id = ${p.id}`;
        if ((b?.bakiye ?? 0) >= 1) {
          const s = await this.harcaKilitli(tx, { ogrenciPaketiId: p.id, randevuId: g.randevuId, olusturanId: g.olusturanId }, p);
          return { ...s, ogrenciPaketiId: p.id };
        }
      }
      throw new UygulamaHatasi("BAKIYE_YETERSIZ", { ogrenciId: g.ogrenciId });
    });
  }

  async satirlar(ogrenciPaketiId: string, baglam?: Baglam): Promise<HakSatiriKaydi[]> {
    const rows = await this.b(baglam)<SatirSatiri[]>`
      SELECT id, ogrenci_paketi_id, tur, adet, neden, randevu_id FROM paket.hak_defteri
      WHERE ogrenci_paketi_id = ${ogrenciPaketiId} ORDER BY olusma_at, id`;
    return rows.map(kayda);
  }
}
