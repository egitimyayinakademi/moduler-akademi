import { useEffect, useRef, useState, type FormEvent } from "react";
import { AltSayfa, Bildirim, Dugme, Etiket, Girdi, GuvenlikOnayi, Hata, OnayOzeti, Yukleniyor } from "../../../ui";
import { useAyarlar, type AyarSatiri } from "../hooks";
import { birimMetni, degerYaz } from "../katalog";
import { YasalMetinlerMobil } from "../../yasal/mobile/YasalMetinlerMobil";
import { FinansAyariMobil } from "../../finansayar/FinansAyariMobil";
import { BankaAyariMobil } from "../../banka/BankaAyariMobil";

function satirDegeri(s: AyarSatiri) {
  if (s.yeniDeger !== undefined) return degerYaz(s.yeniDeger, s.ayar.birim);
  return degerYaz(s.ayar.deger, s.ayar.birim);
}

/**
 * MOBİL görünüm: gruplara ayrılmış ayar satırları; tek ayar dokunulunca alttan açılır, sabit ana düğmeyle ilerlenir.
 * Her seferde tek ayar kaydedilir. Web görünümüyle düzen paylaşmaz; `useAyarlar` çekirdeğini paylaşır.
 */
export function AyarlarMobil() {
  const a = useAyarlar();
  const [seciliAnahtar, setSeciliAnahtar] = useState<string | null>(null);
  const acanSatir = useRef<HTMLButtonElement | null>(null);
  const secili = a.gruplar.flatMap((g) => g.satirlar).find((s) => s.ayar.anahtar === seciliAnahtar);
  const sonuc = a.sonuc;

  // Kayıt bitince ya da çakışma olunca (sonuç geldi) düzenleme sayfası kapanır.
  useEffect(() => {
    if (sonuc) setSeciliAnahtar(null);
  }, [sonuc]);

  // Tüm sayfalar kapanınca odak, açan satıra döner.
  const hicbiriAcik = seciliAnahtar === null && a.adim === null;
  useEffect(() => {
    if (hicbiriAcik && acanSatir.current?.isConnected) acanSatir.current.focus({ preventScroll: true });
  }, [hicbiriAcik]);

  function vazgec() {
    if (seciliAnahtar) a.taslakSil(seciliAnahtar);
    setSeciliAnahtar(null);
  }

  function devam(olay: FormEvent) {
    olay.preventDefault();
    if (!secili) return;
    if (secili.yeniDeger === undefined && !secili.hata) return setSeciliAnahtar(null);
    a.onayiAc([secili.ayar.anahtar]);
  }

  return (
    <div className="mobil-sayfa aym-sayfa" data-yerlesim="mobile">
      <header className="mobil-baslik">
        <h1>Ayarlar</h1>
      </header>
      <p className="soluk">Değişiklikler denetim kaydına yazılır.</p>
      {!a.duzenlenebilir && a.durum === "hazir" && <p className="soluk">Ayarları görüntüleyebilirsiniz; değiştirme yetkiniz yok.</p>}

      {sonuc && <Bildirim ton={sonuc.tamam ? "ok" : "hata"} kapat={a.sonucuKapat}>{sonuc.mesaj}</Bildirim>}
      {a.durum === "yukleniyor" && <Yukleniyor />}
      {a.durum === "hata" && <Hata tekrar={a.yenile}>{a.yuklemeHatasi}</Hata>}

      {a.durum === "hazir" && a.gruplar.map((g) => (
        <section key={g.baslik} className="aym-grup" aria-label={g.baslik}>
          <h2>{g.baslik}</h2>
          <ul>
            {g.satirlar.map((s) => (
              <li key={s.ayar.anahtar}>
                <button
                  type="button"
                  className="aym-satir"
                  onClick={(e) => { acanSatir.current = e.currentTarget; setSeciliAnahtar(s.ayar.anahtar); a.sonucuKapat(); }}
                >
                  <span className="aym-ad">{s.tanim.baslik}</span>
                  <span className="aym-deger">
                    {satirDegeri(s)}
                    {s.yeniDeger !== undefined && <Etiket ton="uyari">Kaydedilmedi</Etiket>}
                  </span>
                  <span aria-hidden="true" className="aym-ok">›</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}

      {a.durum === "hazir" && <FinansAyariMobil />}
      {a.durum === "hazir" && <BankaAyariMobil />}
      {a.durum === "hazir" && <YasalMetinlerMobil />}

      {secili && a.adim === null && !sonuc && (
        <AltSayfa etiket={secili.tanim.baslik} kapat={vazgec}>
          <form className="onay" noValidate onSubmit={devam}>
            <h2>{secili.tanim.baslik}</h2>
            {a.duzenlenebilir ? (
              <Girdi
                data-ilk-odak=""
                etiket={`Yeni değer (${birimMetni(secili.ayar.birim)})`}
                aciklama={secili.tanim.aciklama}
                inputMode={secili.tanim.liste ? "text" : "numeric"}
                autoComplete="off"
                enterKeyHint="next"
                value={secili.metin}
                hata={secili.hata}
                onChange={(e) => a.taslakYaz(secili.ayar.anahtar, e.target.value)}
              />
            ) : (
              <>
                <p className="aym-salt-deger">{satirDegeri(secili)}</p>
                <p className="soluk">{secili.tanim.aciklama}</p>
              </>
            )}
            <div className="onay-eylem-mobil">
              {a.duzenlenebilir ? (
                <>
                  <Dugme type="submit" tam disabled={!!secili.hata || secili.yeniDeger === undefined}>Devam et</Dugme>
                  <Dugme tur="metin" tam onClick={vazgec}>Vazgeç</Dugme>
                </>
              ) : (
                <Dugme tam onClick={vazgec}>Kapat</Dugme>
              )}
            </div>
          </form>
        </AltSayfa>
      )}

      {a.adim === "onay" && secili && (
        <OnayOzeti
          kabuk="alt-sayfa"
          baslik="Değişikliği onayla"
          onayMetni="Ayarı kaydet"
          onayla={() => void a.gonder()}
          vazgec={a.onayiKapat}
          vazgecMetni="Geri dön"
          mesgul={a.mesgul}
          hata={a.akisHatasi}
          gerekce={{ deger: a.gerekce, degistir: a.setGerekce, hata: a.gerekceHatasi }}
        >
          {a.kapsamDegisiklikleri.map((d) => (
            <p key={d.anahtar}>
              <strong>{d.baslik}</strong>: {d.once} → {d.sonra}
            </p>
          ))}
          <p className="soluk">Kaydedildiği anda geçerli olur.</p>
        </OnayOzeti>
      )}

      {a.adim === "guvenlik" && (
        <AltSayfa etiket="Güvenlik onayı" kapat={a.mesgul ? undefined : a.guvenliktenDon}>
          <GuvenlikOnayi tam onayla={a.guvenlikOnayla} vazgec={a.guvenliktenDon} />
        </AltSayfa>
      )}
    </div>
  );
}
