import { Bildirim, Dugme } from "../../../ui";
import { useSifreDegistir } from "../degistir";
import { SifreAlani } from "../ortak";
import { POLITIKA_IPUCU } from "../politika";

/** WEB: dar form, düğmeler alanların hemen altında yan yana. Mobil görünümle düzen paylaşmaz. */
export function SifreWeb() {
  const s = useSifreDegistir();
  return (
    <div className="p-sayfa sf-sayfa" data-yerlesim="web">
      <header className="pw-ust"><div><h1>Şifremi değiştir</h1><p className="soluk">Değişince diğer cihazlardaki girişleriniz kapanır, burada açık kalırsınız.</p></div></header>
      {s.sonuc && <Bildirim ton={s.sonuc.tamam ? "ok" : "hata"}>{s.sonuc.mesaj}</Bildirim>}
      <form className="sfw-form" noValidate onSubmit={(e) => void s.gonder(e)} aria-busy={s.mesgul}>
        <SifreAlani id="sfw-mevcut" alanRef={s.mevcutRef} etiket="Şimdiki şifre" tur="current-password" gorunur={s.gorunur} hata={s.alanHatalari.mevcut} />
        <SifreAlani id="sfw-yeni" alanRef={s.sifreRef} etiket="Yeni şifre" gorunur={s.gorunur} aciklama={POLITIKA_IPUCU} hata={s.alanHatalari.sifre} />
        <SifreAlani id="sfw-tekrar" alanRef={s.tekrarRef} etiket="Yeni şifre (tekrar)" gorunur={s.gorunur} hata={s.alanHatalari.tekrar} son />
        <div className="onay-eylem-web">
          <Dugme type="submit" disabled={!s.cevrimici} mesgul={s.mesgul} mesgulMetni="Kaydediliyor…">Şifreyi değiştir</Dugme>
          <Dugme type="button" tur="metin" aria-pressed={s.gorunur} onClick={s.gorunurDegistir}>{s.gorunur ? "Şifreleri gizle" : "Şifreleri göster"}</Dugme>
        </div>
      </form>
    </div>
  );
}
