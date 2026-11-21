import { randomInt } from "node:crypto";
import type { AktorTx } from "../db/aktor";
import type {
  FinansAyarKaydi, OdemeKaydi, PaketDeposu, PaketTanimiDegisimi, PaketTanimiGirdisi, PaketTanimiKaydi, SatisGirdisi, SatisKaydi, SatisSuzgeci,
} from "./arayuzler";

interface TanimSatiri {
  id: string; kod: string; ad: string; tur: PaketTanimiKaydi["tur"]; brans_id: string; ders_sayisi: number; gecerlilik_gun: number;
  fiyat_kurus: string; aktif: boolean; surum: number;
}
const tanim = (r: TanimSatiri): PaketTanimiKaydi => ({
  id: r.id, kod: r.kod, ad: r.ad, tur: r.tur, bransId: r.brans_id, dersSayisi: r.ders_sayisi, gecerlilikGun: r.gecerlilik_gun,
  fiyatKurus: Number(r.fiyat_kurus), aktif: r.aktif, surum: r.surum,
});

interface SatisSatiri {
  id: string; ogrenci_id: string; paket_tanimi_id: string; ders_sayisi_anlik: number; gecerlilik_gun_anlik: number; ders_turu: SatisKaydi["dersTuru"];
  brans_id: string; liste_kurus: string; indirim_kurus: string; net_kurus: string; durum: string; olusturan_id: string; olusma_at: Date;
  o_id: string | null; o_yontem: OdemeKaydi["yontem"] | null; o_tutar: string | null; o_durum: string | null; o_kod: string | null; o_referans: string | null;
  o_not: string | null; o_ret: string | null; o_karar_veren: string | null; o_karar_at: Date | null; o_paket: string | null; o_olusma: Date | null;
}
const SATIS_ALANLARI = `s.id, s.ogrenci_id, s.paket_tanimi_id, s.ders_sayisi_anlik, s.gecerlilik_gun_anlik, s.ders_turu, s.brans_id,
  s.liste_kurus::text AS liste_kurus, s.indirim_kurus::text AS indirim_kurus, s.net_kurus::text AS net_kurus, s.durum, s.olusturan_id, s.olusma_at,
  o.id AS o_id, o.yontem AS o_yontem, o.tutar_kurus::text AS o_tutar, o.durum AS o_durum, o.eslestirme_kodu AS o_kod, o.referans AS o_referans,
  o.not_metni AS o_not, o.ret_nedeni AS o_ret, o.karar_veren_id AS o_karar_veren, o.karar_at AS o_karar_at, o.ogrenci_paketi_id AS o_paket, o.olusma_at AS o_olusma`;
const satis = (r: SatisSatiri): SatisKaydi => ({
  id: r.id, ogrenciId: r.ogrenci_id, paketTanimiId: r.paket_tanimi_id, dersSayisi: r.ders_sayisi_anlik, gecerlilikGun: r.gecerlilik_gun_anlik,
  dersTuru: r.ders_turu, bransId: r.brans_id, listeKurus: Number(r.liste_kurus), indirimKurus: Number(r.indirim_kurus), netKurus: Number(r.net_kurus),
  durum: r.durum, olusturanId: r.olusturan_id, olusmaAt: r.olusma_at,
  odeme: r.o_id === null ? null : {
    id: r.o_id, satisId: r.id, yontem: r.o_yontem!, tutarKurus: Number(r.o_tutar), durum: r.o_durum!, eslestirmeKodu: r.o_kod!, referans: r.o_referans,
    notMetni: r.o_not, retNedeni: r.o_ret, kararVerenId: r.o_karar_veren, kararAt: r.o_karar_at, ogrenciPaketiId: r.o_paket, olusmaAt: r.o_olusma!,
  },
});

/** Karıştırılan harfsiz (I, O, 0, 1 yok) 8 karakter; havale açıklamasına yazılır. Çakışma 23505 -> CAKISMA (pratikte yok: ~10^12 kombinasyon). */
const KOD_ALFABESI = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function eslestirmeKodu(): string {
  let k = "";
  for (let i = 0; i < 8; i += 1) k += KOD_ALFABESI[randomInt(KOD_ALFABESI.length)];
  return `AKD-${k}`;
}

