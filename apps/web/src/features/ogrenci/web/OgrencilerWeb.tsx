import { durumBul, RANDEVU_DURUMLARI } from "../../../shared/durumSozlugu";
import { Link, useNavigate, useParams } from "react-router";
import { HassasAkis } from "../../../app/hassasIslem";
import { kisaTarihYaz } from "../../../shared/tarih";
import { Bildirim, Bos, Dugme, Girdi, Hata, Pencere, Segment, YanPanel, Yukleniyor } from "../../../ui";
import { PANEL_BASLIGI, useOgrenciler } from "../hooks";
import { useArama } from "../../aranacak/hooks";
import { AramaPenceresi } from "../../aranacak/web/Aranacaklar";
import { HakDokumu } from "../../aranacak/HakBlogu";
import { dogumYaz, hakOzeti, islemOzeti, listeBosMetni, listeDurumu, listeSirasi, SINIF_METNI } from "../model";
import { OGRENCI_LISTE_SINIRI, type OgrenciSatiri } from "../api";
import { BAGLANTI_YOK, DavetIcerigi, DurumRozeti, HesapAlanlari, IsKalemleriBolumu, KayitHatasi, KisiAlanlari, KvkkAlani, OgrenciEylemleri, useAyrinti, VeliAlani, VeliBolumu, VeliDavetAlanlari, VeliSatiri } from "../ortak";

function FormPaneli() {
  const o = useOgrenciler();
  const p = o.panel;
  if (!p) return null;
  const baslik = PANEL_BASLIGI[p.tur];
  const gonder = () => {
    if (p.tur === "ekle") void o.ekleGonder();
    else if (p.tur === "iletisim") o.iletisimDevam();
    else if (p.tur === "dogum") o.dogumDevam();
    else if (p.tur === "veli") void o.veliEkleGonder();
    else if (p.tur === "hesap") o.hesapDevam();
    else if (p.tur === "veliDavet") o.veliDavetDevam();
    else o.veliTelDevam();
  };
  const mesgul = p.tur === "ekle" ? o.kayitMesgul : p.tur === "veli" ? o.veliMesgul : false;
  return (
    <YanPanel etiket="Öğrenci formu" baslik={baslik} kapat={o.panelKapat}>
      <form className="o-form" noValidate onSubmit={(e) => { e.preventDefault(); gonder(); }}>
        {p.tur === "ekle" && (
          <>
            <KisiAlanlari panel={p} />
            <VeliBolumu panel={p} />
            <KvkkAlani panel={p} />
            <KayitHatasi panel={p} />
          </>
        )}
        {p.tur === "iletisim" && (
          <>
            <p className="soluk">Yalnız değişecek alanı yazın. Mevcut değer gösterilmez.</p>
            <Girdi data-ilk-odak="" etiket="Yeni telefon" type="tel" autoComplete="off" value={p.telefon} hata={p.hatalar.telefon} onChange={(e) => o.iletisimYaz("telefon", e.target.value)} />
            <Girdi etiket="Yeni e-posta" type="email" autoComplete="off" autoCapitalize="none" spellCheck={false} value={p.eposta} hata={p.hatalar.eposta} onChange={(e) => o.iletisimYaz("eposta", e.target.value)} />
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
            <VeliAlani form={p.form} hatalar={p.hatalar} />
            <Girdi etiket="Gerekçe" autoComplete="off" value={p.gerekce} hata={p.hatalar.gerekce} aciklama="İkinci veli için gerekçe zorunlu (en çok iki veli)." onChange={(e) => o.veliGerekceYaz(e.target.value)} />
            {p.hata && <Bildirim ton="hata">{p.hata}</Bildirim>}
          </>
        )}
        {p.tur === "hesap" && <HesapAlanlari p={p} />}
        {p.tur === "veliDavet" && <VeliDavetAlanlari p={p} />}
        {p.tur === "veliTel" && (
          <>
            <p className="soluk">{p.veli.adSoyad} için yeni numara. Mevcut numara gösterilmez.</p>
            <Girdi data-ilk-odak="" etiket="Yeni telefon" type="tel" autoComplete="off" value={p.telefon} hata={p.hatalar.telefon} onChange={(e) => o.veliTelYaz(e.target.value)} />
          </>
        )}
        <div className="o-eylem">
          <Dugme type="submit" disabled={!o.cevrimici} mesgul={mesgul} mesgulMetni="Kaydediliyor…">{p.tur === "ekle" ? "Öğrenciyi kaydet" : p.tur === "veli" ? "Veliyi bağla" : "Devam et"}</Dugme>
          <Dugme type="button" tur="metin" onClick={o.panelKapat}>Vazgeç</Dugme>
        </div>
      </form>
    </YanPanel>
  );
}

