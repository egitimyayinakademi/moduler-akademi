import { durumBul, RANDEVU_DURUMLARI } from "../../../shared/durumSozlugu";
import { useEffect, useRef } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { HassasAkis } from "../../../app/hassasIslem";
import { kisaTarihYaz } from "../../../shared/tarih";
import { AdimKabugu, AltSayfa, Bildirim, Bos, Dugme, Fab, Girdi, Hata, Secim, Yukleniyor } from "../../../ui";
import type { OgrenciSuzgeci } from "@akademi/shared";
import { OGRENCI_LISTE_SINIRI, type OgrenciSatiri } from "../api";
import { PANEL_BASLIGI, useOgrenciler } from "../hooks";
import { useArama } from "../../aranacak/hooks";
import { AramaSayfasi } from "../../aranacak/mobile/Aranacaklar";
import { HakDokumu } from "../../aranacak/HakBlogu";
import { dogumYaz, hakOzeti, islemOzeti, listeBosMetni, listeDurumu, listeSirasi, SINIF_METNI } from "../model";
import { BAGLANTI_YOK, DavetIcerigi, DurumRozeti, HesapAlanlari, IsKalemleriBolumu, KayitHatasi, KisiAlanlari, KvkkAlani, OgrenciEylemleri, useAyrinti, VeliAlani, VeliBolumu, VeliDavetAlanlari, VeliSatiri } from "../ortak";

/** Tam ekran iki adım: 1 Kişi, 2 Veli ve hesap (veli, KVKK, kayıt). Geri tuşu önceki adıma döner, form durur. */
function EkleAdimlari() {
  const o = useOgrenciler();
  const p = o.panel;
  if (p?.tur !== "ekle") return null;
  const ikinci = p.adim === 2;
  return (
    <AdimKabugu
      baslik="Öğrenci ekle"
      adim={p.adim}
      toplam={2}
      geri={o.adimGeri}
      altEylem={<Dugme type="submit" form="og-ekle-formu" tam disabled={!o.cevrimici} mesgul={o.kayitMesgul} mesgulMetni="Kaydediliyor…">{ikinci ? "Öğrenciyi kaydet" : "İleri"}</Dugme>}
    >
      <form id="og-ekle-formu" className="o-form" noValidate onSubmit={(e) => { e.preventDefault(); if (ikinci) void o.ekleGonder(); else o.kisiDevam(); }}>
        {ikinci ? (
          <>
            <VeliBolumu panel={p} />
            <KvkkAlani panel={p} />
            <KayitHatasi panel={p} />
          </>
        ) : <KisiAlanlari panel={p} />}
      </form>
    </AdimKabugu>
  );
}

function FormSayfalari() {
  const o = useOgrenciler();
  const p = o.panel;
  if (!p || p.tur === "ekle" || o.akis.adim !== null) return null;
  const baslik = PANEL_BASLIGI[p.tur];
  const gonder = () => {
    if (p.tur === "iletisim") o.iletisimDevam();
    else if (p.tur === "dogum") o.dogumDevam();
    else if (p.tur === "veli") void o.veliEkleGonder();
    else if (p.tur === "hesap") o.hesapDevam();
    else if (p.tur === "veliDavet") o.veliDavetDevam();
    else o.veliTelDevam();
  };
  return (
    <AltSayfa etiket={baslik} kapat={p.tur === "veli" && o.veliMesgul ? undefined : o.panelKapat}>
      <form className="onay" noValidate onSubmit={(e) => { e.preventDefault(); gonder(); }}>
        <h2>{baslik}</h2>
        {p.tur === "iletisim" && (
          <>
            <p className="soluk">Yalnız değişecek alanı yazın. Mevcut değer gösterilmez.</p>
            <Girdi data-ilk-odak="" etiket="Yeni telefon" type="tel" inputMode="tel" autoComplete="off" value={p.telefon} hata={p.hatalar.telefon} onChange={(e) => o.iletisimYaz("telefon", e.target.value)} />
            <Girdi etiket="Yeni e-posta" type="email" inputMode="email" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={p.eposta} hata={p.hatalar.eposta} onChange={(e) => o.iletisimYaz("eposta", e.target.value)} />
          </>
        )}
        {p.tur === "dogum" && (
          <>
            <p className="soluk">Mevcut tarih gösterilmez. Yaş sınıfı değişirse hesabın oturumları kapanır.</p>
            <Girdi data-ilk-odak="" etiket="Doğru doğum tarihi" type="date" autoComplete="off" value={p.dogumTarihi} hata={p.hatalar.dogumTarihi} onChange={(e) => o.dogumYaz(e.target.value)} />
          </>
        )}
        {p.tur === "veli" && (
          <>
            <VeliAlani form={p.form} hatalar={p.hatalar} tam />
            <Girdi etiket="Gerekçe" autoComplete="off" value={p.gerekce} hata={p.hatalar.gerekce} aciklama="İkinci veli için gerekçe zorunlu (en çok iki veli)." onChange={(e) => o.veliGerekceYaz(e.target.value)} />
            {p.hata && <Bildirim ton="hata">{p.hata}</Bildirim>}
          </>
        )}
        {p.tur === "hesap" && <HesapAlanlari p={p} />}
        {p.tur === "veliDavet" && <VeliDavetAlanlari p={p} />}
        {p.tur === "veliTel" && (
          <>
            <p className="soluk">{p.veli.adSoyad} için yeni numara. Mevcut numara gösterilmez.</p>
            <Girdi data-ilk-odak="" etiket="Yeni telefon" type="tel" inputMode="tel" autoComplete="off" value={p.telefon} hata={p.hatalar.telefon} onChange={(e) => o.veliTelYaz(e.target.value)} />
          </>
        )}
        <div className="onay-eylem-mobil">
          <Dugme type="submit" tam disabled={!o.cevrimici} mesgul={p.tur === "veli" && o.veliMesgul} mesgulMetni="Kaydediliyor…">{p.tur === "veli" ? "Veliyi bağla" : "Devam et"}</Dugme>
          <Dugme type="button" tur="metin" tam onClick={o.panelKapat}>Vazgeç</Dugme>
        </div>
      </form>
    </AltSayfa>
  );
}