const TANIM_ALANLARI = "id, kod, ad, tur, brans_id, ders_sayisi, gecerlilik_gun, fiyat_kurus::text AS fiyat_kurus, aktif, surum";

interface AyarSatiri { anahtar: string; deger: number; surum: number; guncelleme_at: Date }
const ayar = (r: AyarSatiri): FinansAyarKaydi => ({ anahtar: r.anahtar, deger: r.deger, surum: r.surum, guncellemeAt: r.guncelleme_at });

/** Tüm yöntemler zorunlu `AktorTx` alır (L-3). Hak ve ödeme kararı SQL'de DEFINER işlevlerdedir; burada hak/paket satırı yazılmaz. */
export class PgPaketDeposu implements PaketDeposu {
  async tanimlar(aktif: boolean | undefined, tx: AktorTx): Promise<PaketTanimiKaydi[]> {
    const rows = await tx<TanimSatiri[]>`
      SELECT ${tx.unsafe(TANIM_ALANLARI)} FROM paket.paket_tanimi
      WHERE (${aktif ?? null}::boolean IS NULL OR aktif = ${aktif ?? null}::boolean)
      ORDER BY aktif DESC, lower(ad), id`;
    return rows.map(tanim);
  }

  async tanimBul(id: string, tx: AktorTx): Promise<PaketTanimiKaydi | null> {
    const [r] = await tx<TanimSatiri[]>`SELECT ${tx.unsafe(TANIM_ALANLARI)} FROM paket.paket_tanimi WHERE id = ${id}`;
    return r ? tanim(r) : null;
  }

  async tanimKilitle(id: string, ozel: boolean, tx: AktorTx): Promise<PaketTanimiKaydi | null> {
    const [r] = ozel
      ? await tx<TanimSatiri[]>`SELECT ${tx.unsafe(TANIM_ALANLARI)} FROM paket.paket_tanimi WHERE id = ${id} FOR NO KEY UPDATE`
      : await tx<TanimSatiri[]>`SELECT ${tx.unsafe(TANIM_ALANLARI)} FROM paket.paket_tanimi WHERE id = ${id} FOR SHARE`;
    return r ? tanim(r) : null;
  }

  async tanimEkle(g: PaketTanimiGirdisi, tx: AktorTx): Promise<PaketTanimiKaydi> {
    const [r] = await tx<TanimSatiri[]>`
      INSERT INTO paket.paket_tanimi (ad, tur, brans_id, ders_sayisi, gecerlilik_gun, fiyat_kurus)
      VALUES (${g.ad}, ${g.tur}, ${g.bransId}, ${g.dersSayisi}, ${g.gecerlilikGun}, ${g.fiyatKurus})
      RETURNING ${tx.unsafe(TANIM_ALANLARI)}`;
    return tanim(r!);
  }

  async tanimGuncelle(id: string, g: PaketTanimiDegisimi, tx: AktorTx): Promise<PaketTanimiKaydi> {
    const [r] = await tx<TanimSatiri[]>`
      UPDATE paket.paket_tanimi SET ad = ${g.ad}, ders_sayisi = ${g.dersSayisi}, gecerlilik_gun = ${g.gecerlilikGun}, fiyat_kurus = ${g.fiyatKurus},
             surum = surum + 1, guncelleme_at = now()
      WHERE id = ${id} RETURNING ${tx.unsafe(TANIM_ALANLARI)}`;
    return tanim(r!);
  }

  async tanimPasiflestir(id: string, neden: string, tx: AktorTx): Promise<PaketTanimiKaydi> {
    const [r] = await tx<TanimSatiri[]>`
      UPDATE paket.paket_tanimi SET aktif = false, pasif_neden = ${neden}, surum = surum + 1, guncelleme_at = now()
      WHERE id = ${id} RETURNING ${tx.unsafe(TANIM_ALANLARI)}`;
    return tanim(r!);
  }

  async ogrenciSatisUygunMu(ogrenciId: string, tx: AktorTx): Promise<boolean> {
    const [r] = await tx<{ ok: boolean }[]>`
      SELECT true AS ok FROM kisi.ogrenci_profili WHERE id = ${ogrenciId} AND silindi_at IS NULL AND hesap_durumu IN ('aktif', 'girissiz')`;
    return r !== undefined;
  }

