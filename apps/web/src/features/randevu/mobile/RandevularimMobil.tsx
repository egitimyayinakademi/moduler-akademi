import { useNavigate } from "react-router";
import { AltSayfa, Bildirim, Bos, Dugme, Fab, Hata, Segment, Yukleniyor } from "../../../ui";
import { saatYaz } from "../../../shared/tarih";
import { DerseKatil, KaydiIzle } from "../../baglanti";
import { EksikKisi } from "../EksikKisi";
import { useRandevularim } from "../hooks";
import { GECMIS_BOS, YAKLASAN_BOS, gunlereBol, iptalEdilebilir, zamanMetni } from "../model";
import { AyrintiSatirlari, BAGLANTI_YOK, DurumRozeti, IptalKapaliAciklama, SonucBildirimi, TakvimeEkle } from "../ortak";

/**
 * MOBİL: günlere ayrılmış ajanda; ayrıntı ve iptal alttan açılan sayfada, her adımda tek ana eylem (tam genişlik).
 * Web görünümüyle bileşen paylaşmaz; `useRandevularim` çekirdeğini paylaşır. Boşta `Fab` "Ders bul".
 */
export function RandevularimMobil() {
  const o = useRandevularim();
  const git = useNavigate();
  const liste = o.liste.veri?.randevular;
  const secili = o.secili;
  const gruplar = liste ? gunlereBol(liste, (x) => x.baslangicAt, new Date(o.liste.veri?.sunucuSaati ?? Date.now())) : [];
  return (
    <div className="mobil-sayfa rm-sayfa" data-yerlesim="mobile">
      <header className="mobil-baslik"><h1>Randevularım</h1></header>
      <Segment tam etiket="Randevu listesi" deger={o.kapsam} secenekler={[{ deger: "yaklasan", metin: "Yaklaşan" }, { deger: "gecmis", metin: "Geçmiş" }]} degistir={o.kapsamDegistir} />
      {o.baglantiYok && <Bildirim ton="hata">{BAGLANTI_YOK}</Bildirim>}
      {!secili && <SonucBildirimi />}
      {o.liste.yukleniyor && <Yukleniyor />}
      {!o.liste.veri && o.liste.hata && <Hata tekrar={o.liste.yenile}>{o.liste.hata}</Hata>}
      {liste?.length === 0 && <Bos baslik={o.kapsam === "yaklasan" ? YAKLASAN_BOS : GECMIS_BOS}>{""}</Bos>}
      {gruplar.map((g) => (
        <section key={g.anahtar} className="ajanda-gun" aria-label={g.baslik}>
          <h2>{g.baslik}</h2>
          <ul>
            {g.ogeler.map((x) => (
              <li key={x.id}>
                <button type="button" className="ajanda-satir" onClick={() => o.sec(x.id)}>
                  <span className="saat">{saatYaz(x.baslangicAt)}</span>
                  <span className="ders"><strong>{x.kursAd}</strong><span className="soluk">{x.ogretmenAd}</span><EksikKisi n={x.eksikKisi} kisa /></span>
                  <DurumRozeti r={x} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {o.kapsam === "yaklasan" && liste?.length === 0 && <Fab onClick={() => git("/ders-bul")}>Ders bul</Fab>}

      {secili && (
        <AltSayfa etiket="Randevu ayrıntısı" kapat={o.mesgul ? undefined : o.kapat}>
          {o.adim === "ayrinti" && (
            <div className="onay">
              <h2>{secili.kursAd}</h2>
              <AyrintiSatirlari r={secili} />
              <SonucBildirimi />
              {secili.kayitAlinabilir && <p className="soluk">Bu ders kaydedilebilir: bütün katılımcılar izin verdi. İzninizi Profilim ekranından yönetirsiniz.</p>}
              {secili.kayitBitisAt && <KaydiIzle key={`kayit${secili.id}`} yol={`/randevularim/${encodeURIComponent(secili.id)}/kayit`} bitisAt={secili.kayitBitisAt} tam />}
              {secili.baglantiAcilisAt && <DerseKatil key={secili.id} yol={`/randevularim/${encodeURIComponent(secili.id)}/baglanti`} acilisAt={secili.baglantiAcilisAt} bitisAt={secili.bitisAt} gecersiz="randevularim" tam />}
              <div className="onay-eylem-mobil">
                <TakvimeEkle r={secili} tam />
                {iptalEdilebilir(secili) && <Dugme tur="metin" tam disabled={!o.cevrimici} onClick={() => o.adimAc("iptal")}>İptal et</Dugme>}
                {secili.planItirazEdilebilir && <Dugme tur="metin" tam disabled={!o.cevrimici} onClick={() => o.adimAc("itiraz")}>Bu değişiklik bana uymuyor</Dugme>}
                <IptalKapaliAciklama r={secili} />
                <Dugme tur="ikincil" tam onClick={o.kapat}>Kapat</Dugme>
              </div>
            </div>
          )}
          {(o.adim === "iptal" || o.adim === "itiraz") && (
            <div className="onay">
              <h2>{o.adim === "iptal" ? "Randevuyu iptal et" : "Planı kabul etmiyorum"}</h2>
              <p>{secili.kursAd}, {zamanMetni(secili)}</p>
              <ul>
                <li>Randevu iptal edilir.</li>
                <li>{o.adim === "iptal" ? "1 ders hakkınız geri verilir." : "1 telafi hakkı verilir."}</li>
                <li>{secili.ogretmenAd} bilgilendirilir.</li>
              </ul>
              <SonucBildirimi />
              <div className="onay-eylem-mobil">
                <Dugme tam disabled={o.mesgul || !o.cevrimici} mesgul={o.mesgul} mesgulMetni="İptal ediliyor…" onClick={() => void o.iptalEt(o.adim === "iptal" ? "iptal" : "itiraz")}>
                  {o.adim === "iptal" ? "Hakkımı geri ver" : "Telafi al"}
                </Dugme>
                <Dugme tur="metin" tam onClick={() => o.adimAc("ayrinti")}>Vazgeç</Dugme>
              </div>
            </div>
          )}
        </AltSayfa>
      )}
    </div>
  );
}
