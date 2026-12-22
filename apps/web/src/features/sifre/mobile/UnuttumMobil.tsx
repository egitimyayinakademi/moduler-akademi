import { Link } from "react-router";
import { Bildirim, Dugme, Girdi, Hata, Yukleniyor } from "../../../ui";
import { SifreAlani } from "../ortak";
import { POLITIKA_IPUCU } from "../politika";
import { KAPALI_METNI, KOD_METNI, useUnuttum } from "../unuttum";

/** MOBİL: tam ekran tek sütun, geri üstte, ana düğme altta başparmak erişiminde. */
export function UnuttumMobil() {
  const u = useUnuttum();
  if (u.durum === "kod") {
    return (
      <main className="gm-sayfa" data-yerlesim="mobile">
        <form key="kod" className="gm-form" noValidate onSubmit={(e) => void u.yenile(e)} aria-busy={u.mesgul}>
          <header className="gm-ust">
            <button type="button" className="gm-geri" disabled={u.mesgul} onClick={u.geri}>‹ Geri dön, yeni kod iste</button>
            <h1>Yeni şifrenizi belirleyin</h1>
            <p className="soluk gm-aciklama">{KOD_METNI}</p>
          </header>
          {u.hata && <Bildirim ton="hata">{u.hata}</Bildirim>}
          <Girdi id="um-kod" ref={u.kodRef} etiket="Doğrulama kodu" alanSinif="gm-alan" sinif="gm-girdi gm-kod" type="text" inputMode="numeric" autoComplete="one-time-code" enterKeyHint="next" value={u.kod} onChange={(e) => u.setKod(e.target.value)} hata={u.alanHatalari.kod} />
          <SifreAlani id="um-sifre" alanRef={u.sifreRef} etiket="Yeni şifre" gorunur={u.gorunur} aciklama={POLITIKA_IPUCU} hata={u.alanHatalari.sifre} alanSinif="gm-alan" sinif="gm-girdi" />
          <SifreAlani id="um-tekrar" alanRef={u.tekrarRef} etiket="Yeni şifre (tekrar)" gorunur={u.gorunur} hata={u.alanHatalari.tekrar} alanSinif="gm-alan" sinif="gm-girdi" son />
          <button type="button" className="gm-goster" aria-pressed={u.gorunur} onClick={u.gorunurDegistir}>{u.gorunur ? "Şifreleri gizle" : "Şifreleri göster"}</button>
          <div className="gm-eylem"><Dugme type="submit" tam className="gm-ana" mesgul={u.mesgul} mesgulMetni="Kaydediliyor…">Şifreyi kaydet</Dugme></div>
        </form>
      </main>
    );
  }
  const ust = (
    <header className="gm-ust">
      <Link className="gm-geri" to="/giris">‹ Giriş ekranına dön</Link>
      <h1>Şifremi unuttum</h1>
      {u.durum === "eposta" && <p className="soluk gm-aciklama">Hesabınızın e-posta adresini yazın, size bir kod gönderelim.</p>}
    </header>
  );
  return (
    <main className="gm-sayfa" data-yerlesim="mobile">
      {u.durum === "eposta" ? (
        <form key="eposta" className="gm-form" noValidate onSubmit={(e) => void u.epostaGonder(e)} aria-busy={u.mesgul}>
          {ust}
          {u.hata && <Bildirim ton="hata">{u.hata}</Bildirim>}
          <Girdi id="um-eposta" ref={u.epostaRef} etiket="E-posta" alanSinif="gm-alan" sinif="gm-girdi" type="email" inputMode="email" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="go" value={u.eposta} onChange={(e) => u.setEposta(e.target.value)} hata={u.alanHatalari.eposta} />
          <div className="gm-eylem"><Dugme type="submit" tam className="gm-ana" mesgul={u.mesgul} mesgulMetni="Gönderiliyor…">Kod gönder</Dugme></div>
        </form>
      ) : (
        <div className="gm-form">
          {ust}
          {u.durum === "yukleniyor" && <Yukleniyor />}
          {u.durum === "hata" && <Hata tekrar={u.tekrarDene}>{u.hata}</Hata>}
          {u.durum === "kapali" && <p className="gm-aciklama">{KAPALI_METNI}</p>}
        </div>
      )}
    </main>
  );
}
