import { HassasAkis } from "../../../app/hassasIslem";
import { AjandaListesi, AltSayfa, Bildirim, Bos, Dugme, Etiket, Fab, Hata, Yukleniyor } from "../../../ui";
import { pasifOzeti, usePaketler } from "../hooks";
import { paketOzeti, paraYaz } from "../model";
import { BAGLANTI_YOK, BOS_METNI, BRANS_YOK_METNI, FormHatasi, KaydetDugmesi, katmanBasligi, PaketAlanlari } from "../ortak";

function FormSayfasi() {
  const k = usePaketler();
  const katman = k.katman;
  if (!katman) return null;
  const baslik = katmanBasligi(!katman.kayit);
  const kayit = katman.kayit?.aktif ? katman.kayit : null;
  return (
    <AltSayfa etiket={baslik} kapat={k.kaydediliyor ? undefined : k.katmaniKapat}>
      <form className="onay" noValidate onSubmit={(e) => { e.preventDefault(); void k.kaydet(); }}>
        <h2>{baslik}</h2>
        <PaketAlanlari tam />
        <FormHatasi />
        <div className="onay-eylem-mobil">
          <KaydetDugmesi tam />
          {kayit && (
            <Dugme tur="metin" tam disabled={k.kaydediliyor} onClick={() => { k.katmaniKapat(); k.pasif.baslat({ id: kayit.id, ad: kayit.ad }); }}>
              Paketi pasifleştir
            </Dugme>
          )}
          <Dugme tur="metin" tam disabled={k.kaydediliyor} onClick={k.katmaniKapat}>Vazgeç</Dugme>
        </div>
      </form>
    </AltSayfa>
  );
}

/**
 * MOBİL: branş başlıklı liste; satıra dokununca alt sayfada düzenleme ve "Paketi pasifleştir". Ana eylem `Fab`.
 * Web görünümüyle düzen paylaşmaz; `usePaketler` çekirdeğini paylaşır.
 */
export function PaketlerMobil() {
  const k = usePaketler();
  const hazir = !k.yukleniyor && !k.hata;
  const bransYok = hazir && k.aktifBranslar.length === 0;
  return (
    <div className="mobil-sayfa p-sayfa p-mobil" data-yerlesim="mobile">
      <header className="mobil-baslik"><h1>Paketler ve Ücretler</h1></header>
      {k.baglantiYok && <Bildirim ton="hata">{BAGLANTI_YOK}</Bildirim>}
      {k.sonuc && <Bildirim ton="ok" kapat={k.sonucuKapat}>{k.sonuc}</Bildirim>}
      {k.pasif.sonuc && !k.pasif.sonuc.tamam && <Bildirim ton="hata">{k.pasif.sonuc.mesaj}</Bildirim>}
      {k.yukleniyor && <Yukleniyor />}
      {k.hata && <Hata tekrar={k.yenile}>{k.hata}</Hata>}
      {bransYok && <Bos baslik="Önce bir branş gerekir">{BRANS_YOK_METNI}</Bos>}
      {hazir && !bransYok && k.paketler.length === 0 && <Bos baslik="Henüz paket yok">{BOS_METNI}</Bos>}
      {hazir && k.paketler.length > 0 && (
        <AjandaListesi
          gruplar={k.gruplar.map((g) => ({
            baslik: g.bransAdi,
            ogeler: g.paketler.map((p) => ({
              id: p.id,
              baslik: p.ad,
              alt: `${paketOzeti(p)} · ${paraYaz(p.fiyatKurus)}`,
              ...(p.aktif ? {} : { sag: <Etiket>Pasif</Etiket> }),
              ...(p.aktif && k.duzenlenebilir ? { tikla: () => k.duzenle(p) } : {}),
            })),
          }))}
        />
      )}
      {k.duzenlenebilir && hazir && !bransYok && !k.katman && k.pasif.adim === null && <Fab disabled={!k.cevrimici} onClick={k.ekle}>Paket ekle</Fab>}
      <FormSayfasi />
      <HassasAkis akis={k.pasif} kabuk="alt-sayfa" ozetle={pasifOzeti} />
    </div>
  );
}
