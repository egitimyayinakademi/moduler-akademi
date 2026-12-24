import { useState } from "react";
import { Link, useParams } from "react-router";
import { HassasAkis } from "../../../app/hassasIslem";
import { Bildirim, Bos, Dugme, Girdi, Hata, Pencere, YanPanel, Yukleniyor } from "../../../ui";
import type { Ogretmen } from "../api";
import { useOgretmenler } from "../hooks";
import { aramaSuz, bransMetni, islemOzeti } from "../model";
import { BAGLANTI_YOK, BransSecimi, DavetIcerigi, DurumRozeti, HesapEylemleri, IletisimBolumu, KisiAlanlari, OdaAlani } from "../ortak";

function FormPaneli() {
  const o = useOgretmenler();
  const p = o.panel;
  if (!p) return null;
  const devam = () => {
    if (p.tur === "ekle") o.ekleDevam();
    else if (p.tur === "bilgi") o.bilgiDevam();
    else if (p.tur === "iletisim") o.iletisimDevam();
    else void o.branslarKaydet();
  };
  const baslik = { ekle: "Öğretmen ekle", bilgi: "Bilgileri düzenle", iletisim: "İletişimi düzelt", branslar: "Branşları değiştir" }[p.tur];
  return (
    <YanPanel etiket="Öğretmen formu" baslik={baslik} kapat={o.panelKapat}>
      <form className="o-form" noValidate onSubmit={(e) => { e.preventDefault(); devam(); }}>
        {p.tur === "ekle" && (
          <>
            <KisiAlanlari panel={p} />
            <BransSecimi secili={p.form.branslar} hata={p.hatalar.branslar} />
            <OdaAlani deger={p.form.sabitLink} hata={p.hatalar.sabitLink} degistir={(d) => o.formYaz("sabitLink", d)} />
          </>
        )}
        {p.tur === "bilgi" && (
          <>
            <Girdi data-ilk-odak="" etiket="Ad soyad" autoComplete="off" value={p.adSoyad} hata={p.hatalar.adSoyad} onChange={(e) => o.bilgiYaz("adSoyad", e.target.value)} />
            <OdaAlani deger={p.sabitLink} hata={p.hatalar.sabitLink} degistir={(d) => o.bilgiYaz("sabitLink", d)} />
          </>
        )}
        {p.tur === "iletisim" && (
          <>
            <p className="soluk">Yalnız değişecek alanı yazın. Mevcut değer gösterilmez.</p>
            <Girdi data-ilk-odak="" etiket="Yeni telefon" type="tel" autoComplete="off" value={p.telefon} hata={p.hatalar.telefon} onChange={(e) => o.iletisimYaz("telefon", e.target.value)} />
            <Girdi etiket="Yeni e-posta" type="email" autoComplete="off" autoCapitalize="none" spellCheck={false} value={p.eposta} hata={p.hatalar.eposta} onChange={(e) => o.iletisimYaz("eposta", e.target.value)} />
          </>
        )}
        {p.tur === "branslar" && (
          <>
            <BransSecimi secili={p.secili} hata={p.hatalar.branslar} />
            {p.hata && <Bildirim ton="hata">{p.hata}</Bildirim>}
          </>
        )}
        <div className="o-eylem">
          <Dugme type="submit" disabled={!o.cevrimici} mesgul={o.bransKaydediliyor} mesgulMetni="Kaydediliyor…">{p.tur === "branslar" ? "Kaydet" : "Devam et"}</Dugme>
          <Dugme tur="metin" onClick={o.panelKapat}>Vazgeç</Dugme>
        </div>
      </form>
    </YanPanel>
  );
}

export function Katmanlar() {
  const o = useOgretmenler();
  const d = o.davet.davet;
  return (
    <>
      <HassasAkis akis={o.akis} kabuk="pencere" ozetle={islemOzeti} />
      {d && (
        <Pencere etiket={d.sifre ? "Şifre yenileme bağlantısı" : "Davet bağlantısı"}>
          <div className="onay">
            <DavetIcerigi adSoyad={d.adSoyad} baglanti={d.baglanti} sifre={d.sifre} />
            <div className="onay-eylem-web">
              <Dugme data-ilk-odak="" onClick={() => void o.davet.kopyala()}>Kopyala</Dugme>
              <Dugme tur="metin" onClick={o.davet.kapat}>Kapat</Dugme>
            </div>
          </div>
        </Pencere>
      )}
    </>
  );
}

