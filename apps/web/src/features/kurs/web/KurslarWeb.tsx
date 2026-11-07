import { Link, useParams } from "react-router";
import { HassasAkis } from "../../../app/hassasIslem";
import { Bildirim, Bos, Dugme, Etiket, Hata, YanPanel, Yukleniyor } from "../../../ui";
import { pasifOzeti, useKurslar } from "../hooks";
import { aktifKursSayisi, kursOzeti, type BransOzeti } from "../model";
import { AtamaListesi, BAGLANTI_YOK, BransAlani, FormHatasi, KaydetDugmesi, katmanBasligi, KursAlanlari } from "../ortak";

function FormPaneli() {
  const k = useKurslar();
  const katman = k.katman;
  if (!katman) return null;
  return (
    <YanPanel etiket="Kurs ve branş formu" baslik={katmanBasligi(katman)} kapat={k.kaydediliyor ? undefined : k.katmaniKapat}>
      <form className="k-form" noValidate onSubmit={(e) => { e.preventDefault(); void k.kaydet(); }}>
        {katman.tur === "brans" && <BransAlani katman={katman} />}
        {katman.tur === "kurs" && <KursAlanlari katman={katman} />}
        {katman.tur === "atama" && <AtamaListesi katman={katman} />}
        <FormHatasi />
        <div className="k-eylem">
          <KaydetDugmesi />
          <Dugme tur="metin" disabled={k.kaydediliyor} onClick={k.katmaniKapat}>Vazgeç</Dugme>
        </div>
      </form>
    </YanPanel>
  );
}

function SeciliBrans({ o }: { o: BransOzeti }) {
  const k = useKurslar();
  const b = o.brans;
  return (
    <section className="kw-icerik" aria-label={b.ad}>
      <div className="kw-baslik">
        <h2>{b.ad} {!b.aktif && <Etiket>Pasif</Etiket>}</h2>
        {b.aktif && k.duzenlenebilir && (
          <div className="k-eylem">
            <Dugme tur="metin" onClick={() => k.bransDuzenle(b)}>Adı değiştir</Dugme>
            <Dugme tur="metin" onClick={() => k.pasif.baslat({ tur: "brans", id: b.id, ad: b.ad })}>Pasifleştir</Dugme>
          </div>
        )}
      </div>

      <h3>Kurslar</h3>
      {o.kurslar.length === 0 && <p className="soluk">Bu branşta henüz kurs yok.</p>}
      <ul className="kw-kurslar">
        {o.kurslar.map((c) => (
          <li key={c.id} className={c.aktif ? undefined : "soluk"}>
            <span className="kw-kurs-ad">
              <strong>{c.ad}</strong>
              <span className="soluk">{kursOzeti(c)}</span>
            </span>
            {!c.aktif && <Etiket>Pasif</Etiket>}
            {c.aktif && k.duzenlenebilir && (
              <span className="k-eylem">
                <Dugme tur="metin" aria-label={`${c.ad}: düzenle`} onClick={() => k.kursDuzenle(c)}>Düzenle</Dugme>
                <Dugme tur="metin" aria-label={`${c.ad}: pasifleştir`} onClick={() => k.pasif.baslat({ tur: "kurs", id: c.id, ad: c.ad })}>Pasifleştir</Dugme>
              </span>
            )}
          </li>
        ))}
      </ul>

      <div className="kw-baslik">
        <h3>Yetkin öğretmenler</h3>
        {b.aktif && k.duzenlenebilir && <Dugme tur="metin" onClick={() => k.atamaAc(b.id)}>Öğretmen ata</Dugme>}
      </div>
      {o.ogretmenler.length === 0
        ? <p className="soluk">Bu branşa henüz öğretmen atanmadı.</p>
        : <ul className="cipler" aria-label="Yetkin öğretmenler">{o.ogretmenler.map((t) => <li key={t.id} className="cip">{t.adSoyad}</li>)}</ul>}
    </section>
  );
}

/**
 * WEB: iki sütun + yan form. Solda branş, ortada seçili branşın kursları ve yetkin öğretmenleri; ana eylem üstte "Kurs ekle".
 * Seçim adreste: yenileme ve geri tuşu aynı branşa döner. Mobil görünümle düzen paylaşmaz.
 */
export function KurslarWeb() {
  const k = useKurslar();
  const { bransId } = useParams();
  const secili = k.ozetler.find((o) => o.brans.id === bransId) ?? (bransId ? undefined : k.ozetler[0]);
  const hazir = !k.yukleniyor && !k.hata;

  return (
    <div className="k-sayfa" data-yerlesim="web">
      <header className="kw-ust">
        <div>
          <h1>Kurslar ve Branşlar</h1>
          <p className="soluk">Hangi kurs hangi branşta, hangi öğretmen o branşı verebilir.</p>
        </div>
        {k.duzenlenebilir && secili?.brans.aktif && <Dugme disabled={!k.cevrimici} onClick={() => k.kursEkle(secili.brans.id)}>Kurs ekle</Dugme>}
      </header>

      {k.baglantiYok && <Bildirim ton="hata">{BAGLANTI_YOK}</Bildirim>}
      {k.sonuc && <Bildirim ton="ok" kapat={k.sonucuKapat}>{k.sonuc}</Bildirim>}
      {k.pasif.sonuc && !k.pasif.sonuc.tamam && <Bildirim ton="hata">{k.pasif.sonuc.mesaj}</Bildirim>}
      {k.yukleniyor && <Yukleniyor />}
      {k.hata && <Hata tekrar={k.yenile}>{k.hata}</Hata>}

      {hazir && k.ozetler.length === 0 && (
        <Bos
          baslik="Henüz branş yok"
          eylem={k.duzenlenebilir ? <Dugme onClick={k.bransEkle}>Branş ekle</Dugme> : undefined}
        >
          Önce bir branş ekleyin, sonra kurslarını.
        </Bos>
      )}

      {hazir && k.ozetler.length > 0 && (
        <div className={k.katman ? "kw-govde kw-govde-panelli" : "kw-govde"}>
          <nav className="kw-branslar" aria-label="Branşlar">
            <ul>
              {k.ozetler.map((o) => (
                <li key={o.brans.id}>
                  <Link to={`/kurslar/${o.brans.id}`} className="kw-brans" aria-current={o.brans.id === secili?.brans.id ? "page" : undefined}>
                    <span>{o.brans.ad}</span>
                    <span className="soluk">{o.brans.aktif ? aktifKursSayisi(o) : "Pasif"}</span>
                  </Link>
                </li>
              ))}
            </ul>
            {k.duzenlenebilir && <Dugme tur="metin" disabled={!k.cevrimici} onClick={k.bransEkle}>Branş ekle</Dugme>}
          </nav>
          {secili ? <SeciliBrans o={secili} /> : <p role="alert" className="soluk">Bu branş bulunamadı. Soldan bir branş seçin.</p>}
          <FormPaneli />
        </div>
      )}
      {hazir && k.ozetler.length === 0 && <FormPaneli />}

      <HassasAkis akis={k.pasif} kabuk="pencere" ozetle={pasifOzeti} />
    </div>
  );
}