function Katmanlar() {
  const o = useOgrenciler();
  const d = o.davet.davet;
  return (
    <>
      <EkleAdimlari />
      <FormSayfalari />
      <HassasAkis akis={o.akis} kabuk="alt-sayfa" ozetle={islemOzeti} />
      {/* Tek seferlik: Escape, perde ve geri tuşu kapatmaz. */}
      {d && (
        <AltSayfa etiket={d.sifre ? "Şifre yenileme bağlantısı" : "Davet bağlantısı"}>
          <DavetIcerigi adSoyad={d.adSoyad} baglanti={d.baglanti} sifre={d.sifre} kopya={o.davet.kopya} />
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
  const o = useOgrenciler();
  const s = o.akis.sonuc;
  return (
    <>
      {o.baglantiYok && <Bildirim ton="hata">{BAGLANTI_YOK}</Bildirim>}
      {s && !o.davet.davet && <Bildirim ton={s.tamam ? "ok" : "hata"} kapat={() => o.akis.setSonuc(null)}>{s.mesaj}</Bildirim>}
    </>
  );
}

/** Tam ekran, tek kaydırma: profil, veli, randevular. */
function Detay({ id }: { id: string }) {
  const o = useOgrenciler();
  const sorgu = useAyrinti(id);
  const a = sorgu.veri;
  if (sorgu.yukleniyor) return <Yukleniyor />;
  if (!a) return sorgu.hata ? <Hata tekrar={sorgu.yenile}>{sorgu.hata}</Hata> : null;
  const satir: OgrenciSatiri = { id: a.id, adSoyad: a.adSoyad, yasSinifi: a.yasSinifi, hesapDurumu: a.hesapDurumu, yaklasanDers: a.yaklasanDers };
  return (
    <>
      <h1>{a.adSoyad}</h1>
      <Durumlar />
      <p><DurumRozeti kod={a.hesapDurumu} /></p>
      <section className="om-bilgi" aria-label="Profil">
        <p><span className="soluk">Yaş sınıfı</span><br />{SINIF_METNI[a.yasSinifi]}</p>
        {a.dogumTarihi && <p><span className="soluk">Doğum tarihi</span><br />{dogumYaz(a.dogumTarihi)}</p>}
        {o.duzenlenebilir && <p className="o-kirilir"><span className="soluk">E-posta</span><br />{a.eposta ?? "Kayıtlı değil"}</p>}
        {o.duzenlenebilir && <p><span className="soluk">Telefon</span><br />{a.telefon ?? "Kayıtlı değil"}</p>}
        <div><span className="soluk">Kalan hak</span><br />{a.kullanilabilirHak}<HakDokumu haklar={a.haklar ?? []} /></div>
      </section>
      <section className="om-bilgi" aria-label="Veliler">
        <h2>Veliler</h2>
        {a.veliler.length === 0 ? <p className="soluk">{a.yasSinifi === "yas_18_ustu" ? "18 yaş ve üstü öğrencinin velisi olmaz." : "Veli bağlı değil."}</p> : (
          <ul className="og-veli-liste">{a.veliler.map((v) => <VeliSatiri key={v.veliId} ogrenci={satir} veli={v} tam />)}</ul>
        )}
      </section>
      <section className="om-bilgi" aria-label="Randevular">
        <h2>Randevular</h2>
        {a.randevular.length === 0 ? <p className="soluk">Randevu yok.</p> : a.randevular.map((r) => (
          <p key={r.id}>{r.dersAd}<br /><span className="soluk">{kisaTarihYaz(r.baslangic)} · {durumBul(RANDEVU_DURUMLARI, r.durum).metin}</span></p>
        ))}
      </section>
      <div className="om-eylemler"><OgrenciEylemleri ogrenci={satir} a={a} tam /></div>
    </>
  );
}

/**
 * MOBİL: arama öne; satır: ad, kalan hak ve son gün, varsa bekleyen ödeme; sağda "Ara". Satır tam ekran ayrıntıya gider. Ekleme `Fab` → `AdimKabugu` 2 adım.
 * Web görünümüyle düzen paylaşmaz; `useOgrenciler` çekirdeğini paylaşır.
 */
export function OgrencilerMobil() {
  const o = useOgrenciler();
  const { id } = useParams();
  const git = useNavigate();
  const arama = useArama();
  const adimAcik = o.panel !== null || o.akis.adim !== null || !!o.davet.davet || !!arama.kisi;
  const baslik = useRef<HTMLDivElement>(null);
  useEffect(() => {
    baslik.current?.scrollIntoView?.({ block: "start" });
  }, [id]);

  if (id) {
    return (
      <div className="mobil-sayfa o-sayfa" data-yerlesim="mobile" ref={baslik}>
        <Link to="/ogrenciler" className="o-geri"><span aria-hidden="true">‹</span> Öğrenciler</Link>
        <Detay id={id} />
        <Katmanlar />
      </div>
    );
  }

  const simdi = new Date();
  const bosMetni = listeBosMetni(o.arama, o.suzgec);
  return (
    <div className="mobil-sayfa o-sayfa om-liste" data-yerlesim="mobile" ref={baslik}>
      <header className="mobil-baslik"><h1>Öğrenciler</h1></header>
      <Durumlar />
      <Girdi etiket="Ara" type="search" autoComplete="off" enterKeyHint="search" placeholder="Öğrencinin adı" value={o.arama} onChange={(e) => o.aramaYaz(e.target.value)} />
      <Secim etiket="Göster" value={o.suzgec ?? ""} secenekler={o.suzgecler} onChange={(e) => o.suzgecYaz((e.target.value || null) as OgrenciSuzgeci | null)} />
      <IsKalemleriBolumu git={(x) => git(`/ogrenciler/${x}`)} />
      {o.liste.yukleniyor && <Yukleniyor />}
      {!o.liste.veri && o.liste.hata && <Hata tekrar={o.liste.yenile}>{o.liste.hata}</Hata>}
      {o.liste.veri?.length === 0 && (bosMetni
        ? <p className="soluk">{bosMetni}</p>
        : <Bos baslik="Henüz öğrenci yok">İlk kaydı açın.</Bos>)}
      <ul className="om-satirlar">
        {listeSirasi(o.liste.veri ?? []).map((t) => {
          const durum = listeDurumu(t.hesapDurumu);
          const hak = hakOzeti(t, simdi);
          const odeme = t.bekleyenOdeme ? `${t.bekleyenOdeme} ödeme bekliyor` : null;
          return (
            <li key={t.id}>
              <Link to={`/ogrenciler/${t.id}`}>
                <strong>{t.adSoyad}</strong>
                <span className="om-hak">{durum ? <span className="soluk">{durum}</span> : <><span className={`og-hak og-hak-${hak.ton}`}>{hak.metin}</span>{hak.alt && <span className="soluk">{hak.alt}</span>}</>}</span>
                {odeme && <span className="soluk">{odeme}</span>}
              </Link>
              {o.duzenlenebilir && <button type="button" onClick={() => void arama.ac({ ogrenciId: t.id, ad: t.adSoyad })}>Ara<span className="sr-only">: {t.adSoyad}</span></button>}
            </li>
          );
        })}
      </ul>
      {o.liste.veri?.length === OGRENCI_LISTE_SINIRI && <p className="soluk">İlk {OGRENCI_LISTE_SINIRI} öğrenci gösteriliyor. Diğerleri için adını arayın.</p>}
      {o.duzenlenebilir && !adimAcik && <Fab disabled={!o.cevrimici} onClick={o.ekleAc}>Öğrenci ekle</Fab>}
      <AramaSayfasi a={arama} />
      <Katmanlar />
    </div>
  );
}
