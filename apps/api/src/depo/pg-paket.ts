import { randomInt } from "node:crypto";
import type { BankaBilgisi } from "@akademi/shared";
import type { AktorTx } from "../db/aktor";
import type {
  BankaBilgisiKaydi, DekontKaydi, FinansAyarKaydi, OdemeKaydi, PaketDeposu, PaketTanimiDegisimi, PaketTanimiGirdisi, PaketTanimiKaydi, SatisGirdisi, SatisKaydi, SatisSuzgeci,
} from "./arayuzler";

interface TanimSatiri {
  id: string; kod: string; ad: string; tur: PaketTanimiKaydi["tur"]; brans_id: string; ders_sayisi: number; gecerlilik_gun: number;
  fiyat_kurus: string; aktif: boolean; surum: number;
}
const tanim = (r: TanimSatiri): PaketTanimiKaydi => ({
  id: r.id, kod: r.kod, ad: r.ad, tur: r.tur, bransId: r.brans_id, dersSayisi: r.ders_sayisi, gecerlilikGun: r.gecerlilik_gun,
  fiyatKurus: Number(r.fiyat_kurus), aktif: r.aktif, surum: r.surum,
});

interface BankaSatiri { hesap_sahibi: string | null; banka_adi: string | null; iban: string | null; surum: number; guncelleme_at: Date }
const banka = (r: BankaSatiri): BankaBilgisiKaydi => ({
  banka: r.iban && r.hesap_sahibi && r.banka_adi ? { hesapSahibi: r.hesap_sahibi, bankaAdi: r.banka_adi, iban: r.iban } : null, surum: r.surum, guncellemeAt: r.guncelleme_at,
});

interface SatisSatiri {
  id: string; ogrenci_id: string; paket_tanimi_id: string; ders_sayisi_anlik: number; gecerlilik_gun_anlik: number; ders_turu: SatisKaydi["dersTuru"];
  brans_id: string; liste_kurus: string; indirim_kurus: string; net_kurus: string; durum: string; olusturan_id: string; olusma_at: Date;
  o_id: string | null; o_yontem: OdemeKaydi["yontem"] | null; o_tutar: string | null; o_durum: string | null; o_kod: string | null; o_referans: string | null;
  o_not: string | null; o_ret: string | null; o_karar_veren: string | null; o_karar_at: Date | null; o_paket: string | null; o_olusma: Date | null;
  o_ara_not: string | null; yt_sayi: number; d_id: string | null; d_ad: string | null; d_tur: DekontKaydi["tur"] | null; d_bayt: number | null; d_at: Date | null;
}
const SATIS_ALANLARI = `s.id, s.ogrenci_id, s.paket_tanimi_id, s.ders_sayisi_anlik, s.gecerlilik_gun_anlik, s.ders_turu, s.brans_id,
  s.liste_kurus::text AS liste_kurus, s.indirim_kurus::text AS indirim_kurus, s.net_kurus::text AS net_kurus, s.durum, s.olusturan_id, s.olusma_at,
  o.id AS o_id, o.yontem AS o_yontem, o.tutar_kurus::text AS o_tutar, o.durum AS o_durum, o.eslestirme_kodu AS o_kod, o.referans AS o_referans,
  o.not_metni AS o_not, o.ret_nedeni AS o_ret, o.karar_veren_id AS o_karar_veren, o.karar_at AS o_karar_at, o.ogrenci_paketi_id AS o_paket, o.olusma_at AS o_olusma, o.ara_not AS o_ara_not,
  (SELECT count(*)::int FROM ders.yer_tutma yt WHERE yt.odeme_id = o.id AND yt.durum = 'acik') AS yt_sayi,
  d.id AS d_id, d.dosya_adi AS d_ad, d.tur AS d_tur, d.bayt AS d_bayt, d.olusma_at AS d_at`;
