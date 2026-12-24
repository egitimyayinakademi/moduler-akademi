import { Link } from "react-router";
import { Bildirim, Bos, Dugme, Hata, Segment, Yukleniyor } from "../../../ui";
import { gunYaz, saatYaz } from "../../../shared/tarih";
import { DerseKatil, KaydiIzle } from "../../baglanti";
import { EksikKisi } from "../EksikKisi";
import { useRandevularim } from "../hooks";
import { GECMIS_BOS, YAKLASAN_BOS, iptalEdilebilir, zamanMetni } from "../model";
import { AyrintiSatirlari, BAGLANTI_YOK, DurumRozeti, IptalKapaliAciklama, SonucBildirimi, TakvimeEkle } from "../ortak";

/**
 * WEB: tablo solda, seçilen randevunun yan paneli sağda; üstte "Ders bul". Mobil görünümle bileşen paylaşmaz;
 * `useRandevularim` çekirdeğini paylaşır. Süre ve eylem kararı sunucudandır (L-18). Metinler: ekip/faz1/03_ekranlar 8.
 */
export function RandevularimWeb() {
  const o = useRandevularim();
  const liste = o.liste.veri?.randevular;
  const secili = o.secili;
  return (
    <div className="rw-sayfa" data-yerlesim="web">
      <header className="rw-ust">
        <div>
          <h1>Randevularım</h1>
          <p className="soluk">Süre içinde iptal ederseniz ders hakkınız geri verilir.</p>
        </div>
        <div className="rw-ust-eylem">
          <Segment etiket="Randevu listesi" deger={o.kapsam} secenekler={[{ deger: "yaklasan", metin: "Yaklaşan" }, { deger: "gecmis", metin: "Geçmiş" }]} degistir={o.kapsamDegistir} />
          <Link to="/ders-bul" className="dugme dugme-birincil">Ders bul</Link>
        </div>
      </header>
      {o.baglantiYok && <Bildirim ton="hata">{BAGLANTI_YOK}</Bildirim>}
      {!secili && <SonucBildirimi />}

      <div className="rw-govde">
        <section className="rw-liste" aria-label="Randevu listesi">
          {o.liste.yukleniyor && <Yukleniyor />}
          {!o.liste.veri && o.liste.hata && <Hata tekrar={o.liste.yenile}>{o.liste.hata}</Hata>}
          {liste?.length === 0 && (
            <Bos baslik={o.kapsam === "yaklasan" ? YAKLASAN_BOS : GECMIS_BOS}>{o.kapsam === "yaklasan" ? "Yeni bir ders için Ders bul'a gidin." : ""}</Bos>
          )}
          {!!liste?.length && (
            <table className="rw-tablo">
              <caption className="sr-only">{o.kapsam === "yaklasan" ? "Yaklaşan randevular" : "Geçmiş randevular"}</caption>
              <thead>
                <tr><th scope="col">Tarih</th><th scope="col">Ders</th><th scope="col">Öğretmen</th><th scope="col">Durum</th></tr>
              </thead>
              <tbody>
                {liste.map((x) => (
                  <tr key={x.id} className={x.id === o.seciliId ? "secili" : undefined}>
                    <td>
                      <button type="button" className="satir-dugme" aria-pressed={x.id === o.seciliId} onClick={() => o.sec(x.id)}>
                        {gunYaz(x.baslangicAt)}, {saatYaz(x.baslangicAt)}
                      </button>
                    </td>
                    <td>{x.kursAd}</td>
                    <td>{x.ogretmenAd}</td>
                    <td><DurumRozeti r={x} /> <EksikKisi n={x.eksikKisi} kisa /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <aside className="rw-panel" aria-label="Randevu ayrıntısı">
          {!secili && <p className="soluk">Ayrıntı için listeden bir randevu seçin.</p>}
          {secili && o.adim === "ayrinti" && (
            <>
              <h2>{secili.kursAd}</h2>
              <AyrintiSatirlari r={secili} />
              <SonucBildirimi />
              {secili.kayitAlinabilir && <p className="soluk">Bu ders kaydedilebilir: bütün katılımcılar izin verdi. İzninizi Profilim ekranından yönetirsiniz.</p>}
              {secili.kayitBitisAt && <KaydiIzle key={`kayit${secili.id}`} yol={`/randevularim/${encodeURIComponent(secili.id)}/kayit`} bitisAt={secili.kayitBitisAt} />}
              {secili.baglantiAcilisAt && <DerseKatil key={secili.id} yol={`/randevularim/${encodeURIComponent(secili.id)}/baglanti`} acilisAt={secili.baglantiAcilisAt} bitisAt={secili.bitisAt} gecersiz="randevularim" />}
              <div className="eylemler">
                <TakvimeEkle r={secili} />
                {iptalEdilebilir(secili) && <Dugme tur="ikincil" disabled={!o.cevrimici} onClick={() => o.adimAc("iptal")}>Randevuyu iptal et</Dugme>}
                {secili.planItirazEdilebilir && (
                  <>
                    <p className="soluk">Ders planı randevunuzdan sonra değişti.</p>
                    <Dugme tur="ikincil" disabled={!o.cevrimici} onClick={() => o.adimAc("itiraz")}>Bu değişiklik bana uymuyor</Dugme>
                  </>
                )}
                <IptalKapaliAciklama r={secili} />
              </div>
            </>
          )}
          {secili && (o.adim === "iptal" || o.adim === "itiraz") && (
            <>
              <h2>{o.adim === "iptal" ? "Randevuyu iptal et" : "Planı kabul etmiyorum"}</h2>
              <p>{secili.kursAd}, {zamanMetni(secili)}</p>
              <div className="onizleme" aria-label="İptal özeti">
                <p>Bu işlemle şunlar olur:</p>
                <ul>
                  <li>Randevu iptal edilir.</li>
                  <li>{o.adim === "iptal" ? "1 ders hakkınız geri verilir." : "1 telafi hakkı verilir."}</li>
                  <li>{secili.ogretmenAd} bilgilendirilir.</li>
                </ul>
              </div>
              <SonucBildirimi />
              <div className="eylemler">
                <Dugme disabled={o.mesgul || !o.cevrimici} mesgul={o.mesgul} mesgulMetni="İptal ediliyor…" onClick={() => void o.iptalEt(o.adim === "iptal" ? "iptal" : "itiraz")}>
                  {o.adim === "iptal" ? "Hakkımı geri ver" : "Telafi al"}
                </Dugme>
                <Dugme tur="metin" onClick={() => o.adimAc("ayrinti")}>Vazgeç</Dugme>
              </div>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
