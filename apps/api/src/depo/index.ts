import type { Sql } from "../db/baglanti";
import type { Depolar } from "./arayuzler";
import { PgDenetimDeposu } from "./pg-denetim";
import { PgHakDefteriDeposu } from "./pg-hak-defteri";
import { PgKullaniciDeposu } from "./pg-kullanici";

export * from "./arayuzler";
export { PgDenetimDeposu, PgHakDefteriDeposu, PgKullaniciDeposu };
export { epostaNormalizeEt } from "./pg-kullanici";

export function pgDepolari(sql: Sql): Depolar {
  return {
    hakDefteri: new PgHakDefteriDeposu(sql),
    denetim: new PgDenetimDeposu(sql),
    kullanici: new PgKullaniciDeposu(sql),
  };
}
