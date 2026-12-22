import { useEffect, useState } from "react";
import type { DersBaglantisi } from "@akademi/shared";
import { apiPost, sunucuSimdi } from "../../shared/api";
import { ApiHata, hataMetniDan } from "../../shared/hata";
import { gecersizKil, useCevrimici } from "../../shared/sorgu";
import { gunBasligi, gunYaz, saatYaz } from "../../shared/tarih";
import { Bildirim, Dugme } from "../../ui";

/** setTimeout sınırı (yaklaşık 24 gün) aşılırsa hemen tetiklenir; uzak ders için bir gün sonra yeniden bakılır. */
const EN_UZUN_BEKLEME_MS = 86_400_000;

/** Sunucu saatine göre açılış ve kapanış anında kendini yeniler. Karar değildir: kapıyı sunucu tutar (L-18), ekran yalnız düğmeyi zamanında gösterir. */
function useAcikMi(acilisAt: string | null, bitisAt: string): "erken" | "acik" | "bitti" {
  const [, yenile] = useState(0);
  const simdi = sunucuSimdi();
  const acilis = acilisAt === null ? 0 : Date.parse(acilisAt);
  const bitis = Date.parse(bitisAt);
  const durum = simdi >= bitis ? "bitti" : simdi < acilis ? "erken" : "acik";
  useEffect(() => {
    if (durum === "bitti") return;
    const hedef = (durum === "erken" ? acilis : bitis) - sunucuSimdi();
    const z = setTimeout(() => yenile((n) => n + 1), Math.min(Math.max(hedef, 0) + 250, EN_UZUN_BEKLEME_MS));
    return () => clearTimeout(z);
  });
  return durum;
}

interface Ozellikler {
  /** Bağlantıyı veren uç (POST). Değer yalnız kişi düğmeye basınca istenir; önbelleğe ve depolamaya yazılmaz. */
  yol: string;
  /** null: açılış saati beklenmez (öğretmen). */
  acilisAt: string | null;
  bitisAt: string;
  metin?: string;
  tam?: boolean;
  /** Liste satırı: açılmadan önce hiçbir şey yazmaz. */
  yalnizAcikken?: boolean;
  gecersiz?: string;
}

/** Sunucudan tek kullanımlık istekle alınan https adresini yeni sekmede açar. Adres yalnız bu bileşenin belleğindedir. */
function useAdresAc(yol: string, gecersiz: string | undefined) {
  const [mesgul, setMesgul] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const [adres, setAdres] = useState<string | null>(null);
  async function ac() {
    // Pencere tıklama anında açılır: yanıt beklendikten sonra açılan pencereyi tarayıcı engeller. Açılan sayfa bu uygulamaya erişemez.
    const pencere = window.open("", "_blank");
    if (pencere) pencere.opener = null;
    setMesgul(true);
    setHata(null);
    try {
      const y = await apiPost<Partial<DersBaglantisi>>(yol, {});
      if (typeof y?.baglanti !== "string" || !y.baglanti.startsWith("https://")) throw new ApiHata("BILINMEYEN");
      setAdres(y.baglanti);
      pencere?.location.replace(y.baglanti);
      if (gecersiz) gecersizKil(gecersiz);
    } catch (e) {
      pencere?.close();
      setHata(hataMetniDan(e));
    } finally {
      setMesgul(false);
    }
  }
  return { mesgul, hata, adres, ac };
}

/** Ders kaydı (kararlar/17): son izleme gününe kadar görünür; süre ve izin kapısını sunucu tutar. */
export function KaydiIzle({ yol, bitisAt, tam }: { yol: string; bitisAt: string; tam?: boolean }) {
  const cevrimici = useCevrimici();
  const { mesgul, hata, adres, ac } = useAdresAc(yol, undefined);
  if (Date.parse(bitisAt) <= sunucuSimdi()) return null;
  return (
    <div className="bg-katil">
      <Dugme tur="ikincil" tam={tam ?? false} disabled={!cevrimici} mesgul={mesgul} mesgulMetni="Açılıyor…" onClick={() => void ac()}>Kaydı izle</Dugme>
      <p className="bg-bekle">{gunYaz(bitisAt)} gününe kadar izlenebilir.</p>
      {adres && <p className="bg-bekle">Kayıt açılmadıysa <a href={adres} target="_blank" rel="noopener noreferrer">buradan açın</a>.</p>}
      {hata && <Bildirim ton="hata">{hata}</Bildirim>}
    </div>
  );
}

/** Ders bağlantısı (karar 04/24, kararlar/16): açılmadan önce ne zaman açılacağını söyler, açılınca dersi yeni sekmede açar. */
export function DerseKatil({ yol, acilisAt, bitisAt, metin = "Derse katıl", tam, yalnizAcikken, gecersiz }: Ozellikler) {
  const cevrimici = useCevrimici();
  const durum = useAcikMi(acilisAt, bitisAt);
  const { mesgul, hata, adres, ac } = useAdresAc(yol, gecersiz);

  if (durum === "bitti") return null;
  if (durum === "erken") {
    if (yalnizAcikken) return null;
    return <p className="bg-bekle">Derse katılma düğmesi {gunBasligi(acilisAt!, new Date(sunucuSimdi())).toLocaleLowerCase("tr-TR")} saat {saatYaz(acilisAt!)} itibarıyla burada açılır.</p>;
  }

  return (
    <div className="bg-katil">
      <Dugme tam={tam ?? false} disabled={!cevrimici} mesgul={mesgul} mesgulMetni="Açılıyor…" onClick={() => void ac()}>{metin}</Dugme>
      {adres && <p className="bg-bekle">Ders açılmadıysa <a href={adres} target="_blank" rel="noopener noreferrer">buradan girin</a>.</p>}
      {hata && <Bildirim ton="hata">{hata}</Bildirim>}
    </div>
  );
}
