import type { IncomingMessage } from "node:http";

/** API'nin kök yolları. Bunlar önbelleğe alınmaz ve geliştirmede vekille API'ye gider. */
export const API_YOLLARI = ["/oturum", "/ayarlar", "/denetim", "/ice-aktarim", "/personel", "/branslar", "/kurslar", "/ogretmenler", "/ogrenciler", "/veliler", "/ders-bul", "/ders-oturumlari", "/ders-serileri", "/is-listesi", "/ogretmen", "/randevular", "/randevularim", "/paketler", "/paketlerim", "/satislar", "/odemeler", "/odemelerim", "/iadeler", "/iade-taleplerim", "/hak-duzeltmeleri", "/finans-ayarlari", "/bildirimlerim", "/rapor", "/cocuklarim", "/yasal-metinler", "/odevlerim", "/duyurular"] as const;

/**
 * Ekran yolu ile API yolu aynı olabilir (/ayarlar). Tarayıcının sayfa isteği (Accept: text/html) API'ye gitmez,
 * SPA kabuğuna düşer; fetch istekleri (Accept: application/json) API'ye gider. Böylece sayfa yenilemesi JSON göstermez.
 * ÜRETİM NOTU: aynı ayrım ters vekilde de gerekir (Nginx: Accept'e göre yönlendirme); devops görevi.
 */
export function sayfaIstegiMi(istek: Pick<IncomingMessage, "method" | "headers">): boolean {
  if (istek.method !== "GET" && istek.method !== "HEAD") return false;
  return (istek.headers.accept ?? "").includes("text/html");
}

export function vekilAyarlari(hedef: string) {
  return Object.fromEntries(
    API_YOLLARI.map((yol) => [
      yol,
      {
        target: hedef,
        // Vite: dönen dizgi isteği bu adrese çevirir ve vekili atlar.
        bypass: (istek: IncomingMessage) => (sayfaIstegiMi(istek) ? "/index.html" : undefined),
      },
    ]),
  );
}
