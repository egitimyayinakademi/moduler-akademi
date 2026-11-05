import { useState } from "react";
import { gunYaz, kalanSure, saatYaz } from "../../../shared/tarih";
import { useRandevularim, type Sonuc as SonucTipi } from "../hooks";
import { iptalSuresiGectiMi, type Randevu } from "../model";
import { DurumRozeti, iptalKapaliMetni, Sonuc } from "../ortak";

type Sekme = "yaklasan" | "gecmis";
type PanelModu = "ayrinti" | "iptal";

/**
 * WEB görünümü: geniş liste/tablo solda, seçilen randevunun yan paneli sağda.
 * Mobil görünümle bileşen paylaşmaz; yalnız `useRandevularim` çekirdeğini paylaşır.
 */
export function RandevularimWeb() {
  const r = useRandevularim();
  const [sekme, setSekme] = useState<Sekme>("yaklasan");
  const [seciliId, setSeciliId] = useState<string | null>(null);
  const [mod, setMod] = useState<PanelModu>("ayrinti");
  const [sonuc, setSonuc] = useState<SonucTipi | null>(null);
  const [mesgul, setMesgul] = useState(false);

  const liste = sekme === "yaklasan" ? r.yaklasan : r.gecmis;
  const secili: Randevu | undefined = [...r.yaklasan, ...r.gecmis].find((x) => x.id === seciliId);
  const simdi = new Date();

  async function calistir(is: (id: string) => Promise<SonucTipi>, id: string, panelKapansin: boolean) {
    setMesgul(true);
    const s = await is(id);
    setMesgul(false);
    setSonuc(s);
    if (s.tamam && panelKapansin) {
      setMod("ayrinti");
    }
  }

  function sec(id: string) {
    setSeciliId(id);
    setMod("ayrinti");
    setSonuc(null);
  }

  return (
    <div className="rw-sayfa">
      <header className="rw-ust">
        <div>
          <h1>Randevularım</h1>
          <p className="soluk">
            Kalan ders hakkınız: <strong>{r.hak}</strong>
          </p>
        </div>
        <div className="segment" role="group" aria-label="Randevu listesi">
          <button type="button" aria-pressed={sekme === "yaklasan"} onClick={() => setSekme("yaklasan")}>
            Yaklaşan ({r.yaklasan.length})
          </button>
          <button type="button" aria-pressed={sekme === "gecmis"} onClick={() => setSekme("gecmis")}>
            Geçmiş ({r.gecmis.length})
          </button>
        </div>
      </header>

      {sonuc && !secili && <Sonuc sonuc={sonuc} />}

      <div className="rw-govde">
        <section className="rw-liste" aria-label="Randevu listesi">
          {r.durum === "yukleniyor" && <p className="soluk" role="status">Yükleniyor…</p>}
          {r.durum === "hata" && <p role="alert" className="sonuc sonuc-hata">{r.yuklemeHatasi}</p>}
          {r.durum === "hazir" && liste.length === 0 && (
            <p className="bos-durum">{sekme === "yaklasan" ? "Yaklaşan randevunuz yok." : "Geçmiş randevunuz yok."}</p>
          )}
          {r.durum === "hazir" && liste.length > 0 && (
            <table className="rw-tablo">
              <caption className="sr-only">{sekme === "yaklasan" ? "Yaklaşan randevular" : "Geçmiş randevular"}</caption>
              <thead>
                <tr>
                  <th scope="col">Tarih</th>
                  <th scope="col">Ders</th>
                  <th scope="col">Öğretmen</th>
                  <th scope="col">Durum</th>
                </tr>
              </thead>
              <tbody>
                {liste.map((x) => (
                  <tr key={x.id} className={x.id === seciliId ? "secili" : undefined}>
                    <td>
                      <button type="button" className="satir-dugme" aria-pressed={x.id === seciliId} onClick={() => sec(x.id)}>
                        {gunYaz(x.baslangic)}, {saatYaz(x.baslangic)}
                      </button>
                    </td>
                    <td>{x.dersAdi}</td>
                    <td>{x.ogretmen}</td>
                    <td>
                      <DurumRozeti durum={x.durum} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <aside className="rw-panel" aria-label="Randevu ayrıntısı">
          {!secili && <p className="soluk">Ayrıntı için listeden bir randevu seçin.</p>}
          {secili && mod === "ayrinti" && (
            <>
              <h2>{secili.dersAdi}</h2>
              <dl className="ayrinti">
                <dt>Tarih</dt>
                <dd>{gunYaz(secili.baslangic)}, {saatYaz(secili.baslangic)} ({secili.sureDk} dk)</dd>
                <dt>Öğretmen</dt>
                <dd>{secili.ogretmen}</dd>
                <dt>Durum</dt>
                <dd><DurumRozeti durum={secili.durum} /></dd>
                {secili.durum === "planli" && (
                  <>
                    <dt>İptal için son zaman</dt>
                    <dd>
                      {iptalSuresiGectiMi(secili, simdi)
                        ? "Geçti"
                        : `${gunYaz(secili.iptalSonu)}, ${saatYaz(secili.iptalSonu)} (${kalanSure(secili.iptalSonu, simdi)} kaldı)`}
                    </dd>
                  </>
                )}
                {secili.paraIadeTalebiNo && (
                  <>
                    <dt>Para iadesi</dt>
                    <dd>Talep açık ({secili.paraIadeTalebiNo})</dd>
                  </>
                )}
              </dl>
              <Sonuc sonuc={sonuc} />
              {secili.durum === "planli" &&
                (iptalSuresiGectiMi(secili, simdi) ? (
                  <p className="soluk">{iptalKapaliMetni(secili)}</p>
                ) : (
                  <button type="button" className="dugme" onClick={() => { setMod("iptal"); setSonuc(null); }}>
                    Randevuyu iptal et
                  </button>
                ))}
            </>
          )}
          {secili && mod === "iptal" && (
            <>
              <h2>Randevuyu iptal et</h2>
              <p>
                {secili.dersAdi}, {gunYaz(secili.baslangic)} {saatYaz(secili.baslangic)}
              </p>
              <div className="onizleme" aria-label="İptal özeti">
                <p>Bu işlemle şunlar olur:</p>
                <ul>
                  <li>Randevu iptal edilir.</li>
                  <li>Ders hakkınız {r.hak} → {r.hak + 1} olur.</li>
                  <li>{secili.ogretmen} bilgilendirilir.</li>
                </ul>
              </div>
              <Sonuc sonuc={sonuc} />
              <div className="eylemler">
                <button type="button" className="dugme" disabled={mesgul} onClick={() => void calistir(r.hakkiniGeriVer, secili.id, true)}>
                  Hakkımı geri ver
                </button>
                <button type="button" className="dugme-ikincil" disabled={mesgul} onClick={() => void calistir(r.baskaDerseGec, secili.id, true)}>
                  Başka derse geç
                </button>
                <button type="button" className="dugme-metin" disabled={mesgul} onClick={() => void calistir(r.paraIadesiIste, secili.id, false)}>
                  Para iadesi iste
                </button>
                <button type="button" className="dugme-metin" onClick={() => { setMod("ayrinti"); setSonuc(null); }}>
                  Vazgeç
                </button>
              </div>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
