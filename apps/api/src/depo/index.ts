import type { Sql } from "../db/baglanti";
import type { Depolar } from "./arayuzler";
import { PgAyarDeposu } from "./pg-ayar";
import { PgDenetimDeposu } from "./pg-denetim";
import { PgHakDefteriDeposu } from "./pg-hak-defteri";
import { PgIceAktarimDeposu } from "./pg-ice-aktarim";
import { PgKullaniciDeposu } from "./pg-kullanici";
import { PgOturumDeposu } from "./pg-oturum";

export * from "./arayuzler";
export { PgAyarDeposu, PgDenetimDeposu, PgHakDefteriDeposu, PgIceAktarimDeposu, PgKullaniciDeposu, PgOturumDeposu };
export { PgIdempotencyDeposu } from "./pg-idempotency";
export { epostaNormalizeEt } from "./pg-kullanici";

export function pgDepolari(sql: Sql): Depolar {
  return {
    hakDefteri: new PgHakDefteriDeposu(sql),
    denetim: new PgDenetimDeposu(sql),
    kullanici: new PgKullaniciDeposu(sql),
    oturum: new PgOturumDeposu(sql),
    ayar: new PgAyarDeposu(sql),
    iceAktarim: new PgIceAktarimDeposu(sql),
  };
}
