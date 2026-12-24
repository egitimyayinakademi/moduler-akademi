import { HassasAkis } from "../../../app/hassasIslem";
import { YanPanel } from "../../../ui";
import { DersKaydi } from "../../kayit";
import { DersOdevi } from "../../odev/DersOdevi";
import { DuzenleWeb, EtkilenenPenceresi } from "../../dersplan/web/DuzenleWeb";
import { useDersler } from "../hooks";
import { AyrintiSatirlari, Bekleyenler, Eylemler, OgrenciEkleme, Randevulari, SonucBildirimi, islemOzeti, zaman } from "../ortak";
import { YonetimYoklamasi } from "../yoklama";

/** WEB: seçili dersin yan paneli. Dersler ve Takvim aynı paneli açar; ders iki yerde farklı yönetilmez. */
export function DersPaneli() {
  const o = useDersler();
  const s = o.secili;
  if (!s) return null;
  return (
    <YanPanel etiket="Ders ayrıntısı" baslik={s.kursAd} kapat={o.kapat}>
      <AyrintiSatirlari o={s} />
      {!o.ekleAcik && <SonucBildirimi />}
      {o.ekleAcik ? <OgrenciEkleme /> : (
        <>
          <h3>Öğrenciler</h3>
          <Randevulari />
          <YonetimYoklamasi key={`yoklama-${s.id}`} o={s} />
          {s.durum === "yayinda" && <Bekleyenler dersId={s.id} />}
          {(s.durum === "yayinda" || s.durum === "tamamlandi") && <DersOdevi key={`odev-${s.id}`} sahip="yonetim" dersId={s.id} yazabilir={o.duzenlenebilir} />}
          {(s.durum === "yayinda" || s.durum === "tamamlandi") && <DersKaydi key={s.id} sahip="yonetim" dersId={s.id} yazabilir={o.duzenlenebilir} />}
          <Eylemler o={s} />
        </>
      )}
    </YanPanel>
  );
}

/** Panelin açtığı pencereler: düzenleme, etkilenenler, iptal onayı. */
export function DersKatmanlari() {
  const o = useDersler();
  const s = o.secili;
  return (
    <>
      {o.duzenleAcik && s && <DuzenleWeb oturum={s} onBitti={o.duzenleBitti} kapat={o.duzenleKapat} />}
      {o.etkilenenId && <EtkilenenPenceresi dersId={o.etkilenenId} baslik={s ? `${s.kursAd}, ${zaman(s)}` : ""} kapat={o.etkilenenKapat} />}
      <HassasAkis akis={o.akis} kabuk="pencere" ozetle={islemOzeti} />
    </>
  );
}
