import { Bildirim, Dugme } from "../../../ui";
import { useSifreDegistir } from "../degistir";
import { SifreAlani } from "../ortak";
import { POLITIKA_IPUCU } from "../politika";

/** MOBİL: tek sütun, büyük alanlar, göster/gizle alanların altında, ana düğme tam genişlik ve altta. */
export function SifreMobil() {
  const s = useSifreDegistir();
  return (
    <div className="mobil-sayfa sf-sayfa" data-yerlesim="mobile">
      <header className="mobil-baslik"><h1>Şifremi değiştir</h1></header>
      <form className="sfm-form" noValidate onSubmit={(e) => void s.gonder(e)} aria-busy={s.mesgul}>
        <SifreAlani id="sfm-mevcut" alanRef={s.mevcutRef} etiket="Şimdiki şifre" tur="current-password" gorunur={s.gorunur} hata={s.alanHatalari.mevcut} alanSinif="gm-alan" sinif="gm-girdi" />
        <SifreAlani id="sfm-yeni" alanRef={s.sifreRef} etiket="Yeni şifre" gorunur={s.gorunur} aciklama={POLITIKA_IPUCU} hata={s.alanHatalari.sifre} alanSinif="gm-alan" sinif="gm-girdi" />
        <SifreAlani id="sfm-tekrar" alanRef={s.tekrarRef} etiket="Yeni şifre (tekrar)" gorunur={s.gorunur} hata={s.alanHatalari.tekrar} alanSinif="gm-alan" sinif="gm-girdi" son />
        <button type="button" className="gm-goster" aria-pressed={s.gorunur} onClick={s.gorunurDegistir}>{s.gorunur ? "Şifreleri gizle" : "Şifreleri göster"}</button>
        {s.sonuc && <Bildirim ton={s.sonuc.tamam ? "ok" : "hata"}>{s.sonuc.mesaj}</Bildirim>}
        <Dugme type="submit" tam disabled={!s.cevrimici} mesgul={s.mesgul} mesgulMetni="Kaydediliyor…">Şifreyi değiştir</Dugme>
        <p className="soluk">Değişince diğer cihazlardaki girişleriniz kapanır, burada açık kalırsınız.</p>
      </form>
    </div>
  );
}
