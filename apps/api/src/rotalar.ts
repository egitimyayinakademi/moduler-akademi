import type { FastifyInstance } from "fastify";
import type { Sql } from "./cekirdek/db/baglanti";
import type { Depolar } from "./depolar";
import { aranacaklarRotalariKaydet } from "./moduller/aranacak";
import { ayarRotalariKaydet } from "./moduller/ayar";
import { bildirimRotalariKaydet } from "./moduller/bildirim";
import { denetimRotalariKaydet } from "./moduller/denetim";
import { dersOturumuRotalariKaydet, dersRotalariKaydet, isListesiRotalariKaydet, ogretmenDersRotalariKaydet, randevuRotalariKaydet } from "./moduller/ders";
import { duyuruRotalariKaydet } from "./moduller/duyuru";
import { personelRotalariKaydet } from "./moduller/kimlik";
import { odevRotalariKaydet } from "./moduller/odev";
import { iceAktarimRotalariKaydet, ogrenciRotalariKaydet } from "./moduller/ogrenci";
import { iadeRotalariKaydet, kartOdemeRotalariKaydet, type KartRotaSecenekleri, paketRotalariKaydet } from "./moduller/paket";
import { raporRotalariKaydet } from "./moduller/rapor";
import { parolaBaglantisiRotalariKaydet } from "./moduller/sifre";
import { cocukRotalariKaydet } from "./moduller/veli";
import { yasalMetinRotalariKaydet } from "./moduller/yasal";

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
