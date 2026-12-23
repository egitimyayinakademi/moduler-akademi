import { Bildirim, Dugme, Girdi, GuvenlikOnayi, Hata, OnayOzeti, Pencere, Yukleniyor } from "../../../ui";
import { useAyarlar } from "../hooks";
import { birimMetni } from "../katalog";
import { YasalMetinlerWeb } from "../../yasal/web/YasalMetinlerWeb";
import { FinansAyariWeb } from "../../finansayar/FinansAyariWeb";
import { BankaAyariWeb } from "../../banka/BankaAyariWeb";

/**
 * WEB görünümü: solda gruplu form, sağda sürekli görünen değişiklik özeti; birden çok ayar birlikte kaydedilir.
 * Mobil görünümle düzen paylaşmaz; `useAyarlar` çekirdeğini paylaşır.
 */
export function AyarlarWeb() {
  const a = useAyarlar();
  return (
    <div className="ayw-sayfa" data-yerlesim="web">
      <header>
        <h1>Ayarlar</h1>
        <p className="soluk">Değişiklikler denetim kaydına yazılır.</p>
      </header>

      {a.sonuc && <Bildirim ton={a.sonuc.tamam ? "ok" : "hata"} kapat={a.sonucuKapat}>{a.sonuc.mesaj}</Bildirim>}
      {a.durum === "yukleniyor" && <Yukleniyor />}
      {a.durum === "hata" && <Hata tekrar={a.yenile}>{a.yuklemeHatasi}</Hata>}

      {a.durum === "hazir" && (
        <div className="ayw-govde">
          <form className="ayw-form" noValidate onSubmit={(e) => { e.preventDefault(); a.onayiAc(); }}>
            {a.gruplar.map((g) => (
              <fieldset key={g.baslik} className="ayw-grup" disabled={!a.duzenlenebilir}>
                <legend>{g.baslik}</legend>
                {g.satirlar.map((s) => (
                  <Girdi
                    key={s.ayar.anahtar}
                    etiket={`${s.tanim.baslik} (${birimMetni(s.ayar.birim)})`}
                    aciklama={s.tanim.aciklama}
                    inputMode={s.tanim.liste ? "text" : "numeric"}
                    autoComplete="off"
                    value={s.metin}
                    hata={s.hata}
                    onChange={(e) => a.taslakYaz(s.ayar.anahtar, e.target.value)}
                  />
                ))}
              </fieldset>
            ))}
          </form>

          <aside className="ayw-panel" aria-label="Değişiklik özeti">
            <h2>Değişiklik özeti</h2>
            {!a.duzenlenebilir && <p className="soluk">Ayarları görüntüleyebilirsiniz; değiştirme yetkiniz yok.</p>}
            {a.duzenlenebilir && a.degisiklikler.length === 0 && <p className="soluk">Henüz değişiklik yok.</p>}
            {a.degisiklikler.length > 0 && (
              <>
                <ul className="ayw-degisiklikler">
                  {a.degisiklikler.map((d) => (
                    <li key={d.anahtar}>
                      <strong>{d.baslik}</strong>
                      <span>{d.once} → {d.sonra}</span>
                      <Dugme tur="metin" className="ayw-geri" aria-label={`${d.baslik} değişikliğini geri al`} onClick={() => a.taslakSil(d.anahtar)}>Geri al</Dugme>
                    </li>
                  ))}
                </ul>
                <Dugme disabled={a.gecersizVar} onClick={() => a.onayiAc()}>Değişiklikleri kaydet</Dugme>
                {a.gecersizVar && <p className="soluk">Kaydetmeden önce işaretli alanları düzeltin.</p>}
              </>
            )}
          </aside>
        </div>
      )}

      {a.durum === "hazir" && <FinansAyariWeb />}
      {a.durum === "hazir" && <BankaAyariWeb />}
      {a.durum === "hazir" && <YasalMetinlerWeb />}

      {a.adim === "onay" && (
        <OnayOzeti
          kabuk="pencere"
          baslik="Değişiklikleri onayla"
          onayMetni={a.kapsamDegisiklikleri.length === 1 ? "Ayarı kaydet" : `${a.kapsamDegisiklikleri.length} ayarı kaydet`}
          onayla={() => void a.gonder()}
          vazgec={a.onayiKapat}
          mesgul={a.mesgul}
          hata={a.akisHatasi}
          gerekce={{ deger: a.gerekce, degistir: a.setGerekce, hata: a.gerekceHatasi }}
        >
          <p>{a.kapsamDegisiklikleri.length} ayar değişecek. Yeni değerler kaydedildiği anda geçerli olur.</p>
          <ul>
            {a.kapsamDegisiklikleri.map((d) => (
              <li key={d.anahtar}>{d.baslik}: {d.once} → {d.sonra}</li>
            ))}
          </ul>
        </OnayOzeti>
      )}
      {a.adim === "guvenlik" && (
        <Pencere etiket="Güvenlik onayı" kapat={a.mesgul ? undefined : a.guvenliktenDon}>
          <GuvenlikOnayi onayla={a.guvenlikOnayla} vazgec={a.guvenliktenDon} />
        </Pencere>
      )}
    </div>
  );
}
