import { Link } from "react-router";
import { yilliTarihYaz } from "../../shared/tarih";
import { Bos, Dugme, Etiket, Girdi, Hata, Segment, Yukleniyor } from "../../ui";
import { paketOzetiMetni, paraYaz, yontemMetni } from "../finans/model";
import { useOdemeler } from "./hooks";
import { hesapOzeti, iadeVar, LISTE_SINIRI, odemeDurumu, SUZGEC_SECENEKLERI } from "./model";

/** Öğrenci seçimi: ada göre arama; seçilince ekran o öğrencinin hesabına döner. */
export function OgrenciSecimi({ tam }: { tam?: boolean }) {
  const o = useOdemeler();
  if (o.ogrenciId) {
    return (
      <div className="fo-secili">
        <h2><Link to={`/ogrenciler/${encodeURIComponent(o.ogrenciId)}`}>{o.ogrenciAd}</Link></h2>
        <Dugme tur="metin" onClick={() => o.sec(null, null)}>Tüm öğrenciler</Dugme>
      </div>
    );
  }
  return (
    <div className={tam ? "fo-ara fo-tam" : "fo-ara"}>
      <Girdi etiket="Öğrenci ara" type="search" autoComplete="off" value={o.ara} onChange={(e) => o.araYaz(e.target.value)} />
      {o.adaylar && (o.adaylar.length === 0 ? <p className="soluk">Eşleşen öğrenci yok.</p> : (
        <ul className="fo-adaylar" aria-label="Bulunan öğrenciler">{o.adaylar.slice(0, 8).map((a) => <li key={a.id}><button type="button" onClick={() => o.sec(a.id, a.adSoyad)}>{a.adSoyad}</button></li>)}</ul>
      ))}
    </div>
  );
}

export function OdemeListesi({ tam }: { tam?: boolean }) {
  const o = useOdemeler();
  const l = o.liste;
  const veri = l.veri;
  const ozet = veri && hesapOzeti(veri);
  return (
    <>
      <Segment etiket="Durum" secenekler={SUZGEC_SECENEKLERI} deger={o.durum} degistir={o.durumYaz} {...(tam ? { tam } : {})} />
      {l.yukleniyor && <Yukleniyor />}
      {!veri && l.hata && <Hata tekrar={l.yenile}>{o.cevrimici ? "Ödemeler yüklenemedi." : "Bağlantı yok. Ödemeler bağlanınca görünür."}</Hata>}
      {veri?.length === 0 && <Bos baslik={o.durum ? "Bu durumda ödeme yok" : "Ödeme kaydı yok"}>{o.ogrenciId ? "Bu öğrenciye satış yapılınca burada görünür." : "Satış yapıldıkça burada görünür."}</Bos>}
      {veri && ozet && veri.length > 0 && (
        <>
          <dl className="fo-ozet" aria-label="Toplam">
            <div><dt className="soluk">Alınan</dt><dd>{paraYaz(ozet.alinan)}</dd></div>
            <div><dt className="soluk">Bekleyen</dt><dd>{ozet.bekleyen > 0 ? paraYaz(ozet.bekleyen) : "Yok"}</dd></div>
          </dl>
          {iadeVar(veri) && <p className="soluk">Yapılan iadeler Alınan tutardan düşülmez. İade tutarı İade ve düzeltme bölümünde ve Tahsilat raporunda görünür.</p>}
          {veri.length >= LISTE_SINIRI && <p className="soluk">En yeni {LISTE_SINIRI} kayıt gösteriliyor, toplam da bunlara ait. Eskileri görmek için öğrenci arayın.</p>}
          <ul className={`fo-liste${tam ? " fo-tam" : ""}`} aria-label="Ödemeler">
            {veri.map((s) => {
              const d = odemeDurumu(s);
              return (
                <li key={s.id}>
                  <span className="fo-ad">{o.ogrenciId ? <strong>{paketOzetiMetni(s)}</strong> : <strong>{o.adDe(s.ogrenciId)}</strong>}<span className="soluk">{yilliTarihYaz(s.olusmaAt)}{o.ogrenciId ? "" : ` · ${paketOzetiMetni(s)}`}{s.odeme ? ` · ${yontemMetni(s.odeme.yontem)}` : ""}</span></span>
                  <span className="fo-sag"><strong>{paraYaz(s.netKurus)}</strong><Etiket ton={d.ton}>{d.metin}</Etiket></span>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </>
  );
}
