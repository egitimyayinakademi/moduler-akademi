/** Tarayıcının service worker yüzeyinin bize gereken kısmı; testlerde sahtesi verilir. */
export interface SwKapsayici {
  controller: unknown;
  register(yol: string): Promise<ServiceWorkerRegistration>;
  addEventListener(ad: "controllerchange", cb: () => void): void;
}

/**
 * Service worker'ı kaydeder ve bekleyen yeni sürümü haber verir. Dönen `uygula` yeni işçiyi başlatır, sayfa yenilenir.
 * İlk kurulumda haber verilmez (controller yok): o an "yeni sürüm" yoktur.
 */
export async function swKaydet(
  haber: (uygula: () => void) => void,
  kapsayici: SwKapsayici = navigator.serviceWorker,
  yenile: () => void = () => window.location.reload(),
): Promise<void> {
  const kayit = await kapsayici.register("/sw.js");
  let istendi = false;

  const haberVer = (isci: ServiceWorker) =>
    haber(() => {
      istendi = true;
      isci.postMessage({ tip: "SURUM_ATLA" });
    });

  // clients.claim ilk kurulumda da controllerchange üretir: yalnız kullanıcı istediyse yenilenir.
  kapsayici.addEventListener("controllerchange", () => {
    if (istendi) yenile();
  });

  if (kayit.waiting && kapsayici.controller) haberVer(kayit.waiting);

  kayit.addEventListener("updatefound", () => {
    const yeni = kayit.installing;
    if (!yeni) return;
    yeni.addEventListener("statechange", () => {
      if (yeni.state === "installed" && kapsayici.controller) haberVer(yeni);
    });
  });

  // Uzun açık kalan kurulu uygulama da yeni sürümü görsün.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void kayit.update().catch(() => {});
  });
}