function Katmanlar() {
  const o = useOgrenciler();
  const d = o.davet.davet;
  return (
    <>
      <HassasAkis akis={o.akis} kabuk="pencere" ozetle={islemOzeti} />
      {d && (
        <Pencere etiket={d.sifre ? "Şifre yenileme bağlantısı" : "Davet bağlantısı"}>
          <div className="onay">
            <DavetIcerigi adSoyad={d.adSoyad} baglanti={d.baglanti} sifre={d.sifre} kopya={o.davet.kopya} />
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
  const o = useOgrenciler();
  const s = o.akis.sonuc;
  return (
    <>
      {o.baglantiYok && <Bildirim ton="hata">{BAGLANTI_YOK}</Bildirim>}
      {s && !o.davet.davet && <Bildirim ton={s.tamam ? "ok" : "hata"} kapat={() => o.akis.setSonuc(null)}>{s.mesaj}</Bildirim>}
    </>
  );
}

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
      <Sonuc />
      <div className={o.panel ? "og-detay-govde og-detay-panelli" : "og-detay-govde"}>
        <div className="og-detay-kartlar">
          <section className="ow-kart" aria-label="Profil">
            <h2>Profil</h2>
            <dl className="ayrinti">
              <dt>Yaş sınıfı</dt><dd>{SINIF_METNI[a.yasSinifi]}</dd>
              {a.dogumTarihi && (<><dt>Doğum tarihi</dt><dd>{dogumYaz(a.dogumTarihi)}</dd></>)}
              <dt>Durum</dt><dd><DurumRozeti kod={a.hesapDurumu} /></dd>
              {o.duzenlenebilir && (<><dt>E-posta</dt><dd className="o-kirilir">{a.eposta ?? "Kayıtlı değil"}</dd><dt>Telefon</dt><dd>{a.telefon ?? "Kayıtlı değil"}</dd></>)}
              <dt>Kalan hak</dt><dd>{a.kullanilabilirHak}<HakDokumu haklar={a.haklar ?? []} /></dd>
            </dl>
            <div className="ow-eylemler"><OgrenciEylemleri ogrenci={satir} a={a} /></div>
          </section>
          <section className="ow-kart" aria-label="Veliler">
            <h2>Veliler</h2>
            {a.veliler.length === 0 ? <p className="soluk">{a.yasSinifi === "yas_18_ustu" ? "18 yaş ve üstü öğrencinin velisi olmaz." : "Veli bağlı değil."}</p> : (
              <ul className="og-veli-liste">{a.veliler.map((v) => <VeliSatiri key={v.veliId} ogrenci={satir} veli={v} />)}</ul>
            )}
          </section>
          <section className="ow-kart" aria-label="Randevular">
            <h2>Randevular</h2>
            {a.randevular.length === 0 ? <p className="soluk">Randevu yok.</p> : (
              <table className="o-tablo">
                <caption className="sr-only">Öğrencinin randevuları</caption>
                <thead><tr><th scope="col">Tarih</th><th scope="col">Ders</th><th scope="col">Durum</th></tr></thead>
                <tbody>{a.randevular.map((r) => <tr key={r.id}><td>{kisaTarihYaz(r.baslangic)}</td><td>{r.dersAd}</td><td>{durumBul(RANDEVU_DURUMLARI, r.durum).metin}</td></tr>)}</tbody>
              </table>
            )}
          </section>
        </div>
        <FormPaneli />
      </div>
    </>
  );
}

/**
 * WEB: tablo + arama + sağ yan panel; ayrıntı `/ogrenciler/:id` sayfasında. Tek formda kayıt; veli arama ve teyit formun içinde.
 * Mobil görünümle düzen paylaşmaz; `useOgrenciler` çekirdeğini paylaşır. Ekran metinleri: ekip/faz1/03_ekranlar 11.
 */
export function OgrencilerWeb() {
  const o = useOgrenciler();
  const { id } = useParams();
  const git = useNavigate();
  const arama = useArama();

  if (id) {
    return (
      <div className="o-sayfa" data-yerlesim="web">
        <Link to="/ogrenciler" className="o-geri"><span aria-hidden="true">‹</span> Öğrenciler</Link>
        <Detay id={id} />
        <Katmanlar />
      </div>
    );
  }

  const liste = o.liste.veri;
  const simdi = new Date();
  const bosMetni = listeBosMetni(o.arama, o.suzgec);
  const odemeVar = !!liste?.some((t) => (t.bekleyenOdeme ?? 0) > 0);
  return (
    <div className="o-sayfa" data-yerlesim="web">
      <header className="ow-ust">
        <div>
          <h1>Öğrenciler</h1>
        </div>
        {o.duzenlenebilir && <Dugme disabled={!o.cevrimici} onClick={o.ekleAc}>Öğrenci ekle</Dugme>}
      </header>
      <Sonuc />
      <IsKalemleriBolumu git={(x) => git(`/ogrenciler/${x}`)} />
      <div className={o.panel ? "ow-govde ow-govde-panelli" : "ow-govde"}>
        <section className="ow-liste" aria-label="Öğrenci listesi">
          <Girdi etiket="Ara" type="search" autoComplete="off" placeholder="Öğrencinin adı" value={o.arama} onChange={(e) => o.aramaYaz(e.target.value)} />
          <Segment etiket="Öğrenci süzgeci" deger={o.suzgec ?? ""} secenekler={o.suzgecler} degistir={(d) => o.suzgecYaz(d || null)} />
          {o.liste.yukleniyor && <Yukleniyor />}
          {!liste && o.liste.hata && <Hata tekrar={o.liste.yenile}>{o.liste.hata}</Hata>}
          {liste?.length === 0 && (bosMetni
            ? <p className="soluk">{bosMetni}</p>
            : <Bos baslik="Henüz öğrenci yok">İlk kaydı açın.</Bos>)}
          {!!liste?.length && (
            <table className="o-tablo og-tablo">
              <caption className="sr-only">Öğrenciler, kalan ders hakları ve bekleyen ödemeleri</caption>
              <thead>
                <tr><th scope="col">Ad</th><th scope="col">Kalan hak</th>{odemeVar && <th scope="col">Bekleyen ödeme</th>}{o.duzenlenebilir && <th scope="col"><span className="sr-only">İletişim</span></th>}</tr>
              </thead>
              <tbody>
                {listeSirasi(liste).map((t) => {
                  const durum = listeDurumu(t.hesapDurumu);
                  const hak = hakOzeti(t, simdi);
                  return (
                    <tr key={t.id}>
                      <td><Link to={`/ogrenciler/${t.id}`} className="satir-dugme o-satir">{t.adSoyad}</Link>{durum && <span className="soluk og-durum">{durum}</span>}</td>
                      <td>{durum ? <span className="soluk">{hak.metin}</span> : <><span className={`og-hak og-hak-${hak.ton}`}>{hak.metin}</span>{hak.alt && <span className="soluk og-son">{hak.alt}</span>}</>}</td>
                      {odemeVar && <td>{t.bekleyenOdeme ? <Link to="/finans" className="gn-eylem">{t.bekleyenOdeme} ödeme</Link> : ""}</td>}
                      {o.duzenlenebilir && <td className="og-ara-hucre"><Dugme tur="metin" onClick={() => void arama.ac({ ogrenciId: t.id, ad: t.adSoyad })}>Ara<span className="sr-only">: {t.adSoyad}</span></Dugme></td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          {liste?.length === OGRENCI_LISTE_SINIRI && <p className="soluk">İlk {OGRENCI_LISTE_SINIRI} öğrenci gösteriliyor. Diğerleri için adını arayın.</p>}
        </section>
        <FormPaneli />
      </div>
      <AramaPenceresi a={arama} />
      <Katmanlar />
    </div>
  );
}
