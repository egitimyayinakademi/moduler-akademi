import { AydinlatmaBaglantisi } from "../../yasal/ortak";
import { Link } from "react-router";
import { Bildirim, Dugme, Girdi } from "../../../ui";
import { POLITIKA_IPUCU, useDavet } from "../hooks";

/**
 * MOBİL görünüm: tam ekran tek sütun, ana düğme altta başparmak erişiminde, 16 px yazı, göster/gizle alanın altında.
 * Web görünümüyle düzen paylaşmaz; `useDavet` çekirdeğini paylaşır.
 */
export function DavetMobil() {
  const d = useDavet();
  return (
    <main className="gm-sayfa" data-yerlesim="mobile">
      {d.gecersiz ? (
        <div className="gm-form">
          <header className="gm-ust">
            <p className="gm-logo">Akademi</p>
            <h1>Bağlantı kullanılamıyor</h1>
          </header>
          <Bildirim ton="hata">{d.gecersizMetni}</Bildirim>
          <div className="gm-eylem">
            <Link className="dugme dugme-tam dv-baglanti gm-ana" to="/giris">Giriş ekranına dön</Link>
          </div>
        </div>
      ) : (
        <form className="gm-form" noValidate onSubmit={(e) => void d.gonder(e)} aria-busy={d.mesgul}>
          <header className="gm-ust">
            <p className="gm-logo">Akademi</p>
            <h1>{d.baslik}</h1>
          </header>
          {d.hata && <Bildirim ton="hata">{d.hata}</Bildirim>}
          <Girdi
            id="dm-sifre"
            ref={d.sifreRef}
            etiket="Yeni şifre"
            alanSinif="gm-alan"
            sinif="gm-girdi"
            type={d.gorunur ? "text" : "password"}
            autoComplete="new-password"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="next"
            aciklama={POLITIKA_IPUCU}
            hata={d.alanHatalari.sifre}
            altEk={
              <button type="button" className="gm-goster" aria-pressed={d.gorunur} onClick={d.gorunurDegistir}>
                {d.gorunur ? "Şifreyi gizle" : "Şifreyi göster"}
              </button>
            }
          />
          <Girdi
            id="dm-tekrar"
            ref={d.tekrarRef}
            etiket="Yeni şifre (tekrar)"
            alanSinif="gm-alan"
            sinif="gm-girdi"
            type={d.gorunur ? "text" : "password"}
            autoComplete="new-password"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
            hata={d.alanHatalari.tekrar}
          />
          <AydinlatmaBaglantisi sinif="gm-unuttum" />
          <div className="gm-eylem">
            <Dugme type="submit" tam className="gm-ana" mesgul={d.mesgul} mesgulMetni="Kaydediliyor…">Şifreyi kaydet</Dugme>
          </div>
        </form>
      )}
    </main>
  );
}
