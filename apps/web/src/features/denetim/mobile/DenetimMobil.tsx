import { useState, type FormEvent } from "react";
import { gunAnahtar, gunBasligi, kisaTarihYaz, saatYaz } from "../../../shared/tarih";
import { AltSayfa, Bildirim, Bos, Dugme, Etiket, Girdi, Hata, Secim, Yukleniyor } from "../../../ui";
import { BOS_FILTRE, filtreGecerli, filtreyiDenetle, useDenetim, type DenetimFiltresi, type DenetimKaydi } from "../hooks";
import { EYLEM_SECENEKLERI, eylemBilgisi, EYLEMLER, NESNE_SECENEKLERI, NESNE_TURLERI, nesneTurMetni, ozetMetni } from "../katalog";

function gunlereBol(liste: DenetimKaydi[]) {
  const simdi = new Date();
  const gruplar: Array<{ anahtar: string; baslik: string; ogeler: DenetimKaydi[] }> = [];
  for (const k of liste) {
    const a = gunAnahtar(k.zaman);
    const son = gruplar[gruplar.length - 1];
    if (son && son.anahtar === a) son.ogeler.push(k);
    else gruplar.push({ anahtar: a, baslik: gunBasligi(k.zaman, simdi), ogeler: [k] });
  }
  return gruplar;
}

/** Seçili filtreler çip olarak; dokununca o filtre kalkar. */
function filtreCipleri(f: DenetimFiltresi): Array<{ alan: keyof DenetimFiltresi; metin: string }> {
  const c: Array<{ alan: keyof DenetimFiltresi; metin: string }> = [];
  if (f.eylem) c.push({ alan: "eylem", metin: EYLEMLER[f.eylem]?.metin ?? "İşlem" });
  if (f.nesne) c.push({ alan: "nesne", metin: NESNE_TURLERI[f.nesne] ?? "Kayıt türü" });
  if (f.baslangic) c.push({ alan: "baslangic", metin: `${kisaTarihYaz(`${f.baslangic}T12:00:00Z`)} tarihinden` });
  if (f.bitis) c.push({ alan: "bitis", metin: `${kisaTarihYaz(`${f.bitis}T12:00:00Z`)} tarihine` });
  return c;
}

/**
 * MOBİL görünüm: günlere ayrılmış kompakt satırlar, filtre alt sayfası, seçili filtre çipleri ve kayıt ayrıntısı alt sayfası. Gerekçe yalnız ayrıntıda.
 * Web görünümüyle düzen paylaşmaz; `useDenetim` çekirdeğini paylaşır.
 */
