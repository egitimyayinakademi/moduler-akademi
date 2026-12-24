import { HassasAkis } from "../../../app/hassasIslem";
import { AltSayfa, Dugme } from "../../../ui";
import { DersKaydi } from "../../kayit";
import { DersOdevi } from "../../odev/DersOdevi";
import { DuzenleMobil, EtkilenenSayfasi } from "../../dersplan/mobile/DuzenleMobil";
import { useDersler } from "../hooks";
import { AyrintiSatirlari, Bekleyenler, Eylemler, OgrenciEkleme, Randevulari, SonucBildirimi, islemOzeti } from "../ortak";
import { YonetimYoklamasi } from "../yoklama";

/** MOBİL: seçili dersin alt sayfası ve ondan açılan sayfalar. Dersler ve Takvim aynı sayfayı açar. */
export function DersSayfasi() {
  const o = useDersler();
  const s = o.secili;
  return (
    <>
      {s && !o.duzenleAcik && !o.etkilenenId && (
        <AltSayfa etiket="Ders ayrıntısı" kapat={o.kapat}>
          <div className="onay">
            <h2>{s.kursAd}</h2>
            {o.ekleAcik ? <OgrenciEkleme tam /> : (
              <>
                <AyrintiSatirlari o={s} />
                <SonucBildirimi />
                <h3>Öğrenciler</h3>
                <Randevulari sinir={5} />
                <YonetimYoklamasi key={`yoklama-${s.id}`} o={s} tam />
                {s.durum === "yayinda" && <Bekleyenler dersId={s.id} />}
                {(s.durum === "yayinda" || s.durum === "tamamlandi") && <DersOdevi key={`odev-${s.id}`} sahip="yonetim" dersId={s.id} yazabilir={o.duzenlenebilir} tam />}
                {(s.durum === "yayinda" || s.durum === "tamamlandi") && <DersKaydi key={s.id} sahip="yonetim" dersId={s.id} yazabilir={o.duzenlenebilir} tam />}
                <div className="onay-eylem-mobil">
                  <Eylemler o={s} tam />
                  <Dugme tur="ikincil" tam onClick={o.kapat}>Kapat</Dugme>
                </div>
              </>
            )}
          </div>
        </AltSayfa>
      )}
      {o.duzenleAcik && s && <DuzenleMobil oturum={s} onBitti={o.duzenleBitti} kapat={o.duzenleKapat} />}
      {o.etkilenenId && <EtkilenenSayfasi dersId={o.etkilenenId} baslik={s ? s.kursAd : ""} kapat={o.etkilenenKapat} />}
      <HassasAkis akis={o.akis} kabuk="alt-sayfa" ozetle={islemOzeti} />
    </>
  );
}
