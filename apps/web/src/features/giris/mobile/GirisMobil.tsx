import { Link } from "react-router";
import { Bildirim, Dugme, Girdi } from "../../../ui";
import { AydinlatmaBaglantisi } from "../../yasal/ortak";
import { useGiris, KOD_UZUNLUGU } from "../hooks";

/**
 * MOBİL görünüm: tam ekran tek sütun, üstte kısa başlık ve geri, ana düğme altta başparmak erişiminde.
 * Sayısal klavye ve SMS kodu önerisi, 44 px dokunma alanı, 16 px yazı. Web görünümüyle düzen paylaşmaz.
 */
export function GirisMobil() {
  const g = useGiris();
  return (
    <main className="gm-sayfa" data-yerlesim="mobile">
      {g.adim === "kimlik" ? (
        <form key="kimlik" className="gm-form" noValidate onSubmit={(e) => void g.kimlikGonder(e)} aria-busy={g.mesgul}>
          <header className="gm-ust">
            <p className="gm-logo">Akademi</p>
            <h1>Giriş yap</h1>
          </header>
          {g.uyari && <p role="status" className="sonuc gm-uyari">{g.uyari}</p>}
          {g.bilgi && <Bildirim ton="ok">{g.bilgi}</Bildirim>}
          {g.hata && <Bildirim ton="hata">{g.hata}</Bildirim>}
          <Girdi
            id="gm-eposta"
            ref={g.epostaRef}
            etiket="E-posta"
            alanSinif="gm-alan"
            sinif="gm-girdi"
            type="email"
            inputMode="email"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="next"
            value={g.eposta}
            onChange={(e) => g.setEposta(e.target.value)}
            hata={g.alanHatalari.eposta}
          />
          <Girdi
            id="gm-parola"
            ref={g.parolaRef}
            etiket="Şifre"
            alanSinif="gm-alan"
            sinif="gm-girdi"
            type={g.parolaGorunur ? "text" : "password"}
            autoComplete="current-password"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
            hata={g.alanHatalari.parola}
            altEk={
              <button type="button" className="gm-goster" aria-pressed={g.parolaGorunur} onClick={g.parolaGorunurDegistir}>
                {g.parolaGorunur ? "Şifreyi gizle" : "Şifreyi göster"}
              </button>
            }
          />
          <Link className="gm-unuttum" to="/sifremi-unuttum">Şifremi unuttum</Link>
          <AydinlatmaBaglantisi sinif="gm-unuttum" />
          <div className="gm-eylem">
            <Dugme type="submit" tam className="gm-ana" mesgul={g.mesgul} mesgulMetni="Kontrol ediliyor…">Devam et</Dugme>
          </div>
        </form>
      ) : (
        <form key="kod" className="gm-form" noValidate onSubmit={(e) => void g.kodGonder(e)} aria-busy={g.mesgul}>
          <header className="gm-ust">
            <button type="button" className="gm-geri" disabled={g.mesgul} onClick={g.geri}>
              ‹ Geri dön, yeni kod iste
            </button>
            <h1>Kodu girin</h1>
            <p className="soluk gm-aciklama">E-posta adresinize gönderilen {KOD_UZUNLUGU} haneli kodu yazın. Gelmediyse istenmeyen posta klasörüne bakın.</p>
          </header>
          {g.hata && <Bildirim ton="hata">{g.hata}</Bildirim>}
          <Girdi
            id="gm-kod"
            ref={g.kodRef}
            etiket="Doğrulama kodu"
            alanSinif="gm-alan"
            sinif="gm-girdi gm-kod"
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="one-time-code"
            enterKeyHint="go"
            autoFocus
            value={g.kod}
            onChange={(e) => g.setKod(e.target.value)}
            hata={g.alanHatalari.kod}
          />
          <div className="gm-eylem">
            <Dugme type="submit" tam className="gm-ana" mesgul={g.mesgul} mesgulMetni="Giriş yapılıyor…">Giriş yap</Dugme>
          </div>
        </form>
      )}
    </main>
  );
}