/** Son dekont: ödeme başına en yeni kayıt (yeniden yükleme eskisini geçersiz kılmaz, yalnız geride bırakır). */
const DEKONT_BAGI = `LEFT JOIN LATERAL (SELECT x.id, x.dosya_adi, x.tur, x.bayt, x.olusma_at FROM paket.dekont x WHERE x.odeme_id = o.id ORDER BY x.olusma_at DESC, x.id DESC LIMIT 1) d ON true`;
const satis = (r: SatisSatiri): SatisKaydi => ({
  id: r.id, ogrenciId: r.ogrenci_id, paketTanimiId: r.paket_tanimi_id, dersSayisi: r.ders_sayisi_anlik, gecerlilikGun: r.gecerlilik_gun_anlik,
  dersTuru: r.ders_turu, bransId: r.brans_id, listeKurus: Number(r.liste_kurus), indirimKurus: Number(r.indirim_kurus), netKurus: Number(r.net_kurus),
  durum: r.durum, olusturanId: r.olusturan_id, olusmaAt: r.olusma_at, yerTutmaSayisi: r.yt_sayi,
  odeme: r.o_id === null ? null : {
    id: r.o_id, satisId: r.id, yontem: r.o_yontem!, tutarKurus: Number(r.o_tutar), durum: r.o_durum!, eslestirmeKodu: r.o_kod!, referans: r.o_referans,
    notMetni: r.o_not, retNedeni: r.o_ret, kararVerenId: r.o_karar_veren, kararAt: r.o_karar_at, ogrenciPaketiId: r.o_paket, araNot: r.o_ara_not, olusmaAt: r.o_olusma!,
    dekont: r.d_id === null ? null : { id: r.d_id, odemeId: r.o_id, dosyaAdi: r.d_ad!, tur: r.d_tur!, bayt: r.d_bayt!, olusmaAt: r.d_at! },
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

interface DekontSatiri { id: string; odeme_id: string; dosya_adi: string; tur: DekontKaydi["tur"]; bayt: number; olusma_at: Date }
const dekont = (r: DekontSatiri): DekontKaydi => ({ id: r.id, odemeId: r.odeme_id, dosyaAdi: r.dosya_adi, tur: r.tur, bayt: r.bayt, olusmaAt: r.olusma_at });

interface AyarSatiri { anahtar: string; deger: number; surum: number; guncelleme_at: Date }
const ayar = (r: AyarSatiri): FinansAyarKaydi => ({ anahtar: r.anahtar, deger: r.deger, surum: r.surum, guncellemeAt: r.guncelleme_at });

/** Tüm yöntemler zorunlu `AktorTx` alır (L-3). Hak ve ödeme kararı SQL'de DEFINER işlevlerdedir; burada hak/paket satırı yazılmaz. */
export class PgPaketDeposu implements PaketDeposu {
  /** Branşsız TELAFI_* tanımları (0014) sistemindir, satılmaz ve düzenlenmez: listede yer almaz. Sözleşmede branş zorunlu; gelirse ekran listeyi hiç açamaz. */
  async tanimlar(aktif: boolean | undefined, tx: AktorTx): Promise<PaketTanimiKaydi[]> {
    const rows = await tx<TanimSatiri[]>`
      SELECT ${tx.unsafe(TANIM_ALANLARI)} FROM paket.paket_tanimi
      WHERE brans_id IS NOT NULL AND (${aktif ?? null}::boolean IS NULL OR aktif = ${aktif ?? null}::boolean)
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

  async bankaBilgisi(tx: AktorTx): Promise<BankaBilgisiKaydi> {
    const [r] = await tx<BankaSatiri[]>`SELECT hesap_sahibi, banka_adi, iban, surum, guncelleme_at FROM paket.banka_bilgisi WHERE id = 1`;
    return banka(r!);
  }

  async bankaBilgisiKilitle(tx: AktorTx): Promise<BankaBilgisiKaydi> {
    const [r] = await tx<BankaSatiri[]>`SELECT hesap_sahibi, banka_adi, iban, surum, guncelleme_at FROM paket.banka_bilgisi WHERE id = 1 FOR NO KEY UPDATE`;
    return banka(r!);
  }

  async bankaBilgisiYaz(b: BankaBilgisi | null, aktorId: string, tx: AktorTx): Promise<BankaBilgisiKaydi> {
    const [r] = await tx<BankaSatiri[]>`
      UPDATE paket.banka_bilgisi SET hesap_sahibi = ${b?.hesapSahibi ?? null}, banka_adi = ${b?.bankaAdi ?? null}, iban = ${b?.iban ?? null},
             surum = surum + 1, guncelleyen_id = ${aktorId}, guncelleme_at = now()
       WHERE id = 1 RETURNING hesap_sahibi, banka_adi, iban, surum, guncelleme_at`;
    return banka(r!);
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
      SELECT ${tx.unsafe(SATIS_ALANLARI)} FROM paket.satis s LEFT JOIN paket.odeme o ON o.satis_id = s.id ${tx.unsafe(DEKONT_BAGI)} WHERE s.id = ${s!.id}`;
    return satis(r!);
  }

  async satislar(f: SatisSuzgeci, tx: AktorTx): Promise<SatisKaydi[]> {
    const rows = await tx<SatisSatiri[]>`
      SELECT ${tx.unsafe(SATIS_ALANLARI)} FROM paket.satis s LEFT JOIN paket.odeme o ON o.satis_id = s.id ${tx.unsafe(DEKONT_BAGI)}
      WHERE (${f.durum ?? null}::text IS NULL OR s.durum = ${f.durum ?? null}::text)
        AND (${f.ogrenciId ?? null}::uuid IS NULL OR s.ogrenci_id = ${f.ogrenciId ?? null}::uuid)
        AND (${f.odemeDurumu ?? null}::text IS NULL OR o.durum = ${f.odemeDurumu ?? null}::text)
      ORDER BY s.olusma_at DESC, s.id LIMIT 200`;
    return rows.map(satis);
  }

  async satisBulOdemeden(odemeId: string, tx: AktorTx): Promise<SatisKaydi | null> {
    const [r] = await tx<SatisSatiri[]>`
      SELECT ${tx.unsafe(SATIS_ALANLARI)} FROM paket.odeme o JOIN paket.satis s ON s.id = o.satis_id ${tx.unsafe(DEKONT_BAGI)} WHERE o.id = ${odemeId}`;
    return r ? satis(r) : null;
  }

  async odemeOnayla(odemeId: string, tx: AktorTx): Promise<string> {
    const [r] = await tx<{ id: string }[]>`SELECT paket.odeme_onayla(${odemeId}::uuid) AS id`;
    return r!.id;
  }

  async odemeReddet(odemeId: string, neden: string, tx: AktorTx): Promise<void> {
    await tx`SELECT paket.odeme_reddet(${odemeId}::uuid, ${neden})`;
  }

  async odemeDurumGuncelle(odemeId: string, durum: string, araNot: string | null | undefined, tx: AktorTx): Promise<void> {
    const notVar = araNot !== undefined;
    await tx`
      UPDATE paket.odeme SET durum = ${durum}, ara_not = CASE WHEN ${notVar} THEN ${araNot ?? null}::text ELSE ara_not END, guncelleme_at = now()
      WHERE id = ${odemeId}`;
  }

  async dekontEkle(g: { odemeId: string; ogrenciId: string; dosyaAdi: string; tur: DekontKaydi["tur"]; bayt: number; ozet: string; yukleyenId: string }, tx: AktorTx): Promise<DekontKaydi> {
    const [r] = await tx<DekontSatiri[]>`
      INSERT INTO paket.dekont (odeme_id, ogrenci_id, dosya_adi, tur, bayt, ozet_sha256, yukleyen_id)
      VALUES (${g.odemeId}, ${g.ogrenciId}, ${g.dosyaAdi}, ${g.tur}, ${g.bayt}, ${g.ozet}, ${g.yukleyenId})
      RETURNING id, odeme_id, dosya_adi, tur, bayt, olusma_at`;
    return dekont(r!);
  }

  async dekontOzetle(odemeId: string, ozet: string, tx: AktorTx): Promise<DekontKaydi | null> {
    const [r] = await tx<DekontSatiri[]>`SELECT id, odeme_id, dosya_adi, tur, bayt, olusma_at FROM paket.dekont WHERE odeme_id = ${odemeId} AND ozet_sha256 = ${ozet}`;
    return r ? dekont(r) : null;
  }

  async dekontSayKilitle(odemeId: string, tx: AktorTx): Promise<number> {
    await tx`SELECT 1 FROM paket.odeme WHERE id = ${odemeId} FOR UPDATE`;
    const [r] = await tx<{ n: number }[]>`SELECT count(*)::int AS n FROM paket.dekont WHERE odeme_id = ${odemeId}`;
    return r!.n;
  }

  async dekontSon(odemeId: string, tx: AktorTx): Promise<DekontKaydi | null> {
    const [r] = await tx<DekontSatiri[]>`
      SELECT id, odeme_id, dosya_adi, tur, bayt, olusma_at FROM paket.dekont WHERE odeme_id = ${odemeId} ORDER BY olusma_at DESC, id DESC LIMIT 1`;
    return r ? dekont(r) : null;
  }

  async dekontBaskaOdemedeVarMi(ozet: string, haricOdemeId: string, tx: AktorTx): Promise<boolean> {
    const [r] = await tx<{ ok: boolean }[]>`SELECT true AS ok FROM paket.dekont WHERE ozet_sha256 = ${ozet} AND odeme_id <> ${haricOdemeId} LIMIT 1`;
    return r !== undefined;
  }
}