export function DenetimMobil() {
  const d = useDenetim();
  const [filtreAcik, setFiltreAcik] = useState(false);
  const [taslak, setTaslak] = useState(BOS_FILTRE);
  const [denendi, setDenendi] = useState(false);
  const hatalar = denendi ? filtreyiDenetle(taslak) : {};
  const cipler = filtreCipleri(d.filtre);
  const yaz = (alan: keyof DenetimFiltresi) => (e: { target: { value: string } }) => setTaslak({ ...taslak, [alan]: e.target.value });

  function ac() {
    setTaslak(d.filtre);
    setDenendi(false);
    setFiltreAcik(true);
  }

  function uygula(olay: FormEvent) {
    olay.preventDefault();
    setDenendi(true);
    if (!filtreGecerli(taslak)) return;
    d.uygula(taslak);
    setFiltreAcik(false);
  }

  function temizle() {
    d.temizle();
    setFiltreAcik(false);
  }

  return (
    <div className="mobil-sayfa dm-sayfa" data-yerlesim="mobile">
      <header className="mobil-baslik">
        <h1>Denetim Kaydı</h1>
        <Dugme tur="ikincil" onClick={ac} aria-label={cipler.length ? `Filtre, ${cipler.length} seçili` : "Filtre"}>
          Filtre{cipler.length ? ` (${cipler.length})` : ""}
        </Dugme>
      </header>

      {cipler.length > 0 && (
        <ul className="dm-cipler" aria-label="Seçili filtreler">
          {cipler.map((c) => (
            <li key={c.alan}>
              <button type="button" className="dm-cip" aria-label={`${c.metin} filtresini kaldır`} onClick={() => d.uygula({ ...d.filtre, [c.alan]: "" })}>
                {c.metin} <span aria-hidden="true">✕</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {d.durum === "yukleniyor" && <Yukleniyor />}
      {d.durum === "hata" && <Hata tekrar={d.yenile}>{d.hata}</Hata>}
      {d.durum === "hazir" && d.kayitlar.length === 0 && <Bos>Bu filtrelerle kayıt bulunamadı.</Bos>}

      {d.durum === "hazir" && gunlereBol(d.kayitlar).map((g) => (
        <section key={g.anahtar} className="dm-gun" aria-label={g.baslik}>
          <h2>{g.baslik}</h2>
          <ul>
            {g.ogeler.map((k) => {
              const e = eylemBilgisi(k.eylem);
              const ozet = ozetMetni(k);
              return (
                <li key={k.id}>
                  <button type="button" className="dm-satir" onClick={() => d.sec(k.id)}>
                    <span className="dm-saat">{saatYaz(k.zaman)}</span>
                    <span className="dm-icerik">
                      <Etiket ton={e.ton}>{e.metin}</Etiket>
                      <span className="soluk">{k.aktorAd ?? "Sistem"}{ozet ? ` · ${ozet}` : ""}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      {d.dahaHatasi && <Bildirim ton="hata">{d.dahaHatasi}</Bildirim>}
      {d.durum === "hazir" && d.dahaVar && (
        <Dugme tur="ikincil" tam mesgul={d.dahaMesgul} mesgulMetni="Yükleniyor…" onClick={() => void d.dahaFazla()}>Daha fazla göster</Dugme>
      )}

      {d.seciliId && (
        <AltSayfa etiket="Kayıt ayrıntısı" kapat={d.secimiKapat}>
          {!d.ayrinti && !d.ayrintiHatasi && <Yukleniyor />}
          {d.ayrintiHatasi && <Hata tekrar={d.ayrintiTekrar}>{d.ayrintiHatasi}</Hata>}
          {d.ayrinti && (
            <>
              <h2>{eylemBilgisi(d.ayrinti.eylem).metin}</h2>
              <p className="soluk">
                {kisaTarihYaz(d.ayrinti.zaman)}, {saatYaz(d.ayrinti.zaman)} · {d.ayrinti.aktorAd ?? "Sistem"}
                {nesneTurMetni(d.ayrinti.nesneTur) ? ` · ${nesneTurMetni(d.ayrinti.nesneTur)}` : ""}
              </p>
              {ozetMetni(d.ayrinti) && <p>{ozetMetni(d.ayrinti)}</p>}
              <div className="dm-gerekce">
                <h3>Gerekçe</h3>
                <p>{d.ayrinti.gerekce ?? "Gerekçe yazılmamış."}</p>
              </div>
            </>
          )}
          <Dugme tam onClick={d.secimiKapat}>Kapat</Dugme>
        </AltSayfa>
      )}

      {filtreAcik && (
        <AltSayfa etiket="Filtreler" kapat={() => setFiltreAcik(false)}>
          <form className="onay" noValidate onSubmit={uygula}>
            <h2>Filtreler</h2>
            <Secim etiket="İşlem" secenekler={EYLEM_SECENEKLERI} value={taslak.eylem} onChange={yaz("eylem")} />
            <Secim etiket="Kayıt türü" secenekler={NESNE_SECENEKLERI} value={taslak.nesne} onChange={yaz("nesne")} />
            <div className="dm-tarihler">
              <Girdi etiket="Başlangıç" type="date" value={taslak.baslangic} onChange={yaz("baslangic")} />
              <Girdi etiket="Bitiş" type="date" value={taslak.bitis} hata={hatalar.bitis} onChange={yaz("bitis")} />
            </div>
            <div className="onay-eylem-mobil">
              <Dugme type="submit" tam>Filtreleri uygula</Dugme>
              <Dugme tur="metin" tam onClick={temizle}>Temizle</Dugme>
            </div>
          </form>
        </AltSayfa>
      )}
    </div>
  );
}
