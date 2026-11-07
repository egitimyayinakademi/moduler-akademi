import { Link, useParams } from "react-router";
import { HassasAkis } from "../../../app/hassasIslem";
import { AjandaListesi, AltSayfa, Bildirim, Bos, Dugme, Etiket, Fab, Hata, Yukleniyor } from "../../../ui";
import { pasifOzeti, useKurslar } from "../hooks";
import { bransAltMetni, kursOzeti, type BransOzeti } from "../model";
import { AtamaListesi, BAGLANTI_YOK, BransAlani, FormHatasi, KaydetDugmesi, katmanBasligi, KursAlanlari } from "../ortak";

function FormSayfasi() {
  const k = useKurslar();
  const katman = k.katman;
  if (!katman) return null;
  const baslik = katmanBasligi(katman);
  const pasiflestirilebilir = katman.tur === "kurs" && katman.kayit?.aktif ? katman.kayit : null;
  return (
    <AltSayfa etiket={baslik} kapat={k.kaydediliyor ? undefined : k.katmaniKapat}>
      <form className="onay" noValidate onSubmit={(e) => { e.preventDefault(); void k.kaydet(); }}>
        <h2>{baslik}</h2>
        {katman.tur === "brans" && <BransAlani katman={katman} />}
        {katman.tur === "kurs" && <KursAlanlari katman={katman} tam />}
        {katman.tur === "atama" && <AtamaListesi katman={katman} />}
        <FormHatasi />
        <div className="onay-eylem-mobil">
          <KaydetDugmesi tam />
          {pasiflestirilebilir && (
            <Dugme tur="metin" tam disabled={k.kaydediliyor} onClick={() => { k.katmaniKapat(); k.pasif.baslat({ tur: "kurs", id: pasiflestirilebilir.id, ad: pasiflestirilebilir.ad }); }}>
              Kursu pasifleştir
            </Dugme>
          )}
          <Dugme tur="metin" tam disabled={k.kaydediliyor} onClick={k.katmaniKapat}>Vazgeç</Dugme>
        </div>
      </form>
    </AltSayfa>
  );
}

function BransSayfasi({ o }: { o: BransOzeti }) {
  const k = useKurslar();
  const b = o.brans;
  const yazilir = b.aktif && k.duzenlenebilir;
  return (
    <>
      <header className="mobil-baslik">
        <div>
          <Link to="/kurslar" className="k-geri"><span aria-hidden="true">‹</span> Branşlar</Link>
          <h1>{b.ad} {!b.aktif && <Etiket>Pasif</Etiket>}</h1>
        </div>
      </header>
      <Durumlar />
      {o.kurslar.length === 0 && <p className="soluk">Bu branşta henüz kurs yok.</p>}
      <AjandaListesi
        gruplar={[{
          baslik: "Kurslar",
          ogeler: o.kurslar.map((c) => ({
            id: c.id,
            baslik: c.ad,
            alt: kursOzeti(c),
            ...(c.aktif ? {} : { sag: <Etiket>Pasif</Etiket> }),
            ...(c.aktif && k.duzenlenebilir ? { tikla: () => k.kursDuzenle(c) } : {}),
          })),
        }]}
      />
      <section className="k-ogretmenler" aria-label="Yetkin öğretmenler">
        <h2>Yetkin öğretmenler</h2>
        {o.ogretmenler.length === 0
          ? <p className="soluk">Bu branşa henüz öğretmen atanmadı.</p>
          : <ul className="cipler">{o.ogretmenler.map((t) => <li key={t.id} className="cip">{t.adSoyad}</li>)}</ul>}
        {yazilir && <Dugme tur="ikincil" tam disabled={!k.cevrimici} onClick={() => k.atamaAc(b.id)}>Öğretmen ata</Dugme>}
      </section>
      {yazilir && (
        <div className="k-alt-eylem">
          <Dugme tur="metin" tam disabled={!k.cevrimici} onClick={() => k.bransDuzenle(b)}>Adı değiştir</Dugme>
          <Dugme tur="metin" tam disabled={!k.cevrimici} onClick={() => k.pasif.baslat({ tur: "brans", id: b.id, ad: b.ad })}>Branşı pasifleştir</Dugme>
        </div>
      )}
      {yazilir && !k.katman && k.pasif.adim === null && <Fab disabled={!k.cevrimici} onClick={() => k.kursEkle(b.id)}>Kurs ekle</Fab>}
    </>
  );
}

function Durumlar() {
  const k = useKurslar();
  return (
    <>
      {k.baglantiYok && <Bildirim ton="hata">{BAGLANTI_YOK}</Bildirim>}
      {k.sonuc && <Bildirim ton="ok" kapat={k.sonucuKapat}>{k.sonuc}</Bildirim>}
      {k.pasif.sonuc && !k.pasif.sonuc.tamam && <Bildirim ton="hata">{k.pasif.sonuc.mesaj}</Bildirim>}
    </>
  );
}

/**
 * MOBİL: branş listesi -> dokununca ayrı sayfa (adres değişir, geri tuşu listeye döner). Ekleme alt sayfada, ana eylem `Fab`.
 * Web görünümüyle düzen paylaşmaz; `useKurslar` çekirdeğini paylaşır.
 */
export function KurslarMobil() {
  const k = useKurslar();
  const { bransId } = useParams();
  const hazir = !k.yukleniyor && !k.hata;
  const secili = bransId ? k.ozetler.find((o) => o.brans.id === bransId) : undefined;
  const liste = !bransId;

  return (
    <div className="mobil-sayfa k-sayfa k-mobil" data-yerlesim="mobile">
      {liste && <header className="mobil-baslik"><h1>Kurslar ve Branşlar</h1></header>}
      {k.yukleniyor && <Yukleniyor />}
      {k.hata && <Hata tekrar={k.yenile}>{k.hata}</Hata>}

      {hazir && liste && <Durumlar />}
      {hazir && liste && k.ozetler.length === 0 && <Bos baslik="Henüz branş yok">Önce bir branş ekleyin, sonra kurslarını.</Bos>}
      {hazir && liste && (
        <AjandaListesi
          gruplar={[
            { baslik: "Branşlar", ogeler: k.ozetler.filter((o) => o.brans.aktif).map((o) => ({ id: o.brans.id, baslik: o.brans.ad, alt: bransAltMetni(o), yol: `/kurslar/${o.brans.id}` })) },
            { baslik: "Pasif", ogeler: k.ozetler.filter((o) => !o.brans.aktif).map((o) => ({ id: o.brans.id, baslik: o.brans.ad, yol: `/kurslar/${o.brans.id}` })) },
          ]}
        />
      )}
      {hazir && liste && k.duzenlenebilir && !k.katman && <Fab disabled={!k.cevrimici} onClick={k.bransEkle}>Branş ekle</Fab>}

      {hazir && secili && <BransSayfasi o={secili} />}
      {hazir && bransId && !secili && (
        <>
          <p role="alert" className="soluk">Bu branş bulunamadı.</p>
          <Link to="/kurslar" className="k-geri"><span aria-hidden="true">‹</span> Branşlar</Link>
        </>
      )}

      <FormSayfasi />
      <HassasAkis akis={k.pasif} kabuk="alt-sayfa" ozetle={pasifOzeti} />
    </div>
  );
}
