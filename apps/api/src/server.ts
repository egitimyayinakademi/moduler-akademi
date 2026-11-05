import { buildApp } from "./app";
import { havuzOlustur } from "./db";
import { pgDepolari } from "./depo";

const port = Number(process.env.PORT ?? 3001);
// DATABASE_URL varsa depolar PostgreSQL'e bağlanır; yoksa DB'siz açılır (adres hiçbir zaman loglanmaz).
const sql = process.env.DATABASE_URL ? havuzOlustur() : undefined;
const app = await buildApp({ log: true, depolar: sql ? pgDepolari(sql) : undefined });
if (sql) app.addHook("onClose", async () => { await sql.end({ timeout: 5 }); });
for (const sinyal of ["SIGINT", "SIGTERM"] as const) {
  process.once(sinyal, () => { void app.close().then(() => process.exit(0)); });
}
await app.listen({ port, host: process.env.HOST ?? "127.0.0.1" });
