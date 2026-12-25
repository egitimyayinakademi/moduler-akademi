import type { FastifyRequest } from "fastify";
import { UygulamaHatasi } from "@akademi/shared";

/** Servislere geçen işlem bağlamı: kim, nereden. Rota katmanı üretir, servis HTTP görmez. Parola/belirteç içermez. */
export interface IslemBaglami {
  aktorId: string;
  aktorRol: string | null;
  ip: string;
  cihaz: string | null;
  istekId: string;
  /** Bu oturumun son 5 dakikada yeniden doğrulaması var mı (hassas işlemde servis kontrol eder). */
  yenidenDogrulamaGecerli?: boolean;
}

/** Yalnız yetki kancasından geçmiş rotalarda çağrılır; kimlik yoksa güvenli tarafa düşer. */
export function islemBaglami(istek: FastifyRequest): IslemBaglami {
  const k = istek.kimlik;
  if (!k) throw new UygulamaHatasi("KIMLIK_GEREKLI", {});
  const ua = istek.headers["user-agent"];
  return {
    aktorId: k.kullaniciId,
    aktorRol: k.personelRolleri?.length ? k.personelRolleri.join(",") : null,
    ip: istek.ip,
    cihaz: ua ? ua.slice(0, 200) : null,
    istekId: String(istek.id),
    yenidenDogrulamaGecerli: k.yenidenDogrulamaGecerli === true,
  };
}
