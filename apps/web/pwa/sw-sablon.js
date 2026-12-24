/*
 * Akademi service worker. Derlemede swEklentisi.ts yer tutucuları doldurur ve dist/sw.js olarak yazar.
 *
 * Kural: yalnız derlenmiş statik varlıklar önbelleğe girer ve yalnız kurulumda girer. Çalışma anında cache.put yoktur;
 * listede olmayan hiçbir yanıt (API, /oturum, kişisel veri) önbelleğe alınamaz. Listede olmayan istek tarayıcıya bırakılır.
 * Sayfa açılışı (gezinme) önce ağdan gelir; yalnız ağ yoksa kabuk (index.html) verilir.
 * Yeni sürüm kullanıcı onayı beklemeden devreye girmez: "yeni sürüm" bildirimindeki Yenile bu işçiyi başlatır.
 */
const SURUM = "__AKADEMI_SURUM__";
const VARLIKLAR = __AKADEMI_VARLIKLAR__;
const ON_EK = "akademi-statik-";
const ONBELLEK = ON_EK + SURUM;
const KABUK = "/index.html";
const LISTE = new Set(VARLIKLAR);

self.addEventListener("install", (olay) => {
  olay.waitUntil(caches.open(ONBELLEK).then((c) => c.addAll(VARLIKLAR)));
});

self.addEventListener("activate", (olay) => {
  olay.waitUntil(
    caches
      .keys()
      .then((adlar) => Promise.all(adlar.filter((a) => a.startsWith(ON_EK) && a !== ONBELLEK).map((a) => caches.delete(a))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (olay) => {
  if (olay.data && olay.data.tip === "SURUM_ATLA") self.skipWaiting();
});

self.addEventListener("fetch", (olay) => {
  const istek = olay.request;
  if (istek.method !== "GET") return;
  const adres = new URL(istek.url);
  if (adres.origin !== self.location.origin) return;

  if (istek.mode === "navigate") {
    olay.respondWith(fetch(istek).catch(() => caches.open(ONBELLEK).then((c) => c.match(KABUK)).then((y) => y || Response.error())));
    return;
  }
  // Sorgu dizgili istek listeye girmez: statik varlıklar sorgusuz, adları içerik özetli.
  if (adres.search === "" && LISTE.has(adres.pathname)) {
    olay.respondWith(caches.open(ONBELLEK).then((c) => c.match(adres.pathname)).then((y) => y || fetch(istek)));
  }
});

/* Cihaz bildirimi (0040). Gövde sunucuda şifrelenir, yalnız bu cihaz açar: { b: başlık, m: metin, y: uygulama içi yol, i: kimlik }. Hiçbir şey saklanmaz. */
self.addEventListener("push", (olay) => {
  let v = {};
  try { v = olay.data ? olay.data.json() : {}; } catch { /* biçim dışı gövde: genel metin gösterilir */ }
  olay.waitUntil(
    self.registration.showNotification(typeof v.b === "string" ? v.b : "Yeni bildiriminiz var", {
      body: typeof v.m === "string" ? v.m : "",
      tag: typeof v.i === "string" ? v.i : undefined,
      icon: "/simgeler/simge-192.png",
      lang: "tr",
      data: { yol: typeof v.y === "string" && /^\/[A-Za-z0-9/_-]*$/.test(v.y) && !v.y.startsWith("//") ? v.y : "/bildirimler" },
    }),
  );
});

self.addEventListener("notificationclick", (olay) => {
  olay.notification.close();
  const yol = (olay.notification.data && olay.notification.data.yol) || "/bildirimler";
  olay.waitUntil(
    self.clients.matchAll({ type: "window" }).then((acik) => {
      // Açık sekme yarım bir formdan koparılmaz: uygulama kendi içinde gider (cihaz.ts dinler).
      if (acik.length > 0) { acik[0].postMessage({ tip: "BILDIRIM_AC", yol }); return acik[0].focus(); }
      return self.clients.openWindow(yol);
    }),
  );
});
