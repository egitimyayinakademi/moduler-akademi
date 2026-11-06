import { useState, type FormEvent } from "react";
import { kisaTarihYaz, saatYaz } from "../../../shared/tarih";
import { Bildirim, Bos, Dugme, Etiket, Girdi, Hata, Secim, Yukleniyor } from "../../../ui";
import { BOS_FILTRE, filtreGecerli, filtreyiDenetle, useDenetim } from "../hooks";
import { EYLEM_SECENEKLERI, eylemBilgisi, NESNE_SECENEKLERI, nesneTurMetni, ozetMetni } from "../katalog";

/**
 * WEB görünümü: satır içi filtreler, tablo ve seçilen kaydın yan paneli, imleçle "Daha fazla göster". Gerekçe yalnız panelde.
 * Mobil görünümle düzen paylaşmaz; `useDenetim` çekirdeğini paylaşır.
 */
export function DenetimWeb() {
  const d = useDenetim();
  const [taslak, setTaslak] = useState(BOS_FILTRE);
  const [denendi, setDenendi] = useState(false);
  const hatalar = denendi ? filtreyiDenetle(taslak) : {};
  const yaz = (alan: keyof typeof taslak) => (e: { target: { value: string } }) => setTaslak({ ...taslak, [alan]: e.target.value });

  function uygula(olay: FormEvent) {
    olay.preventDefault();
    setDenendi(true);
    if (filtreGecerli(taslak)) d.uygula(taslak);
  }

  function temizle() {
    setTaslak(BOS_FILTRE);
    setDenendi(false);
    d.temizle();
  }

  return (
    <div className="dw-sayfa" data-yerlesim="web">
      <header>
        <h1>Denetim Kaydı</h1>
        <p className="soluk">Hassas işlemler burada listelenir; kayıtlar değiştirilemez.</p>
      </header>

      <form className="dw-filtre" noValidate onSubmit={uygula} aria-label="Filtreler">
        <Secim etiket="İşlem" secenekler={EYLEM_SECENEKLERI} value={taslak.eylem} onChange={yaz("eylem")} />
        <Secim etiket="Kayıt türü" secenekler={NESNE_SECENEKLERI} value={taslak.nesne} onChange={yaz("nesne")} />
        <Girdi etiket="Başlangıç" type="date" value={taslak.baslangic} onChange={yaz("baslangic")} />
        <Girdi etiket="Bitiş" type="date" value={taslak.bitis} hata={hatalar.bitis} onChange={yaz("bitis")} />
        <div className="dw-filtre-eylem">
          <Dugme type="submit">Uygula</Dugme>
          <Dugme tur="metin" onClick={temizle}>Temizle</Dugme>
        </div>
      </form>

      <div className="dw-govde">
      <section className="dw-liste" aria-label="Denetim kayıtları">
        {d.durum === "yukleniyor" && <Yukleniyor />}
        {d.durum === "hata" && <Hata tekrar={d.yenile}>{d.hata}</Hata>}
        {d.durum === "hazir" && d.kayitlar.length === 0 && <Bos>Bu filtrelerle kayıt bulunamadı.</Bos>}
        {d.durum === "hazir" && d.kayitlar.length > 0 && (
          <table className="dw-tablo">
            <caption className="sr-only">Denetim kayıtları, en yeniden eskiye</caption>
            <thead>
              <tr>
                <th scope="col">Zaman</th>
                <th scope="col">İşlem</th>
                <th scope="col">Kim</th>
                <th scope="col">Kayıt</th>
                <th scope="col">Ayrıntı</th>
              </tr>
            </thead>
            <tbody>
              {d.kayitlar.map((k) => {
                const e = eylemBilgisi(k.eylem);
                return (
                  <tr key={k.id} className={k.id === d.seciliId ? "secili" : undefined}>
                    <td className="dw-zaman">
                      <button type="button" className="satir-dugme" aria-pressed={k.id === d.seciliId} onClick={() => d.sec(k.id)}>
                        {kisaTarihYaz(k.zaman)}, {saatYaz(k.zaman)}
                      </button>
                    </td>
                    <td><Etiket ton={e.ton}>{e.metin}</Etiket></td>
                    <td>{k.aktorAd ?? "Sistem"}</td>
                    <td>{nesneTurMetni(k.nesneTur)}</td>
                    <td>{ozetMetni(k)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {d.dahaHatasi && <Bildirim ton="hata">{d.dahaHatasi}</Bildirim>}
        {d.durum === "hazir" && d.dahaVar && (
          <div className="dw-daha">
            <Dugme tur="ikincil" mesgul={d.dahaMesgul} mesgulMetni="Yükleniyor…" onClick={() => void d.dahaFazla()}>Daha fazla göster</Dugme>
          </div>
        )}
      </section>

      <aside className="dw-panel" aria-label="Kayıt ayrıntısı">
        {!d.seciliId && <p className="soluk">Ayrıntı ve gerekçe için listeden bir kayıt seçin.</p>}
        {d.seciliId && !d.ayrinti && !d.ayrintiHatasi && <Yukleniyor />}
        {d.ayrintiHatasi && <Hata tekrar={d.ayrintiTekrar}>{d.ayrintiHatasi}</Hata>}
        {d.ayrinti && (
          <>
            <h2>{eylemBilgisi(d.ayrinti.eylem).metin}</h2>
            <dl className="ayrinti">
              <dt>Zaman</dt>
              <dd>{kisaTarihYaz(d.ayrinti.zaman)}, {saatYaz(d.ayrinti.zaman)}</dd>
              <dt>Kim</dt>
              <dd>{d.ayrinti.aktorAd ?? "Sistem"}</dd>
              {nesneTurMetni(d.ayrinti.nesneTur) && (
                <>
                  <dt>Kayıt</dt>
                  <dd>{nesneTurMetni(d.ayrinti.nesneTur)}</dd>
                </>
              )}
              {ozetMetni(d.ayrinti) && (
                <>
                  <dt>Ayrıntı</dt>
                  <dd>{ozetMetni(d.ayrinti)}</dd>
                </>
              )}
              <dt>Gerekçe</dt>
              <dd className="dw-gerekce">{d.ayrinti.gerekce ?? "Gerekçe yazılmamış."}</dd>
            </dl>
            <Dugme tur="metin" className="dw-kapat" onClick={d.secimiKapat}>Paneli kapat</Dugme>
          </>
        )}
      </aside>
      </div>
    </div>
  );
}