  async finansAyarlari(tx: AktorTx): Promise<FinansAyarKaydi[]> {
    return (await tx<AyarSatiri[]>`SELECT anahtar, deger, surum, guncelleme_at FROM paket.finans_ayar ORDER BY anahtar`).map(ayar);
  }

  async finansAyarKilitle(anahtar: string, tx: AktorTx): Promise<FinansAyarKaydi | null> {
    const [r] = await tx<AyarSatiri[]>`SELECT anahtar, deger, surum, guncelleme_at FROM paket.finans_ayar WHERE anahtar = ${anahtar} FOR NO KEY UPDATE`;
    return r ? ayar(r) : null;
  }

  async finansAyarGuncelle(anahtar: string, deger: number, aktorId: string, tx: AktorTx): Promise<FinansAyarKaydi> {
    const [r] = await tx<AyarSatiri[]>`
      UPDATE paket.finans_ayar SET deger = ${deger}, surum = surum + 1, guncelleyen_id = ${aktorId}, guncelleme_at = now()
      WHERE anahtar = ${anahtar} RETURNING anahtar, deger, surum, guncelleme_at`;
    return ayar(r!);
  }

  async satisEkle(g: SatisGirdisi, tx: AktorTx): Promise<SatisKaydi> {
    const p = g.paketTanimi;
    const [s] = await tx<{ id: string; net: string }[]>`
      INSERT INTO paket.satis (ogrenci_id, paket_tanimi_id, ders_sayisi_anlik, gecerlilik_gun_anlik, ders_turu, brans_id, liste_kurus, indirim_kurus, indirim_gerekce, olusturan_id)
      VALUES (${g.ogrenciId}, ${p.id}, ${p.dersSayisi}, ${p.gecerlilikGun}, ${p.tur}, ${p.bransId}, ${p.fiyatKurus}, ${g.indirimKurus}, ${g.indirimGerekce}, ${g.olusturanId})
      RETURNING id, net_kurus::text AS net`;
    await tx`
      INSERT INTO paket.odeme (satis_id, ogrenci_id, yontem, tutar_kurus, eslestirme_kodu, referans, not_metni, olusturan_id)
      VALUES (${s!.id}, ${g.ogrenciId}, ${g.yontem}, ${s!.net}, ${eslestirmeKodu()}, ${g.referans}, ${g.notMetni}, ${g.olusturanId})`;
    const [r] = await tx<SatisSatiri[]>`
      SELECT ${tx.unsafe(SATIS_ALANLARI)} FROM paket.satis s LEFT JOIN paket.odeme o ON o.satis_id = s.id WHERE s.id = ${s!.id}`;
    return satis(r!);
  }

  async satislar(f: SatisSuzgeci, tx: AktorTx): Promise<SatisKaydi[]> {
    const rows = await tx<SatisSatiri[]>`
      SELECT ${tx.unsafe(SATIS_ALANLARI)} FROM paket.satis s LEFT JOIN paket.odeme o ON o.satis_id = s.id
      WHERE (${f.durum ?? null}::text IS NULL OR s.durum = ${f.durum ?? null}::text)
        AND (${f.ogrenciId ?? null}::uuid IS NULL OR s.ogrenci_id = ${f.ogrenciId ?? null}::uuid)
        AND (${f.odemeDurumu ?? null}::text IS NULL OR o.durum = ${f.odemeDurumu ?? null}::text)
      ORDER BY s.olusma_at DESC, s.id LIMIT 200`;
    return rows.map(satis);
  }

  async satisBulOdemeden(odemeId: string, tx: AktorTx): Promise<SatisKaydi | null> {
    const [r] = await tx<SatisSatiri[]>`
      SELECT ${tx.unsafe(SATIS_ALANLARI)} FROM paket.odeme o JOIN paket.satis s ON s.id = o.satis_id WHERE o.id = ${odemeId}`;
    return r ? satis(r) : null;
  }

  async odemeOnayla(odemeId: string, tx: AktorTx): Promise<string> {
    const [r] = await tx<{ id: string }[]>`SELECT paket.odeme_onayla(${odemeId}::uuid) AS id`;
    return r!.id;
  }

  async odemeReddet(odemeId: string, neden: string, tx: AktorTx): Promise<void> {
    await tx`SELECT paket.odeme_reddet(${odemeId}::uuid, ${neden})`;
  }
}
