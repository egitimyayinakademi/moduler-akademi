import type { Sql } from "./cekirdek/db/baglanti";
import { type AranacaklarDeposu, PgAranacaklarDeposu } from "./moduller/aranacak";
import { type AyarDeposu, PgAyarDeposu } from "./moduller/ayar";
import { type BildirimDeposu, PgBildirimDeposu } from "./moduller/bildirim";
import { type DenetimDeposu, PgDenetimDeposu } from "./moduller/denetim";
import { type BeklemeDeposu, type DersOturumuDeposu, type IsListesiDeposu, type OgretmenDeposu, type OgretmenDersDeposu, PgBeklemeDeposu, PgDersOturumuDeposu, PgIsListesiDeposu, PgOgretmenDeposu, PgOgretmenDersDeposu, PgRandevuDeposu, type RandevuDeposu } from "./moduller/ders";
import { type DuyuruDeposu, PgDuyuruDeposu } from "./moduller/duyuru";
import { type KullaniciDeposu, type OturumDeposu, type PersonelDeposu, PgKullaniciDeposu, PgOturumDeposu, PgPersonelDeposu } from "./moduller/kimlik";
import { type KursDeposu, PgKursDeposu } from "./moduller/kurs";
import { type OdevDeposu, PgOdevDeposu } from "./moduller/odev";
import { type CocukDeposu, type IceAktarimDeposu, type OgrenciDeposu, PgCocukDeposu, PgIceAktarimDeposu, PgOgrenciDeposu } from "./moduller/ogrenci";
import { type DekontDosyaDeposu, type HakDefteriDeposu, type IadeDeposu, type PaketDeposu, PgHakDefteriDeposu, PgIadeDeposu, PgPaketDeposu, YerelDekontDeposu } from "./moduller/paket";
import { PgRaporDeposu, type RaporDeposu } from "./moduller/rapor";
import { PgYasalDeposu, type YasalDeposu } from "./moduller/yasal";

/** Bütün modüllerin depoları. Servisler yalnız izinli modüllerin deposunu kullanır (test/modul-sinirlari.test.ts). */
export interface Depolar {
  hakDefteri: HakDefteriDeposu;
  denetim: DenetimDeposu;
  kullanici: KullaniciDeposu;
  oturum: OturumDeposu;
  ayar: AyarDeposu;
  iceAktarim: IceAktarimDeposu;
  personel: PersonelDeposu;
  kurs: KursDeposu;
  ogretmen: OgretmenDeposu;
  dersOturumu: DersOturumuDeposu;
  randevu: RandevuDeposu;
  ogretmenDers: OgretmenDersDeposu;
  isListesi: IsListesiDeposu;
  ogrenci: OgrenciDeposu;
  paket: PaketDeposu;
  dekontDosya: DekontDosyaDeposu;
  iade: IadeDeposu;
  bildirim: BildirimDeposu;
  rapor: RaporDeposu;
  cocuk: CocukDeposu;
  yasal: YasalDeposu;
  odev: OdevDeposu;
  bekleme: BeklemeDeposu;
  duyuru: DuyuruDeposu;
  aranacaklar: AranacaklarDeposu;
}

export interface DepoSecenekleri {
  /** Dekont dosyalarının dizini (DEKONT_DIZIN). Verilmezse dekont yükleme/indirme SUNUCU_HATASI verir. */
  dekontDizin?: string | undefined;
}

export function pgDepolari(sql: Sql, sec: DepoSecenekleri = {}): Depolar {
  return {
    hakDefteri: new PgHakDefteriDeposu(sql),
    denetim: new PgDenetimDeposu(sql),
    kullanici: new PgKullaniciDeposu(sql),
    oturum: new PgOturumDeposu(sql),
    ayar: new PgAyarDeposu(sql),
    iceAktarim: new PgIceAktarimDeposu(sql),
    personel: new PgPersonelDeposu(sql),
    kurs: new PgKursDeposu(),
    ogretmen: new PgOgretmenDeposu(),
    dersOturumu: new PgDersOturumuDeposu(),
    randevu: new PgRandevuDeposu(),
    ogretmenDers: new PgOgretmenDersDeposu(),
    isListesi: new PgIsListesiDeposu(),
    ogrenci: new PgOgrenciDeposu(),
    paket: new PgPaketDeposu(),
    iade: new PgIadeDeposu(),
    bildirim: new PgBildirimDeposu(),
    rapor: new PgRaporDeposu(),
    cocuk: new PgCocukDeposu(),
    yasal: new PgYasalDeposu(sql),
    odev: new PgOdevDeposu(),
    bekleme: new PgBeklemeDeposu(),
    duyuru: new PgDuyuruDeposu(),
    aranacaklar: new PgAranacaklarDeposu(),
    dekontDosya: new YerelDekontDeposu(sec.dekontDizin),
  };
}
