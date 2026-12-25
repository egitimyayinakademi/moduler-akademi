// Yalniz 11_* guvenlik testleri: gercek buildApp + gercek depolar + GERCEK PgIdempotencyDeposu + idempotent test rotalari.
// Uretim koduna dahil degildir; yalniz akademi_test_qa ile acilir.
import { havuzOlustur } from "../../apps/api/src/cekirdek/db/index.ts";
import { PgIdempotencyDeposu } from "../../apps/api/src/cekirdek/idempotency-depo.ts";
import { buildApp } from "../../apps/api/src/app.ts";
import { pgDepolari } from "../../apps/api/src/depolar.ts";
import { GelistirmeKodGonderici } from "../../apps/api/src/moduller/kimlik/kod-gonderici.ts";
import { UygulamaHatasi } from "../../packages/shared/src/index.ts";

const url = process.env.DATABASE_URL ?? "";
if (!url.includes("/akademi_test_qa")) throw new Error("11_qa_sunucu yalniz akademi_test_qa ile calisir");

const sql = havuzOlustur();
const app = await buildApp({
  log: true,
  depolar: pgDepolari(sql),
  oturum: { gonderici: new GelistirmeKodGonderici(), sql },
  idempotencyDeposu: new PgIdempotencyDeposu(sql, Number(process.env.QA11_KILIT_MS ?? 60000)),
  uretim: false,
  webKokenleri: ["http://localhost:5173", ...(process.env.QA11_WEB_ORIGIN ? [process.env.QA11_WEB_ORIGIN] : [])],
});

// Is sayaci: "is kac kez yapildi" bellekte tutulur (surec basina).
const sayac: Record<string, number> = {};
const artir = (a: string) => (sayac[a] = (sayac[a] ?? 0) + 1);
const uyu = (ms: number) => new Promise((c) => setTimeout(c, ms));
// Yanit kisisel veri tasir: KVKK denemesi icin (gercek bir kisi degil, sabit test degeri).
const KISI = { ad: "QaKisiAdi", telefon: "+905550001122" };

app.get("/qa11/sayac", { config: { acik: true } }, async () => sayac);
const izin = { izin: "finans.goruntule", idempotent: true } as const;

app.post("/qa11/idem", { config: izin }, async (i) => ({ say: artir("idem"), kisi: KISI, kullanici: i.kimlik?.kullaniciId }));
app.post<{ Querystring: { ms?: string } }>("/qa11/yavas", { config: izin }, async (i) => {
  const n = artir("yavas");
  await uyu(Number(i.query.ms ?? 500));
  return { say: n };
});
app.post("/qa11/bes-yuz", { config: izin }, async () => {
  if (artir("besyuz") === 1) throw new Error("gecici hata");
  return { tamam: true };
});
app.post("/qa11/dort-yuz", { config: izin }, async () => {
  artir("dortyuz");
  throw new UygulamaHatasi("BULUNAMADI", {});
});
app.post("/qa11/sinir", { config: izin }, async () => {
  if (artir("sinir") === 1) throw new UygulamaHatasi("COK_FAZLA_DENEME", { retryAfter: 1 });
  return { tamam: true };
});
app.post("/qa11/reauth", { config: { ...izin, yenidenDogrulama: true } }, async () => ({ say: artir("reauth") }));
app.post("/qa11/acik", { config: { acik: true, idempotent: true } }, async () => ({ say: artir("acik"), gizli: `ozel-${sayac.acik}` }));
app.post("/qa11/tampon", { config: izin }, async (_i, c) => {
  artir("tampon");
  return c.type("application/octet-stream").send(Buffer.from("x"));
});

app.addHook("onClose", async () => { await sql.end({ timeout: 5 }); });
await app.listen({ port: Number(process.env.PORT), host: "127.0.0.1" });
