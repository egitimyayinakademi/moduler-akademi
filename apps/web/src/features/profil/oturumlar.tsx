import { useState } from "react";
import { hataMetniDan } from "../../shared/hata";
import { useCevrimici, useSorgu, useYazma } from "../../shared/sorgu";
import { gunYaz, saatYaz } from "../../shared/tarih";
import { Bildirim, Dugme, Hata, Yukleniyor } from "../../ui";
import { profilApi } from "./api";

/** Tarayıcı ve sistem adı User-Agent'tan kabaca okunur; tanınmayan için genel ad. Sıra önemli: Edge ve Opera da "Chrome" yazar. */
export function cihazAdi(ua: string | null): string {
  if (!ua) return "Bilinmeyen cihaz";
  const sistem = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : null;
  const tarayici = /Edg/.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /Firefox|FxiOS/.test(ua) ? "Firefox" : /Chrome|CriOS/.test(ua) ? "Chrome" : /Safari/.test(ua) ? "Safari" : null;
  return [sistem, tarayici].filter(Boolean).join(", ") || "Bilinmeyen cihaz";
}

/** Hesabın açık oturumları; tanınmayan cihaz varsa diğerleri tek düğmeyle kapatılır, bu cihaz açık kalır (kararlar/18). */
export function AcikOturumlar({ tam }: { tam: boolean }) {
  const cevrimici = useCevrimici();
  const s = useSorgu("acik-oturumlar", profilApi.oturumlar);
  const kapat = useYazma(() => profilApi.digerleriniKapat(), { gecersiz: ["acik-oturumlar"] });
  const [sonuc, setSonuc] = useState<{ tamam: boolean; mesaj: string } | null>(null);
  async function kapatVeYaz() {
    setSonuc(null);
    try {
      await kapat.calistir(null);
      setSonuc({ tamam: true, mesaj: "Diğer oturumlar kapatıldı. O cihazlarda yeniden giriş gerekir." });
    } catch (e) {
      setSonuc({ tamam: false, mesaj: hataMetniDan(e) });
    }
  }
  return (
    <section aria-label="Açık oturumlar">
      <h2 className="pf-alt">Açık oturumlar</h2>
      {sonuc && <Bildirim ton={sonuc.tamam ? "ok" : "hata"} kapat={() => setSonuc(null)}>{sonuc.mesaj}</Bildirim>}
      {s.yukleniyor ? <Yukleniyor /> : !s.veri ? <Hata tekrar={s.yenile}>Oturumlar yüklenemedi.</Hata> : (
        <>
          <ul className="pf-liste">
            {s.veri.map((o) => <li key={o.id} className="pf-oturum"><span>{cihazAdi(o.cihaz)}</span><span className="soluk">{o.buOturum ? "Bu cihaz" : `Son kullanım ${gunYaz(o.sonKullanimAt)} ${saatYaz(o.sonKullanimAt)}`}</span></li>)}
          </ul>
          {s.veri.some((o) => !o.buOturum) && <div className="pf-eylem"><Dugme tur="ikincil" tam={tam} disabled={!cevrimici} mesgul={kapat.mesgul} mesgulMetni="Kapatılıyor…" onClick={() => void kapatVeYaz()}>Diğer oturumları kapat</Dugme></div>}
        </>
      )}
    </section>
  );
}
