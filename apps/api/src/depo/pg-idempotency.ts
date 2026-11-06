import type { Sql } from "../db/baglanti";
import {
  TAMAMLANMIS_KAYIT_SURESI_MS, UCUS_KILIDI_SURESI_MS, type IdempotencyDeposu, type KapmaSonucu, type KayitliYanit,
} from "../idempotency";
import { uretimOrtamiMi } from "../oturum/kod-gonderici";
import { govdeCoz, govdeSifrele, sifreAnahtariCoz } from "./idempotency-sifre";

/**
 * sistem.idempotency_kaydi (0006). `bitis_at` iki anlamlıdır: uçuştaki satırda kilidin bittiği an, tamamlanmış satırda
 * kaydın son geçerlilik anı. Kilit belirteci bu değerin kendisidir: süresi dolup başka istek tarafından kapılan kilidin
 * eski sahibi, yeni sahibin yanıtını yazamaz ya da kilidini bırakamaz.
 *
 * Bilinçli sınır (grants): `parmak_izi` değiştirilemez ve uygulama satır silemez. Ölü bir satırı yalnız AYNI istek yeniden
 * kapabilir; aynı anahtarla farklı istek, temizlik işi satırı silene kadar 422 alır. Zarar vermez: istemci anahtarları rastgeledir.
 * Temizlik: sistem.idempotency_temizle (0010), yalnız yönetim/migrate rolü.
 *
 * Yanıt gövdesi şifreli saklanır (idempotency-sifre.ts); anahtar IDEMPOTENCY_SIFRE_ANAHTARI, üretimde zorunlu.
 */
export class PgIdempotencyDeposu implements IdempotencyDeposu {
  private readonly sifreAnahtari: Buffer;

  constructor(
    private readonly sql: Sql,
    readonly kilitSuresiMs = UCUS_KILIDI_SURESI_MS,
    sifreAnahtari: Buffer = sifreAnahtariCoz(process.env.IDEMPOTENCY_SIFRE_ANAHTARI, uretimOrtamiMi()),
  ) {
    this.sifreAnahtari = sifreAnahtari;
  }

  async kap(anahtar: string, parmakIzi: string): Promise<KapmaSonucu> {
    // ON CONFLICT satırı kilitler ve WHERE'i yeniden değerlendirir: süresi dolmuş satırı paralel isteklerden yalnız biri kapar.
    const [kapilan] = await this.sql<{ kilit: string }[]>`
      INSERT INTO sistem.idempotency_kaydi AS k (anahtar, parmak_izi, bitis_at)
      VALUES (${anahtar}, ${parmakIzi}, now() + make_interval(secs => ${this.kilitSuresiMs / 1000}))
      ON CONFLICT (anahtar) DO UPDATE
        SET tamamlandi = false, durum = NULL, govde = NULL, icerik_turu = NULL, bitis_at = EXCLUDED.bitis_at
        WHERE k.bitis_at <= now() AND k.parmak_izi = EXCLUDED.parmak_izi
      RETURNING bitis_at::text AS kilit`;
    if (kapilan) return { durum: "kapildi", kilit: kapilan.kilit };

    const [r] = await this.sql<{
      parmak_izi: string; tamamlandi: boolean; durum: number | null; govde: string | null; icerik_turu: string | null;
    }[]>`
      SELECT parmak_izi, tamamlandi, durum, govde, icerik_turu FROM sistem.idempotency_kaydi WHERE anahtar = ${anahtar}`;
    // Satır bu arada silindiyse (temizlik işi) ya da kilit tam bu an bırakıldıysa: istemci aynı anahtarla yeniden dener.
    if (!r) return { durum: "isleniyor", parmakIzi };
    if (!r.tamamlandi) return { durum: "isleniyor", parmakIzi: r.parmak_izi };
    const govde = govdeCoz(this.sifreAnahtari, anahtar, r.govde ?? "");
    return {
      durum: "tamamlandi",
      yanit: {
        parmakIzi: r.parmak_izi, durum: r.durum!, govde: govde ?? "", icerikTuru: r.icerik_turu ?? undefined,
        ...(govde === null ? { govdeKayip: true } : {}),
      },
    };
  }

  // Kilit süresi dolmuş ama kimse kapmamışsa sahip hâlâ bu istektir: belirteç eşleştiği sürece uzatılır.
  async uzat(anahtar: string, kilit: string): Promise<string | null> {
    const [r] = await this.sql<{ kilit: string }[]>`
      UPDATE sistem.idempotency_kaydi
      SET bitis_at = now() + make_interval(secs => ${this.kilitSuresiMs / 1000})
      WHERE anahtar = ${anahtar} AND NOT tamamlandi AND bitis_at = (${kilit}::text)::timestamptz
      RETURNING bitis_at::text AS kilit`;
    return r?.kilit ?? null;
  }

  async tamamla(anahtar: string, kilit: string, yanit: KayitliYanit): Promise<boolean> {
    const satirlar = await this.sql`
      UPDATE sistem.idempotency_kaydi
      SET durum = ${yanit.durum}, govde = ${govdeSifrele(this.sifreAnahtari, anahtar, yanit.govde)}, icerik_turu = ${yanit.icerikTuru ?? null}, tamamlandi = true,
          bitis_at = now() + make_interval(secs => ${TAMAMLANMIS_KAYIT_SURESI_MS / 1000})
      WHERE anahtar = ${anahtar} AND NOT tamamlandi AND bitis_at = (${kilit}::text)::timestamptz
      RETURNING 1`;
    return satirlar.length === 1;
  }

  // Silme yetkisi yok: kilit süresi şimdiye çekilir, satır yeniden kapılabilir olur.
  async birak(anahtar: string, kilit: string): Promise<void> {
    await this.sql`
      UPDATE sistem.idempotency_kaydi SET bitis_at = now()
      WHERE anahtar = ${anahtar} AND NOT tamamlandi AND bitis_at = (${kilit}::text)::timestamptz`;
  }
}
