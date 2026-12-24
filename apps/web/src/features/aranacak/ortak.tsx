import { useCevrimici } from "../../shared/sorgu";
import { kisaTarihYaz } from "../../shared/tarih";
import { Bildirim, Dugme, Yukleniyor } from "../../ui";
import { usePaketIstegi, type AramaCekirdegi } from "./hooks";
import { aramaBagi, mesajMetni, whatsappBagi } from "./model";

/** Arama penceresinin içeriği: kime, numara, telefon ve WhatsApp bağlantısı. Mesaj gönderilmez, WhatsApp'ta hazır açılır. */
export function AramaIcerigi({ a, tam }: { a: AramaCekirdegi; tam?: boolean }) {
  const k = a.kisi;
  if (!k) return null;
  const h = a.hedef;
  const sinif = tam ? "dugme dugme-tam" : "dugme";
  return (
    <>
      <h2>{k.ad}</h2>
      {a.hata && <Bildirim ton="hata">{a.hata}</Bildirim>}
      {!h && !a.hata && <Yukleniyor />}
      {h && !h.telefon && <p className="soluk">{h.velinin ? "Velinin kayıtlı numarası yok." : "Kayıtlı numara yok."} Öğrenci kaydından ekleyebilirsiniz.</p>}
      {h?.telefon && (
        <>
          <p><span className="soluk">{h.velinin ? `Velisi ${h.kime}` : "Kendi numarası"}</span><br /><strong className="ar-numara">{h.telefon}</strong></p>
          <div className={tam ? "ar-baglar ar-baglar-tam" : "ar-baglar"}>
            <a className={sinif} href={aramaBagi(h.telefon)}>Telefonla ara</a>
            <a className={`${sinif.replace("dugme", "dugme-ikincil")}`} href={whatsappBagi(h.telefon, mesajMetni(k, h))} target="_blank" rel="noopener noreferrer">WhatsApp'ta yaz</a>
          </div>
        </>
      )}
    </>
  );
}

/** "Paket iste": hakkı biten öğrenci ve veli için çıkmaz sokak yerine tek dokunuş. Satın alma ya da borç doğurmaz. */
export function PaketIste({ cocukId, tam }: { cocukId?: string; tam?: boolean }) {
  const p = usePaketIstegi(cocukId);
  const cevrimici = useCevrimici();
  if (p.istekAt) return <p className="ar-istendi" role="status">Paket isteğiniz {kisaTarihYaz(p.istekAt)} günü akademiye iletildi. Sizinle iletişime geçecekler.</p>;
  return (
    <div className="ar-iste">
      <Dugme tam={!!tam} disabled={!cevrimici || !p.hazir} mesgul={p.mesgul} mesgulMetni="İletiliyor…" onClick={() => void p.iste()}>Yeni paket iste</Dugme>
      {p.hata && <Bildirim ton="hata">{p.hata}</Bildirim>}
    </div>
  );
}
