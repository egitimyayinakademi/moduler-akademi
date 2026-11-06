import { Bildirim, Bos, Dugme, Girdi, GuvenlikOnayi, Hata, OnayOzeti, Pencere, Yukleniyor } from "../../../ui";
import { usePersonel } from "../hooks";
import { DAVET_UYARISI, KENDI_SATIRI_METNI, rollerMetni } from "../katalog";
import { DurumRozeti, RolSecici, useIlkHatayaOdak } from "../ortak";

function EklePaneli() {
  const p = usePersonel();
  const form = useIlkHatayaOdak(p.hataSayaci);
  return (
    <form ref={form} className="pw-form" noValidate onSubmit={(e) => { e.preventDefault(); p.ekleDevam(); }}>
      <h2>Personel ekle</h2>
      <Girdi etiket="Ad soyad" autoComplete="off" autoFocus value={p.form.adSoyad} hata={p.formHatalari.adSoyad} onChange={(e) => p.formYaz("adSoyad", e.target.value)} />
      <Girdi etiket="E-posta" type="email" autoComplete="off" autoCapitalize="none" spellCheck={false} value={p.form.eposta} hata={p.formHatalari.eposta} onChange={(e) => p.formYaz("eposta", e.target.value)} />
      <Girdi etiket="Telefon" type="tel" autoComplete="off" value={p.form.telefon} hata={p.formHatalari.telefon} onChange={(e) => p.formYaz("telefon", e.target.value)} />
      <RolSecici sinif="pw-roller" secili={p.form.roller} degistir={p.formRolDegistir} hata={p.formHatalari.roller} />
      <div className="eylemler">
        <Dugme type="submit">Devam et</Dugme>
        <Dugme tur="metin" onClick={p.paneliKapat}>Vazgeç</Dugme>
      </div>
    </form>
  );
}

function AyrintiPaneli() {
  const p = usePersonel();
  const k = p.secili!;
  const kendi = p.kendiMi(k);
  return (
    <>
      <h2>{k.adSoyad}{kendi && " (siz)"}</h2>
      <dl className="ayrinti">
        <dt>E-posta</dt>
        <dd className="pw-kirilir">{k.eposta ?? "Kayıtlı değil"}</dd>
        <dt>Telefon</dt>
        <dd>{k.telefon ?? "Kayıtlı değil"}</dd>
        <dt>Durum</dt>
        <dd><DurumRozeti durum={k.durum} /></dd>
        <dt>Roller</dt>
        <dd>{rollerMetni(k.roller)}</dd>
      </dl>
      {p.duzenlenebilir && (
        <div className="eylemler">
          {kendi && <p id="pw-kendi" className="soluk">{KENDI_SATIRI_METNI}</p>}
          <Dugme disabled={kendi} aria-describedby={kendi ? "pw-kendi" : undefined} onClick={p.rollerAc}>Rolleri değiştir</Dugme>
          {k.durum === "davet_bekliyor" && <Dugme tur="ikincil" onClick={p.davetIste}>Daveti yenile</Dugme>}
          {k.durum === "pasif"
            ? <Dugme tur="metin" disabled={kendi} onClick={() => p.hesapIste("aktiflestir")}>Aktifleştir</Dugme>
            : <Dugme tur="metin" disabled={kendi} aria-describedby={kendi ? "pw-kendi" : undefined} onClick={() => p.hesapIste("pasiflestir")}>Pasifleştir</Dugme>}
        </div>
      )}
    </>
  );
}

function RollerPaneli() {
  const p = usePersonel();
  return (
    <form className="pw-form" noValidate onSubmit={(e) => { e.preventDefault(); p.rollerDevam(); }}>
      <h2>{p.secili!.adSoyad}</h2>
      <RolSecici sinif="pw-roller" secili={p.rolTaslak} degistir={p.rolDegistir} hata={p.rolHatasi} />
      <div className="eylemler">
        <Dugme type="submit">Devam et</Dugme>
        <Dugme tur="metin" onClick={p.ayrintiyaDon}>Vazgeç</Dugme>
      </div>
    </form>
  );
}

/**
 * WEB görünümü: geniş tablo solda, seçilen kişi ve ekleme formu sağdaki yan panelde; ana eylem üstte.
 * Mobil görünümle düzen paylaşmaz; `usePersonel` çekirdeğini paylaşır.
 */
