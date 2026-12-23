import { HassasAkis } from "../../app/hassasIslem";
import { Bildirim, Dugme, Girdi, Hata, Pencere, Yukleniyor } from "../../ui";
import { finansAyarOzeti, ONAY_ACIKLAMASI, ONAY_BASLIGI, TAVAN_ACIKLAMASI, TAVAN_BASLIGI, useFinansAyari } from "./hooks";

/** WEB: Ayarlar sayfasında ayrı bölüm; iki kural yan yana değer ve düğmeyle, indirim sınırı ortadaki pencerede değişir. */
export function FinansAyariWeb() {
  const f = useFinansAyari();
  if (!f.gorunur) return null;
  return (
    <section className="bkw-bolum" aria-label="Satış ve ödeme kuralları">
      <h2>Satış ve ödeme kuralları</h2>
      {f.akis.sonuc && <Bildirim ton={f.akis.sonuc.tamam ? "ok" : "hata"} kapat={() => f.akis.setSonuc(null)}>{f.akis.sonuc.mesaj}</Bildirim>}
      {f.kayit.yukleniyor && !f.kayit.veri && <Yukleniyor />}
      {!f.kayit.veri && f.kayit.hata && <Hata tekrar={f.kayit.yenile}>{f.kayit.hata}</Hata>}
      {f.kayit.veri && (
        <ul className="faw-liste">
          <li>
            <div><strong>{ONAY_BASLIGI}</strong><p className="soluk">{ONAY_ACIKLAMASI}</p></div>
            <span>{f.onayAcik ? "Açık" : "Kapalı"}</span>
            {f.duzenlenebilir && <Dugme tur="ikincil" disabled={!f.cevrimici} aria-label={`${ONAY_BASLIGI}: ${f.onayAcik ? "kapat" : "aç"}`} onClick={f.onayiDegistir}>{f.onayAcik ? "Kapat" : "Aç"}</Dugme>}
          </li>
          <li>
            <div><strong>{TAVAN_BASLIGI}</strong><p className="soluk">{TAVAN_ACIKLAMASI}</p></div>
            <span>%{f.tavan}</span>
            {f.duzenlenebilir && <Dugme tur="ikincil" disabled={!f.cevrimici} aria-label={`${TAVAN_BASLIGI}: değiştir`} onClick={f.tavaniAc}>Değiştir</Dugme>}
          </li>
        </ul>
      )}
      {f.form && f.akis.islem === null && (
        <Pencere etiket={TAVAN_BASLIGI} kapat={f.formuKapat}>
          <form className="onay" noValidate onSubmit={f.tavanDevam}>
            <h2>{TAVAN_BASLIGI}</h2>
            <Girdi data-ilk-odak="" etiket="İndirim sınırı (%)" aciklama={TAVAN_ACIKLAMASI} inputMode="numeric" autoComplete="off" value={f.form.metin} hata={f.form.hata} onChange={(e) => f.tavanYaz(e.target.value)} />
            <div className="onay-eylem-web">
              <Dugme type="submit">Devam et</Dugme>
              <Dugme tur="metin" onClick={f.formuKapat}>Vazgeç</Dugme>
            </div>
          </form>
        </Pencere>
      )}
      <HassasAkis akis={f.akis} kabuk="pencere" ozetle={finansAyarOzeti} />
    </section>
  );
}
