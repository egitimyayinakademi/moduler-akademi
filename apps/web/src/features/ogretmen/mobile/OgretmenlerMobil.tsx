import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { HassasAkis } from "../../../app/hassasIslem";
import { AdimKabugu, AjandaListesi, AltSayfa, Bildirim, Bos, Dugme, Etiket, Fab, Girdi, Hata, Yukleniyor } from "../../../ui";
import type { Ogretmen } from "../api";
import { useOgretmenler } from "../hooks";
import { aramaSuz, bransMetni, durumOzeti, gorunurDurum, OGRETMEN_GRUPLARI } from "../model";
import { islemOzeti } from "../model";
import { BAGLANTI_YOK, BransSecimi, DavetIcerigi, DurumRozeti, HesapEylemleri, IletisimBolumu, KisiAlanlari, OdaAlani } from "../ortak";

/** Tam ekran iki adım: önce kişi, sonra branş ve oda. Geri tuşu önceki adıma döner, form durur. */
function EkleAdimlari() {
  const o = useOgretmenler();
  const p = o.panel;
  if (p?.tur !== "ekle") return null;
  const ikinci = p.adim === 2;
  return (
    <AdimKabugu
      baslik="Öğretmen ekle"
      adim={p.adim}
      toplam={2}
      geri={o.adimGeri}
      altEylem={<Dugme type="submit" form="o-ekle-formu" tam disabled={!o.cevrimici}>{ikinci ? "Kaydet ve devam et" : "İleri"}</Dugme>}
    >
      <form id="o-ekle-formu" className="o-form" noValidate onSubmit={(e) => { e.preventDefault(); if (ikinci) o.ekleDevam(); else o.kisiDevam(); }}>
        {ikinci ? (
          <>
            <BransSecimi secili={p.form.branslar} hata={p.hatalar.branslar} />
            <OdaAlani deger={p.form.sabitLink} hata={p.hatalar.sabitLink} degistir={(d) => o.formYaz("sabitLink", d)} />
          </>
        ) : <KisiAlanlari panel={p} tam />}
      </form>
    </AdimKabugu>
  );
}

function FormSayfalari() {
  const o = useOgretmenler();
  const p = o.panel;
  if (!p || p.tur === "ekle" || o.akis.adim !== null) return null;
  if (p.tur === "branslar") {
    return (
      <AltSayfa etiket="Branşları değiştir" kapat={o.bransKaydediliyor ? undefined : o.panelKapat}>
        <form className="onay" noValidate onSubmit={(e) => { e.preventDefault(); void o.branslarKaydet(); }}>
          <h2>Branşları değiştir</h2>
          <BransSecimi secili={p.secili} hata={p.hatalar.branslar} />
          {p.hata && <Bildirim ton="hata">{p.hata}</Bildirim>}
          <div className="onay-eylem-mobil">
            <Dugme type="submit" tam disabled={!o.cevrimici} mesgul={o.bransKaydediliyor} mesgulMetni="Kaydediliyor…">Kaydet</Dugme>
            <Dugme tur="metin" tam onClick={o.panelKapat}>Vazgeç</Dugme>
          </div>
        </form>
      </AltSayfa>
    );
  }
  const baslik = p.tur === "bilgi" ? "Bilgileri düzenle" : "İletişimi düzelt";
  return (
    <AltSayfa etiket={baslik} kapat={o.panelKapat}>
      <form className="onay" noValidate onSubmit={(e) => { e.preventDefault(); if (p.tur === "bilgi") o.bilgiDevam(); else o.iletisimDevam(); }}>
        <h2>{baslik}</h2>
        {p.tur === "bilgi" ? (
          <>
            <Girdi data-ilk-odak="" etiket="Ad soyad" autoComplete="off" autoCapitalize="words" value={p.adSoyad} hata={p.hatalar.adSoyad} onChange={(e) => o.bilgiYaz("adSoyad", e.target.value)} />
            <OdaAlani deger={p.sabitLink} hata={p.hatalar.sabitLink} degistir={(d) => o.bilgiYaz("sabitLink", d)} />
          </>
        ) : (
          <>
            <p className="soluk">Yalnız değişecek alanı yazın. Mevcut değer gösterilmez.</p>
            <Girdi data-ilk-odak="" etiket="Yeni telefon" type="tel" inputMode="tel" autoComplete="off" value={p.telefon} hata={p.hatalar.telefon} onChange={(e) => o.iletisimYaz("telefon", e.target.value)} />
            <Girdi etiket="Yeni e-posta" type="email" inputMode="email" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={p.eposta} hata={p.hatalar.eposta} onChange={(e) => o.iletisimYaz("eposta", e.target.value)} />
          </>
        )}
        <div className="onay-eylem-mobil">
          <Dugme type="submit" tam disabled={!o.cevrimici}>Devam et</Dugme>
          <Dugme tur="metin" tam onClick={o.panelKapat}>Vazgeç</Dugme>
        </div>
      </form>
    </AltSayfa>
  );
}

