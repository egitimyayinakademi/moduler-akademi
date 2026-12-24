import { bildirimApi } from "./api";

/**
 * Bu cihazın tarayıcı bildirimi (0040). İzin yalnız kullanıcı düğmeye basınca istenir. Abonelik sunucuda oturuma bağlıdır; burada yalnız kimin açtığı tutulur:
 * aynı tarayıcıda başka hesap açılırsa onun adına kendiliğinden abone olunmaz.
 */
export type CihazDurumu = "desteksiz" | "kurulum_gerek" | "engelli" | "kapali" | "acik";
const SAHIP = "akademi.bildirimSahibi";

const sahipOku = (): string | null => { try { return localStorage.getItem(SAHIP); } catch { return null; } };
const sahipYaz = (id: string | null) => { try { if (id) localStorage.setItem(SAHIP, id); else localStorage.removeItem(SAHIP); } catch { /* depolama kapalı: yalnız kendiliğinden tazeleme olmaz */ } };

/** iPhone ve iPad'de tarayıcı bildirimi yalnız ana ekrana eklenmiş uygulamada vardır (iOS 16.4+). */
const iosMu = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const kurulu = () => window.matchMedia?.("(display-mode: standalone)").matches === true || (navigator as { standalone?: boolean }).standalone === true;
const destekli = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

const bayt = (b64: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(b64.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const ayni = (a: ArrayBuffer | null | undefined, b: Uint8Array): boolean => !!a && a.byteLength === b.byteLength && new Uint8Array(a).every((x, i) => x === b[i]);

/** Service worker kayıtlı değilse (geliştirme) sonsuza dek beklenmez. */
async function kayit(): Promise<ServiceWorkerRegistration | null> {
  return (await navigator.serviceWorker.getRegistration()) ? navigator.serviceWorker.ready : null;
}

export async function cihazDurumu(kullaniciId: string): Promise<CihazDurumu> {
  if (!destekli()) return iosMu() && !kurulu() ? "kurulum_gerek" : "desteksiz";
  const k = await kayit();
  if (!k) return "desteksiz";
  if (Notification.permission === "denied") return "engelli";
  return Notification.permission === "granted" && sahipOku() === kullaniciId && (await k.pushManager.getSubscription()) ? "acik" : "kapali";
}

async function aboneGonder(k: ServiceWorkerRegistration, anahtar: string): Promise<void> {
  const acik = bayt(anahtar);
  let a = await k.pushManager.getSubscription();
  // Sunucu anahtarı değişmişse eski abonelik işe yaramaz.
  if (a && !ayni(a.options.applicationServerKey, acik)) { await a.unsubscribe(); a = null; }
  a ??= await k.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: acik });
  const j = a.toJSON();
  await bildirimApi.aboneOl({ adres: a.endpoint, acikAnahtar: j.keys?.p256dh ?? "", gizli: j.keys?.auth ?? "" });
}

/** Düğmeye basınca. Dönüş yeni durumdur; ağ ya da sunucu hatası fırlar. */
export async function cihaziAc(kullaniciId: string, anahtar: string): Promise<CihazDurumu> {
  if ((await Notification.requestPermission()) !== "granted") return Notification.permission === "denied" ? "engelli" : "kapali";
  const k = await kayit();
  if (!k) return "desteksiz";
  await aboneGonder(k, anahtar);
  sahipYaz(kullaniciId);
  return "acik";
}

export async function cihaziKapat(): Promise<CihazDurumu> {
  const a = await (await kayit())?.pushManager.getSubscription();
  if (a) { await bildirimApi.abonelikBirak(a.endpoint); await a.unsubscribe(); }
  sahipYaz(null);
  return "kapali";
}

/** Uygulama açılışında: yeniden giriş yapılınca bu cihaz yeni oturuma bağlansın. Sessizdir; kullanıcı daha önce açmadıysa hiçbir şey yapmaz. */
export async function cihaziTazele(kullaniciId: string): Promise<void> {
  if (!destekli() || (await cihazDurumu(kullaniciId)) !== "acik") return;
  const { cihazAnahtari } = await bildirimApi.ayarlar();
  const k = await kayit();
  if (cihazAnahtari && k) await aboneGonder(k, cihazAnahtari);
}
