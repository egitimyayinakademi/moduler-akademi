import type { Sql } from "../db/baglanti";
import type { Depolar } from "./arayuzler";
import { PgBildirimDeposu } from "./pg-bildirim";
import { PgRaporDeposu } from "./pg-rapor";
import { PgCocukDeposu } from "./pg-cocuk";
import { PgYasalDeposu } from "./pg-yasal";
import { PgOdevDeposu } from "./pg-odev";
import { PgAranacaklarDeposu } from "./pg-aranacaklar";
import { PgBeklemeDeposu } from "./pg-bekleme";
import { PgDuyuruDeposu } from "./pg-duyuru";
import { PgAyarDeposu } from "./pg-ayar";
import { PgDenetimDeposu } from "./pg-denetim";
import { PgDersOturumuDeposu } from "./pg-ders-oturumu";
import { PgHakDefteriDeposu } from "./pg-hak-defteri";
import { PgIceAktarimDeposu } from "./pg-ice-aktarim";
import { PgIsListesiDeposu } from "./pg-is-listesi";
import { PgKullaniciDeposu } from "./pg-kullanici";
import { PgKursDeposu } from "./pg-kurs";
import { PgOgrenciDeposu } from "./pg-ogrenci";
import { PgOgretmenDeposu } from "./pg-ogretmen";
import { PgOgretmenDersDeposu } from "./pg-ogretmen-ders";
import { PgOturumDeposu } from "./pg-oturum";
import { PgIadeDeposu } from "./pg-iade";
import { PgPaketDeposu } from "./pg-paket";
import { YerelDekontDeposu } from "./dekont-dosya";
import { PgPersonelDeposu } from "./pg-personel";
import { PgRandevuDeposu } from "./pg-randevu";

export * from "./arayuzler";
export { PgAyarDeposu, PgBildirimDeposu, PgDenetimDeposu, PgDersOturumuDeposu, PgHakDefteriDeposu, PgIadeDeposu, PgIceAktarimDeposu, PgIsListesiDeposu, PgKullaniciDeposu, PgKursDeposu, PgOgrenciDeposu, PgOgretmenDeposu, PgOgretmenDersDeposu, PgOturumDeposu, PgPaketDeposu, PgPersonelDeposu, PgRandevuDeposu, PgRaporDeposu, PgCocukDeposu };
export { PgIdempotencyDeposu } from "./pg-idempotency";
export { epostaNormalizeEt } from "./pg-kullanici";

export { YerelDekontDeposu };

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
