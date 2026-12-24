import { Bos, Dugme, Hata, Yukleniyor } from "../../ui";
import { useOturum } from "../../app/oturum";
import { gunAnahtar, kisaTarihYaz, saatYaz } from "../../shared/tarih";
import { useBildirimler } from "./hooks";
import type { BildirimGorunumu } from "./api";

/** "Bugün 14:05" / "27 Kas 14:05". Saat Türkiye saatidir. */
export function zamanYaz(iso: string, simdi: Date = new Date()): string {
  return gunAnahtar(iso) === gunAnahtar(simdi) ? `Bugün ${saatYaz(iso)}` : `${kisaTarihYaz(iso)} ${saatYaz(iso)}`;
}

/** Tek satır: okunmamış başlık kalın ve noktalı (renk tek başına taşımaz: ekran okuyucuya "okunmamış" yazılır). Bağlantısı olan satır düğmedir. */
export function BildirimSatiri({ b, tam }: { b: BildirimGorunumu; tam?: boolean }) {
  const { ac, mesgul } = useBildirimler();
  const okunmamis = b.okunduAt === null;
  return (
    <li className={`bd-satir${okunmamis ? " bd-okunmamis" : ""}${tam ? " bd-tam" : ""}`}>
      <button type="button" className="bd-dugme" onClick={() => void ac(b)} disabled={mesgul}>
        <span className="bd-nokta" aria-hidden="true" />
        <span className="bd-icerik">
          <span className="bd-baslik">{okunmamis && <span className="bd-gizli">Okunmamış: </span>}{b.baslik}</span>
          <span className="bd-metin">{b.metin}</span>
          <span className="bd-zaman soluk">{zamanYaz(b.olusmaAt)}</span>
        </span>
      </button>
    </li>
  );
}

/** Yükleme, hata, boş durum ve liste. Web ve mobil kendi çerçevesini çizer; içerik burada tek kaynaktır (iş akışı aynı, yerleşim ayrı). */
export function BildirimListesi({ tam }: { tam?: boolean }) {
  const k = useBildirimler();
  const yonetim = useOturum().hesapTuru === "yonetici";
  if (k.ilk.yukleniyor) return <Yukleniyor />;
  if (k.ilk.hata && k.bildirimler.length === 0) return <Hata tekrar={k.yenile}>{k.cevrimici ? "Bildirimler yüklenemedi." : "Bağlantı yok. Bildirimler bağlanınca görünür."}</Hata>;
  if (k.bildirimler.length === 0) return <Bos baslik="Bildiriminiz yok">{yonetim ? "Size gelen bildirimler burada görünür. Bekleyen işler Genel Bakış'tadır." : "Derslerinizle ilgili bir değişiklik olunca burada görürsünüz."}</Bos>;
  return (
    <>
      {k.hata && <p role="alert" className="sonuc sonuc-hata">{k.hata}</p>}
      <ul className="bd-liste" aria-label="Bildirimler">{k.bildirimler.map((b) => <BildirimSatiri key={b.id} b={b} {...(tam ? { tam } : {})} />)}</ul>
      {k.sonraki && <div className="bd-daha"><Dugme tur="ikincil" {...(tam ? { tam } : {})} mesgul={k.dahaMesgul} mesgulMetni="Yükleniyor…" onClick={() => void k.dahaGetir()}>Daha eski bildirimler</Dugme></div>}
    </>
  );
}

export function HepsiniOkunduDugmesi({ tam }: { tam?: boolean }) {
  const k = useBildirimler();
  if (k.okunmamis === 0) return null;
  return <Dugme tur="metin" {...(tam ? { tam } : {})} disabled={k.mesgul} onClick={() => void k.hepsiniOkunduYap()}>Hepsini okundu say</Dugme>;
}
