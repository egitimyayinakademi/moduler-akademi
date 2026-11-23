import { HassasAkis } from "../../../app/hassasIslem";
import { Bildirim, Bos, Dugme, Etiket, Hata, YanPanel, Yukleniyor } from "../../../ui";
import { pasifOzeti, usePaketler } from "../hooks";
import { paketOzeti, paraYaz } from "../model";
import { BAGLANTI_YOK, BOS_METNI, BRANS_YOK_METNI, FormHatasi, KaydetDugmesi, katmanBasligi, PaketAlanlari } from "../ortak";

function FormPaneli() {
  const k = usePaketler();
  const katman = k.katman;
  if (!katman) return null;
  return (
    <YanPanel etiket="Paket formu" baslik={katmanBasligi(!katman.kayit)} kapat={k.kaydediliyor ? undefined : k.katmaniKapat}>
      <form className="p-form" noValidate onSubmit={(e) => { e.preventDefault(); void k.kaydet(); }}>
        <PaketAlanlari />
        <FormHatasi />
        <div className="p-eylem">
          <KaydetDugmesi />
          <Dugme tur="metin" disabled={k.kaydediliyor} onClick={k.katmaniKapat}>Vazgeç</Dugme>
        </div>
      </form>
    </YanPanel>
  );
}

/**
 * WEB: branşa göre gruplu tek liste (ad, ders · gün · tür, fiyat) ve sağda yan form. Ana eylem üstte "Paket ekle".
 * Satış bu ekranda değil, öğrenci kaydından başlar (sonraki dilim). Mobil görünümle düzen paylaşmaz.
 */
export function PaketlerWeb() {
  const k = usePaketler();
  const hazir = !k.yukleniyor && !k.hata;
  const bransYok = hazir && k.aktifBranslar.length === 0;
  return (
    <div className="p-sayfa" data-yerlesim="web">
      <header className="pw-ust">
        <div>
          <h1>Paketler ve Ücretler</h1>
          <p className="soluk">Satışta seçilen ders paketleri. Paket silinmez, yalnız pasifleştirilir.</p>
        </div>
        {k.duzenlenebilir && hazir && !bransYok && <Dugme disabled={!k.cevrimici} onClick={k.ekle}>Paket ekle</Dugme>}
      </header>

      {k.baglantiYok && <Bildirim ton="hata">{BAGLANTI_YOK}</Bildirim>}
      {k.sonuc && <Bildirim ton="ok" kapat={k.sonucuKapat}>{k.sonuc}</Bildirim>}
      {k.pasif.sonuc && !k.pasif.sonuc.tamam && <Bildirim ton="hata">{k.pasif.sonuc.mesaj}</Bildirim>}
      {k.yukleniyor && <Yukleniyor />}
      {k.hata && <Hata tekrar={k.yenile}>{k.hata}</Hata>}

      {bransYok && <Bos baslik="Önce bir branş gerekir">{BRANS_YOK_METNI}</Bos>}
      {hazir && !bransYok && k.paketler.length === 0 && (
        <Bos baslik="Henüz paket yok" eylem={k.duzenlenebilir ? <Dugme onClick={k.ekle}>Paket ekle</Dugme> : undefined}>{BOS_METNI}</Bos>
      )}

      {hazir && k.paketler.length > 0 && (
        <div className={k.katman ? "pw-govde pw-govde-panelli" : "pw-govde"}>
          <div className="pw-liste">
            {k.gruplar.map((g) => (
              <section key={g.brans?.id ?? g.bransAdi} className="pw-grup" aria-label={g.bransAdi}>
                <h2>{g.bransAdi}</h2>
                <ul>
                  {g.paketler.map((p) => (
                    <li key={p.id} className={p.aktif ? "pw-paket" : "pw-paket soluk"}>
                      <span className="pw-ad"><strong>{p.ad}</strong><span className="soluk">{paketOzeti(p)}</span></span>
                      <span className="pw-fiyat">{paraYaz(p.fiyatKurus)}</span>
                      {!p.aktif && <Etiket>Pasif</Etiket>}
                      {p.aktif && k.duzenlenebilir && (
                        <span className="p-eylem">
                          <Dugme tur="metin" aria-label={`${p.ad}: düzenle`} disabled={!k.cevrimici} onClick={() => k.duzenle(p)}>Düzenle</Dugme>
                          <Dugme tur="metin" aria-label={`${p.ad}: pasifleştir`} disabled={!k.cevrimici} onClick={() => k.pasif.baslat({ id: p.id, ad: p.ad })}>Pasifleştir</Dugme>
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
          <FormPaneli />
        </div>
      )}
      {hazir && k.paketler.length === 0 && <FormPaneli />}

      <HassasAkis akis={k.pasif} kabuk="pencere" ozetle={pasifOzeti} />
    </div>
  );
}
