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
