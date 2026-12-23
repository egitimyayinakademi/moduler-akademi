import { HassasAkis } from "../../../app/hassasIslem";
import { Bildirim, Bos, Dugme, Hata, Segment, Yukleniyor, YanPanel } from "../../../ui";
import { DersKaydi } from "../../kayit";
import { DersOdevi } from "../../odev/DersOdevi";
import { useDersler } from "../hooks";
import { SihirbazWeb } from "../../dersplan/web/SihirbazWeb";
import { DuzenleWeb, EtkilenenPenceresi } from "../../dersplan/web/DuzenleWeb";
import { AyrintiSatirlari, BAGLANTI_YOK, Bekleyenler, BOS_METNI, Durum, Eylemler, OgrenciEkleme, Randevulari, SonucBildirimi, islemOzeti, minEksik, turMetni, zaman } from "../ortak";

/**
 * WEB: tablo (Ders, Öğretmen, Zaman, Doluluk, Durum) + satıra tıkla `YanPanel` (öğrenciler, eylemler). Yeni ders sihirbazı ve düzenleme sonraki dilim.
 * Mobil görünümle düzen paylaşmaz; `useDersler` çekirdeğini paylaşır. Metinler: ekip/faz1/03_ekranlar 3.
 */
export function DerslerWeb() {
  const o = useDersler();
  const liste = o.liste.veri?.oturumlar;
  const s = o.secili;
  return (
    <div className="rw-sayfa" data-yerlesim="web">
      <header className="rw-ust">
        <div><h1>Dersler</h1><p className="soluk">Önümüzdeki 28 gün (geçmişte son 28 gün).</p></div>
        {o.duzenlenebilir && <Dugme tur="ana" onClick={o.yeniAc}>Yeni ders</Dugme>}
        <Segment etiket="Ders listesi" deger={o.segment} secenekler={[{ deger: "yaklasan", metin: "Yaklaşan" }, { deger: "taslak", metin: "Taslak" }, { deger: "gecmis", metin: "Geçmiş" }]} degistir={o.segmentDegistir} />
      </header>
      {o.baglantiYok && <Bildirim ton="hata">{BAGLANTI_YOK}</Bildirim>}
      {!s && <SonucBildirimi />}
      <div className={s ? "dr-govde dr-govde-panelli" : "dr-govde"}>
        <section className="rw-liste" aria-label="Ders listesi">
          {o.liste.yukleniyor && <Yukleniyor />}
          {!o.liste.veri && o.liste.hata && <Hata tekrar={o.liste.yenile}>{o.liste.hata}</Hata>}
          {liste?.length === 0 && <Bos baslik={o.segment === "taslak" ? "Taslak ders yok." : BOS_METNI}>{""}</Bos>}
          {o.liste.veri?.kesildi && <p className="soluk">Liste kısaltıldı: aralığı daraltın.</p>}
          {!!liste?.length && (
            <table className="rw-tablo">
              <caption className="sr-only">Dersler</caption>
              <thead><tr><th scope="col">Ders</th><th scope="col">Öğretmen</th><th scope="col">Zaman</th><th scope="col">Doluluk</th><th scope="col">Durum</th></tr></thead>
              <tbody>
                {liste.map((x) => (
                  <tr key={x.id} className={x.id === o.seciliId ? "secili" : undefined}>
                    <td><button type="button" className="satir-dugme" aria-pressed={x.id === o.seciliId} onClick={() => o.sec(x.id)}>{x.kursAd} · {turMetni(x.tur)}</button></td>
                    <td>{x.ogretmenAd}</td>
                    <td>{zaman(x)}</td>
                    <td>{x.randevuSayisi}/{x.max}{minEksik(x) && <span className="soluk"> · {minEksik(x)}</span>}</td>
                    <td><Durum o={x} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
        {s && (
          <YanPanel etiket="Ders ayrıntısı" baslik={s.kursAd} kapat={o.kapat}>
            <AyrintiSatirlari o={s} />
            {!o.ekleAcik && <SonucBildirimi />}
            {o.ekleAcik ? <OgrenciEkleme /> : (
              <>
                <h3>Öğrenciler</h3>
                <Randevulari />
                {s.durum === "yayinda" && <Bekleyenler dersId={s.id} />}
                {(s.durum === "yayinda" || s.durum === "tamamlandi") && <DersOdevi key={`odev-${s.id}`} sahip="yonetim" dersId={s.id} yazabilir={o.duzenlenebilir} />}
                {(s.durum === "yayinda" || s.durum === "tamamlandi") && <DersKaydi key={s.id} sahip="yonetim" dersId={s.id} yazabilir={o.duzenlenebilir} />}
                <Eylemler o={s} />
              </>
            )}
          </YanPanel>
        )}
      </div>
      {o.duzenleAcik && s && <DuzenleWeb oturum={s} onBitti={o.duzenleBitti} kapat={o.duzenleKapat} />}
      {o.etkilenenId && <EtkilenenPenceresi dersId={o.etkilenenId} baslik={s ? `${s.kursAd}, ${zaman(s)}` : ""} kapat={o.etkilenenKapat} />}
      {o.yeniAcik && <SihirbazWeb onBitti={o.yeniBitti} kapat={o.yeniKapat} />}
      <HassasAkis akis={o.akis} kabuk="pencere" ozetle={islemOzeti} />
    </div>
  );
}