export function Katmanlar() {
  const o = useOgretmenler();
  const d = o.davet.davet;
  return (
    <>
      <EkleAdimlari />
      <FormSayfalari />
      <HassasAkis akis={o.akis} kabuk="alt-sayfa" ozetle={islemOzeti} />
      {/* Tek seferlik: Escape, perde ve geri tuşu kapatmaz. */}
      {d && (
        <AltSayfa etiket={d.sifre ? "Şifre yenileme bağlantısı" : "Davet bağlantısı"}>
          <DavetIcerigi adSoyad={d.adSoyad} baglanti={d.baglanti} sifre={d.sifre} />
          <div className="onay-eylem-mobil">
            <Dugme tam data-ilk-odak="" onClick={() => void o.davet.paylas()}>Paylaş</Dugme>
            <Dugme tur="metin" tam onClick={o.davet.kapat}>Kapat</Dugme>
          </div>
        </AltSayfa>
      )}
    </>
  );
}

function Durumlar() {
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
  const o = useOgretmenler();
  return (
    <>
      <h1>{ogretmen.adSoyad}{o.kendiMi(ogretmen) && " (siz)"}</h1>
      <Durumlar />
      <p><DurumRozeti ogretmen={ogretmen} /></p>
      <section className="om-bilgi" aria-label="Bilgiler">
        <p><span className="soluk">Branşlar</span><br />{bransMetni(ogretmen)}</p>
        <p><span className="soluk">Ders odası</span><br />{ogretmen.baglantiVar ? "Kayıtlı" : "Kayıtlı değil"}</p>
        <IletisimBolumu ogretmen={ogretmen} />
      </section>
      <div className="om-eylemler"><HesapEylemleri ogretmen={ogretmen} tam /></div>
    </>
  );
}

/**
 * MOBİL: arama öne, duruma göre gruplu satırlar; satır tam ekran detaya gider (adres değişir, geri tuşu listeye döner).
 * Ekleme tam ekran iki adım, ana eylem `Fab`. Web görünümüyle düzen paylaşmaz; `useOgretmenler` çekirdeğini paylaşır.
 */
export function OgretmenlerMobil() {
  const o = useOgretmenler();
  const { id } = useParams();
  const [arama, setArama] = useState("");
  const adimAcik = o.panel !== null || o.akis.adim !== null || !!o.davet.davet;

  // Liste her dönüşte en üstten başlar; detaydan dönen odak bağlantıda kalmaz.
  const baslik = useRef<HTMLDivElement>(null);
  useEffect(() => {
    baslik.current?.scrollIntoView?.({ block: "start" });
  }, [id]);

  if (id) {
    const secili = o.bulunan(id);
    return (
      <div className="mobil-sayfa o-sayfa" data-yerlesim="mobile" ref={baslik}>
        <Link to="/ogretmenler" className="o-geri"><span aria-hidden="true">‹</span> Öğretmenler</Link>
        {o.liste.yukleniyor && <Yukleniyor />}
        {!o.liste.veri && o.liste.hata && <Hata tekrar={o.liste.yenile}>{o.liste.hata}</Hata>}
        {o.liste.veri && !secili && <p role="alert" className="soluk">Bu öğretmen bulunamadı. Liste değişmiş olabilir.</p>}
        {secili && <Detay ogretmen={secili} />}
        <Katmanlar />
      </div>
    );
  }

  const liste = aramaSuz(o.liste.veri ?? [], arama);
  const gruplar = OGRETMEN_GRUPLARI.map((g) => ({
    baslik: g.baslik,
    ogeler: liste.filter((t) => (g.durumlar as readonly string[]).includes(gorunurDurum(t))).map((t) => ({
      id: t.id,
      baslik: `${t.adSoyad}${o.kendiMi(t) ? " (siz)" : ""}`,
      alt: bransMetni(t),
      yol: `/ogretmenler/${t.id}`,
      ...(gorunurDurum(t) === "kilitli" ? { sag: <Etiket ton={durumOzeti(t).ton}>{durumOzeti(t).metin}</Etiket> } : {}),
    })),
  }));

  return (
    <div className="mobil-sayfa o-sayfa om-liste" data-yerlesim="mobile" ref={baslik}>
      <header className="mobil-baslik"><h1>Öğretmenler</h1></header>
      <Durumlar />
      {o.liste.yukleniyor && <Yukleniyor />}
      {!o.liste.veri && o.liste.hata && <Hata tekrar={o.liste.yenile}>{o.liste.hata}</Hata>}
      {o.liste.veri?.length === 0 && <Bos baslik="Henüz öğretmen yok">Öğretmen eklediğinizde burada görünür.</Bos>}
      {!!o.liste.veri?.length && <Girdi etiket="Ara" type="search" autoComplete="off" enterKeyHint="search" placeholder="Ad ya da branş" value={arama} onChange={(e) => setArama(e.target.value)} />}
      {!!o.liste.veri?.length && liste.length === 0 && <p className="soluk">Eşleşen öğretmen yok.</p>}
      <AjandaListesi gruplar={gruplar} />
      {o.duzenlenebilir && !adimAcik && <Fab disabled={!o.cevrimici} onClick={o.ekleAc}>Öğretmen ekle</Fab>}
      <Katmanlar />
    </div>
  );
}
