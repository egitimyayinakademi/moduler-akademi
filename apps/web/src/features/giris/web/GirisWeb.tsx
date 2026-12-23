import { Link } from "react-router";
import { Bildirim, Dugme, Girdi } from "../../../ui";
import { AydinlatmaBaglantisi } from "../../yasal/ortak";
import { useGiris, KOD_UZUNLUGU } from "../hooks";

/**
 * WEB görünümü: solda marka alanı, sağda ortalanmış dar form; ikincil eylem düğmenin altında.
 * Mobil görünümle düzen paylaşmaz; `useGiris` çekirdeğini ve tasarım sistemi parçalarını paylaşır.
 */
export function GirisWeb() {
  const g = useGiris();
  return (
    <div className="gw-sayfa" data-yerlesim="web">
      <div className="gw-marka">
        <p className="gw-logo">Akademi</p>
        <p className="gw-slogan">Dersler, randevular ve haklar tek yerde.</p>
      </div>
      <main className="gw-alan">
        {g.adim === "kimlik" ? (
          <form key="kimlik" className="gw-form" noValidate onSubmit={(e) => void g.kimlikGonder(e)} aria-busy={g.mesgul}>
            <h1>Giriş yap</h1>
            {g.uyari && <p role="status" className="sonuc gw-uyari">{g.uyari}</p>}
            {g.bilgi && <Bildirim ton="ok">{g.bilgi}</Bildirim>}
            {g.hata && <Bildirim ton="hata">{g.hata}</Bildirim>}
            <Girdi
              id="gw-eposta"
              ref={g.epostaRef}
              etiket="E-posta"
              alanSinif="gw-alan-grubu"
              sinif="gw-girdi"
              type="email"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              autoFocus
              value={g.eposta}
              onChange={(e) => g.setEposta(e.target.value)}
              hata={g.alanHatalari.eposta}
            />
            <Girdi
              id="gw-parola"
              ref={g.parolaRef}
              etiket="Şifre"
              alanSinif="gw-alan-grubu"
              sinif="gw-girdi"
              sarmalSinif="gw-parola"
              type={g.parolaGorunur ? "text" : "password"}
              autoComplete="current-password"
              autoCapitalize="none"
              spellCheck={false}
              hata={g.alanHatalari.parola}
              sonEk={
                <button type="button" className="gw-goster" aria-pressed={g.parolaGorunur} onClick={g.parolaGorunurDegistir}>
                  {g.parolaGorunur ? "Şifreyi gizle" : "Şifreyi göster"}
                </button>
              }
            />
            <Dugme type="submit" className="gw-ana" mesgul={g.mesgul} mesgulMetni="Kontrol ediliyor…">Devam et</Dugme>
            <Link className="gw-unuttum" to="/sifremi-unuttum">Şifremi unuttum</Link>
            <AydinlatmaBaglantisi sinif="gw-unuttum" />
          </form>
        ) : (
          <form key="kod" className="gw-form" noValidate onSubmit={(e) => void g.kodGonder(e)} aria-busy={g.mesgul}>
            <h1>Kodu girin</h1>
            <p className="soluk">E-posta adresinize gönderilen {KOD_UZUNLUGU} haneli kodu yazın. Gelmediyse istenmeyen posta klasörüne bakın.</p>
            {g.hata && <Bildirim ton="hata">{g.hata}</Bildirim>}
            <Girdi
              id="gw-kod"
              ref={g.kodRef}
              etiket="Doğrulama kodu"
              alanSinif="gw-alan-grubu"
              sinif="gw-girdi gw-kod"
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              autoComplete="one-time-code"
              autoFocus
              value={g.kod}
              onChange={(e) => g.setKod(e.target.value)}
              hata={g.alanHatalari.kod}
            />
            <Dugme type="submit" className="gw-ana" mesgul={g.mesgul} mesgulMetni="Giriş yapılıyor…">Giriş yap</Dugme>
            <Dugme tur="metin" className="gw-geri" disabled={g.mesgul} onClick={g.geri}>Geri dön, yeni kod iste</Dugme>
          </form>
        )}
      </main>
    </div>
  );
}