export function PersonelWeb() {
  const p = usePersonel();
  return (
    <div className="pw-sayfa" data-yerlesim="web">
      <header className="pw-ust">
        <div>
          <h1>Personel</h1>
          <p className="soluk">Rol ve hesap değişiklikleri denetim kaydına yazılır.</p>
        </div>
        {p.duzenlenebilir && <Dugme onClick={p.ekleAc}>Personel ekle</Dugme>}
      </header>

      {p.sonuc && !p.davet && <Bildirim ton={p.sonuc.tamam ? "ok" : "hata"} kapat={p.sonucuKapat}>{p.sonuc.mesaj}</Bildirim>}

      <div className="pw-govde">
        <section className="pw-liste" aria-label="Personel listesi">
          {p.durum === "yukleniyor" && <Yukleniyor />}
          {p.durum === "hata" && <Hata tekrar={p.yenile}>{p.yuklemeHatasi}</Hata>}
          {p.durum === "hazir" && p.personel.length === 0 && <Bos>Henüz personel yok.</Bos>}
          {p.durum === "hazir" && p.personel.length > 0 && (
            <table className="pw-tablo">
              <caption className="sr-only">Personel ve rolleri</caption>
              <thead>
                <tr>
                  <th scope="col">Ad soyad</th>
                  <th scope="col">Roller</th>
                  <th scope="col">Durum</th>
                </tr>
              </thead>
              <tbody>
                {p.personel.map((k) => (
                  <tr key={k.id} className={k.id === p.secili?.id ? "secili" : undefined}>
                    <td>
                      <button type="button" className="satir-dugme" aria-pressed={k.id === p.secili?.id} onClick={() => p.sec(k.id)}>
                        {k.adSoyad}{p.kendiMi(k) && " (siz)"}
                      </button>
                    </td>
                    <td>{rollerMetni(k.roller)}</td>
                    <td><DurumRozeti durum={k.durum} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <aside className="pw-panel" aria-label="Personel ayrıntısı">
          {p.mod === "ekle" && <EklePaneli />}
          {p.mod === "ayrinti" && p.secili && <AyrintiPaneli />}
          {p.mod === "roller" && p.secili && <RollerPaneli />}
          {(p.mod === null || (p.mod !== "ekle" && !p.secili)) && <p className="soluk">Ayrıntı için listeden bir kişi seçin.</p>}
        </aside>
      </div>

      {p.adim === "onay" && p.ozet && (
        <OnayOzeti
          kabuk="pencere"
          baslik={p.ozet.baslik}
          onayMetni={p.ozet.onayMetni}
          onayla={() => void p.gonder()}
          vazgec={p.onayiKapat}
          mesgul={p.mesgul}
          hata={p.akisHatasi}
          gerekce={{ deger: p.gerekce, degistir: p.setGerekce, hata: p.gerekceHatasi }}
        >
          {p.ozet.satirlar.map((s) => <p key={s}>{s}</p>)}
        </OnayOzeti>
      )}
      {p.adim === "guvenlik" && (
        <Pencere etiket="Güvenlik onayı" kapat={p.mesgul ? undefined : p.guvenliktenDon}>
          <GuvenlikOnayi onayla={p.guvenlikOnayla} vazgec={p.guvenliktenDon} />
        </Pencere>
      )}
      {/* Tek seferlik: Escape ve perde kapatmaz, yanlışlıkla kaybolmasın. */}
      {p.davet && (
        <Pencere etiket="Davet bağlantısı">
          <div className="onay">
            <h2>Davet bağlantısı</h2>
            <p>{p.davet.adSoyad} bu bağlantıyla şifresini belirler.</p>
            <p className="sonuc pd-uyari">{DAVET_UYARISI}</p>
            <p className="pd-baglanti">{p.davet.baglanti}</p>
            {p.kopya === "tamam" && <Bildirim ton="ok">Bağlantı kopyalandı.</Bildirim>}
            {p.kopya === "hata" && <Bildirim ton="hata">Kopyalanamadı. Bağlantıyı seçip elle kopyalayın.</Bildirim>}
            <div className="onay-eylem-web">
              <Dugme data-ilk-odak="" onClick={() => void p.kopyala()}>Kopyala</Dugme>
              <Dugme tur="metin" onClick={p.davetiKapat}>Kapat</Dugme>
            </div>
          </div>
        </Pencere>
      )}
    </div>
  );
}
