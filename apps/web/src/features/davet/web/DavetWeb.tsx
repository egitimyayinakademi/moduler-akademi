import { AydinlatmaBaglantisi } from "../../yasal/ortak";
import { Link } from "react-router";
import { Bildirim, Dugme, Girdi } from "../../../ui";
import { POLITIKA_IPUCU, useDavet } from "../hooks";

/**
 * WEB görünümü: solda marka alanı, sağda ortalanmış dar form; politika ipucu alanın altında.
 * Mobil görünümle düzen paylaşmaz; `useDavet` çekirdeğini paylaşır.
 */
export function DavetWeb() {
  const d = useDavet();
  return (
    <div className="gw-sayfa" data-yerlesim="web">
      <div className="gw-marka">
        <p className="gw-logo">Akademi</p>
        <p className="gw-slogan">{d.slogan}</p>
      </div>
      <main className="gw-alan">
        {d.gecersiz ? (
          <div className="gw-form">
            <h1>Bağlantı kullanılamıyor</h1>
            <Bildirim ton="hata">{d.gecersizMetni}</Bildirim>
            <Link className="dugme-ikincil dv-baglanti" to="/giris">Giriş ekranına dön</Link>
          </div>
        ) : (
          <form className="gw-form" noValidate onSubmit={(e) => void d.gonder(e)} aria-busy={d.mesgul}>
            <h1>{d.baslik}</h1>
            {d.hata && <Bildirim ton="hata">{d.hata}</Bildirim>}
            <Girdi
              id="dw-sifre"
              ref={d.sifreRef}
              etiket="Yeni şifre"
              alanSinif="gw-alan-grubu"
              sinif="gw-girdi"
              sarmalSinif="gw-parola"
              type={d.gorunur ? "text" : "password"}
              autoComplete="new-password"
              autoCapitalize="none"
              spellCheck={false}
              autoFocus
              aciklama={POLITIKA_IPUCU}
              hata={d.alanHatalari.sifre}
              sonEk={
                <button type="button" className="gw-goster" aria-pressed={d.gorunur} onClick={d.gorunurDegistir}>
                  {d.gorunur ? "Şifreyi gizle" : "Şifreyi göster"}
                </button>
              }
            />
            <Girdi
              id="dw-tekrar"
              ref={d.tekrarRef}
              etiket="Yeni şifre (tekrar)"
              alanSinif="gw-alan-grubu"
              sinif="gw-girdi"
              type={d.gorunur ? "text" : "password"}
              autoComplete="new-password"
              autoCapitalize="none"
              spellCheck={false}
              hata={d.alanHatalari.tekrar}
            />
            <Dugme type="submit" className="gw-ana" mesgul={d.mesgul} mesgulMetni="Kaydediliyor…">Şifreyi kaydet</Dugme>
            <AydinlatmaBaglantisi sinif="gw-unuttum" />
          </form>
        )}
      </main>
    </div>
  );
}
