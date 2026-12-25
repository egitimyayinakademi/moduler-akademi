import { ODEME_ACIK_DURUMLARI, type OdemeDurumu, type SatisGorunumu } from "@akademi/shared";
import { apiGet, apiPost } from "../../shared/api";
import { ApiHata } from "../../shared/hata";
import { listeCoz, type Sema } from "../../shared/sozlesme";
import { ogrenciApi } from "../ogrenci/api";

export type { SatisGorunumu };
export type IncelemeDurumu = "eksik_bilgi" | "tutar_uyusmazligi" | "yanlis_hesap";

const sayi = (v: unknown) => typeof v === "number" && Number.isFinite(v);
/** Biçim dışı yanıtta tahmin yürütülmez: onay düğmesi yalnız doğrulanmış satırdan açılır. */
const sema: Sema<SatisGorunumu> = {
  safeParse: (v) => {
    const o = v as Partial<Record<keyof SatisGorunumu, unknown>> | null;
    const od = o && typeof o === "object" ? (o.odeme as Record<string, unknown> | null) : null;
    const tamam = !!o && typeof o === "object" && typeof o.id === "string" && typeof o.ogrenciId === "string" && typeof o.olusturanId === "string"
      && sayi(o.dersSayisi) && sayi(o.gecerlilikGun) && sayi(o.listeKurus) && sayi(o.indirimKurus) && sayi(o.netKurus) && sayi(o.yerTutmaSayisi)
      && typeof o.olusmaAt === "string" && !!od && typeof od === "object" && typeof od.id === "string" && typeof od.durum === "string"
      && (od.yontem === "havale" || od.yontem === "elden" || od.yontem === "kart") && sayi(od.tutarKurus) && typeof od.eslestirmeKodu === "string";
    return tamam ? { success: true, data: v as SatisGorunumu } : { success: false };
  },
};

const yol = (odemeId: string, ek: string) => `/odemeler/${encodeURIComponent(odemeId)}${ek}`;
const anahtarli = (anahtar: string) => ({ "Idempotency-Key": anahtar });

/** Sözleşme: apps/api/src/moduller/paket/paket-rota.ts (`/satislar`, `/odemeler/:id/*`). Dört göz ve durum denetimi sunucuda da yapılır. */
export const finansApi = {
  /** Karara bağlanmamış ödemeler, en eski üstte (ekip/faz2/01 G12). */
  bekleyenler: async (signal: AbortSignal): Promise<SatisGorunumu[]> => {
    const liste = listeCoz<SatisGorunumu>(sema, await apiGet("/satislar?durum=odeme_bekliyor", signal), "satislar");
    return liste
      .filter((s) => s.odeme && ODEME_ACIK_DURUMLARI.includes(s.odeme.durum as OdemeDurumu))
      .sort((a, b) => Date.parse(a.olusmaAt) - Date.parse(b.olusmaAt));
  },
  /** Bütün satışlar, en yeni üstte (sunucu en çok 200 döner). */
  gecmis: async (f: { durum: string; ogrenciId: string | null }, signal: AbortSignal): Promise<SatisGorunumu[]> => {
    const q = new URLSearchParams({ ...(f.durum ? { durum: f.durum } : {}), ...(f.ogrenciId ? { ogrenciId: f.ogrenciId } : {}) }).toString();
    return listeCoz<SatisGorunumu>(sema, await apiGet(`/satislar${q ? `?${q}` : ""}`, signal), "satislar");
  },
  /** Öğrenci adları yalnız gösterim içindir; alınamazsa satır "Öğrenci" görünür, işlem engellenmez. */
  ogrenciAdlari: async (signal: AbortSignal): Promise<Record<string, string>> => {
    const satirlar = await ogrenciApi.listele("", signal);
    return Object.fromEntries(satirlar.map((o) => [o.id, o.adSoyad]));
  },
  onayla: (odemeId: string, anahtar: string) => apiPost(yol(odemeId, "/onayla"), {}, anahtarli(anahtar)),
  reddet: (odemeId: string, gerekce: string, anahtar: string) => apiPost(yol(odemeId, "/reddet"), { gerekce }, anahtarli(anahtar)),
  incele: (odemeId: string, durum: IncelemeDurumu, gerekce: string, anahtar: string) => apiPost(yol(odemeId, "/incele"), { durum, gerekce }, anahtarli(anahtar)),
  /** Dekont yalnız yetkiliye iner ve her görüntüleme denetime yazılır; dosya bellekte kalır, kullanıcıya indirme olarak verilir. */
  dekontIndir: async (odemeId: string): Promise<Blob> => {
    let y: Response;
    try {
      y = await fetch(yol(odemeId, "/dekont"), { credentials: "include", headers: { "X-Istemci": "web" } });
    } catch {
      throw new ApiHata("BAGLANTI_YOK");
    }
    if (!y.ok) throw new ApiHata(y.status === 404 ? "BULUNAMADI" : "BILINMEYEN");
    return y.blob();
  },
};
