import { useEffect, useRef } from "react";
import { AltSayfa, Bildirim, Bos, Dugme, Etiket, Girdi, GuvenlikOnayi, Hata, OnayOzeti, Yukleniyor } from "../../../ui";
import { usePersonel } from "../hooks";
import { DAVET_UYARISI, DURUM_GRUPLARI, durumBilgisi, KENDI_SATIRI_METNI, rollerMetni } from "../katalog";
import { DurumRozeti, RolSecici, useIlkHatayaOdak } from "../ortak";

function EkleSayfasi() {
  const p = usePersonel();
  const form = useIlkHatayaOdak(p.hataSayaci);
  return (
    <AltSayfa etiket="Personel ekle" kapat={p.paneliKapat}>
      <form ref={form} className="onay" noValidate onSubmit={(e) => { e.preventDefault(); p.ekleDevam(); }}>
        <h2>Personel ekle</h2>
        <Girdi data-ilk-odak="" etiket="Ad soyad" autoComplete="off" autoCapitalize="words" enterKeyHint="next" value={p.form.adSoyad} hata={p.formHatalari.adSoyad} onChange={(e) => p.formYaz("adSoyad", e.target.value)} />
        <Girdi etiket="E-posta" type="email" inputMode="email" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="next" value={p.form.eposta} hata={p.formHatalari.eposta} onChange={(e) => p.formYaz("eposta", e.target.value)} />
        <Girdi etiket="Telefon" type="tel" inputMode="tel" autoComplete="off" enterKeyHint="next" value={p.form.telefon} hata={p.formHatalari.telefon} onChange={(e) => p.formYaz("telefon", e.target.value)} />
        <RolSecici sinif="pm-roller" secili={p.form.roller} degistir={p.formRolDegistir} hata={p.formHatalari.roller} />
        <div className="onay-eylem-mobil">
          <Dugme type="submit" tam>Devam et</Dugme>
          <Dugme tur="metin" tam onClick={p.paneliKapat}>Vazgeç</Dugme>
        </div>
      </form>
    </AltSayfa>
  );
}

function AyrintiSayfasi() {
  const p = usePersonel();
  const k = p.secili!;
  const kendi = p.kendiMi(k);
  return (
    <AltSayfa etiket="Personel ayrıntısı" kapat={p.paneliKapat}>
      <h2>{k.adSoyad}{kendi && " (siz)"}</h2>
      <p><DurumRozeti durum={k.durum} /></p>
      <p className="soluk">{rollerMetni(k.roller)}</p>
      <p className="soluk pm-kirilir">{k.eposta ?? "E-posta kayıtlı değil"}<br />{k.telefon ?? "Telefon kayıtlı değil"}</p>
      {p.sonuc && <Bildirim ton={p.sonuc.tamam ? "ok" : "hata"}>{p.sonuc.mesaj}</Bildirim>}
      {p.duzenlenebilir && kendi && <p className="soluk">{KENDI_SATIRI_METNI}</p>}
      {p.duzenlenebilir && !kendi ? (
        <>
          <Dugme tam onClick={p.rollerAc}>Rolleri değiştir</Dugme>
          {k.durum === "davet_bekliyor" && <Dugme tur="metin" tam onClick={p.davetIste}>Daveti yenile</Dugme>}
          {k.durum === "pasif"
            ? <Dugme tur="metin" tam onClick={() => p.hesapIste("aktiflestir")}>Aktifleştir</Dugme>
            : <Dugme tur="metin" tam onClick={() => p.hesapIste("pasiflestir")}>Pasifleştir</Dugme>}
          <Dugme tur="metin" tam onClick={p.paneliKapat}>Kapat</Dugme>
        </>
      ) : (
        <Dugme tam onClick={p.paneliKapat}>Kapat</Dugme>
      )}
    </AltSayfa>
  );
}

function RollerSayfasi() {
  const p = usePersonel();
  return (
    <AltSayfa etiket="Rolleri değiştir" kapat={p.ayrintiyaDon}>
      <form className="onay" noValidate onSubmit={(e) => { e.preventDefault(); p.rollerDevam(); }}>
        <h2>{p.secili!.adSoyad}</h2>
        <RolSecici sinif="pm-roller" secili={p.rolTaslak} degistir={p.rolDegistir} hata={p.rolHatasi} />
        <div className="onay-eylem-mobil">
          <Dugme type="submit" tam>Devam et</Dugme>
          <Dugme tur="metin" tam onClick={p.ayrintiyaDon}>Vazgeç</Dugme>
        </div>
      </form>
    </AltSayfa>
  );
}

/**
 * MOBİL görünüm: duruma göre gruplu kompakt satırlar; kişi, rol ve ekleme alttan açılan sayfada, her adımda tek ana eylem.
 * "Personel ekle" alt gezinmenin üstünde sabit. Web görünümüyle düzen paylaşmaz; `usePersonel` çekirdeğini paylaşır.
 */
