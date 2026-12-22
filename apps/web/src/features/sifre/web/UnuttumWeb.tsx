import { Link } from "react-router";
import { Bildirim, Dugme, Girdi, Hata, Yukleniyor } from "../../../ui";
import { SifreAlani } from "../ortak";
import { POLITIKA_IPUCU } from "../politika";
import { KAPALI_METNI, KOD_METNI, useUnuttum } from "../unuttum";

/** WEB: giriş ekranının iki sütunlu düzeni; kod ve yeni şifre aynı formda. */
export function UnuttumWeb() {
  const u = useUnuttum();
  const girise = <Link className="dugme-ikincil dv-baglanti" to="/giris">Giriş ekranına dön</Link>;
  return (
    <div className="gw-sayfa" data-yerlesim="web">
      <div className="gw-marka">
        <p className="gw-logo">Akademi</p>
        <p className="gw-slogan">Yeni şifrenizi belirleyip kaldığınız yerden devam edin.</p>
      </div>
      <main className="gw-alan">
        {u.durum === "kod" ? (
          <form key="kod" className="gw-form" noValidate onSubmit={(e) => void u.yenile(e)} aria-busy={u.mesgul}>
            <h1>Yeni şifrenizi belirleyin</h1>
            <p className="soluk">{KOD_METNI}</p>
            {u.hata && <Bildirim ton="hata">{u.hata}</Bildirim>}
            <Girdi id="uw-kod" ref={u.kodRef} etiket="Doğrulama kodu" alanSinif="gw-alan-grubu" sinif="gw-girdi gw-kod" type="text" inputMode="numeric" autoComplete="one-time-code" autoFocus value={u.kod} onChange={(e) => u.setKod(e.target.value)} hata={u.alanHatalari.kod} />
            <SifreAlani id="uw-sifre" alanRef={u.sifreRef} etiket="Yeni şifre" gorunur={u.gorunur} aciklama={POLITIKA_IPUCU} hata={u.alanHatalari.sifre} alanSinif="gw-alan-grubu" sinif="gw-girdi" />
            <SifreAlani id="uw-tekrar" alanRef={u.tekrarRef} etiket="Yeni şifre (tekrar)" gorunur={u.gorunur} hata={u.alanHatalari.tekrar} alanSinif="gw-alan-grubu" sinif="gw-girdi" son />
            <Dugme type="button" tur="metin" className="gw-geri" aria-pressed={u.gorunur} onClick={u.gorunurDegistir}>{u.gorunur ? "Şifreleri gizle" : "Şifreleri göster"}</Dugme>
            <Dugme type="submit" className="gw-ana" mesgul={u.mesgul} mesgulMetni="Kaydediliyor…">Şifreyi kaydet</Dugme>
            <Dugme tur="metin" className="gw-geri" disabled={u.mesgul} onClick={u.geri}>Geri dön, yeni kod iste</Dugme>
          </form>
        ) : u.durum === "eposta" ? (
          <form key="eposta" className="gw-form" noValidate onSubmit={(e) => void u.epostaGonder(e)} aria-busy={u.mesgul}>
            <h1>Şifremi unuttum</h1>
            <p className="soluk">Hesabınızın e-posta adresini yazın, size bir kod gönderelim.</p>
            {u.hata && <Bildirim ton="hata">{u.hata}</Bildirim>}
            <Girdi id="uw-eposta" ref={u.epostaRef} etiket="E-posta" alanSinif="gw-alan-grubu" sinif="gw-girdi" type="email" autoComplete="username" autoCapitalize="none" spellCheck={false} autoFocus value={u.eposta} onChange={(e) => u.setEposta(e.target.value)} hata={u.alanHatalari.eposta} />
            <Dugme type="submit" className="gw-ana" mesgul={u.mesgul} mesgulMetni="Gönderiliyor…">Kod gönder</Dugme>
            {girise}
          </form>
        ) : (
          <div className="gw-form">
            <h1>Şifremi unuttum</h1>
            {u.durum === "yukleniyor" && <Yukleniyor />}
            {u.durum === "hata" && <Hata tekrar={u.tekrarDene}>{u.hata}</Hata>}
            {u.durum === "kapali" && <p>{KAPALI_METNI}</p>}
            {girise}
          </div>
        )}
      </main>
    </div>
  );
}
