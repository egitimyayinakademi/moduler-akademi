import { HassasAkis } from "../../../app/hassasIslem";
import { Bildirim, Bos, Dugme, Hata, Segment, Yukleniyor } from "../../../ui";
import { useRandevular } from "../hooks";
import { BOS_METNI, Durum, HaftaRandevulari, ILK_METIN, IstisnaDugmesi, OgrenciArama, Sonuc, istisnaOzeti, zaman } from "../ortak";

/** WEB: öğrenci ara, sonra Yaklaşan/Geçmiş tablosu (Ders, Zaman, Öğretmen, Durum); süre içi randevuda "Randevuyu iptal et". İstisna sonraki dilim. */
export function RandevularWeb() {
  const o = useRandevular();
  const liste = o.liste.veri;
  return (
    <div className="rw-sayfa" data-yerlesim="web">
      <header className="rw-ust">
        <div><h1>Randevular</h1><p className="soluk">{ILK_METIN}</p></div>
        {o.ogrenci && <Segment etiket="Randevu listesi" deger={o.kapsam} secenekler={[{ deger: "yaklasan", metin: "Yaklaşan" }, { deger: "gecmis", metin: "Geçmiş" }]} degistir={o.kapsamDegistir} />}
      </header>
      {o.baglantiYok && <Bildirim ton="hata">Bağlantı yok. Bağlanınca tekrar deneyin.</Bildirim>}
      <Sonuc />
      <section className="rw-liste" aria-label="Randevu listesi">
        <OgrenciArama />
        <HaftaRandevulari />
        {o.ogrenci && o.liste.yukleniyor && <Yukleniyor />}
        {o.ogrenci && !liste && o.liste.hata && <Hata tekrar={o.liste.yenile}>{o.liste.hata}</Hata>}
        {liste?.length === 0 && <Bos baslik={BOS_METNI}>{""}</Bos>}
        {!!liste?.length && (
          <table className="rw-tablo">
            <caption className="sr-only">Öğrencinin randevuları</caption>
            <thead><tr><th scope="col">Ders</th><th scope="col">Zaman</th><th scope="col">Öğretmen</th><th scope="col">Durum</th><th scope="col"><span className="sr-only">Eylem</span></th></tr></thead>
            <tbody>
              {liste.map((r) => (
                <tr key={r.id}>
                  <td>{r.kursAd}</td><td>{zaman(r)}</td><td>{r.ogretmenAd}</td><td><Durum r={r} /></td>
                  <td>{o.yazabilir && r.durum === "onaylandi" && r.iptalEdilebilir && <Dugme tur="metin" disabled={!o.cevrimici || o.iptalMesgul} onClick={() => void o.iptal(r.id)}>Randevuyu iptal et</Dugme>}<IstisnaDugmesi r={r} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      <HassasAkis akis={o.istisnaAkis} kabuk="pencere" ozetle={istisnaOzeti} />
    </div>
  );
}
