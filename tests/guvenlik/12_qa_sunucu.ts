// Yalniz 12_sms testleri: gercek buildApp + gercek depolar + GERCEK SmsKodGonderici + sahte saglayici. Aga cikmaz. Yalniz akademi_test_qa.
// QA12_MOD: "tamam" | "hata" | "asili". Saglayici kodu yalniz test gunlugune "gelistirmeKodu" ile yazar (Kosum.kodOku icin).
import { havuzOlustur } from "../../apps/api/src/cekirdek/db/index.ts";
import { buildApp } from "../../apps/api/src/app.ts";
import { pgDepolari } from "../../apps/api/src/depolar.ts";
import { kodGondericiOlustur, type SmsSaglayici } from "../../apps/api/src/moduller/kimlik/kod-gonderici.ts";
import { telefonNormalize } from "../../packages/shared/src/index.ts";

const url = process.env.DATABASE_URL ?? "";
if (!url.includes("/akademi_test_qa")) throw new Error("12_qa_sunucu yalniz akademi_test_qa ile calisir");

const sql = havuzOlustur();
let cagri = 0;
let son: string | null = null;
const saglayici: SmsSaglayici = {
  async gonder(telefon, metin) {
    cagri += 1;
    son = telefon;
    const mod = process.env.QA12_MOD ?? "tamam";
    if (mod === "hata") throw new Error(`SAGLAYICI_ILETISI ${telefon} ${metin}`);
    if (mod === "asili") await new Promise(() => {});
    const kod = /(\d{6})/.exec(metin)?.[1];
    console.log(JSON.stringify({ kullaniciId: gonderimKullanici.get(telefon), gelistirmeKodu: kod }));
  },
};
const gonderimKullanici = new Map<string, string>();
const app = await buildApp({
  log: true,
  depolar: pgDepolari(sql),
  oturum: { gonderici: kodGondericiOlustur(process.env, saglayici), sql },
  uretim: false,
  webKokenleri: ["http://localhost:5173"],
});
app.get("/qa12/sms", { config: { acik: true } }, async () => ({ cagri, son }));
app.post<{ Body: { telefon: string; id: string } }>("/qa12/esle", { config: { acik: true } }, async (i) => {
  gonderimKullanici.set(i.body.telefon, i.body.id);
  return { ok: true };
});
app.post<{ Body: { ham: unknown } }>("/qa12/tel", { config: { acik: true } }, async (i) => ({ e164: telefonNormalize(i.body.ham as string) }));
app.addHook("onClose", async () => { await sql.end({ timeout: 5 }); });
await app.listen({ port: Number(process.env.PORT), host: "127.0.0.1" });
