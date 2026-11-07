// Yalniz 13_* testleri: gercek buildApp + gercek depolar + gercek PG idempotency. Rota tablosu /qa13/rotalar ile disari verilir (rota -> izin, onay).
// Uretim koduna dahil degildir; yalniz akademi_test_qa ile acilir.
import { buildApp } from "../../apps/api/src/app.ts";
import { havuzOlustur } from "../../apps/api/src/db/index.ts";
import { pgDepolari, PgIdempotencyDeposu } from "../../apps/api/src/depo/index.ts";
import { GelistirmeKodGonderici } from "../../apps/api/src/oturum/kod-gonderici.ts";

const url = process.env.DATABASE_URL ?? "";
if (!url.includes("/akademi_test_qa")) throw new Error("13_qa_sunucu yalniz akademi_test_qa ile calisir");

const sql = havuzOlustur();
const rotalar: { yontem: string; yol: string; izin?: string; acik?: boolean; oturumGerekli?: boolean; yenidenDogrulama?: boolean; idempotent?: boolean }[] = [];
const app = await buildApp({
  log: true,
  depolar: pgDepolari(sql),
  oturum: { gonderici: new GelistirmeKodGonderici(), sql },
  idempotencyDeposu: new PgIdempotencyDeposu(sql),
  uretim: false,
  webKokenleri: ["http://localhost:5173"],
  rotaGozlemci: (r) => { rotalar.push(r); },
});
app.get("/qa13/rotalar", { config: { acik: true } }, async () => rotalar);
app.addHook("onClose", async () => { await sql.end({ timeout: 5 }); });
await app.listen({ port: Number(process.env.PORT), host: "127.0.0.1" });
