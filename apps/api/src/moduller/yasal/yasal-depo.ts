import type { KayitIzniKisisi, YasalMetin, YasalMetinTuru } from "@akademi/shared";
import type { AktorTx } from "../../cekirdek/db/aktor";
import type { Sql } from "../../cekirdek/db/baglanti";
import type { KayitDurumuKaydi, YasalDeposu } from "./tipler";

interface MetinSatiri { surum: number; metin: string; olusma_at: Date }
const metin = (r: MetinSatiri | undefined): YasalMetin | null => (r ? { surum: r.surum, metin: r.metin, guncellemeAt: r.olusma_at.toISOString() } : null);

/** Yasal metinler ve ders kaydı (0033). Onay ve kayıt yazımı yalnız DEFINER işlevlerle; `ders.ders_kaydi` tablosuna doğrudan erişim yoktur. */
export class PgYasalDeposu implements YasalDeposu {
  constructor(private readonly sql: Sql) {}

  async metin(tur: YasalMetinTuru, tx?: AktorTx): Promise<YasalMetin | null> {
    const s = (tx ?? this.sql) as Sql;
    const [r] = await s<MetinSatiri[]>`SELECT surum, metin, olusma_at FROM kimlik.yasal_metin WHERE tur = ${tur} ORDER BY surum DESC LIMIT 1`;
    return metin(r);
  }

  async metinEkle(g: { tur: YasalMetinTuru; surum: number; metin: string; ekleyenId: string }, tx: AktorTx): Promise<YasalMetin> {
    const [r] = await tx<MetinSatiri[]>`
      INSERT INTO kimlik.yasal_metin (tur, surum, metin, ekleyen_id) VALUES (${g.tur}, ${g.surum}, ${g.metin}, ${g.ekleyenId}) RETURNING surum, metin, olusma_at`;
    return metin(r)!;
  }

  async okundu(kullaniciId: string, surum: number, tx: AktorTx): Promise<boolean> {
    const [r] = await tx<{ v: boolean }[]>`SELECT EXISTS (SELECT 1 FROM kimlik.metin_onayi WHERE tur = 'aydinlatma' AND kullanici_id = ${kullaniciId} AND surum = ${surum}) AS v`;
    return r!.v;
  }

  /** Aktörün kayıt izni verebileceği kişiler: 18+ öğrencide kendisi, velide 18 yaş altı bağlı çocukları. */
  async izinKisileri(aktorId: string, surum: number, tx: AktorTx): Promise<KayitIzniKisisi[]> {
    return tx<KayitIzniKisisi[]>`
      WITH kisi_listesi AS (
        SELECT op.id, op.ad, op.kullanici_id FROM kisi.ogrenci_profili op WHERE op.kullanici_id = ${aktorId} AND op.silindi_at IS NULL
        UNION
        SELECT op.id, op.ad, op.kullanici_id FROM kisi.veli v JOIN kisi.veli_ogrenci vo ON vo.veli_id = v.id AND vo.bitis_at IS NULL
          JOIN kisi.ogrenci_profili op ON op.id = vo.ogrenci_id AND op.silindi_at IS NULL
         WHERE v.kullanici_id = ${aktorId} AND v.silindi_at IS NULL
      )
      SELECT k.id AS "ogrenciId", k.ad, (k.kullanici_id IS NOT DISTINCT FROM ${aktorId}::uuid) AS kendisi,
        COALESCE((SELECT m.karar = 'verildi' AND m.surum = ${surum} AND ((k.kullanici_id IS NOT DISTINCT FROM ${aktorId}::uuid) = (m.kullanici_id IS NOT DISTINCT FROM k.kullanici_id))
                    FROM kimlik.metin_onayi m WHERE m.tur = 'ders_kaydi_rizasi' AND m.ogrenci_id = k.id ORDER BY m.id DESC LIMIT 1), false) AS izin
        FROM kisi_listesi k WHERE kimlik.kayit_izni_verebilir(k.id) ORDER BY k.ad, k.id`;
  }

  async onayla(g: { tur: YasalMetinTuru; surum: number; ogrenciId: string | null; karar: "okudum" | "verildi" | "geri_alindi" }, tx: AktorTx): Promise<boolean> {
    const [r] = await tx<{ v: boolean }[]>`SELECT kimlik.metin_onayla(${g.tur}, ${g.surum}, ${g.ogrenciId}::uuid, ${g.karar}) AS v`;
    return r!.v;
  }

  async kayitDurumu(oturumId: string, tx: AktorTx): Promise<KayitDurumuKaydi | null> {
    const [r] = await tx<{ katilimci: number; izin_eksik: number; metin_var: boolean; kayit_var: boolean; bitis_at: Date; basladi: boolean; sure_gecti: boolean; uygun_durum: boolean }[]>`
      SELECT * FROM ders.kayit_durumu(${oturumId}::uuid)`;
    return r ? {
      katilimci: r.katilimci, izinEksik: r.izin_eksik, metinVar: r.metin_var, kayitVar: r.kayit_var, bitisAt: r.bitis_at.toISOString(),
      basladi: r.basladi, sureGecti: r.sure_gecti, uygunDurum: r.uygun_durum,
    } : null;
  }

  async kayitYaz(oturumId: string, baglanti: string, tx: AktorTx): Promise<void> {
    await tx`SELECT ders.ders_kaydi_yaz(${oturumId}::uuid, ${baglanti})`;
  }

  async kayitKaldir(oturumId: string, tx: AktorTx): Promise<boolean> {
    const [r] = await tx<{ v: boolean }[]>`SELECT ders.ders_kaydi_kaldir(${oturumId}::uuid) AS v`;
    return r!.v;
  }

  async kayitAc(randevuId: string, tx: AktorTx): Promise<string | null> {
    const [r] = await tx<{ v: string | null }[]>`SELECT ders.ders_kaydi_ac(${randevuId}::uuid) AS v`;
    return r!.v;
  }
}
