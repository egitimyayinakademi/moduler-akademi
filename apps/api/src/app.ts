import Fastify, { type FastifyInstance, type FastifyServerOptions } from "fastify";
import type { Sql } from "./db";
import type { Depolar } from "./depo";
import { corsKaydet, gunlukSecenekleri, guvenlikBasliklariKaydet } from "./guvenlik";
import { hataIsleyiciKaydet } from "./hata-isleyici";
import { BellekIdempotencyDeposu, idempotencyKaydet, type IdempotencyDeposu } from "./idempotency";
import { istekSiniriKaydet, VARSAYILAN_ISTEK_SINIRI } from "./istek-siniri";
import { istemciSurumKaydet } from "./istemci-surum";
import { csrfKaydet } from "./oturum/cerez";
import { GELISTIRME_GONDERICI_HATASI, type KodGonderici } from "./oturum/kod-gonderici";
import { uretimOrtamiMi } from "./ortam";
import { oturumRotalariKaydet } from "./oturum/rotalar";
import { yonetimRotalariKaydet } from "./rota";
import { OturumServisi, VARSAYILAN_OTURUM_AYARLARI, type OturumAyarlari } from "./oturum/servis";
import { yetkiKaydet, type KimlikCozucu } from "./yetki";

declare module "fastify" {
  interface FastifyInstance {
    depolar: Depolar | undefined;
  }
}

export interface OturumSecenekleri {
  gonderici: KodGonderici;
  /** Oturum açılışı tek transaction'da yapılır. */
  sql: Sql;
  /** Testlerde sınır/süre değiştirmek için. */
  ayarlar?: Partial<OturumAyarlari>;
}

/** Rota tablosu satırı: izin matrisi testi uygulamanın kendi tablosundan okur (tests/guvenlik/13_matris). */
export interface RotaBilgisi {
  yontem: string;
  yol: string;
  izin?: string;
  acik?: boolean;
  oturumGerekli?: boolean;
  yenidenDogrulama?: boolean;
  idempotent?: boolean;
}

export interface UygulamaSecenekleri {
  log?: FastifyServerOptions["logger"];
  /** İstekten kimlik çıkarır. Verilmezse `oturum` varsa gerçek oturum çözücü, yoksa herkes anonim (korumalı rotalar 401). */
  kimlikCozucu?: KimlikCozucu;
  idempotencyDeposu?: IdempotencyDeposu;
  /** Veritabanı depoları (bağımlılık enjeksiyonu). Verilmezse `app.depolar` tanımsız kalır. */
  depolar?: Depolar;
  /** Yönetim rotaları (/ayarlar, /denetim, /ice-aktarim) için havuz; verilmezse `oturum.sql`. `depolar` ile birlikte açılır. */
  sql?: Sql;
  /** Verilirse /oturum rotaları açılır; `depolar` zorunludur. */
  oturum?: OturumSecenekleri;
  /** Bunun altındaki istemci sürümleri 426 alır. */
  enAzIstemciSurumu?: string;
  sunucuSurumu?: string;
  /** TLS arkasında (üretim) true: Strict-Transport-Security başlığı eklenir. */
  hsts?: boolean;
  /** true: oturum çerezi Secure. Verilmezse NODE_ENV'den çıkar. */
  uretim?: boolean;
  /** Kimlik bilgili CORS verilecek web kökenleri (WEB_ORIGIN). Çerezli yazma da yalnız bu kökenlerden kabul edilir. */
  webKokenleri?: readonly string[];
  /** Capacitor kabuğu kökenleri (MOBIL_ORIGIN): `X-Istemci: mobil` tarayıcı kökeninden yalnız bu listeyle geçer. Çerez yetkisi vermez. */
  mobilKokenleri?: readonly string[];
  /** Güvenilen ters vekil adresi (örn. "loopback" veya IP/CIDR listesi); verilmezse X-Forwarded-For yok sayılır. Hız sınırı gerçek IP'yi buradan görür. */
  guvenilirVekil?: string;
  /** IP başına dakikalık istek sınırı. Verilmezse üretimde varsayılan sınır, geliştirme ve testte kapalı. */
  istekSiniri?: number;
  /** iyzico kartla ödeme (0030). Verilmezse kartla ödeme kapalı. */
  kartOdeme?: import("./rota/kart-odeme").KartRotaSecenekleri;
  /** Yalnız test: tüm rotalar kaydedilirken çağrılır. Üretim sunucusu vermez. */
  rotaGozlemci?: (rota: RotaBilgisi) => void;
}