function Sonuc() {
  const o = useOgretmenler();
  const s = o.akis.sonuc;
  return (
    <>
      {o.baglantiYok && <Bildirim ton="hata">{BAGLANTI_YOK}</Bildirim>}
      {s && !o.davet.davet && <Bildirim ton={s.tamam ? "ok" : "hata"} kapat={() => o.akis.setSonuc(null)}>{s.mesaj}</Bildirim>}
    </>
  );
}

function Detay({ ogretmen }: { ogretmen: Ogretmen }) {
  return (
    <div className="ow-detay-govde">
      <section className="ow-kart" aria-label="Bilgiler">
        <h2>Bilgiler</h2>
        <dl className="ayrinti">
          <dt>Durum</dt>
          <dd><DurumRozeti ogretmen={ogretmen} /></dd>
          <dt>Branşlar</dt>
          <dd>{bransMetni(ogretmen)}</dd>
          <dt>Ders odası</dt>
          <dd>{ogretmen.baglantiVar ? "Kayıtlı" : "Kayıtlı değil"}</dd>
        </dl>
        <IletisimBolumu ogretmen={ogretmen} />
        <div className="ow-eylemler"><HesapEylemleri ogretmen={ogretmen} /></div>
      </section>
      <FormPaneli />
    </div>
  );
}

/**
 * WEB: tablo + detay sayfası (`/ogretmenler/:id`), formlar yan panelde, tek seferlik bağlantı pencerede "Kopyala" ile.
 * Mobil görünümle düzen paylaşmaz; `useOgretmenler` çekirdeğini paylaşır. Uygunluk 1B.
 */
export function OgretmenlerWeb() {
  const o = useOgretmenler();
  const { id } = useParams();
  const [arama, setArama] = useState("");

  if (id) {
    const secili = o.bulunan(id);
    return (
      <div className="o-sayfa" data-yerlesim="web">
        <Link to="/ogretmenler" className="o-geri"><span aria-hidden="true">‹</span> Öğretmenler</Link>
        {o.liste.yukleniyor && <Yukleniyor />}
        {!o.liste.veri && o.liste.hata && <Hata tekrar={o.liste.yenile}>{o.liste.hata}</Hata>}
        {o.liste.veri && !secili && <p role="alert" className="soluk">Bu öğretmen bulunamadı. Liste değişmiş olabilir.</p>}
        {secili && (
          <>
            <h1>{secili.adSoyad}{o.kendiMi(secili) && " (siz)"}</h1>
            <Sonuc />
            <Detay ogretmen={secili} />
          </>
        )}
        <Katmanlar />
      </div>
    );
  }

  const liste = aramaSuz(o.liste.veri ?? [], arama);
  return (
    <div className="o-sayfa" data-yerlesim="web">
      <header className="ow-ust">
        <div>
          <h1>Öğretmenler</h1>
          <p className="soluk">Görünüm ve değişiklikler denetim kaydına yazılır.</p>
        </div>
        {o.duzenlenebilir && <Dugme disabled={!o.cevrimici} onClick={o.ekleAc}>Öğretmen ekle</Dugme>}
      </header>
      <Sonuc />
      <div className={o.panel ? "ow-govde ow-govde-panelli" : "ow-govde"}>
        <section className="ow-liste" aria-label="Öğretmen listesi">
          {o.liste.yukleniyor && <Yukleniyor />}
          {!o.liste.veri && o.liste.hata && <Hata tekrar={o.liste.yenile}>{o.liste.hata}</Hata>}
          {o.liste.veri?.length === 0 && (
            <Bos baslik="Henüz öğretmen yok">Öğretmen eklediğinizde burada görünür.</Bos>
          )}
          {!!o.liste.veri?.length && (
            <>
              <Girdi etiket="Ara" type="search" autoComplete="off" placeholder="Ad ya da branş" value={arama} onChange={(e) => setArama(e.target.value)} />
              {liste.length === 0 ? <p className="soluk">Eşleşen öğretmen yok.</p> : (
                <table className="o-tablo">
                  <caption className="sr-only">Öğretmenler, branşları ve durumları</caption>
                  <thead>
                    <tr>
                      <th scope="col">Ad soyad</th>
                      <th scope="col">Branşlar</th>
                      <th scope="col">Durum</th>
                    </tr>
                  </thead>
                  <tbody>
                    {liste.map((t) => (
                      <tr key={t.id}>
                        <td><Link to={`/ogretmenler/${t.id}`} className="satir-dugme o-satir">{t.adSoyad}{o.kendiMi(t) && " (siz)"}</Link></td>
                        <td>{bransMetni(t)}</td>
                        <td><DurumRozeti ogretmen={t} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </>
          )}
        </section>
        <FormPaneli />
      </div>
      <Katmanlar />
    </div>
  );
}
