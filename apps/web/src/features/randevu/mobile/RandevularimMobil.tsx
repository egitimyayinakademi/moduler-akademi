import { useEffect, useRef, useState } from "react";
import { gunAnahtar, gunBasligi, kalanSure, saatYaz } from "../../../shared/tarih";
import { useRandevularim, type Sonuc as SonucTipi } from "../hooks";
import { iptalSuresiGectiMi, type Randevu } from "../model";
import { DurumRozeti, iptalKapaliMetni, Sonuc } from "../ortak";

type Sekme = "yaklasan" | "gecmis";
type Adim = "ayrinti" | "iptal";

function gunlereBol(liste: Randevu[]): Array<{ anahtar: string; baslik: string; ogeler: Randevu[] }> {
  const simdi = new Date();
  const gruplar: Array<{ anahtar: string; baslik: string; ogeler: Randevu[] }> = [];
  for (const x of liste) {
    const k = gunAnahtar(x.baslangic);
    const son = gruplar[gruplar.length - 1];
    if (son && son.anahtar === k) son.ogeler.push(x);
    else gruplar.push({ anahtar: k, baslik: gunBasligi(x.baslangic, simdi), ogeler: [x] });
  }
  return gruplar;
}

/**
 * MOBİL görünüm: günlere ayrılmış ajanda satırları; ayrıntı ve iptal alttan açılan sayfada,
 * her adımda tek ana eylem (tam genişlik düğme). Web görünümüyle bileşen paylaşmaz.
 */
export function RandevularimMobil() {
  const r = useRandevularim();
  const [sekme, setSekme] = useState<Sekme>("yaklasan");
  const [seciliId, setSeciliId] = useState<string | null>(null);
  const [adim, setAdim] = useState<Adim>("ayrinti");
  const [sonuc, setSonuc] = useState<SonucTipi | null>(null);
  const [mesgul, setMesgul] = useState(false);
  const sayfaRef = useRef<HTMLDivElement>(null);

  const liste = sekme === "yaklasan" ? r.yaklasan : r.gecmis;
  const secili = [...r.yaklasan, ...r.gecmis].find((x) => x.id === seciliId);
  const acik = seciliId !== null;
  const simdi = new Date();

  useEffect(() => {
    if (acik) sayfaRef.current?.focus();
  }, [acik]);

  function kapat() {
    setSeciliId(null);
    setAdim("ayrinti");
    setSonuc(null);
  }

  async function calistir(is: (id: string) => Promise<SonucTipi>, id: string, kapansin: boolean) {
    setMesgul(true);
    const s = await is(id);
    setMesgul(false);
    setSonuc(s);
    if (s.tamam && kapansin) {
      setSeciliId(null);
      setAdim("ayrinti");
    }
  }

  return (
    <div className="mobil-sayfa rm-sayfa">
      <header className="mobil-baslik">
        <h1>Randevularım</h1>
        <p className="hak-cipi" aria-label={`Kalan ders hakkı ${r.hak}`}>
          <strong>{r.hak}</strong> hak
        </p>
      </header>

      <div className="segment segment-tam" role="group" aria-label="Randevu listesi">
        <button type="button" aria-pressed={sekme === "yaklasan"} onClick={() => setSekme("yaklasan")}>
          Yaklaşan
        </button>
        <button type="button" aria-pressed={sekme === "gecmis"} onClick={() => setSekme("gecmis")}>
          Geçmiş
        </button>
      </div>

      {!acik && <Sonuc sonuc={sonuc} />}
      {r.durum === "yukleniyor" && <p className="soluk" role="status">Yükleniyor…</p>}
      {r.durum === "hata" && <p role="alert" className="sonuc sonuc-hata">{r.yuklemeHatasi}</p>}
      {r.durum === "hazir" && liste.length === 0 && (
        <p className="bos-durum">{sekme === "yaklasan" ? "Yaklaşan randevunuz yok." : "Geçmiş randevunuz yok."}</p>
      )}

      {gunlereBol(liste).map((g) => (
        <section key={g.anahtar} className="ajanda-gun" aria-label={g.baslik}>
          <h2>{g.baslik}</h2>
          <ul>
            {g.ogeler.map((x) => (
              <li key={x.id}>
                <button type="button" className="ajanda-satir" onClick={() => { setSeciliId(x.id); setAdim("ayrinti"); setSonuc(null); }}>
                  <span className="saat">{saatYaz(x.baslangic)}</span>
                  <span className="ders">
                    <strong>{x.dersAdi}</strong>
                    <span className="soluk">{x.ogretmen}</span>
                  </span>
                  <DurumRozeti durum={x.durum} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}

      {acik && secili && (
        <>
          <div className="perde" onClick={kapat} aria-hidden="true" />
          <div
            className="alt-sayfa"
            role="dialog"
            aria-modal="true"
            aria-label={adim === "iptal" ? "Randevuyu iptal et" : "Randevu ayrıntısı"}
            tabIndex={-1}
            ref={sayfaRef}
            onKeyDown={(e) => e.key === "Escape" && kapat()}
          >
            <div className="tutamac" aria-hidden="true" />
            {adim === "ayrinti" && (
              <>
                <h2>{secili.dersAdi}</h2>
                <p className="soluk">
                  {gunBasligi(secili.baslangic, simdi)}, {saatYaz(secili.baslangic)} · {secili.ogretmen}
                </p>
                <p><DurumRozeti durum={secili.durum} /></p>
                {secili.durum === "planli" && (
                  <p className="soluk">
                    {iptalSuresiGectiMi(secili, simdi)
                      ? iptalKapaliMetni(secili)
                      : `İptal için ${kalanSure(secili.iptalSonu, simdi)} süreniz var.`}
                  </p>
                )}
                {secili.paraIadeTalebiNo && <p className="soluk">Para iadesi talebi açık ({secili.paraIadeTalebiNo}).</p>}
                <Sonuc sonuc={sonuc} />
                {secili.durum === "planli" && !iptalSuresiGectiMi(secili, simdi) ? (
                  <button type="button" className="dugme dugme-tam" onClick={() => { setAdim("iptal"); setSonuc(null); }}>
                    İptal et
                  </button>
                ) : (
                  <button type="button" className="dugme dugme-tam" onClick={kapat}>Kapat</button>
                )}
              </>
            )}
            {adim === "iptal" && (
              <>
                <h2>Randevuyu iptal et</h2>
                <p className="soluk">{secili.dersAdi}, {gunBasligi(secili.baslangic, simdi)} {saatYaz(secili.baslangic)}</p>
                <div className="onizleme" aria-label="İptal özeti">
                  <p>Ders hakkınız <strong>{r.hak} → {r.hak + 1}</strong> olur.</p>
                  <p className="soluk">{secili.ogretmen} bilgilendirilir.</p>
                </div>
                <Sonuc sonuc={sonuc} />
                <button type="button" className="dugme dugme-tam" disabled={mesgul} onClick={() => void calistir(r.hakkiniGeriVer, secili.id, true)}>
                  Hakkımı geri ver
                </button>
                <button type="button" className="dugme-metin dugme-tam" disabled={mesgul} onClick={() => void calistir(r.baskaDerseGec, secili.id, true)}>
                  Başka derse geç
                </button>
                <button type="button" className="dugme-metin dugme-tam" disabled={mesgul} onClick={() => void calistir(r.paraIadesiIste, secili.id, false)}>
                  Para iadesi iste
                </button>
                <button type="button" className="dugme-metin dugme-tam" onClick={() => { setAdim("ayrinti"); setSonuc(null); }}>
                  Vazgeç
                </button>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
