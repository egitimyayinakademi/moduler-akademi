import { HassasAkis } from "../../../app/hassasIslem";
import { kisaTarihYaz } from "../../../shared/tarih";
import { Bildirim, Dugme, Hata, MetinAlani, Pencere, Yukleniyor } from "../../../ui";
import { METIN_TURLERI, turBul, useYasalMetinler, yasalOzeti } from "../yonetim";

/** WEB: Ayarlar'ın altında ayrı bölüm; iki metin satırı, düzenleme geniş pencerede. */
export function YasalMetinlerWeb() {
  const y = useYasalMetinler();
  if (!y.gorunur) return null;
  const v = y.kayit.veri;
  return (
    <section className="bkw-bolum" aria-label="Yasal metinler">
      <h2>Yasal metinler</h2>
      {y.akis.sonuc && <Bildirim ton={y.akis.sonuc.tamam ? "ok" : "hata"} kapat={() => y.akis.setSonuc(null)}>{y.akis.sonuc.mesaj}</Bildirim>}
      {y.kayit.yukleniyor && !v && <Yukleniyor />}
      {!v && y.kayit.hata && <Hata tekrar={y.kayit.yenile}>{y.kayit.hata}</Hata>}
      {v && (
        <ul className="ysw-turler">
          {METIN_TURLERI.map((t) => {
            const m = v.metinler[t.tur];
            return (
              <li key={t.tur}>
                <div><strong>{t.baslik}</strong><p className="soluk">{m ? `Son güncelleme ${kisaTarihYaz(m.guncellemeAt)}` : t.bos}</p></div>
                {y.duzenlenebilir && <Dugme tur="ikincil" disabled={!y.cevrimici} aria-label={`${t.baslik}: ${m ? "değiştir" : "metni gir"}`} onClick={() => y.ac(t.tur)}>{m ? "Değiştir" : "Metni gir"}</Dugme>}
              </li>
            );
          })}
        </ul>
      )}
      {y.form && y.akis.islem === null && (
        <Pencere etiket={turBul(y.form.tur).baslik} kapat={y.kapat} sinif="ys-katman">
          <form className="onay" noValidate onSubmit={y.devam}>
            <h2>{turBul(y.form.tur).baslik}</h2>
            {y.akis.sonuc && !y.akis.sonuc.tamam && <Bildirim ton="hata">{y.akis.sonuc.mesaj}</Bildirim>}
            <MetinAlani data-ilk-odak="" etiket="Metin" aciklama="Düz metin. Boş satırlar korunur." rows={16} value={y.form.metin} hata={y.form.hata} onChange={(e) => y.yaz(e.target.value)} />
            <div className="onay-eylem-web"><Dugme type="submit">Devam et</Dugme><Dugme tur="metin" onClick={y.kapat}>Vazgeç</Dugme></div>
          </form>
        </Pencere>
      )}
      <HassasAkis akis={y.akis} kabuk="pencere" ozetle={yasalOzeti} />
    </section>
  );
}