export async function buildApp(secenekler: UygulamaSecenekleri = {}): Promise<FastifyInstance> {
  const uretim = secenekler.uretim ?? uretimOrtamiMi();
  const oturum = secenekler.oturum;
  // Ortam ve seçenek ayrı ayrı denetlenir: üretimde kodu günlüğe yazan gönderici hiçbir yoldan çalışamaz.
  if (oturum?.gonderici.yalnizGelistirme && (uretim || uretimOrtamiMi())) throw new Error(GELISTIRME_GONDERICI_HATASI);
  if (oturum && !secenekler.depolar) throw new Error("Oturum rotaları için veritabanı depoları gerekir");

  const app = Fastify({
    logger: gunlukSecenekleri(secenekler.log),
    trustProxy: secenekler.guvenilirVekil ?? false,
  });
  app.decorate("depolar", secenekler.depolar);
  const gozlemci = secenekler.rotaGozlemci;
  if (gozlemci) {
    app.addHook("onRoute", (r) => {
      const yontemler = [r.method].flat().filter((y) => y !== "HEAD" && y !== "OPTIONS");
      const c = (r.config ?? {}) as Partial<Omit<RotaBilgisi, "yontem" | "yol">>;
      for (const yontem of yontemler) gozlemci({ yontem, yol: r.url, ...c });
    });
  }

  guvenlikBasliklariKaydet(app, { hsts: secenekler.hsts });
  hataIsleyiciKaydet(app);
  const webKokenleri = secenekler.webKokenleri ?? [];
  const mobilKokenleri = secenekler.mobilKokenleri ?? [];
  corsKaydet(app, webKokenleri, mobilKokenleri);
  // CORS'tan sonra: 429 yanıtını web istemcisi okuyabilsin.
  const istekSiniri = secenekler.istekSiniri ?? (uretim ? VARSAYILAN_ISTEK_SINIRI : undefined);
  if (istekSiniri !== undefined) istekSiniriKaydet(app, istekSiniri);
  istemciSurumKaydet(app, secenekler.enAzIstemciSurumu, secenekler.sunucuSurumu ?? "0.0.0");
  csrfKaydet(app, webKokenleri);

  const servis = oturum
    ? new OturumServisi(oturum.sql, secenekler.depolar!, oturum.gonderici, {
        ...VARSAYILAN_OTURUM_AYARLARI,
        ...oturum.ayarlar,
        sinirlar: { ...VARSAYILAN_OTURUM_AYARLARI.sinirlar, ...oturum.ayarlar?.sinirlar },
      })
    : undefined;

  // Sıra önemli: önce yetki (kimlik), sonra idempotency (kimliğe göre anahtarlar).
  yetkiKaydet(app, secenekler.kimlikCozucu ?? (servis ? (istek) => servis.kimlikCoz(istek) : () => null));
  idempotencyKaydet(app, secenekler.idempotencyDeposu ?? new BellekIdempotencyDeposu());

  app.get("/saglik", { config: { acik: true, sinirMuaf: true } }, async () => ({ durum: "ok" }));
  if (servis) oturumRotalariKaydet(app, servis, { guvenliCerez: uretim, webKokenleri, mobilKokenleri });
  const sql = secenekler.sql ?? oturum?.sql;
  if (sql && secenekler.depolar) yonetimRotalariKaydet(app, sql, secenekler.depolar, secenekler.kartOdeme);

  return app;
}
