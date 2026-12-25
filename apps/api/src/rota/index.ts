import type { FastifyInstance } from "fastify";
import type { Sql } from "../db/baglanti";
import type { Depolar } from "../depo";
import { bildirimRotalariKaydet } from "./bildirim";
import { raporRotalariKaydet } from "./rapor";
import { cocukRotalariKaydet } from "./cocuk";
import { yasalMetinRotalariKaydet } from "./yasal-metin";
import { odevRotalariKaydet } from "./odev";
import { duyuruRotalariKaydet } from "./duyuru";
import { aranacaklarRotalariKaydet } from "./aranacaklar";
import { dersRotalariKaydet } from "./ders";
import { dersOturumuRotalariKaydet } from "./ders-oturumu";
import { isListesiRotalariKaydet } from "./is-listesi";
import { ogrenciRotalariKaydet } from "./ogrenci";
import { ogretmenDersRotalariKaydet } from "./ogretmen-ders";
import { iadeRotalariKaydet } from "./iade";
import { paketRotalariKaydet } from "./paket";
import { kartOdemeRotalariKaydet, type KartRotaSecenekleri } from "./kart-odeme";
import { randevuRotalariKaydet } from "./randevu";
import { ayarRotalariKaydet } from "./ayar";
import { denetimRotalariKaydet } from "./denetim";
import { iceAktarimRotalariKaydet } from "./ice-aktarim";
import { parolaBaglantisiRotalariKaydet } from "./parola-baglantisi";
import { personelRotalariKaydet } from "./personel";

/**
 * Yönetim uçları. Düzen: rota (izin + HTTP) -> servis (iş kuralı, işlem sınırı) -> depo (SQL). Rotada iş mantığı yok.
 * Sözleşme: ekip/kararlar/08_ayar_denetim_csv.md, 09_personel_davet_sms.md.
 */
export function yonetimRotalariKaydet(app: FastifyInstance, sql: Sql, depolar: Depolar, kart: KartRotaSecenekleri = {}): void {
  ayarRotalariKaydet(app, sql, depolar);
  denetimRotalariKaydet(app, depolar);
  personelRotalariKaydet(app, sql, depolar);
  parolaBaglantisiRotalariKaydet(app, sql, depolar);
  dersRotalariKaydet(app, sql, depolar);
  ogrenciRotalariKaydet(app, sql, depolar);
  dersOturumuRotalariKaydet(app, sql, depolar);
  randevuRotalariKaydet(app, sql, depolar);
  ogretmenDersRotalariKaydet(app, sql, depolar);
  isListesiRotalariKaydet(app, sql, depolar);
  paketRotalariKaydet(app, sql, depolar);
  kartOdemeRotalariKaydet(app, sql, depolar, kart);
  iadeRotalariKaydet(app, sql, depolar);
  bildirimRotalariKaydet(app, sql, depolar);
  raporRotalariKaydet(app, sql, depolar);
  cocukRotalariKaydet(app, sql, depolar);
  yasalMetinRotalariKaydet(app, sql, depolar);
  odevRotalariKaydet(app, sql, depolar);
  duyuruRotalariKaydet(app, sql, depolar);
  aranacaklarRotalariKaydet(app, sql, depolar);
  iceAktarimRotalariKaydet(app, sql, depolar);
}