export function PersonelMobil() {
  const p = usePersonel();
  const acanSatir = useRef<HTMLButtonElement | null>(null);
  const sayfaAcik = p.mod !== null && (p.mod === "ekle" || !!p.secili);
  const hicbiriAcik = !sayfaAcik && p.adim === null && !p.davet;

  // Tüm sayfalar kapanınca odak, açan satıra döner.
  useEffect(() => {
    if (hicbiriAcik && acanSatir.current?.isConnected) acanSatir.current.focus({ preventScroll: true });
  }, [hicbiriAcik]);

  const gruplar: Array<{ baslik: string; ogeler: typeof p.personel }> = DURUM_GRUPLARI.map((g) => ({ baslik: g.baslik, ogeler: p.personel.filter((k) => (g.durumlar as readonly string[]).includes(k.durum)) }));
  const bilinen = DURUM_GRUPLARI.flatMap((g) => g.durumlar as readonly string[]);
  const diger = p.personel.filter((k) => !bilinen.includes(k.durum));
  if (diger.length > 0) gruplar.push({ baslik: "Diğer", ogeler: diger });

  return (
    <div className="mobil-sayfa pm-sayfa" data-yerlesim="mobile">
      <header className="mobil-baslik">
        <h1>Personel</h1>
      </header>

      {p.sonuc && !sayfaAcik && !p.davet && <Bildirim ton={p.sonuc.tamam ? "ok" : "hata"} kapat={p.sonucuKapat}>{p.sonuc.mesaj}</Bildirim>}
      {p.durum === "yukleniyor" && <Yukleniyor />}
      {p.durum === "hata" && <Hata tekrar={p.yenile}>{p.yuklemeHatasi}</Hata>}
      {p.durum === "hazir" && p.personel.length === 0 && <Bos>Henüz personel yok.</Bos>}

      {p.durum === "hazir" && gruplar.filter((g) => g.ogeler.length > 0).map((g) => (
        <section key={g.baslik} className="pm-grup" aria-label={g.baslik}>
          <h2>{g.baslik}</h2>
          <ul>
            {g.ogeler.map((k) => (
              <li key={k.id}>
                <button type="button" className="pm-satir" onClick={(e) => { acanSatir.current = e.currentTarget; p.sec(k.id); }}>
                  <span className="pm-ad">
                    <strong>{k.adSoyad}{p.kendiMi(k) && " (siz)"}</strong>
                    <span className="soluk">{rollerMetni(k.roller)}</span>
                  </span>
                  {k.durum === "kilitli" && <Etiket ton={durumBilgisi(k.durum).ton}>{durumBilgisi(k.durum).metin}</Etiket>}
                  <span aria-hidden="true" className="pm-ok">›</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}

      {p.duzenlenebilir && p.durum === "hazir" && (
        <div className="pm-ana">
          <Dugme tam onClick={p.ekleAc}>Personel ekle</Dugme>
        </div>
      )}

      {p.adim === null && !p.davet && p.mod === "ekle" && <EkleSayfasi />}
      {p.adim === null && !p.davet && p.mod === "ayrinti" && p.secili && <AyrintiSayfasi />}
      {p.adim === null && !p.davet && p.mod === "roller" && p.secili && <RollerSayfasi />}

      {p.adim === "onay" && p.ozet && (
        <OnayOzeti
          kabuk="alt-sayfa"
          baslik={p.ozet.baslik}
          onayMetni={p.ozet.onayMetni}
          onayla={() => void p.gonder()}
          vazgec={p.onayiKapat}
          vazgecMetni="Geri dön"
          mesgul={p.mesgul}
          hata={p.akisHatasi}
          gerekce={{ deger: p.gerekce, degistir: p.setGerekce, hata: p.gerekceHatasi }}
        >
          {p.ozet.satirlar.map((s) => <p key={s}>{s}</p>)}
        </OnayOzeti>
      )}
      {p.adim === "guvenlik" && (
        <AltSayfa etiket="Güvenlik onayı" kapat={p.mesgul ? undefined : p.guvenliktenDon}>
          <GuvenlikOnayi tam onayla={p.guvenlikOnayla} vazgec={p.guvenliktenDon} />
        </AltSayfa>
      )}
      {/* Tek seferlik: Escape ve perde kapatmaz, yanlışlıkla kaybolmasın. */}
      {p.davet && (
        <AltSayfa etiket="Davet bağlantısı">
          <h2>Davet bağlantısı</h2>
          <p>{p.davet.adSoyad} bu bağlantıyla şifresini belirler.</p>
          <p className="sonuc pd-uyari">{DAVET_UYARISI}</p>
          <p className="pd-baglanti">{p.davet.baglanti}</p>
          {p.kopya === "tamam" && <Bildirim ton="ok">Bağlantı kopyalandı.</Bildirim>}
          {p.kopya === "hata" && <Bildirim ton="hata">Kopyalanamadı. Bağlantıyı seçip elle kopyalayın.</Bildirim>}
          <div className="onay-eylem-mobil">
            <Dugme tam data-ilk-odak="" onClick={() => void p.kopyala()}>Kopyala</Dugme>
            <Dugme tur="metin" tam onClick={p.davetiKapat}>Kapat</Dugme>
          </div>
        </AltSayfa>
      )}
    </div>
  );
}
