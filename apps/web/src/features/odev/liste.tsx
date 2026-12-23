import { useState } from "react";
import type { OgrenciOdevi } from "@akademi/shared";
import { hataMetniDan } from "../../shared/hata";
import { gecersizKil, useCevrimici, useSorgu, useYazma } from "../../shared/sorgu";
import { gunYaz } from "../../shared/tarih";
import { Bildirim, Bos, Dugme, Etiket, Hata, Yukleniyor } from "../../ui";
import { odevApi } from "./api";
import { gecikti, odevleriAyir, sonTarihMetni } from "./model";

/** Öğrencinin kendi ödevleri ya da velinin seçili çocuğununkiler. İşaretleme kararı sunucudan (`isaretlenebilir`). */
export function OdevListesi({ cocukId, tam }: { cocukId: string | null; tam?: boolean }) {
  const cevrimici = useCevrimici();
  const sorgu = useSorgu(`odevler?${cocukId ?? "kendi"}`, (s) => odevApi.liste(cocukId, s));
  // Çocuk değişince öncekinin ödevi gösterilmez.
  const veri = sorgu.eski ? undefined : sorgu.veri;
  const [hata, setHata] = useState<string | null>(null);
  const [yazilan, setYazilan] = useState<string | null>(null);
  const yaz = useYazma((g: { oturumId: string; yapildi: boolean }) => odevApi.isaretle(cocukId, g.oturumId, g.yapildi), { gecersiz: ["odevler"] });

  async function isaretle(o: OgrenciOdevi) {
    setHata(null);
    setYazilan(o.oturumId);
    try {
      await yaz.calistir({ oturumId: o.oturumId, yapildi: !o.yapildiAt });
    } catch (e) {
      gecersizKil("odevler");
      setHata(hataMetniDan(e));
    }
    setYazilan(null);
  }

  if (!veri && sorgu.hata) return <Hata tekrar={sorgu.yenile}>Ödevler yüklenemedi.</Hata>;
  if (!veri) return <Yukleniyor />;
  const { bekleyen, yapilan } = odevleriAyir(veri);
  const satir = (o: OgrenciOdevi) => (
    <li key={o.oturumId}>
      <div className="od-ust">
        <strong>{o.kursAd}</strong>
        {gecikti(o, veri.bugun) && <Etiket ton="uyari">Süresi geçti</Etiket>}
      </div>
      <p className="od-metin">{o.metin}</p>
      <p className="soluk">{o.sonTarih ? `${sonTarihMetni(o.sonTarih)} · ` : ""}{gunYaz(o.dersAt)} dersi, {o.ogretmenAd}</p>
      {o.isaretlenebilir && (
        <Dugme tur={o.yapildiAt ? "metin" : "ikincil"} tam={!!tam && !o.yapildiAt} disabled={!cevrimici || yaz.mesgul} mesgul={yazilan === o.oturumId} mesgulMetni="Kaydediliyor…"
          aria-label={`${o.yapildiAt ? "İşareti kaldır" : "Yaptım"}: ${o.kursAd}`} onClick={() => void isaretle(o)}>{o.yapildiAt ? "İşareti kaldır" : "Yaptım"}</Dugme>
      )}
    </li>
  );
  return (
    <div className="od-govde">
      {hata && <Bildirim ton="hata" kapat={() => setHata(null)}>{hata}</Bildirim>}
      {bekleyen.length === 0
        ? <Bos baslik={yapilan.length ? "Bekleyen ödev yok" : "Henüz ödev yok"}>{yapilan.length ? "Verilen bütün ödevler yapıldı." : "Öğretmen ödev verince burada görünür."}</Bos>
        : <ul className="od-liste" aria-label="Yapılacak ödevler">{bekleyen.map(satir)}</ul>}
      {yapilan.length > 0 && (
        <details className="od-yapilan">
          <summary>Yapılanlar ({yapilan.length})</summary>
          <ul className="od-liste" aria-label="Yapılan ödevler">{yapilan.map(satir)}</ul>
        </details>
      )}
    </div>
  );
}
