// Yalniz guvenlik testleri: gercek buildApp + gercek depolar + izin/yeniden dogrulama isteyen test rotalari.
// Uretim koduna dahil degildir; tests/guvenlik/yardimci.mjs tarafindan akademi_test_qa ile baslatilir.
import { havuzOlustur } from "../../apps/api/src/cekirdek/db/index.ts";
import { buildApp } from "../../apps/api/src/app.ts";
import { pgDepolari } from "../../apps/api/src/depolar.ts";
import { GelistirmeKodGonderici, type KodGonderici } from "../../apps/api/src/moduller/kimlik/kod-gonderici.ts";

const url = process.env.DATABASE_URL ?? "";
if (!url.includes("/akademi_test_qa")) throw new Error("qa-sunucu yalniz akademi_test_qa ile calisir");

// QA_URETIM=1: buildApp'in uretim dallarini (Secure cerez, HSTS) gormek icin sahte "gercek saglayici".
const uretim = process.env.QA_URETIM === "1";
const sahteGercek: KodGonderici = {
  yalnizGelistirme: false,
  async gonder(g, gunluk) { gunluk.info({ kullaniciId: g.kullaniciId, gelistirmeKodu: g.kod }, "qa kodu"); },
};

const sql = havuzOlustur();
const app = await buildApp({
  log: true,
  depolar: pgDepolari(sql),
  oturum: { gonderici: uretim ? sahteGercek : new GelistirmeKodGonderici(), sql },
  uretim,
  hsts: uretim,
  webKokenleri: ["http://localhost:5173"],
  guvenilirVekil: process.env.QA_TRUST_PROXY || undefined,
});

const tamam = async () => ({ ok: true });
app.get("/qa/finans", { config: { izin: "finans.goruntule" } }, tamam);
app.get("/qa/hak-onay", { config: { izin: "hak.duzelt.onayla" } }, tamam);
app.get("/qa/personel", { config: { izin: "personel.tam" } }, tamam);
app.get("/qa/ogrenci-randevu", { config: { izin: "randevu.kendi.goruntule" } }, tamam);
app.get("/qa/denetim", { config: { izin: "denetim.oku" } }, tamam);
app.post("/qa/veli-bagla", { config: { izin: "veli.baglanti" } }, tamam);
app.post("/qa/hassas", { config: { oturumGerekli: true, yenidenDogrulama: true } }, tamam);
app.post("/qa/hassas-izinli", { config: { izin: "personel.tam", yenidenDogrulama: true } }, tamam);
app.get("/qa/izinsiz-rota", {}, tamam);
app.get("/qa/sql-hata", { config: { acik: true } }, async () => {
  await sql`SELECT 1 / 0`;
  return { ok: true };
});

app.addHook("onClose", async () => { await sql.end({ timeout: 5 }); });
await app.listen({ port: Number(process.env.PORT), host: "127.0.0.1" });
