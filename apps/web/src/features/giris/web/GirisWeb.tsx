import { useGiris, KOD_UZUNLUGU } from "../hooks";

/**
 * WEB görünümü: solda marka alanı, sağda ortalanmış dar form; ikincil eylem düğmenin altında.
 * Mobil görünümle bileşen paylaşmaz; yalnız `useGiris` çekirdeğini paylaşır.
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
            {g.hata && <p role="alert" className="sonuc sonuc-hata">{g.hata}</p>}
            <div className="gw-alan-grubu">
              <label htmlFor="gw-eposta">E-posta</label>
              <input
                id="gw-eposta"
                ref={g.epostaRef}
                className="gw-girdi"
                type="email"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                autoFocus
                value={g.eposta}
                onChange={(e) => g.setEposta(e.target.value)}
                aria-invalid={!!g.alanHatalari.eposta}
                aria-describedby={g.alanHatalari.eposta ? "gw-eposta-hata" : undefined}
              />
              {g.alanHatalari.eposta && <p id="gw-eposta-hata" className="alan-hata">{g.alanHatalari.eposta}</p>}
            </div>
            <div className="gw-alan-grubu">
              <label htmlFor="gw-parola">Şifre</label>
              <div className="gw-parola">
                <input
                  id="gw-parola"
                  ref={g.parolaRef}
                  className="gw-girdi"
                  type={g.parolaGorunur ? "text" : "password"}
                  autoComplete="current-password"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={g.parola}
                  onChange={(e) => g.setParola(e.target.value)}
                  aria-invalid={!!g.alanHatalari.parola}
                  aria-describedby={g.alanHatalari.parola ? "gw-parola-hata" : undefined}
                />
                <button type="button" className="gw-goster" aria-pressed={g.parolaGorunur} onClick={g.parolaGorunurDegistir}>
                  {g.parolaGorunur ? "Şifreyi gizle" : "Şifreyi göster"}
                </button>
              </div>
              {g.alanHatalari.parola && <p id="gw-parola-hata" className="alan-hata">{g.alanHatalari.parola}</p>}
            </div>
            <button type="submit" className="dugme gw-ana" disabled={g.mesgul}>
              {g.mesgul ? "Kontrol ediliyor…" : "Devam et"}
            </button>
          </form>
        ) : (
          <form key="kod" className="gw-form" noValidate onSubmit={(e) => void g.kodGonder(e)} aria-busy={g.mesgul}>
            <h1>Kodu girin</h1>
            <p className="soluk">Telefonunuza gönderilen {KOD_UZUNLUGU} haneli kodu yazın.</p>
            {g.hata && <p role="alert" className="sonuc sonuc-hata">{g.hata}</p>}
            <div className="gw-alan-grubu">
              <label htmlFor="gw-kod">Doğrulama kodu</label>
              <input
                id="gw-kod"
                ref={g.kodRef}
                className="gw-girdi gw-kod"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="one-time-code"
                autoFocus
                value={g.kod}
                onChange={(e) => g.setKod(e.target.value)}
                aria-invalid={!!g.alanHatalari.kod}
                aria-describedby={g.alanHatalari.kod ? "gw-kod-hata" : undefined}
              />
              {g.alanHatalari.kod && <p id="gw-kod-hata" className="alan-hata">{g.alanHatalari.kod}</p>}
            </div>
            <button type="submit" className="dugme gw-ana" disabled={g.mesgul}>
              {g.mesgul ? "Giriş yapılıyor…" : "Giriş yap"}
            </button>
            <button type="button" className="dugme-metin gw-geri" disabled={g.mesgul} onClick={g.geri}>
              Geri dön, yeni kod iste
            </button>
          </form>
        )}
      </main>
    </div>
  );
}
