import { useState } from "react";
import { Link } from "react-router";
import { Bildirim, Dugme, Doluluk } from "../../ui";
import { gunYaz, saatYaz } from "../../shared/tarih";
import { PaketIste } from "../aranacak/ortak";
import type { DersBulSatiri } from "../randevu/api";
import { Haftalar } from "./Haftalar";
import { PROGRAM, engel, engelMetni, hakMetni, iptalBilgisi, minEksikMetni, useDersBul } from "./hooks";

export const BAGLANTI_YOK = "Bağlantı yok. Bağlanınca tekrar deneyin.";
export const turMetni = (t: "bireysel" | "grup") => (t === "grup" ? "Grup" : "Bireysel");

export function SonucBildirimi() {
  const o = useDersBul();
  if (!o.sonuc) return null;
  return (
    <Bildirim ton={o.sonuc.tamam ? "ok" : "hata"} kapat={o.sonucuKapat}>
      {o.sonuc.mesaj}
      {o.sonuc.randevuAlindi && <> <Link to={PROGRAM[o.kimin].yol}>{PROGRAM[o.kimin].metin}</Link></>}
    </Bildirim>
  );
}

/** Satırın ikinci satırı: ders, tür, öğretmen, kalan yer. Başka öğrenci verisi yok. */
export function SatirAlti({ d }: { d: DersBulSatiri }) {
  const o = useDersBul();
  const e = engel(d, o.doldu);
  return (
    <span className="soluk">
      {turMetni(d.tur)} · {d.ogretmenAd} · {e?.tur === "doldu" ? d.beklemede ? "Doldu, haber bekliyorsunuz" : "Doldu" : e?.tur === "benim" ? o.kimin === "kendi" ? "Randevunuz var" : "Randevusu var" : `${d.kalanYer} yer kaldı`}
    </span>
  );
}

/** Seçili dersin özeti ve onay: iki görünümde aynı içerik; kabuk (panel / alt sayfa) ve düğme genişliği görünümde. */
export function Ozet({ d, tam }: { d: DersBulSatiri; tam?: boolean }) {
  const o = useDersBul();
  const [haftalarAcik, setHaftalarAcik] = useState<string | null>(null);
  const e = engel(d, o.doldu);
  const hak = hakMetni(d);
  const eksik = minEksikMetni(d);
  if (haftalarAcik === d.oturumId) return <Haftalar key={d.oturumId} d={d} {...(tam ? { tam } : {})} geri={() => setHaftalarAcik(null)} />;
  return (
    <div className="db-ozet">
      <h2>{d.kursAd}</h2>
      <dl className="ayrinti">
        <dt>Tarih</dt><dd>{gunYaz(d.baslangicAt)}, {saatYaz(d.baslangicAt)}-{saatYaz(d.bitisAt)}</dd>
        <dt>Öğretmen</dt><dd>{d.ogretmenAd}</dd>
        <dt>Süre</dt><dd>{d.sureDk} dk · {turMetni(d.tur)}</dd>
        <dt>Doluluk</dt><dd><Doluluk dolu={d.max - d.kalanYer} max={d.max} min={d.min} /></dd>
      </dl>
      {eksik && <p className="soluk">{eksik}</p>}
      <SonucBildirimi />
      {e === null && (
        <>
          <p className="db-hak">{hak}</p>
          <p className="soluk">{iptalBilgisi(d, o.sunucuSaati, o.kimin)}</p>
          <Dugme tam={!!tam} disabled={!o.cevrimici || o.mesgul} mesgul={o.mesgul} mesgulMetni="Onaylanıyor…" onClick={() => void o.onayla()}>Randevuyu onayla</Dugme>
        </>
      )}
      {e && (
        <>
          <p role="status"><strong>{engelMetni(e, o.kimin)}</strong></p>
          {e.tur === "doldu" && (
            <>
              <p className="soluk">{d.beklemede ? "Yer açılınca bildirim alacaksınız." : "Yer açılırsa bildirim alabilirsiniz. Yer ayrılmaz, ilk alan kaydolur."}</p>
              <Dugme tur="ikincil" tam={!!tam} disabled={!o.cevrimici} mesgul={o.bekleMesgul} mesgulMetni="Kaydediliyor…" onClick={() => void o.bekle(d)}>{d.beklemede ? "Beklemekten vazgeç" : "Yer açılınca haber ver"}</Dugme>
            </>
          )}
          {e.tur === "hak_yok" && <PaketIste {...(o.cocukId ? { cocukId: o.cocukId } : {})} {...(tam ? { tam } : {})} />}
          {e.tur === "cakisma" && <Link to={PROGRAM[o.kimin].yol} className="dugme dugme-ikincil">{PROGRAM[o.kimin].metin}</Link>}
        </>
      )}
      {d.haftalik && e?.tur !== "hak_yok" && <Dugme tur="ikincil" tam={!!tam} disabled={!o.cevrimici || o.mesgul} onClick={() => setHaftalarAcik(d.oturumId)}>{e ? "Diğer haftalara bak" : "Birkaç haftayı birlikte al"}</Dugme>}
    </div>
  );
}
