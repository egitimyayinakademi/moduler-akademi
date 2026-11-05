import { useGiris, KOD_UZUNLUGU } from "../hooks";

/**
 * MOBİL görünüm: tam ekran tek sütun, üstte kısa başlık ve geri, ana düğme altta başparmak erişiminde.
 * Sayısal klavye ve SMS kodu önerisi, 44 px dokunma alanı, 16 px yazı. Web görünümüyle bileşen paylaşmaz.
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
          {g.hata && <p role="alert" className="sonuc sonuc-hata">{g.hata}</p>}
          <div className="gm-alan">
            <label htmlFor="gm-eposta">E-posta</label>
            <input
              id="gm-eposta"
              ref={g.epostaRef}
              className="gm-girdi"
              type="email"
              inputMode="email"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="next"
              value={g.eposta}
              onChange={(e) => g.setEposta(e.target.value)}
              aria-invalid={!!g.alanHatalari.eposta}
              aria-describedby={g.alanHatalari.eposta ? "gm-eposta-hata" : undefined}
            />
            {g.alanHatalari.eposta && <p id="gm-eposta-hata" className="alan-hata">{g.alanHatalari.eposta}</p>}
          </div>
          <div className="gm-alan">
            <label htmlFor="gm-parola">Şifre</label>
            <input
              id="gm-parola"
              ref={g.parolaRef}
              className="gm-girdi"
              type={g.parolaGorunur ? "text" : "password"}
              autoComplete="current-password"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="go"
              value={g.parola}
              onChange={(e) => g.setParola(e.target.value)}
              aria-invalid={!!g.alanHatalari.parola}
              aria-describedby={g.alanHatalari.parola ? "gm-parola-hata" : undefined}
            />
            {g.alanHatalari.parola && <p id="gm-parola-hata" className="alan-hata">{g.alanHatalari.parola}</p>}
            <button type="button" className="gm-goster" aria-pressed={g.parolaGorunur} onClick={g.parolaGorunurDegistir}>
              {g.parolaGorunur ? "Şifreyi gizle" : "Şifreyi göster"}
            </button>
          </div>
          <div className="gm-eylem">
            <button type="submit" className="dugme dugme-tam gm-ana" disabled={g.mesgul}>
              {g.mesgul ? "Kontrol ediliyor…" : "Devam et"}
            </button>
          </div>
        </form>
      ) : (
        <form key="kod" className="gm-form" noValidate onSubmit={(e) => void g.kodGonder(e)} aria-busy={g.mesgul}>
          <header className="gm-ust">
            <button type="button" className="gm-geri" disabled={g.mesgul} onClick={g.geri}>
              ‹ Geri dön, yeni kod iste
            </button>
            <h1>Kodu girin</h1>
            <p className="soluk gm-aciklama">Telefonunuza gönderilen {KOD_UZUNLUGU} haneli kodu yazın.</p>
          </header>
          {g.hata && <p role="alert" className="sonuc sonuc-hata">{g.hata}</p>}
          <div className="gm-alan">
            <label htmlFor="gm-kod">Doğrulama kodu</label>
            <input
              id="gm-kod"
              ref={g.kodRef}
              className="gm-girdi gm-kod"
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              autoComplete="one-time-code"
              enterKeyHint="go"
              autoFocus
              value={g.kod}
              onChange={(e) => g.setKod(e.target.value)}
              aria-invalid={!!g.alanHatalari.kod}
              aria-describedby={g.alanHatalari.kod ? "gm-kod-hata" : undefined}
            />
            {g.alanHatalari.kod && <p id="gm-kod-hata" className="alan-hata">{g.alanHatalari.kod}</p>}
          </div>
          <div className="gm-eylem">
            <button type="submit" className="dugme dugme-tam gm-ana" disabled={g.mesgul}>
              {g.mesgul ? "Giriş yapılıyor…" : "Giriş yap"}
            </button>
          </div>
        </form>
      )}
    </main>
  );
}
